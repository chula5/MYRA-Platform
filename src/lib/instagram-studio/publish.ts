// INSTAGRAM STUDIO — the account MYRA posts to, and the posting itself.
//
// One Instagram sign-in (Instagram API with Instagram Login, the same app the Archival Looks
// connect uses, asked for the posting permission as well) is kept for the house. Only
// @myraassistant is accepted: a sign-in as anyone else is refused when it arrives and again
// before every post, so a post can never land on the wrong account. The token is stored
// encrypted, lasts 60 days and is renewed here whenever it has under three weeks left.
//
// Posting follows Instagram's two steps: make a container for each picture (and one for the
// carousel when there are several), wait for it to be ready, then publish it. The token
// travels in a header, never in an address.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { decryptSecret, encryptSecret, emailSecretsConfigured } from '@/lib/email/secrets'
import { instagramConfigured, refreshInstagramToken, type InstagramGrant } from '@/lib/archival/instagram'
import { placeTags, refusedNames } from './tags'
import { CAPTION_LIMIT, CAROUSEL_LIMIT, type AccountMedia, type StudioConnection } from './types'

const GRAPH = 'https://graph.instagram.com'
export const HOUSE_USERNAME = (process.env.INSTAGRAM_POST_USERNAME || 'myraassistant').replace(/^@/, '').toLowerCase()
/** The permissions the house sign-in asks for: read its own posts, and publish. */
export const HOUSE_SCOPE = 'instagram_business_basic,instagram_business_content_publish'
const RENEW_WITHIN_MS = 21 * 24 * 60 * 60_000

const db = () => createAdminClient() as any

interface HouseAccount { username: string; token: string; expiresAt: string | null }

async function houseAccount(): Promise<HouseAccount | null> {
  if (!emailSecretsConfigured()) return null
  const { data } = await db().from('instagram_account').select('ig_user_id, username, token_enc, token_expires_at').ilike('username', HOUSE_USERNAME).maybeSingle()
  if (!data?.token_enc) return null
  let token: string
  try { token = decryptSecret(data.token_enc) } catch { return null }
  let expiresAt: string | null = data.token_expires_at ?? null
  if (expiresAt && new Date(expiresAt).getTime() - Date.now() < RENEW_WITHIN_MS) {
    const renewed = await refreshInstagramToken(token)
    if (renewed) {
      token = renewed.token
      expiresAt = renewed.expiresAt
      await db().from('instagram_account').update({ token_enc: encryptSecret(token), token_expires_at: expiresAt }).eq('ig_user_id', data.ig_user_id)
    }
  }
  return { username: String(data.username), token, expiresAt }
}

export async function getConnection(): Promise<StudioConnection> {
  const configured = instagramConfigured() && emailSecretsConfigured()
  const account = await houseAccount().catch(() => null)
  const expired = !!account?.expiresAt && new Date(account.expiresAt).getTime() < Date.now()
  const blocked = !configured ? 'The Instagram app is not set up on this server yet'
    : !account ? `@${HOUSE_USERNAME} is not connected yet`
    : expired ? `The sign-in for @${HOUSE_USERNAME} has run out — connect it again`
    : null
  return { configured, connected: !!account && !expired, username: account?.username ?? null, expected: HOUSE_USERNAME, expiresAt: account?.expiresAt ?? null, blocked }
}

/** Keep the sign-in that just came back from Instagram, if it is the house account. */
export async function saveHouseAccount(g: InstagramGrant): Promise<{ error?: string }> {
  const username = (g.username ?? '').toLowerCase()
  if (username !== HOUSE_USERNAME) {
    return { error: `That was ${username ? `@${username}` : 'another account'}. Sign in to Instagram as @${HOUSE_USERNAME} and connect again` }
  }
  const { error } = await db().from('instagram_account').upsert({
    ig_user_id: g.userId, username, token_enc: encryptSecret(g.token), token_expires_at: g.expiresAt, connected_at: new Date().toISOString(),
  }, { onConflict: 'ig_user_id' })
  return error ? { error: error.message } : {}
}

export async function disconnectHouseAccount(): Promise<void> {
  await db().from('instagram_account').delete().ilike('username', HOUSE_USERNAME)
}

async function graph(token: string, path: string, body?: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${GRAPH}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  })
  const json: any = await res.json().catch(() => ({}))
  if (!res.ok || json.error) throw new Error(json.error?.error_user_msg ?? json.error?.message ?? `Instagram returned ${res.status}`)
  return json
}

/** The account's own latest captions, for the caption writer. Empty when not connected. */
export async function recentAccountCaptions(max = 10): Promise<string[]> {
  try {
    const account = await houseAccount()
    if (!account) return []
    const page = await graph(account.token, `me/media?fields=caption&limit=${max}`)
    return ((page.data ?? []) as any[]).map((m) => String(m.caption ?? '').trim()).filter(Boolean)
  } catch {
    return []
  }
}

// Asked for at most once a minute: the schedule reads it again as posts go up.
let mediaKept: { at: number; media: AccountMedia[] } | null = null

/** The profile's own latest posts, newest first, for the grid. Null when they cannot be read. */
export async function recentAccountMedia(max = 30): Promise<AccountMedia[] | null> {
  try {
    const account = await houseAccount()
    if (!account) return null
    if (mediaKept && Date.now() - mediaKept.at < 60_000) return mediaKept.media
    const page = await graph(account.token, `me/media?fields=id,media_type,media_url,thumbnail_url,permalink,timestamp&limit=${max}`)
    const media = ((page.data ?? []) as any[])
      .map((m): AccountMedia => ({
        id: String(m.id), url: String((m.media_type === 'VIDEO' ? m.thumbnail_url ?? '' : m.media_url ?? m.thumbnail_url) ?? ''),
        permalink: m.permalink ?? null, timestamp: m.timestamp ?? null, carousel: m.media_type === 'CAROUSEL_ALBUM', video: m.media_type === 'VIDEO',
      }))
      .filter((m) => !!m.url)
    mediaKept = { at: Date.now(), media }
    return media
  } catch (err) {
    console.error('[instagram-studio] reading the profile', err instanceof Error ? err.message : err)
    return null
  }
}

/** Instagram reads each picture from its address; a container is ready once it has. A video
 *  is read and re-encoded, which takes a minute or two rather than seconds. */
async function waitUntilReady(token: string, containerId: string, video = false): Promise<void> {
  const what = video ? 'video' : 'picture'
  for (let i = 0; i < (video ? 80 : 20); i++) {
    const { status_code: status } = await graph(token, `${containerId}?fields=status_code`)
    if (status === 'FINISHED') return
    if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`Instagram could not read the ${what}`)
    await new Promise((r) => setTimeout(r, video ? 3000 : 2000))
  }
  throw new Error(`Instagram took too long to read the ${what}`)
}

export class PublishError extends Error {
  /** The publish call itself was sent: the post may be on Instagram despite the error. */
  maybePosted: boolean
  constructor(message: string, maybePosted: boolean) { super(message); this.maybePosted = maybePosted }
}

/**
 * Make a container with these accounts tagged. Instagram refuses the whole picture when one of
 * them is private, gone or cannot be tagged, and says which: those are left out and it is asked
 * again, so a tag never stops a post. Nothing is on Instagram yet at this point.
 */
async function taggedContainer(token: string, body: Record<string, unknown>, names: string[], left: string[], video = false): Promise<string> {
  let wanted = names.filter((n) => !left.includes(n))
  for (;;) {
    try {
      const user_tags = video ? wanted.map((username) => ({ username })) : placeTags(wanted)
      return String((await graph(token, 'me/media', { ...body, ...(wanted.length ? { user_tags } : {}) })).id)
    } catch (err) {
      if (!wanted.length) throw err
      const named = refusedNames(err instanceof Error ? err.message : '').filter((n) => wanted.includes(n))
      const out = named.length ? named : wanted
      left.push(...out)
      wanted = wanted.filter((n) => !out.includes(n))
    }
  }
}

/** Post one picture, or several as a carousel, to the house account. With `reel`, the post is
 *  that video instead (a reel, shown in the feed too) and the picture is its cover. `tags`:
 *  the accounts tagged on each picture; `untagged` comes back with any Instagram would not take. */
export async function publishToInstagram(imageUrls: string[], caption: string, reel?: { videoUrl: string }, tags: string[][] = []): Promise<{ mediaId: string; permalink: string | null; untagged: string[] }> {
  if (!imageUrls.length && !reel) throw new PublishError('There is no picture to post', false)
  if (imageUrls.length > CAROUSEL_LIMIT) throw new PublishError(`Instagram takes ${CAROUSEL_LIMIT} pictures at most`, false)
  if (caption.length > CAPTION_LIMIT) throw new PublishError(`The caption is over Instagram's ${CAPTION_LIMIT} characters`, false)
  const account = await houseAccount()
  if (!account) throw new PublishError(`@${HOUSE_USERNAME} is not connected`, false)

  const untagged: string[] = []
  let creationId: string
  try {
    // Whoever the token belongs to right now must still be the house account.
    const me = await graph(account.token, 'me?fields=username')
    if (String(me.username ?? '').toLowerCase() !== HOUSE_USERNAME) throw new Error(`The connected account is @${me.username}, not @${HOUSE_USERNAME}`)
    if (reel) {
      creationId = await taggedContainer(account.token, { media_type: 'REELS', video_url: reel.videoUrl, caption, share_to_feed: true, ...(imageUrls[0] ? { cover_url: imageUrls[0] } : {}) }, tags.flat(), untagged, true)
    } else if (imageUrls.length === 1) {
      creationId = await taggedContainer(account.token, { image_url: imageUrls[0], caption }, tags[0] ?? [], untagged)
    } else {
      const children: string[] = []
      for (let i = 0; i < imageUrls.length; i++) children.push(await taggedContainer(account.token, { image_url: imageUrls[i], is_carousel_item: true }, tags[i] ?? [], untagged))
      for (const id of children) await waitUntilReady(account.token, id)
      creationId = String((await graph(account.token, 'me/media', { media_type: 'CAROUSEL', children: children.join(','), caption })).id)
    }
    await waitUntilReady(account.token, creationId, !!reel)
  } catch (err) {
    throw new PublishError(err instanceof Error ? err.message : 'Instagram refused the post', false)
  }

  let mediaId: string
  try {
    mediaId = String((await graph(account.token, 'me/media_publish', { creation_id: creationId })).id)
  } catch (err) {
    throw new PublishError(err instanceof Error ? err.message : 'Instagram refused the post', true)
  }
  let permalink: string | null = null
  try { permalink = (await graph(account.token, `${mediaId}?fields=permalink`)).permalink ?? null } catch { /* the link is a nicety */ }
  return { mediaId, permalink, untagged }
}

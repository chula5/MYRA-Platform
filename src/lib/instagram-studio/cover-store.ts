// INSTAGRAM STUDIO — covers on posts, and posts made from a theme's project.
//
//   a cover photograph   an outfit photo taken again in a cover room (cover-shot.ts), kept in
//                        instagram_cover_photo against its post and its project
//   a cover              the first slide: one of the five layouts drawn over a photograph
//                        (cover-draw.ts). Choosing another replaces it; the choices live on
//                        the slide so it can always be drawn again
//   a theme post         a carousel of a project's photographs as they are, each fitted to
//                        the feed's 4:5, with a caption about the theme. It gets its cover
//                        the same way as any other post
//
// Kept apart from store.ts so the studio's other work can change that file freely.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { isCloudinaryUrl, persistImageToCloudinary, uploadImageBytesToCloudinary } from '@/lib/cloudinary-persist'
import Anthropic from '@anthropic-ai/sdk'
import { listProjectPhotos, type PhotoPiece } from '@/lib/review-photos'
import { composeCover, loadSharp } from './cover-draw'
import { cleanShot, type CoverShot } from './cover-brief'
import { shootCoverPhoto } from './cover-shot'
import { COVER_SLIDE_NAME, coverSet, type PostCover, isCoverPicture, isDrawnSlide } from './covers'
import { CAPTION_LIMIT, CAROUSEL_LIMIT, type PostImage, type StudioPost } from './types'

const SETUP_HINT = 'Run migration 0134_instagram_covers_themes.sql in Supabase first'
const missing = (msg: string) => /instagram_(theme|cover_photo)|schema cache|does not exist/i.test(msg)
const said = (err: unknown, otherwise: string) => (err instanceof Error && err.message ? err.message : otherwise)
const db = () => createAdminClient() as any
const now = () => new Date().toISOString()
type Result = { error?: string }

const POST_COLS = 'post_id, look_id, project_id, project_title, photo_url, pieces, images, caption, status, error, ig_permalink, posted_at, created_at'
const hasPicture = (images: PostImage[]) => images.some((s) => !!s.url)

async function getPost(postId: string): Promise<StudioPost | null> {
  const { data } = await db().from('instagram_post').select(POST_COLS).eq('post_id', postId).maybeSingle()
  return (data as StudioPost) ?? null
}
/** Take the post for a change to its slides; null when it is busy, posted or gone. */
async function claim(postId: string): Promise<StudioPost | null> {
  const { data } = await db().from('instagram_post').update({ status: 'generating', error: null, updated_at: now() })
    .eq('post_id', postId).in('status', ['ready', 'failed']).select(POST_COLS).maybeSingle()
  return (data as StudioPost) ?? null
}
const release = (postId: string, patch: Record<string, unknown>) => db().from('instagram_post').update({ ...patch, updated_at: now() }).eq('post_id', postId)

// ─── cover photographs ───────────────────────────────────────────────────────

export interface CoverPhoto { photo_id: string; url: string; set_id: string | null; created_at: string }

/** The cover photographs taken for this post or for anything else from its project, newest first. */
export async function listCoverPhotos(postId: string): Promise<CoverPhoto[]> {
  const post = await getPost(postId)
  if (!post) return []
  let q = db().from('instagram_cover_photo').select('photo_id, url, set_id, created_at').order('created_at', { ascending: false }).limit(40)
  q = post.project_id ? q.or(`post_id.eq.${postId},project_id.eq.${post.project_id}`) : q.eq('post_id', postId)
  const { data } = await q
  return (data ?? []) as CoverPhoto[]
}

/**
 * Take a cover photograph: the outfit in `sourceUrl` (one of MYRA's own pictures) shot again by
 * Seedream in a cover place and one of the feed style's lights. A minute or two. The post is not touched: the picture joins its cover photos.
 */
export async function takeCoverPhoto(postId: string, sourceUrl: string, setId: string): Promise<Result & { photo?: CoverPhoto }> {
  const post = await getPost(postId)
  if (!post) return { error: 'That post is no longer there' }
  const set = coverSet(setId)
  if (!set) return { error: 'Choose where the cover is photographed' }
  if (!isCloudinaryUrl(sourceUrl)) return { error: 'Choose one of the post\u2019s own photos to take the cover from' }
  return photograph(post, { kind: 'outfit', photo: sourceUrl, set: set.id, light: set.light, scene: '' })
}

/** The photograph a message asked for (cover-ask.ts), taken and kept with the post's cover photographs. */
export async function takeAskedPhoto(postId: string, raw: unknown): Promise<Result & { photo?: CoverPhoto }> {
  const post = await getPost(postId)
  if (!post) return { error: 'That post is no longer there' }
  const shot = cleanShot(raw)
  if (!shot) return { error: 'There is nothing there to photograph. Say what the cover should be' }
  if (shot.kind === 'outfit') {
    const ours = isCloudinaryUrl(shot.photo) ? shot.photo : await persistImageToCloudinary(shot.photo, { folder: 'instagram-covers', publicId: `ref-${postId.slice(0, 8)}-${Date.now()}` })
    return ours ? photograph(post, { ...shot, photo: ours }) : { error: 'That outfit\u2019s picture could not be read. Choose another' }
  }
  // Kept with MYRA's pictures first: Seedream needs a JPEG, and any face in a shop's picture blurred.
  const pieces = await Promise.all(shot.pieces.map(async (p, i) => ({ ...p, image_url: isCloudinaryUrl(p.image_url) ? p.image_url : await persistImageToCloudinary(p.image_url, { folder: 'instagram-covers', publicId: `ref-${postId.slice(0, 8)}-${i}-${Date.now()}` }) })))
  const got = pieces.filter((p): p is { image_url: string; name: string } => !!p.image_url)
  if (got.length < pieces.length) return { error: `The shop\u2019s picture of ${pieces.find((p) => !p.image_url)?.name || 'one piece'} could not be read. Leave it out and try again` }
  return photograph(post, { ...shot, pieces: got })
}

async function photograph(post: StudioPost, shot: CoverShot): Promise<Result & { photo?: CoverPhoto }> {
  const setId = shot.kind === 'outfit' && !shot.scene ? shot.set : null
  const source = shot.kind === 'outfit' ? shot.photo : shot.pieces[0].image_url
  try {
    // The pieces are named only when the photo is the post's own outfit; a theme post's other looks go by the picture alone.
    const pieces = shot.kind === 'outfit' && source === post.photo_url && post.look_id ? post.pieces.map((p) => [p.brand, p.name].filter(Boolean).join(' ')) : []
    const { jpeg } = await shootCoverPhoto(shot, pieces)
    const url = await uploadImageBytesToCloudinary(jpeg, 'image/jpeg', { folder: 'instagram-covers', publicId: `cover-${setId ?? shot.kind}-${Date.now()}` })
    if (!url) return { error: 'The photograph was taken but could not be saved' }
    const { data, error } = await db().from('instagram_cover_photo')
      .insert({ post_id: post.post_id, project_id: post.project_id, url, set_id: setId, source_url: source }).select('photo_id, url, set_id, created_at').single()
    if (error) return missing(error.message) ? { photo: { photo_id: url, url, set_id: setId, created_at: now() } } : { error: error.message }
    return { photo: data as CoverPhoto }
  } catch (err) {
    console.error('[instagram-studio] cover photo', err)
    return { error: said(err, 'The cover photograph could not be taken') }
  }
}

// ─── the cover ───────────────────────────────────────────────────────────────

const coverImage = (cover: PostCover, url: string): PostImage => ({ url, template_id: null, template_name: COVER_SLIDE_NAME, text: cover.title, cover })

/** This cover becomes the post's first slide, in place of any cover it had. */
export async function setCover(postId: string, cover: PostCover): Promise<Result> {
  if (!cover.title) return { error: 'A cover needs its title' }
  if (isDrawnSlide(cover.photo)) return { error: 'That picture already has words on it. Choose a photograph for the cover' }
  if (!isCoverPicture(cover.photo)) return { error: 'Choose a picture for the cover first' }
  // A video is one film: Instagram takes its cover from the film itself.
  if ((await getPost(postId))?.images.some((s) => !!s.video_url)) return { error: 'That post is a video, so it has no cover slide' }
  const post = await claim(postId)
  if (!post) return { error: 'That post is busy or already posted' }
  const rest = post.images[0]?.cover ? post.images.slice(1) : post.images
  const back = (error: string): Result => { void release(postId, { status: hasPicture(post.images) ? 'ready' : 'failed', error }); return { error } }
  if (rest.length >= CAROUSEL_LIMIT) return back(`Instagram takes ${CAROUSEL_LIMIT} pictures at most. Remove one to make room for the cover`)
  try {
    const url = await uploadImageBytesToCloudinary(await composeCover(cover), 'image/jpeg', { folder: 'instagram-posts', publicId: `${postId}-cover-${Date.now()}` })
    if (!url) return back('The cover was drawn but could not be saved')
    await release(postId, { images: [coverImage(cover, url), ...rest], status: 'ready', error: null })
    return {}
  } catch (err) {
    console.error('[instagram-studio] cover', err)
    return back(said(err, 'The cover could not be drawn'))
  }
}

// ─── a post from a theme's project ───────────────────────────────────────────

const W = 1080, H = 1350

/** A project photo as a 4:5 slide: never cropped into her; a narrower photo has its plain wall carried on to the sides. */
async function fitSlide(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error('A project photo could not be read')
  const sharp = await loadSharp()
  const src = sharp(Buffer.from(await res.arrayBuffer())).rotate()
  const meta = await src.metadata()
  if (!meta.width || !meta.height) throw new Error('A project photo could not be read')
  if (meta.width / meta.height >= W / H) return src.resize(W, H, { fit: 'cover', position: 'centre' }).jpeg({ quality: 92 }).toBuffer()
  const width = Math.round((H * meta.width) / meta.height)
  const side = W - width
  const tall = await src.resize(width, H, { fit: 'fill' }).toBuffer()
  return sharp(tall).extend({ left: Math.floor(side / 2), right: Math.ceil(side / 2), extendWith: 'mirror' }).jpeg({ quality: 92 }).toBuffer()
}

const THEME_VOICE = `You write Instagram captions for MYRA (always in capitals: MYRA), a private styling service that shows complete outfits, every piece already sourced. You write as Chloe, its founder.

Voice: a sharp fashion editor. Declarative, confident, slightly oblique; trusts the reader. Specific details over adjectives. Shorter than feels natural. British spelling.
Never: explain too much; say elevated, timeless, effortless, sustainable, curated, chic, must-have or AI-powered; open with "I"; ask a question to drive comments; use exclamation marks, emoji or hashtags.

This post is a carousel on one theme: a cover, then several outfits. Write two or three short lines on the theme, a blank line, then one line per look: "Look 1:" and the brands in it in capitals, separated by commas, in the order given.
Name only brands from the lists you are given, spelt as given. Never invent a price, a fabric or a detail. Reply with the caption only.`

export async function themeCaption(title: string, brief: string | null, looks: PhotoPiece[][]): Promise<string> {
  const brands = (pieces: PhotoPiece[]) => Array.from(new Set(pieces.map((p) => p.brand?.toUpperCase()).filter(Boolean))).join(', ')
  const fallback = [title, '', ...looks.map((p, i) => `Look ${i + 1}: ${brands(p)}`)].join('\n')
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return fallback
  try {
    const user = [`The theme (on the cover): ${title}`, brief ? `What the outfits were made for: ${brief}` : '', ...looks.map((p, i) => `Look ${i + 1}: ${p.map((x) => [x.brand?.toUpperCase(), x.name].filter(Boolean).join(' ')).join('; ')}`)].filter(Boolean).join('\n')
    const response = await new Anthropic({ apiKey }).messages.create({ model: 'claude-sonnet-5-5', max_tokens: 4000, system: THEME_VOICE, messages: [{ role: 'user', content: user }] })
    const text = response.content.filter((b) => b.type === 'text').map((b: any) => b.text).join('\n').trim().replace(/^["“]|["”]$/g, '')
    return text ? text.slice(0, CAPTION_LIMIT) : fallback
  } catch (err) {
    console.error('[instagram-studio] theme caption', err)
    return fallback
  }
}

/**
 * A draft post from a project's photographs: up to `most` looks (one photo each, the ones
 * MYRA's check refused left out), in the order they were picked, with a caption on the theme.
 * The cover is added afterwards, from the five options.
 */
export async function createThemePost(input: { projectId: string; title: string; brief?: string | null; most?: number }): Promise<Result & { postId?: string }> {
  const { groups, error: photosError } = await listProjectPhotos()
  const group = groups.find((g) => g.projectId === input.projectId)
  if (!group) return { error: photosError ?? 'That project has no photographs yet. Pick looks in Outfit Review and their photos land here' }
  // One photo a look: the newest take of each, oldest pick first so the post reads in order.
  const seen = new Set<string>()
  const photos = group.photos.filter((p) => !p.refused && !seen.has(p.lookId) && seen.add(p.lookId)).reverse().slice(0, Math.min(CAROUSEL_LIMIT - 1, input.most ?? 8))
  if (!photos.length) return { error: 'That project has no photographs that passed MYRA\u2019s check yet' }
  let images: PostImage[]
  try {
    images = await Promise.all(photos.map(async (p, i) => {
      const url = await uploadImageBytesToCloudinary(await fitSlide(p.url), 'image/jpeg', { folder: 'instagram-posts', publicId: `theme-${input.projectId.slice(0, 8)}-${i + 1}-${Date.now()}` })
      if (!url) throw new Error('A slide could not be saved')
      return { url, template_id: null, template_name: `Look ${i + 1}`, text: null, photo: p.url }
    }))
  } catch (err) {
    return { error: said(err, 'The slides could not be made') }
  }
  const title = input.title.trim() || group.title
  const pieces = photos.flatMap((p) => p.pieces).filter((p, i, all) => all.findIndex((x) => x.item_id === p.item_id) === i).slice(0, 30)
  const caption = await themeCaption(title, input.brief ?? null, photos.map((p) => p.pieces))
  const { data, error } = await db().from('instagram_post').insert({
    project_id: input.projectId, project_title: title, photo_url: photos[0].url, pieces, images, caption, status: 'ready',
  }).select('post_id').single()
  if (error || !data) return { error: missing(error?.message ?? '') ? SETUP_HINT : error?.message ?? 'The post could not be started' }
  return { postId: data.post_id }
}

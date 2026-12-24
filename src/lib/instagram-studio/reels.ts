// INSTAGRAM STUDIO — videos.
//
// A video is a THEME filmed in a VIDEO TEMPLATE. A theme is an Outfit Review project
// (lib/review-projects): the pieces MYRA found for a brief ("fur jackets", "New Year's Eve
// party outfits") and the looks it composed around each. So everything made in Outfit Review
// is a video waiting to be made, and a theme started here is an Outfit Review project like
// any other: the same looks, the same PICK (a draft outfit in MYRA and a photo on a model).
//
// The film itself is drawn and recorded in her browser (admin/instagram/reels); the file goes
// straight to Cloudinary on a signature from here, and comes back to be kept as a draft post
// beside the picture posts. Nothing reaches Instagram until she presses POST.

import 'server-only'
import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase-server'
import { cloudinaryConfigured, getCloudinaryConfig } from '@/lib/cloudinary-config'
import { isCloudinaryUrl, persistImageToCloudinary } from '@/lib/cloudinary-persist'
import { createReviewProject, getReviewProject, pickReviewLook, type ProjectAnchor, type ReviewProjectLook } from '@/lib/review-projects'
import { slotForItemType } from '@/lib/composer'
import type { PhotoPiece } from '@/lib/review-photos'
import { writeCaption } from './caption'
import { reelAbout } from './reel-words'
import { recentAccountCaptions } from './publish'
import { REEL_MAX_FRAMES, VIDEO_TEMPLATES, type PostImage, type ReelAnchor, type ReelLook, type ReelTheme } from './types'

type Result = { error?: string }

const db = () => createAdminClient() as any
const plain = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

/** How many pieces a theme started here looks for: enough to choose a film's worth from. */
const THEME_ANCHORS = 8
/** The looks kept per piece for her to turn through. */
const LOOKS_PER_PIECE = 4
const REEL_FOLDER = 'instagram-reels'
/** What Cloudinary makes of the upload at once, so Instagram is handed a plain MP4. */
const REEL_EAGER = 'f_mp4,vc_h264,q_auto:best'

function piece(p: any, slot: string): PhotoPiece | null {
  if (!p?.image_url || !p?.item_id) return null
  return { item_id: String(p.item_id), image_url: String(p.image_url), name: plain(String(p.product_name ?? '')), brand: p.brand_name ?? null, price: String(p.price ?? ''), slot }
}

// ─── themes ──────────────────────────────────────────────────────────────────

/** Every Outfit Review project, newest first, with what a film could show of it. */
export async function listReelThemes(limit = 60): Promise<{ themes: ReelTheme[]; error?: string }> {
  const { data: projects, error } = await db().from('review_project')
    .select('project_id, title, kind, status, error, target_anchors, anchors_total, looks_count, created_at')
    .order('created_at', { ascending: false }).limit(limit)
  if (error) return { themes: [], error: error.message }
  const rows = (projects ?? []) as any[]
  if (!rows.length) return { themes: [] }
  // Sixty projects hold thousands of looks, and a read returns a thousand rows at most.
  const looks: any[] = []
  for (let from = 0; from < 20_000; from += 1000) {
    const { data: page } = await db().from('review_project_look')
      .select('project_id, anchor_index, decision, shoot_status, shoot_url')
      .in('project_id', rows.map((p) => p.project_id)).neq('decision', 'skipped')
      .order('look_id').range(from, from + 999)
    looks.push(...((page ?? []) as any[]))
    if (!page || page.length < 1000) break
  }
  const tally = new Map<string, { anchors: Set<number>; looks: number; shot: number; shooting: number }>()
  for (const l of looks) {
    let t = tally.get(l.project_id)
    if (!t) { t = { anchors: new Set(), looks: 0, shot: 0, shooting: 0 }; tally.set(l.project_id, t) }
    t.anchors.add(Number(l.anchor_index))
    t.looks++
    if (l.shoot_url) t.shot++
    if (l.shoot_status === 'queued' || l.shoot_status === 'running') t.shooting++
  }
  return {
    themes: rows.map((p) => {
      const t = tally.get(p.project_id)
      return {
        project_id: p.project_id, title: plain(String(p.title ?? 'Untitled')), kind: String(p.kind ?? 'looks'), status: String(p.status ?? 'done'),
        error: p.error ? String(p.error) : null,
        anchors: t?.anchors.size ?? 0, anchors_planned: Number(p.anchors_total || p.target_anchors || 0),
        looks: t?.looks ?? 0, shot: t?.shot ?? 0, shooting: t?.shooting ?? 0, created_at: p.created_at,
      }
    }),
  }
}

function toReelLook(l: ReviewProjectLook, anchor: PhotoPiece): ReelLook {
  const pieces = [anchor, ...l.items.map((it) => piece(it, String(it.slot ?? '')))].filter((p): p is PhotoPiece => !!p)
  return {
    look_id: l.look_id, decision: l.decision === 'picked' ? 'picked' : 'pending',
    shoot_url: l.shoot_url || null,
    shooting: l.shoot_status === 'queued' || l.shoot_status === 'running',
    shoot_error: l.shoot_status === 'failed' ? (l.shoot_error ? String(l.shoot_error) : 'The photo was refused') : null,
    pieces,
  }
}

/** A theme's pieces, each with its looks: photographed ones first, then picked, then MYRA's best. */
export async function getReelFrames(projectId: string): Promise<{ title?: string; anchors: ReelAnchor[]; error?: string }> {
  // Only what a film shows: a project's looks carry their whole scoring, which is not needed here.
  const [{ data: project, error }, { data: rows, error: looksError }] = await Promise.all([
    db().from('review_project').select('title').eq('project_id', projectId).maybeSingle(),
    db().from('review_project_look').select('look_id, anchor_index, anchor, items, score, decision, shoot_status, shoot_url, shoot_error')
      .eq('project_id', projectId).neq('decision', 'skipped').order('anchor_index').order('created_at').limit(1000),
  ])
  if (error || looksError || !project) return { anchors: [], error: (error ?? looksError)?.message ?? 'That theme is no longer there' }
  const looks = ((rows ?? []) as any[]).map((r) => ({ ...r, items: Array.isArray(r.items) ? r.items : [], score: r.score == null ? null : Number(r.score) })) as ReviewProjectLook[]
  const byAnchor = new Map<number, ReviewProjectLook[]>()
  for (const l of looks) {
    if (l.decision === 'skipped' || !l.anchor?.image_url) continue
    const list = byAnchor.get(l.anchor_index) ?? []
    list.push(l)
    byAnchor.set(l.anchor_index, list)
  }
  const rank = (l: ReviewProjectLook) => (l.shoot_url ? 0 : l.decision === 'picked' ? 1 : 2)
  const seen = new Set<string>()
  const anchors: ReelAnchor[] = []
  for (const [index, list] of Array.from(byAnchor.entries()).sort((a, b) => a[0] - b[0])) {
    const first = list[0].anchor as ProjectAnchor
    // The same piece can be planned twice (two asks reach it); it is one line of a film.
    if (seen.has(first.item_id)) continue
    seen.add(first.item_id)
    const anchorPiece = piece(first, 'anchor')
    if (!anchorPiece) continue
    const sorted = list.slice().sort((a, b) => rank(a) - rank(b) || (b.score ?? 0) - (a.score ?? 0)).slice(0, LOOKS_PER_PIECE)
    anchors.push({ index, slot: slotForItemType(first.item_type as any) ?? '', piece: anchorPiece, looks: sorted.map((l) => toReelLook(l, anchorPiece)) })
  }
  return { title: plain(String(project.title ?? 'Untitled')), anchors }
}

/** A theme from an idea or her own words: an Outfit Review project, composing at once. */
export async function startTheme(brief: string, title?: string | null): Promise<{ project_id?: string; error?: string }> {
  const text = brief.replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!text) return { error: 'Say what the theme is, e.g. fur jackets' }
  const res = await createReviewProject({ brief: text, kind: 'looks', targetAnchors: THEME_ANCHORS, title: title?.trim() || null, autoPick: true })
  return res.error || !res.project ? { error: res.error ?? 'The theme could not be started' } : { project_id: res.project.project_id }
}

/** Her yes to a look, the same as PICK in Outfit Review: it becomes a draft outfit in MYRA
 *  and is queued for a photo on a model. */
export async function pickForReel(lookId: string): Promise<Result> {
  const res = await pickReviewLook(lookId)
  return res.error ? { error: res.error } : {}
}

// ─── the video file ──────────────────────────────────────────────────────────

// ─── cut-outs ────────────────────────────────────────────────────────────────

const PIECE_FOLDER = `${REEL_FOLDER}/pieces`
/** One fixed recipe, so Cloudinary cuts each picture once and serves the same file ever after. */
const PIECE_CUT = 'e_background_removal/f_png,w_700,c_limit'
/** Each cut-out costs 76 of the month's 25,000 transformations on the Free plan (2026-12-20),
 *  and the whole app's pictures are served from the same allowance: past this, no new ones. */
const ALLOWANCE_STOP = 90
let allowance: { at: number; percent: number } | null = null

async function allowanceUsed(): Promise<number> {
  if (allowance && Date.now() - allowance.at < 10 * 60_000) return allowance.percent
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig()
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/usage`, { headers: { authorization: 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64') }, cache: 'no-store' })
    const json = await res.json()
    const percent = Number(json?.credits?.used_percent)
    // Unreadable = unknown, and unknown is not a reason to spend: say full.
    allowance = { at: Date.now(), percent: Number.isFinite(percent) ? percent : 100 }
  } catch { allowance = { at: Date.now(), percent: 100 } }
  return allowance.percent
}

/**
 * A piece that her browser could not lift off its own background (photographed on someone, in
 * a street, or the same colour as the wall behind it): Cloudinary cuts it out. The picture is
 * copied into MYRA's Cloudinary once, under the piece's own id, and the answer is the address
 * of its cut-out, which Cloudinary makes the first time it is asked for (423 until it is ready).
 */
/** The address of a model photo's cut-out, given only while the allowance has room. The photo
 *  is one of MYRA's own shoots, already on Cloudinary; the cut is made (and charged, once) the
 *  first time the address is opened. The recipe is the one used since the first video: change
 *  it and every photo is cut and charged again. */
export async function cutShoot(url: string): Promise<{ url?: string; error?: string }> {
  if (!cloudinaryConfigured()) return { error: 'Cloudinary is not set up on this server' }
  const head = `https://res.cloudinary.com/${getCloudinaryConfig().cloudName}/image/upload/`
  if (!url.startsWith(head) || /[\s?#]/.test(url)) return { error: 'That is not one of MYRA\'s photos' }
  if ((await allowanceUsed()) >= ALLOWANCE_STOP) return { error: 'allowance' }
  return { url: `${head}e_background_removal/f_png,w_900,c_limit/${url.slice(head.length)}` }
}

export async function cutPiece(itemId: string): Promise<{ url?: string; error?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) return { error: 'No such piece' }
  if (!cloudinaryConfigured()) return { error: 'Cloudinary is not set up on this server' }
  const { data: item } = await db().from('item').select('image_url').eq('item_id', itemId).maybeSingle()
  const source = String(item?.image_url ?? '')
  if (!/^https?:\/\//i.test(source)) return { error: 'That piece has no picture' }
  if ((await allowanceUsed()) >= ALLOWANCE_STOP) return { error: 'allowance' }

  if (isCloudinaryUrl(source) && source.includes('/image/upload/')) {
    const i = source.indexOf('/upload/')
    return { url: `${source.slice(0, i + 8)}${PIECE_CUT}/${source.slice(i + 8)}` }
  }
  const { cloudName } = getCloudinaryConfig()
  const publicId = `p-${itemId.toLowerCase()}`
  const base = `https://res.cloudinary.com/${cloudName}/image/upload`
  // Already copied on an earlier visit? Then there is nothing to upload.
  const there = await fetch(`${base}/${PIECE_FOLDER}/${publicId}`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false)
  if (!there && !(await persistImageToCloudinary(source, { folder: PIECE_FOLDER, publicId }))) return { error: 'That picture could not be copied' }
  return { url: `${base}/${PIECE_CUT}/${PIECE_FOLDER}/${publicId}` }
}

/** What her browser needs to hand the file straight to Cloudinary (it is too big to pass
 *  through this server). The signature covers exactly these fields and nothing else. */
export function signReelUpload(): { url: string; fields: Record<string, string> } | { error: string } {
  if (!cloudinaryConfigured()) return { error: 'Cloudinary is not set up on this server' }
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig()
  const signed: Record<string, string> = {
    eager: REEL_EAGER,
    folder: REEL_FOLDER,
    public_id: `reel-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    timestamp: String(Math.floor(Date.now() / 1000)),
  }
  const toSign = Object.keys(signed).sort().map((k) => `${k}=${signed[k]}`).join('&')
  const signature = crypto.createHash('sha1').update(toSign + apiSecret).digest('hex')
  return { url: `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`, fields: { ...signed, api_key: apiKey, signature } }
}

/** The film as Instagram can read it, and a still from it for the cover. Null when the
 *  address is not one of this studio's own uploads. */
export function reelAddresses(uploaded: string): { video: string; cover: string } | null {
  if (!cloudinaryConfigured()) return null
  const { cloudName } = getCloudinaryConfig()
  const m = uploaded.match(new RegExp(`^https://res\\.cloudinary\\.com/${cloudName}/video/upload/(?:v\\d+/)?(${REEL_FOLDER}/reel-[a-z0-9-]+)\\.[a-z0-9]+$`))
  if (!m) return null
  const base = `https://res.cloudinary.com/${cloudName}/video/upload`
  return { video: `${base}/${REEL_EAGER}/${m[1]}.mp4`, cover: `${base}/so_0.4,f_jpg,q_auto:good/${m[1]}.jpg` }
}

/** The video, uploaded, becomes a draft post with a first caption. */
export async function createReelPost(input: { projectId: string; lookIds: string[]; uploadedUrl: string; templateId: string; words: string | null }): Promise<Result> {
  const template = VIDEO_TEMPLATES.find((t) => t.id === input.templateId) ?? VIDEO_TEMPLATES[0]
  const addresses = reelAddresses(input.uploadedUrl)
  if (!addresses) return { error: 'That video is not one made here' }
  const lookIds = Array.from(new Set(input.lookIds)).slice(0, REEL_MAX_FRAMES)
  if (lookIds.length < template.min) return { error: `${template.name} needs at least ${template.min} looks` }

  const { project, looks, error } = await getReviewProject(input.projectId)
  if (error || !project) return { error: error ?? 'That theme is no longer there' }
  // The pieces are read from the looks themselves, in the order they appear in the film.
  const pieces: PhotoPiece[] = []
  const heroes: PhotoPiece[] = []
  for (const id of lookIds) {
    const look = looks.find((l) => l.look_id === id)
    const anchor = look ? piece(look.anchor, 'anchor') : null
    if (!look || !anchor) return { error: 'One of the looks is no longer in that theme. Open the theme again' }
    // A piece photographed in two looks is in the film twice, and in the caption once.
    if (!heroes.some((h) => h.item_id === anchor.item_id)) heroes.push(anchor)
    for (const p of toReelLook(look, anchor).pieces) if (!pieces.some((x) => x.item_id === p.item_id)) pieces.push(p)
  }

  const words = input.words?.trim().slice(0, 60) || null
  const title = plain(project.title)
  const slide: PostImage = { url: addresses.cover, video_url: addresses.video, template_id: null, template_name: template.name, text: words }
  const { data, error: insertError } = await db().from('instagram_post').insert({
    look_id: lookIds[0], project_id: project.project_id, project_title: title, photo_url: addresses.cover,
    pieces, images: [slide], status: 'ready',
  }).select('post_id').single()
  if (insertError || !data) return { error: insertError?.message ?? 'The video could not be kept' }

  try {
    const caption = await writeCaption({
      pieces: heroes, projectTitle: title, templateName: null, templateNotes: null, wordsOnPicture: words,
      examples: await reelCaptionExamples(),
      about: reelAbout(title, lookIds.length, template.name),
    })
    await db().from('instagram_post').update({ caption }).eq('post_id', data.post_id).eq('caption', '')
  } catch (err) {
    console.error('[instagram-studio] reel caption', err)
  }
  return {}
}

export async function reelCaptionExamples(): Promise<string[]> {
  const [{ data }, account] = await Promise.all([
    db().from('instagram_post').select('caption').eq('status', 'posted').order('posted_at', { ascending: false }).limit(6),
    recentAccountCaptions(10),
  ])
  const own = ((data ?? []) as { caption: string }[]).map((r) => r.caption.trim()).filter(Boolean)
  return Array.from(new Set([...own, ...account]))
}

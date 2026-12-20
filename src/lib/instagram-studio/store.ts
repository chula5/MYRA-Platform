// INSTAGRAM STUDIO — templates, posts and what happens to them.
//
// A post is one outfit photo from an Outfit Review project, recreated in one or more of
// Chloe's templates (each picture is a "slide"; several make a carousel), with a caption.
// A slide with no address yet is one still in the making, or one that failed and can be
// tried again. While any slide is being made the post is 'generating' and nothing else may
// change its slides, so two presses can never cross. Nothing here posts by itself: only
// publishPost, behind her POST button, reaches Instagram.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { uploadImageBytesToCloudinary } from '@/lib/cloudinary-persist'
import { getLookPhoto } from '@/lib/review-photos'
import { recreateTemplate } from './image'
import { writeCaption } from './caption'
import { PublishError, getConnection, publishToInstagram, recentAccountCaptions } from './publish'
import { lookHeading, readLookNumber } from './look-card-layout'
import { CAPTION_LIMIT, CAROUSEL_LIMIT, type PostImage, type StudioPost, type StudioState, type StudioTemplate } from './types'

export const SETUP_HINT = 'Run migrations 0130_instagram_studio.sql and 0131_instagram_look_card.sql in Supabase first'
const missing = (msg: string) => /instagram_(template|post|account)|schema cache|does not exist/i.test(msg)
const said = (err: unknown, otherwise: string) => (err instanceof Error && err.message ? err.message : otherwise)

const db = () => createAdminClient() as any
const now = () => new Date().toISOString()

const TEMPLATE_COLS = 'template_id, name, image_url, notes, use_pieces, finish, last_number'
const POST_COLS = 'post_id, look_id, project_id, project_title, photo_url, pieces, images, caption, status, error, ig_permalink, posted_at, created_at, updated_at'
/** A picture takes a minute or two; a post still "generating" long after lost its request. */
const GENERATING_STALE_MS = 8 * 60_000
const POSTING_STALE_MS = 3 * 60_000

type Result = { error?: string }

const hasPicture = (images: PostImage[]) => images.some((s) => !!s.url)

async function updatePost(postId: string, patch: Record<string, unknown>): Promise<void> {
  await db().from('instagram_post').update({ ...patch, updated_at: now() }).eq('post_id', postId)
}

async function getPost(postId: string): Promise<StudioPost | null> {
  const { data } = await db().from('instagram_post').select(POST_COLS).eq('post_id', postId).maybeSingle()
  return (data as StudioPost) ?? null
}

async function getTemplate(templateId: string): Promise<StudioTemplate | null> {
  const { data } = await db().from('instagram_template').select(TEMPLATE_COLS).eq('template_id', templateId).maybeSingle()
  return (data as StudioTemplate) ?? null
}

/** Take the post for a change to its slides; null when it is busy, posted or gone. */
async function claim(postId: string, to: 'generating' | 'posting', from: string[]): Promise<StudioPost | null> {
  const { data } = await db().from('instagram_post').update({ status: to, error: null, updated_at: now() })
    .eq('post_id', postId).in('status', from).select(POST_COLS).maybeSingle()
  return (data as StudioPost) ?? null
}

export async function loadState(): Promise<StudioState> {
  const connection = await getConnection().catch(() => ({ configured: false, connected: false, username: null, expected: 'myraassistant', expiresAt: null, blocked: SETUP_HINT }))
  const [templates, posts] = await Promise.all([
    db().from('instagram_template').select(TEMPLATE_COLS).order('created_at', { ascending: true }),
    db().from('instagram_post').select(POST_COLS).order('created_at', { ascending: false }).limit(120),
  ])
  const error = templates.error ?? posts.error
  if (error) return { templates: [], posts: [], connection, setup: missing(error.message) ? SETUP_HINT : error.message }

  const rows = (posts.data ?? []) as (StudioPost & { updated_at: string })[]
  for (const p of rows) {
    const idle = Date.now() - new Date(p.updated_at).getTime()
    if (p.status === 'generating' && idle > GENERATING_STALE_MS) {
      p.status = hasPicture(p.images) ? 'ready' : 'failed'
      p.error = 'The picture took too long. Try it again'
      await updatePost(p.post_id, { status: p.status, error: p.error })
    } else if (p.status === 'posting' && idle > POSTING_STALE_MS) {
      p.status = 'ready'
      p.error = 'Posting did not finish. Look at Instagram before posting again'
      await updatePost(p.post_id, { status: p.status, error: p.error })
    }
  }
  return { templates: (templates.data ?? []) as StudioTemplate[], posts: rows, connection }
}

// ─── templates ───────────────────────────────────────────────────────────────

export async function addTemplate(input: { data: Buffer; contentType: string; name: string; notes: string | null; usePieces: boolean }): Promise<Result> {
  const name = input.name.trim().slice(0, 80) || 'Untitled'
  const url = await uploadImageBytesToCloudinary(input.data, input.contentType, { folder: 'instagram-templates', publicId: `${name}-${Date.now()}` })
  if (!url) return { error: 'The template picture could not be saved' }
  const { error } = await db().from('instagram_template').insert({ name, image_url: url, notes: input.notes?.trim() || null, use_pieces: input.usePieces })
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : {}
}

export async function updateTemplate(templateId: string, patch: { name?: string; notes?: string | null; usePieces?: boolean; finish?: StudioTemplate['finish'] }): Promise<Result> {
  const row: Record<string, unknown> = {}
  if (typeof patch.name === 'string' && patch.name.trim()) row.name = patch.name.trim().slice(0, 80)
  if (patch.notes !== undefined) row.notes = patch.notes?.trim() || null
  if (typeof patch.usePieces === 'boolean') row.use_pieces = patch.usePieces
  if (patch.finish !== undefined) row.finish = patch.finish
  if (!Object.keys(row).length) return {}
  const { error } = await db().from('instagram_template').update(row).eq('template_id', templateId)
  return error ? { error: error.message } : {}
}

/** The template goes; pictures already made from it stay on their posts. */
export async function deleteTemplate(templateId: string): Promise<Result> {
  const { error } = await db().from('instagram_template').delete().eq('template_id', templateId)
  return error ? { error: error.message } : {}
}

// ─── pictures ────────────────────────────────────────────────────────────────

/**
 * The words for a new picture. On a look card with none typed they are the next look number,
 * which the template remembers; typing a number ("20", "look 20") sets it, and the count
 * carries on from there. Anything else she types is her own heading and leaves the count alone.
 */
async function wordsFor(template: StudioTemplate, typed: string | null): Promise<string | null> {
  const words = typed?.trim().slice(0, 120) || null
  if (template.finish !== 'look-card') return words
  const asked = readLookNumber(words)
  if (words && asked === null) return words
  const n = asked ?? (template.last_number ?? 0) + 1
  await db().from('instagram_template').update({ last_number: n }).eq('template_id', template.template_id)
  return lookHeading(n)
}

/** Make (or remake) one slide of a post the caller has already claimed as 'generating'. */
async function fillSlide(post: StudioPost, index: number): Promise<Result> {
  const slide = post.images[index]
  let error: string | null = null
  const images = post.images.slice()
  try {
    const template = slide?.template_id ? await getTemplate(slide.template_id) : null
    if (!slide || !template) throw new Error('That template has been deleted. Remove this picture and add it again with another')
    const jpeg = await recreateTemplate({ template, photoUrl: post.photo_url, pieces: post.pieces, text: slide.text })
    const url = await uploadImageBytesToCloudinary(jpeg, 'image/jpeg', { folder: 'instagram-posts', publicId: `${post.post_id}-${Date.now()}` })
    if (!url) throw new Error('The picture was made but could not be saved')
    images[index] = { ...slide, url }
  } catch (err) {
    error = said(err, 'The picture could not be made')
    console.error('[instagram-studio] picture', err)
  }
  await updatePost(post.post_id, { images, status: hasPicture(images) ? 'ready' : 'failed', error })
  return error ? { error } : {}
}

async function captionExamples(): Promise<string[]> {
  const [{ data }, account] = await Promise.all([
    db().from('instagram_post').select('caption').eq('status', 'posted').order('posted_at', { ascending: false }).limit(6),
    recentAccountCaptions(10),
  ])
  const own = ((data ?? []) as { caption: string }[]).map((r) => r.caption.trim()).filter(Boolean)
  return Array.from(new Set([...own, ...account]))
}

/** A new post: this outfit photo in this template, with a first caption. */
export async function createPost(input: { templateId: string; lookId: string; photoUrl: string; text: string | null }): Promise<Result> {
  const [template, look] = await Promise.all([getTemplate(input.templateId), getLookPhoto(input.lookId, input.photoUrl)])
  if (!template) return { error: 'That template is no longer there' }
  if (!look) return { error: 'That photo is no longer one of the project\'s photos' }
  const text = await wordsFor(template, input.text)
  const slide: PostImage = { url: '', template_id: template.template_id, template_name: template.name, text }
  const { data, error } = await db().from('instagram_post').insert({
    look_id: input.lookId, project_id: look.projectId, project_title: look.projectTitle, photo_url: input.photoUrl,
    pieces: look.pieces, images: [slide], status: 'generating',
  }).select(POST_COLS).single()
  if (error || !data) return { error: missing(error?.message ?? '') ? SETUP_HINT : error?.message ?? 'The post could not be started' }
  const post = data as StudioPost

  // The caption does not need the picture, so both are made at once; her own typing in the
  // meantime (there is none yet on a new post) would win, as it is only written if still empty.
  const [made] = await Promise.all([
    fillSlide(post, 0),
    (async () => {
      const caption = await writeCaption({
        pieces: look.pieces, projectTitle: look.projectTitle, templateName: template.name, templateNotes: template.notes, wordsOnPicture: text,
        examples: await captionExamples(),
      })
      await db().from('instagram_post').update({ caption }).eq('post_id', post.post_id).eq('caption', '')
    })().catch((err) => console.error('[instagram-studio] caption', err)),
  ])
  return made
}

/** Another picture on the same post, in another template: the post becomes a carousel. */
export async function addSlide(postId: string, templateId: string, text: string | null): Promise<Result> {
  const template = await getTemplate(templateId)
  if (!template) return { error: 'That template is no longer there' }
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  if (post.images.length >= CAROUSEL_LIMIT) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: `Instagram takes ${CAROUSEL_LIMIT} pictures at most` }
  }
  post.images = [...post.images, { url: '', template_id: template.template_id, template_name: template.name, text: await wordsFor(template, text) }]
  await updatePost(postId, { images: post.images })
  return fillSlide(post, post.images.length - 1)
}

/** Another take of one slide; the old picture stays until the new one lands. */
export async function retakeSlide(postId: string, index: number): Promise<Result> {
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  if (!post.images[index]) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: 'That picture is no longer there' }
  }
  return fillSlide(post, index)
}

export async function removeSlide(postId: string, index: number): Promise<Result> {
  const post = await getPost(postId)
  if (!post || !['ready', 'failed'].includes(post.status)) return { error: 'That post is busy or already posted' }
  const images = post.images.filter((_, i) => i !== index)
  await updatePost(postId, { images, status: hasPicture(images) ? 'ready' : 'failed' })
  return {}
}

/** Left or right in the carousel. */
export async function moveSlide(postId: string, index: number, by: -1 | 1): Promise<Result> {
  const post = await getPost(postId)
  if (!post || !['ready', 'failed'].includes(post.status)) return { error: 'That post is busy or already posted' }
  const to = index + by
  if (!post.images[index] || !post.images[to]) return {}
  const images = post.images.slice()
  ;[images[index], images[to]] = [images[to], images[index]]
  await updatePost(postId, { images })
  return {}
}

// ─── caption ─────────────────────────────────────────────────────────────────

export async function saveCaption(postId: string, caption: string): Promise<Result> {
  const { error } = await db().from('instagram_post').update({ caption: caption.slice(0, CAPTION_LIMIT), updated_at: now() }).eq('post_id', postId).neq('status', 'posted')
  return error ? { error: error.message } : {}
}

export async function rewriteCaption(postId: string, steer: string | null): Promise<Result> {
  const post = await getPost(postId)
  if (!post || post.status === 'posted') return { error: 'That post is already posted' }
  const first = post.images[0]
  const template = first?.template_id ? await getTemplate(first.template_id) : null
  const caption = await writeCaption({
    pieces: post.pieces, projectTitle: post.project_title, templateName: first?.template_name ?? null, templateNotes: template?.notes ?? null,
    wordsOnPicture: first?.text ?? null, examples: await captionExamples(), steer: steer?.trim() || null, previous: post.caption || null,
  })
  return saveCaption(postId, caption)
}

// ─── posting ─────────────────────────────────────────────────────────────────

export async function publishPost(postId: string): Promise<Result> {
  const before = await getPost(postId)
  if (!before) return { error: 'That post is no longer there' }
  if (before.images.some((s) => !s.url)) return { error: 'One picture is not made yet. Try it again or remove it first' }
  const post = await claim(postId, 'posting', ['ready'])
  if (!post) return { error: 'That post is busy or already posted' }
  try {
    const { mediaId, permalink } = await publishToInstagram(post.images.map((s) => s.url), post.caption)
    await updatePost(postId, { status: 'posted', ig_media_id: mediaId, ig_permalink: permalink, posted_at: now(), error: null })
    return {}
  } catch (err) {
    const message = said(err, 'Instagram refused the post')
    const error = err instanceof PublishError && err.maybePosted ? `${message}. It may have gone up all the same: look at Instagram before posting again` : message
    await updatePost(postId, { status: 'ready', error })
    return { error }
  }
}

/** Removes it from this page only; a post already on Instagram stays there. */
export async function deletePost(postId: string): Promise<Result> {
  const { error } = await db().from('instagram_post').delete().eq('post_id', postId).neq('status', 'posting')
  return error ? { error: error.message } : {}
}

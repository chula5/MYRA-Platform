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
import { composeAppSlide } from './app-slide'
import { composeCover } from './cover-draw'
import { composeLayout } from './layout-draw'
import { composePhone } from './phone-draw'
import { ART_SLIDE_NAME, PHONE_SLIDE_NAME, cleanPhone, phoneWants, phoneWords, type PhoneSlide } from './phone-slide'
import { WARDROBE_POST, isWardrobeLayout, cleanLayout, sharedPiece, waysTitle, wornWith, isBrandLayout, isPictureAddress, layoutDef, layoutFewest, layoutPicked, layoutTakes, layoutWants, layoutWords, pieceLine, type LayoutPiece, type PostLayout } from './layouts'
import { LOOKS as WRITING_LOOKS } from './writing-pictures'
import type { WritingSlide } from './writing'
import { themeCaption } from './cover-store'
import { piecesInPhotos } from './look-change'
import { APP_SLIDE_NAME, DEFAULT_APP_SLIDE, appSlideTitle, type AppSlide } from './app-views'
import { brandsInCaption, creditLook } from './caption-looks'
import { chooseHashtags, closeWith, hashtagsIn, withoutHashtags } from './hashtags'
import { writeCaption } from './caption'
import { piecesForBrandPost, type PostPieces } from './brand-pieces'
import { sameName, sameShopPicture } from './brand-piece-match'
import { canJoin, captionWith, joinSlides, roomIn } from './post-join'
import type { PhotoPiece } from '@/lib/review-photos'
import { iconAbout, reelAbout } from './reel-words'
import { PublishError, getConnection, publishToInstagram, recentAccountCaptions } from './publish'
import { cleanHandle, editTags, handlesToSend, photosOnSlide, tagsOnSlide, typedHandles, type SlideTag } from './tags'
import { CAPTION_LIMIT, CAROUSEL_LIMIT, type PostImage, type StudioPost, type StudioState, type StudioTemplate } from './types'

/** A video post (lib/instagram-studio/reels): one slide, the film, with its cover picture. */
const filmOf = (post: StudioPost) => post.images.find((s) => !!s.video_url)?.video_url ?? null
const A_VIDEO = 'That post is a video. Make another from VIDEOS instead'

export const SETUP_HINT = 'Run migration 0130_instagram_studio.sql in Supabase first'
const missing = (msg: string) => /instagram_(template|post|account)|schema cache|does not exist/i.test(msg)
const said = (err: unknown, otherwise: string) => (err instanceof Error && err.message ? err.message : otherwise)

const db = () => createAdminClient() as any
const now = () => new Date().toISOString()

const TEMPLATE_COLS = 'template_id, name, image_url, notes, use_pieces'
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
  // Every draft, however old: one made weeks ago may still be waiting for its day.
  const [templates, drafted, posted] = await Promise.all([
    db().from('instagram_template').select(TEMPLATE_COLS).order('created_at', { ascending: true }),
    db().from('instagram_post').select(POST_COLS).neq('status', 'posted').order('created_at', { ascending: false }).limit(500),
    db().from('instagram_post').select(POST_COLS).eq('status', 'posted').order('created_at', { ascending: false }).limit(120),
  ])
  const error = templates.error ?? drafted.error ?? posted.error
  if (error) return { templates: [], posts: [], connection, setup: missing(error.message) ? SETUP_HINT : error.message }

  const rows = ([...(drafted.data ?? []), ...(posted.data ?? [])] as (StudioPost & { updated_at: string })[]).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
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
  await giveHashtags(rows)
  const drafts = rows.filter((p) => p.status !== 'posted')
  const tags = await tagsFor(drafts, typedHandles(rows))
  drafts.forEach((p, i) => { p.tags = tags[i] })
  return { templates: (templates.data ?? []) as StudioTemplate[], posts: rows, connection }
}

/** Every draft has its hashtags, wherever it was made. Written only if nobody changed it meanwhile. */
async function giveHashtags(rows: (StudioPost & { updated_at: string })[]): Promise<void> {
  // A new video's caption is still being written, and lands only on an empty one: give it time.
  const written = (p: StudioPost) => !!p.caption.trim() || Date.now() - new Date(p.created_at).getTime() > 15 * 60_000
  const bare = rows.filter((p) => p.status === 'ready' && written(p) && !hashtagsIn(p.caption).length)
  for (let i = 0; i < bare.length; i += 10) {
    await Promise.all(bare.slice(i, i + 10).map(async (p) => {
      const caption = closeWith(p.caption, chooseHashtags(p), CAPTION_LIMIT)
      const { data } = await db().from('instagram_post').update({ caption }).eq('post_id', p.post_id).eq('status', 'ready').eq('updated_at', p.updated_at).select('post_id')
      if (data?.length) p.caption = caption
    }))
  }
}

// ─── brands tagged ────────────────────────────────────────────────────────────

/** The brands on every slide of these posts, with their Instagram names. */
async function tagsFor(posts: StudioPost[], typed: Record<string, string>): Promise<SlideTag[][][]> {
  const photos = Array.from(new Set(posts.flatMap((p) => p.images.flatMap(photosOnSlide))))
  const shown = await piecesInPhotos(photos).catch(() => new Map<string, string[]>())
  return posts.map((p) => p.images.map((s) => tagsOnSlide(p, s, shown, typed)))
}

/** The names she has typed on any post. */
async function handlesTyped(): Promise<Record<string, string>> {
  const { data } = await db().from('instagram_post').select('images').order('created_at', { ascending: false }).limit(500)
  return typedHandles((data ?? []) as { images: PostImage[] }[])
}

/** Tag a brand on a slide or leave it out, or give the Instagram name MYRA did not have. */
export async function setTag(postId: string, index: number, brand: string, patch: { off?: boolean; handle?: string }): Promise<Result> {
  const handle = patch.handle === undefined ? null : cleanHandle(patch.handle)
  if (patch.handle !== undefined && !handle) return { error: 'That is not an Instagram name' }
  const post = await getPost(postId)
  if (!post || !['ready', 'failed'].includes(post.status)) return { error: 'That post is busy or already posted' }
  if (!brand || !post.images[index]) return { error: 'That page is no longer there' }
  await updatePost(postId, { images: post.images.map((s, i) => (i === index ? { ...s, tag_edits: editTags(s.tag_edits, brand, { off: patch.off, handle }) } : s)) })
  return {}
}

// ─── templates ───────────────────────────────────────────────────────────────

export async function addTemplate(input: { data: Buffer; contentType: string; name: string; notes: string | null; usePieces: boolean }): Promise<Result> {
  const name = input.name.trim().slice(0, 80) || 'Untitled'
  const url = await uploadImageBytesToCloudinary(input.data, input.contentType, { folder: 'instagram-templates', publicId: `${name}-${Date.now()}` })
  if (!url) return { error: 'The template picture could not be saved' }
  const { error } = await db().from('instagram_template').insert({ name, image_url: url, notes: input.notes?.trim() || null, use_pieces: input.usePieces })
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : {}
}

export async function updateTemplate(templateId: string, patch: { name?: string; notes?: string | null; usePieces?: boolean }): Promise<Result> {
  const row: Record<string, unknown> = {}
  if (typeof patch.name === 'string' && patch.name.trim()) row.name = patch.name.trim().slice(0, 80)
  if (patch.notes !== undefined) row.notes = patch.notes?.trim() || null
  if (typeof patch.usePieces === 'boolean') row.use_pieces = patch.usePieces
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

/** Make (or remake) one slide of a post the caller has already claimed as 'generating'. */
async function fillSlide(post: StudioPost, index: number): Promise<Result> {
  const slide = post.images[index]
  let error: string | null = null
  const images = post.images.slice()
  try {
    let jpeg: Buffer
    if (slide?.app) {
      jpeg = await composeAppSlide(slide.app)
    } else if (slide?.cover) {
      jpeg = await composeCover(slide.cover)
    } else if (slide?.layout) {
      jpeg = await composeLayout(slide.layout)
    } else if (slide?.phone) {
      jpeg = await composePhone(slide.phone)
    } else {
      const template = slide?.template_id ? await getTemplate(slide.template_id) : null
      if (!slide || !template) throw new Error('That template has been deleted. Remove this picture and add it again with another')
      jpeg = await recreateTemplate({ template, photoUrl: post.photo_url, pieces: post.pieces, text: slide.text })
    }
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
export async function createPost(input: { templateId: string; lookId: string; photoUrl: string; text: string | null; endWithApp?: boolean }): Promise<Result> {
  const [template, look] = await Promise.all([getTemplate(input.templateId), getLookPhoto(input.lookId, input.photoUrl)])
  if (!template) return { error: 'That template is no longer there' }
  if (!look) return { error: 'That photo is no longer one of the project\'s photos' }
  const text = input.text?.trim().slice(0, 120) || null
  const slide: PostImage = { url: '', template_id: template.template_id, template_name: template.name, text }
  // The app slide is drawn in a second, so it is on the post before the picture is asked for.
  const end = input.endWithApp ? await drawnAppSlide(DEFAULT_APP_SLIDE).catch((err) => { console.error('[instagram-studio] app slide', err); return null }) : null
  const { data, error } = await db().from('instagram_post').insert({
    look_id: input.lookId, project_id: look.projectId, project_title: look.projectTitle, photo_url: input.photoUrl,
    pieces: look.pieces, images: end ? [slide, end] : [slide], status: 'generating',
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
        examples: await captionExamples(), endsOnApp: !!end,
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
  const film = await getPost(postId)
  if (film && filmOf(film)) return { error: A_VIDEO }
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  if (post.images.length >= CAROUSEL_LIMIT) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: `Instagram takes ${CAROUSEL_LIMIT} pictures at most` }
  }
  // The download slide stays last: a new picture goes in before it.
  const at = endsOnApp(post.images) ? post.images.length - 1 : post.images.length
  post.images = [...post.images.slice(0, at), { url: '', template_id: template.template_id, template_name: template.name, text: text?.trim().slice(0, 120) || null }, ...post.images.slice(at)]
  await updatePost(postId, { images: post.images })
  return fillSlide(post, at)
}

// ─── app slides ──────────────────────────────────────────────────────────────

const appImage = (app: AppSlide, url = ''): PostImage => ({ url, template_id: null, template_name: APP_SLIDE_NAME, text: appSlideTitle(app) || null, app })
const endsOnApp = (images: PostImage[]) => !!images[images.length - 1]?.app?.button

async function drawnAppSlide(app: AppSlide): Promise<PostImage> {
  const url = await uploadImageBytesToCloudinary(await composeAppSlide(app), 'image/jpeg', { folder: 'instagram-posts', publicId: `app-${Date.now()}` })
  if (!url) throw new Error('The slide was drawn but could not be saved')
  return appImage(app, url)
}

/** An app slide on a post: the download slide goes last, any other before it. */
export async function addAppSlide(postId: string, app: AppSlide): Promise<Result> {
  const film = await getPost(postId)
  if (film && filmOf(film)) return { error: A_VIDEO }
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  if (post.images.length >= CAROUSEL_LIMIT) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: `Instagram takes ${CAROUSEL_LIMIT} pictures at most` }
  }
  const at = !app.button && endsOnApp(post.images) ? post.images.length - 1 : post.images.length
  post.images = [...post.images.slice(0, at), appImage(app), ...post.images.slice(at)]
  await updatePost(postId, { images: post.images })
  return fillSlide(post, at)
}

/** Another view, ground or headline on an app slide; the old picture stays until the new one lands. */
export async function setAppSlide(postId: string, index: number, app: AppSlide): Promise<Result> {
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  if (!post.images[index]?.app) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: 'That slide is no longer there' }
  }
  post.images = post.images.map((s, i) => (i === index ? appImage(app, s.url) : s))
  return fillSlide(post, index)
}

/**
 * A post that is only about the app: a cover and the views she chose, ending on the download
 * slide. It has no outfit, so the caption is hers to write (or the one passed in).
 */
export async function createAppPost(slides: AppSlide[], caption = ''): Promise<Result & { postId?: string }> {
  if (!slides.length || slides.length > CAROUSEL_LIMIT) return { error: `A post takes 1 to ${CAROUSEL_LIMIT} slides` }
  let images: PostImage[]
  try {
    images = []
    for (const app of slides) images.push(await drawnAppSlide(app))
  } catch (err) {
    return { error: said(err, 'The slides could not be drawn') }
  }
  const { data, error } = await db().from('instagram_post').insert({
    project_title: 'The MYRA app', photo_url: images[0].url, pieces: [], images, caption: caption.slice(0, CAPTION_LIMIT), status: 'ready',
  }).select('post_id').single()
  if (error || !data) return { error: missing(error?.message ?? '') ? SETUP_HINT : error?.message ?? 'The post could not be started' }
  return { postId: data.post_id }
}

// ─── phone pages ─────────────────────────────────────────────────────────────

const phoneImage = (phone: PhoneSlide, url = ''): PostImage => ({ url, template_id: null, template_name: phone.art ? ART_SLIDE_NAME : PHONE_SLIDE_NAME, text: phoneWords(phone) || null, phone })

/** A post of phone pages, in order. A caption she leaves empty is written from the words on them. */
export async function createPhonePost(input: { slides: unknown[]; caption?: string; endWithApp?: boolean }): Promise<Result & { postId?: string }> {
  const slides = input.slides.map(cleanPhone)
  if (!slides.length) return { error: 'Add a page first' }
  if (slides.length > CAROUSEL_LIMIT - (input.endWithApp ? 1 : 0)) return { error: `Instagram takes ${CAROUSEL_LIMIT} pictures at most` }
  const wants = slides.map(phoneWants).find(Boolean)
  if (wants) return { error: wants }
  const images: PostImage[] = []
  try {
    for (const phone of slides) {
      const url = await uploadImageBytesToCloudinary(await composePhone(phone), 'image/jpeg', { folder: 'instagram-posts', publicId: `phone-${images.length + 1}-${Date.now()}` })
      if (!url) throw new Error('The picture was drawn but could not be saved')
      images.push(phoneImage(phone, url))
    }
    if (input.endWithApp) images.push(await drawnAppSlide(DEFAULT_APP_SLIDE))
  } catch (err) {
    console.error('[instagram-studio] phone', err)
    return { error: said(err, 'The picture could not be drawn') }
  }
  const on = slides.map(phoneWords).filter(Boolean)
  const art = slides.every((s) => s.art)
  const caption = input.caption?.trim() || await writeCaption({
    about: art ? `The post: ${slides.length > 1 ? `${slides.length} pictures` : 'one picture'} from MYRA, a styling app whose sign is a mirror, posted for the look of it${on.length ? ` with a line on it: ${on.join('; ')}` : ' with only the logo on it'}. Write one short, dry, witty line that does not repeat it and turns it to MYRA: name MYRA and one thing it really does (builds whole outfits, styles any one piece, styles what she already owns, suggests what to wear to an event). Never a list of features. You cannot see the picture, so describe nothing in it.` : `The post: ${slides.length > 1 ? `a carousel of ${slides.length} pages` : 'one picture'} about the MYRA app, a styling app that builds outfits from what she owns and what is in the shops. Each page is an app screen on a phone.${on.length ? ` The words on it: ${on.map((w, i) => `${i + 1}) ${w}`).join('; ')}.` : ''} Write one to three short lines. You cannot see the screens, so name no piece, brand or price.`,
    pieces: [], projectTitle: null, templateName: null, templateNotes: null, wordsOnPicture: on.join('; ') || null, examples: await captionExamples(), endsOnApp: input.endWithApp,
  })
  const { data, error } = await db().from('instagram_post').insert({
    project_title: slides[0].title.replace(/ \/ /g, ' ') || (slides[0].art ? 'Picture + logo' : 'The MYRA app'), photo_url: images[0].url, pieces: [], images, caption: caption.slice(0, CAPTION_LIMIT), status: 'ready',
  }).select('post_id').single()
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : { postId: String(data.post_id) }
}

/** A WRITING carousel (writing.ts) made a draft: its slides drawn, several kinds in one post, with her words and caption. */
export async function createWritingPost(input: { name: string; slides: WritingSlide[]; caption: string; looks: { url: string; lookId: string }[] }): Promise<Result & { postId?: string }> {
  const { slides } = input
  if (!slides.length) return { error: 'There are no slides in it' }
  if (slides.length > CAROUSEL_LIMIT) return { error: `Instagram takes ${CAROUSEL_LIMIT} pictures at most` }
  const wants = slides.map((s) => ('phone' in s ? phoneWants(s.phone) : 'layout' in s ? layoutWants(s.layout) : null))
  const lacking = wants.findIndex(Boolean)
  if (lacking >= 0) return { error: `Slide ${lacking + 1}: ${wants[lacking]}` }
  // The outfits in it, so the caption, the brand tags and CHANGE AN OUTFIT know what is worn. A
  // photograph this page came with is known to be hers; any other has to be a project's.
  const own = new Map<string, string>(Object.values(WRITING_LOOKS).map((l) => [l.url, l.lookId]))
  const lookOf = new Map(input.looks.map((l) => [l.url, l.lookId]))
  const urls = Array.from(new Set(slides.flatMap((s) => ('layout' in s ? s.layout.photos : []))))
  const found = await Promise.all(urls.map(async (url) => getLookPhoto(own.get(url) ?? lookOf.get(url) ?? '', url).catch(() => null)))
  if (urls.some((u, i) => !found[i] && !own.has(u))) return { error: 'One of those photos is no longer one of the project\'s photos' }
  const pieces = found.flatMap((l) => l?.pieces ?? []).filter((p, i, all) => all.findIndex((x) => x.item_id === p.item_id) === i).slice(0, 60)
  const images: PostImage[] = new Array(slides.length)
  try {
    const stamp = Date.now()
    let next = 0
    // Three at a time: quick enough for one press, light enough for the server.
    await Promise.all([0, 1, 2].map(async () => {
      while (next < slides.length) {
        const i = next++, s = slides[i]
        if ('app' in s) { images[i] = await drawnAppSlide(s.app); continue }
        const url = await uploadImageBytesToCloudinary('phone' in s ? await composePhone(s.phone) : await composeLayout(s.layout), 'image/jpeg', { folder: 'instagram-posts', publicId: `writing-${i + 1}-${stamp}-${Math.random().toString(36).slice(2, 7)}` })
        if (!url) throw new Error('The picture was drawn but could not be saved')
        images[i] = 'phone' in s ? phoneImage(s.phone, url) : layoutImage(s.layout, url)
      }
    }))
  } catch (err) {
    console.error('[instagram-studio] writing', err)
    return { error: said(err, 'The slides could not be drawn') }
  }
  const { data, error } = await db().from('instagram_post').insert({
    project_title: input.name || 'Writing', photo_url: urls[0] ?? images[0].url, pieces, images, caption: input.caption.trim().slice(0, CAPTION_LIMIT), status: 'ready',
  }).select('post_id').single()
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : { postId: String(data.post_id) }
}

/** A phone page on a post she already has; the download slide stays last. */
export async function addPhoneSlide(postId: string, raw: unknown): Promise<Result> {
  const phone = cleanPhone(raw)
  const wants = phoneWants(phone)
  if (wants) return { error: wants }
  const film = await getPost(postId)
  if (film && filmOf(film)) return { error: A_VIDEO }
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  if (post.images.length >= CAROUSEL_LIMIT) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: `Instagram takes ${CAROUSEL_LIMIT} pictures at most` }
  }
  const at = endsOnApp(post.images) ? post.images.length - 1 : post.images.length
  post.images = [...post.images.slice(0, at), phoneImage(phone), ...post.images.slice(at)]
  await updatePost(postId, { images: post.images })
  return fillSlide(post, at)
}

/** Another screen, picture, place or words; the old page stays until the new one lands. */
export async function setPhoneSlide(postId: string, index: number, raw: unknown, caption?: string): Promise<Result> {
  const phone = cleanPhone(raw)
  const wants = phoneWants(phone)
  if (wants) return { error: wants }
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  if (!post.images[index]?.phone) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: 'That slide is no longer there' }
  }
  post.images = post.images.map((s, i) => (i === index ? { ...phoneImage(phone, s.url), ...keptTags(s) } : s))
  if (typeof caption === 'string') await updatePost(postId, { caption: caption.slice(0, CAPTION_LIMIT) })
  return fillSlide(post, index)
}

// ─── ready templates ─────────────────────────────────────────────────────────

/** A page drawn again keeps what she said about its tags: they go by brand. */
const keptTags = (s: PostImage) => (s.tag_edits ? { tag_edits: s.tag_edits } : {})
const layoutImage = (layout: PostLayout, url = ''): PostImage => ({ url, template_id: null, template_name: layoutDef(layout.layout)?.label ?? 'Template', text: layoutWords(layout) || null, layout })

/**
 * A new post in one of MYRA's own layouts (layouts.ts). A layout that shows one look makes a
 * slide for every photograph chosen; the others put them all on the one picture.
 */
export async function createLayoutPost(input: { layout: unknown; photos: { lookId: string; url: string }[]; pieceIds?: string[]; endWithApp?: boolean; eachWay?: boolean; /** A first line for the caption: the series a post belongs to. */ captionLead?: string }): Promise<Result & { postId?: string }> {
  const base = cleanLayout(input.layout)
  const def = layoutDef(base.layout)
  if (!def?.live) return { error: 'That template is no longer there' }
  const chosen = input.photos.slice(0, layoutTakes(def, CAROUSEL_LIMIT - (input.endWithApp ? 1 : 0)))
  const needs = layoutFewest(def, base.screen)
  if (chosen.length < needs) return { error: needs === 1 ? 'Choose a photograph first' : `This template needs ${needs} photographs` }
  const looks = await Promise.all(chosen.map((p) => getLookPhoto(p.lookId, p.url)))
  if (looks.some((l) => !l)) return { error: 'One of those photos is no longer one of the project\'s photos' }
  const from = looks as NonNullable<(typeof looks)[number]>[]
  // One piece, three ways: the three must show the same piece, and the slides are about it.
  const shared = def.ways ? sharedPiece(from.map((l) => l.pieces)) : null
  if (def.ways && (!shared || new Set(chosen.map((p) => p.lookId)).size < needs)) return { error: 'Choose three different outfits with the same piece in them' }
  if (shared && !base.title) base.title = cleanLayout({ layout: base.layout, title: waysTitle(shared, from[0].projectTitle) }).title
  const eachWay = shared ? chosen.map((p, i) => cleanLayout({ layout: 'ways-one', title: base.title, photos: [p.url], kicker: String(i + 1), pieces: wornWith(from[i].pieces, shared) })) : []
  const layouts = shared
    ? def.each
      ? eachWay
      : [cleanLayout({ ...base, photos: chosen.map((p) => p.url), pieces: [{ image: shared.image_url, brand: shared.brand ?? '', name: shared.name, price: shared.price }] }), ...(input.eachWay ? eachWay : [])]
    : def.wardrobe
    // The cover is hers; the slides after it start in their own words, and the ring holds this look's pieces.
    ? [cleanLayout({ ...base, photos: [chosen[0].url] }), ...WARDROBE_POST.map((id) => cleanLayout({ layout: id, pieces: layoutDef(id)?.pieces ? layoutPicked(layoutDef(id)!, from[0].pieces, input.pieceIds) : [] }))]
    : def.each
    ? chosen.map((p, i) => cleanLayout({ ...base, photos: [p.url], ...(def.numbered && /^look \d+$/i.test(base.title) ? { title: `LOOK ${i + 1}` } : {}), ...(def.names ? { captions: [pieceLine(from[i].pieces)] } : {}) }))
    : [cleanLayout({ ...base, photos: chosen.map((p) => p.url), pieces: def.pieces ? layoutPicked(def, from[0].pieces, input.pieceIds) : [] })]
  const wants = layouts.map(layoutWants).find(Boolean)
  if (wants) return { error: wants }
  const images: PostImage[] = []
  try {
    for (const layout of layouts) {
      const url = await uploadImageBytesToCloudinary(await composeLayout(layout), 'image/jpeg', { folder: 'instagram-posts', publicId: `${layout.layout}-${images.length + 1}-${Date.now()}` })
      if (!url) throw new Error('The picture was drawn but could not be saved')
      images.push(layoutImage(layout, url))
    }
    if (input.endWithApp) images.push(await drawnAppSlide(DEFAULT_APP_SLIDE))
  } catch (err) {
    console.error('[instagram-studio] layout', err)
    return { error: said(err, 'The picture could not be drawn') }
  }
  const oneLook = new Set(chosen.map((p) => p.lookId)).size === 1
  // A picture of one piece is a post about that piece: its caption must not name the rest of the look.
  const only = def.pieces === 1 && !def.ways ? layouts[0].pieces[0]?.image : null
  const pieces = from.flatMap((l) => l.pieces).filter((p, i, all) => (!only || p.image_url === only) && all.findIndex((x) => x.item_id === p.item_id) === i).slice(0, 30)
  const words = layoutWords(layouts[0]) || null
  // The phone on its own has no outfit to write about: the caption is hers.
  const caption = shared
    ? await writeCaption({ about: waysAbout(layouts[0].title, from.map((l) => wornWith(l.pieces, shared)), shared, layouts[0].captions), pieces: [], projectTitle: null, templateName: null, templateNotes: null, wordsOnPicture: words, examples: await captionExamples(), endsOnApp: input.endWithApp })
    : def.wardrobe
    ? await writeCaption({ about: WARDROBE_ABOUT, pieces: [], projectTitle: null, templateName: null, templateNotes: null, wordsOnPicture: words, examples: await captionExamples(), endsOnApp: true })
    : !chosen.length ? '' : oneLook
    ? await writeCaption({ pieces, projectTitle: only ? null : from[0].projectTitle, templateName: def.label, templateNotes: null, wordsOnPicture: words, examples: await captionExamples(), endsOnApp: input.endWithApp })
    : await themeCaption(base.title || from[0].projectTitle, null, from.map((l) => l.pieces))
  const { data, error } = await db().from('instagram_post').insert({
    look_id: oneLook ? chosen[0].lookId : null, project_id: from[0]?.projectId ?? null, project_title: from[0]?.projectTitle ?? 'The MYRA app', photo_url: chosen[0]?.url ?? images[0].url,
    pieces, images, caption: input.captionLead && caption ? `${input.captionLead}\n\n${caption}` : caption, status: 'ready',
  }).select('post_id').single()
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : { postId: String(data.post_id) }
}

const WARDROBE_ABOUT = 'The post: how easy it is to put the clothes you own into the MYRA app. You add a photo of yourself in an outfit, MYRA pulls out each piece as its own picture, you say yes to the ones to keep, and then you can browse your wardrobe and see it styled with new pieces. Three to five short, plain lines on that and nothing else. Do not list or describe the clothes in the pictures, and do not say how long it takes.'
const wardrobeOn = (images: PostImage[]) => (images.some((s) => s.layout && isWardrobeLayout(s.layout.layout)) ? WARDROBE_ABOUT : null)
const waysAbout = (title: string, outfits: LayoutPiece[][], piece?: { brand: string | null; name: string } | null, occasions: string[] = []) => `The post: "${title}", one piece worn in three different outfits, to show how far it goes. ${piece ? `The piece is ${[piece.brand, piece.name].filter(Boolean).join(' ')}: the post is about that and nothing else, even if something it is worn with comes back in more than one outfit. ` : ''}${outfits.some((o) => o.length) ? `What it is worn with: ${outfits.map((o, i) => `${i + 1}) ${o.map((p) => [p.brand, p.name].filter(Boolean).join(' ')).join(', ')}`).join('; ')}. ` : ''}${occasions.some(Boolean) ? `Each outfit is for an occasion: ${occasions.map((o, i) => (o ? `${i + 1}) ${o}` : '')).filter(Boolean).join('; ')}. Start each outfit\u2019s line with its occasion. ` : ''}Write one or two short lines about the idea of the piece styled three ways, then a line for each outfit, numbered 1 to 3, saying in a few plain words what it is worn with: what each piece is, never a brand on its own. Use only what is listed here; do not say who the piece is by unless it is given.`

/** The three outfits of a "3 ways" post, from its own slides; null for any other post. */
function waysOn(images: PostImage[]): string | null {
  const slides = images.map((s) => s.layout).filter((l): l is PostLayout => !!l && !!layoutDef(l.layout)?.ways)
  if (!slides.length) return null
  // The numbered slides hold what each outfit has; the others hold the piece itself.
  return waysAbout(slides[0].title, slides.filter((l) => l.layout === 'ways-one').map((l) => l.pieces), slides.find((l) => l.layout !== 'ways-one' && l.pieces.length)?.pieces[0], slides.find((l) => l.layout === 'ways-sheet')?.captions)
}

/** The brands a brand post shows, in the order they come; null for any other post. */
function brandsOn(images: PostImage[]): string[] | null {
  const slides = images.map((s) => s.layout).filter((l): l is PostLayout => !!l && isBrandLayout(l.layout) && l.layout !== 'brand-cover')
  if (!slides.length) return null
  return Array.from(new Set(slides.flatMap((l) => (l.captions.some(Boolean) ? l.captions.filter(Boolean) : [l.title])).filter(Boolean)))
}

const oneBrandAbout = (brand: string) => `The post: a carousel about one brand, ${brand}, shown in its own pictures. There is no outfit to describe and there may be no pieces. Write one or two short lines that introduce ${brand}, its name spelt exactly so. You are given nothing about the brand but its name: say nothing about where it is from, who designs it, what it costs or how well known it is, and make no claim that depends on it.`
const brandAbout = (title: string, brands: string[]) => brands.length === 1 ? oneBrandAbout(brands[0]) : `The post: a carousel called "${title}" that introduces these brands, one a slide: ${brands.join(', ')}. The pictures are the brands' own. There is no outfit to describe and there may be no pieces. Write one or two short lines, then every brand's name on its own line in capitals, in this order, spelt exactly so. You are given nothing about the brands but their names: say nothing about where they are from, who designs them, what they cost or how well known they are, and make no claim that depends on it.`

const brandPieceRows = (stock: PostPieces, layouts: PostLayout[]): PhotoPiece[] => stock.items.map((i) => ({
  item_id: i.item_id, image_url: i.image_url ?? '', name: i.product_name, price: i.price_gbp ? `£${Math.round(i.price_gbp).toLocaleString('en-GB')}` : '', slot: i.item_type,
  brand: layouts.flatMap((l) => l.pieces).find((p) => sameShopPicture(p.image, i.image_url) || sameName(p.name, i.product_name))?.brand ?? null,
}))

/**
 * A post about brands: a cover and a slide for each, drawn from the brands' own pictures. The
 * slides arrive as they stand on the BRANDS tab; nothing is taken from an outfit of ours.
 */
export async function createBrandPost(input: { title: string; slides: unknown[]; endWithApp?: boolean; /** Into this draft, instead of a post of its own. */ addTo?: string }): Promise<Result> {
  const layouts = input.slides.filter((s) => isBrandLayout((s as { layout?: unknown } | null)?.layout)).map(cleanLayout)
    // The other post has a cover already.
    .filter((l) => !input.addTo || l.layout !== 'brand-cover')
  if (input.addTo) {
    // Known before anything is drawn or added to MYRA.
    const into = await getPost(input.addTo)
    const no = !into || into.status === 'posted' ? 'That post is no longer a draft' : filmOf(into) ? A_VIDEO : tooMany(into.images, layouts.length)
    if (no) return { error: no }
    input = { ...input, endWithApp: false }
  }
  if (!layouts.length) return { error: 'Choose a brand first' }
  if (layouts.length > CAROUSEL_LIMIT - (input.endWithApp ? 1 : 0)) return { error: `Instagram takes ${CAROUSEL_LIMIT} pictures at most` }
  for (const l of layouts) {
    const wants = layoutWants(l)
    if (wants) return { error: l.title ? `${l.title}: ${wants.toLowerCase()}` : wants }
    if (![...l.photos, ...l.pieces.map((p) => p.image)].every(isPictureAddress)) return { error: `${l.title || 'A slide'}: choose one of the brand\u2019s own pictures` }
  }
  // Every piece in the post is one people can buy from MYRA: found there, or added now.
  const stock = await piecesForBrandPost(layouts).catch((err): PostPieces => { console.error('[instagram-studio] brand pieces', err); return { items: [], added: 0, error: 'The pieces could not be checked against MYRA. Try again' } })
  if (stock.error) return { error: stock.error }
  const pieces = brandPieceRows(stock, layouts)
  const title = input.title.trim().slice(0, 80) || 'Brands'
  const images: PostImage[] = []
  try {
    for (const layout of layouts) {
      const url = await uploadImageBytesToCloudinary(await composeLayout(layout), 'image/jpeg', { folder: 'instagram-posts', publicId: `${layout.layout}-${images.length + 1}-${Date.now()}` })
      if (!url) throw new Error('The picture was drawn but could not be saved')
      images.push(layoutImage(layout, url))
    }
    if (input.endWithApp) images.push(await drawnAppSlide(DEFAULT_APP_SLIDE))
  } catch (err) {
    console.error('[instagram-studio] brands', err)
    return { error: said(err, 'The picture could not be drawn') }
  }
  if (input.addTo) return addImages(input.addTo, images, pieces)
  const brands = brandsOn(images) ?? []
  const caption = await writeCaption({ about: brandAbout(title, brands), pieces: [], projectTitle: null, templateName: null, templateNotes: null, wordsOnPicture: title, examples: await captionExamples(), endsOnApp: input.endWithApp })
  const { error } = await db().from('instagram_post').insert({ project_title: title, photo_url: images[0].url, pieces, images, caption: caption || brands.map((b) => b.toUpperCase()).join('\n'), status: 'ready' })
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : {}
}

// ─── one post into another ───────────────────────────────────────────────────

const tooMany = (into: PostImage[], adding: number): string | null => {
  const room = roomIn(into)
  return adding <= room ? null : room ? `That post has room for ${room} more ${room === 1 ? 'slide' : 'slides'}` : `That post already has ${CAROUSEL_LIMIT} slides, the most Instagram takes`
}

/** Finished slides and their pieces onto the end of a draft; the brands they show join its caption. */
async function addImages(toId: string, images: PostImage[], pieces: PhotoPiece[]): Promise<Result> {
  const post = await claim(toId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  const no = filmOf(post) ? A_VIDEO : tooMany(post.images, images.length)
  if (no) {
    await updatePost(toId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: no }
  }
  // Brands that came in go with the words, above the hashtags.
  const caption = closeWith(captionWith(withoutHashtags(post.caption), brandsOn(images) ?? [], brandsOn(post.images) ?? []), hashtagsIn(post.caption), CAPTION_LIMIT).slice(0, CAPTION_LIMIT)
  await updatePost(toId, {
    images: joinSlides(post.images, images), caption, status: 'ready',
    pieces: [...post.pieces, ...pieces].filter((p, i, all) => all.findIndex((x) => x.item_id === p.item_id) === i).slice(0, 30),
  })
  return {}
}

/** Slides of one post copied into another draft; the post they came from stays as it is. */
export async function joinPosts(fromId: string, toId: string, indexes: number[]): Promise<Result> {
  if (fromId === toId) return { error: 'Choose another post' }
  const from = await getPost(fromId)
  if (!from) return { error: 'That post is no longer there' }
  const slides = from.images.filter((s, i) => indexes.includes(i) && canJoin(s))
  if (!slides.length) return { error: 'Choose a slide first' }
  return addImages(toId, slides, from.pieces)
}

/** Other words on a ready template's slide; the old picture stays until the new one lands. */
export async function setLayoutSlide(postId: string, index: number, raw: unknown): Promise<Result> {
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  const was = post.images[index]?.layout
  if (!was) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: 'That slide is no longer there' }
  }
  // Only the words and the phone's screen change here: the template, its photographs and pieces stay.
  const layout = cleanLayout({ ...(raw && typeof raw === 'object' ? raw : {}), layout: was.layout, photos: was.photos, pieces: was.pieces })
  const wants = layoutWants(layout)
  if (wants) {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: wants }
  }
  post.images = post.images.map((s, i) => (i === index ? { ...layoutImage(layout, s.url), ...keptTags(s) } : s))
  return fillSlide(post, index)
}

/**
 * One photograph on a ready template's slide, changed for another of a project's photographs
 * (look-change.ts): the picture is drawn again with everything else as it was. The post's
 * pieces follow: the look that left takes its pieces with it, the one that came brings its own.
 */
export async function setLayoutPhoto(postId: string, index: number, at: number, to: { lookId: string; url: string }): Promise<Result> {
  const coming = await getLookPhoto(to.lookId, to.url)
  if (!coming) return { error: 'That photograph is no longer one of the project\'s photographs' }
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  const back = async (error: string): Promise<Result> => { await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' }); return { error } }
  const was = post.images[index]?.layout
  const def = was ? layoutDef(was.layout) : null
  if (!was || !def || !was.photos[at]) return back('That photograph is no longer on the slide')
  // A brand slide shows the brand's own pictures, not an outfit of hers.
  if (isBrandLayout(was.layout)) return back('A brand slide keeps the brand\u2019s own pictures')
  const old = was.photos[at]
  let worn: LayoutPiece[] | null = null
  if (def.ways) {
    // Every photograph in the post shows the one piece; the outfit coming in must have it too.
    const others = post.images.flatMap((x) => (x.layout && layoutDef(x.layout.layout)?.ways ? x.layout.photos : [])).filter((u) => u !== old)
    const had = await piecesInPhotos(others).catch(() => new Map<string, string[]>())
    const names = others.map((u) => post.pieces.filter((p) => had.get(u)?.includes(p.item_id)))
    const shared = sharedPiece([coming.pieces, ...names.filter((n) => n.length)])
    if (others.length && !shared) return back('Choose an outfit with the same piece in it')
    if (shared && was.layout === 'ways-one') worn = wornWith(coming.pieces, shared)
  }
  if (old === to.url) return back('That is the photograph already there')
  const photos = was.photos.map((u, i) => (i === at ? to.url : u))
  // A layout that shows a look's pieces shows the new look's; one that names them names the new ones.
  const layout = cleanLayout({
    ...was, photos,
    pieces: worn ?? (def.pieces && !def.ways && at === 0 ? layoutPicked(def, coming.pieces) : was.pieces),
    captions: def.names && at === 0 ? [pieceLine(coming.pieces)] : was.captions,
  })
  const wants = layoutWants(layout)
  if (wants) return back(wants)
  // What the photograph that left was of goes with it, unless a photograph still on the post shows it too.
  const staying = post.images.flatMap((s, i) => (s.layout ? (i === index ? photos : s.layout.photos) : []))
  const shown = await piecesInPhotos([old, ...staying]).catch(() => new Map<string, string[]>())
  const kept = new Set(staying.flatMap((u) => shown.get(u) ?? []))
  const gone = new Set(staying.includes(old) ? [] : (shown.get(old) ?? []).filter((id) => !kept.has(id)))
  const arriving = new Set(coming.pieces.map((p) => p.item_id))
  const only = def.pieces === 1 && !def.ways ? layout.pieces[0]?.image : null
  post.pieces = only
    ? coming.pieces.filter((p) => p.image_url === only)
    : [...post.pieces.filter((p) => !gone.has(p.item_id) || arriving.has(p.item_id)), ...coming.pieces].filter((p, i, all) => all.findIndex((x) => x.item_id === p.item_id) === i).slice(0, 30)
  // The caption credits the look that is there now.
  const before = post.images.slice(0, index).reduce((n, s) => n + (s.layout?.photos.length ?? 0), 0)
  const allPhotos = post.images.reduce((n, s) => n + (s.layout?.photos.length ?? 0), 0)
  post.caption = creditLook(post.caption, before + at, allPhotos, coming.pieces.map((p) => p.brand))
  const first = index === 0 && at === 0
  if (post.photo_url === old || first) post.photo_url = to.url
  if (post.look_id && was.photos.length === 1) post.look_id = to.lookId
  post.images = post.images.map((s, i) => (i === index ? { ...layoutImage(layout, s.url), ...keptTags(s) } : s))
  await updatePost(postId, { pieces: post.pieces, photo_url: post.photo_url, look_id: post.look_id, caption: post.caption })
  return fillSlide(post, index)
}

/**
 * The photograph under a brand post's cover: one of the brands' own pictures (or one of MYRA's),
 * or none, which is the title on rose. The words stay as they are.
 */
export async function setBrandCover(postId: string, index: number, url: string | null): Promise<Result> {
  if (url && !isPictureAddress(url)) return { error: 'Choose one of the brand\u2019s own pictures' }
  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  const was = post.images[index]?.layout
  if (was?.layout !== 'brand-cover') {
    await updatePost(postId, { status: hasPicture(post.images) ? 'ready' : 'failed' })
    return { error: 'That slide is not a brand post\u2019s cover' }
  }
  post.images = post.images.map((s, i) => (i === index ? { ...layoutImage(cleanLayout({ ...was, photos: url ? [url] : [] }), s.url), ...keptTags(s) } : s))
  return fillSlide(post, index)
}

/**
 * One page designed again (page-redesign.ts): another template, other outfits, or another brand.
 * It is drawn before anything is saved, so a page that cannot be made leaves the post as it was.
 * The pieces follow the pictures. The caption is only touched where it names the brand that left.
 */
export async function redesignSlide(postId: string, index: number, input: { was: string; layout: unknown; photos: { lookId: string; url: string }[]; pieceIds: string[] }): Promise<Result> {
  let layout = cleanLayout(input.layout)
  const def = layoutDef(layout.layout)
  if (!def || def.ways || !(def.live || def.brand || def.wardrobe)) return { error: 'That template is no longer there' }
  const brand = isBrandLayout(layout.layout)
  const before = await getPost(postId)
  if (!before) return { error: 'That post is no longer there' }
  if (filmOf(before)) return { error: A_VIDEO }
  const old = before.images[index]
  if (!old || old.url !== input.was) return { error: 'That page has changed since you opened it. Open it again' }

  let coming: PhotoPiece[] = []
  let lookId: string | null = null
  if (brand) {
    if (![...layout.photos, ...layout.pieces.map((p) => p.image)].every(isPictureAddress)) return { error: 'Choose one of the brand\u2019s own pictures' }
    const stock = layout.layout === 'brand-cover' ? { items: [], added: 0 } as PostPieces : await piecesForBrandPost([layout]).catch((err): PostPieces => { console.error('[instagram-studio] brand pieces', err); return { items: [], added: 0, error: 'The pieces could not be checked against MYRA. Try again' } })
    if (stock.error) return { error: stock.error }
    coming = brandPieceRows(stock, [layout])
  } else {
    const chosen = input.photos.slice(0, def.each ? 1 : Math.max(1, def.photos))
    const was = old.layout?.photos ?? []
    const looks = await Promise.all(chosen.map((p) => (p.lookId ? getLookPhoto(p.lookId, p.url) : Promise.resolve(null))))
    // A photograph already on the page may stay, even when its look has moved on.
    if (looks.some((l, i) => !l && !was.includes(chosen[i].url))) return { error: 'One of those photos is no longer one of the project\u2019s photos' }
    coming = looks.flatMap((l) => l?.pieces ?? [])
    lookId = chosen.length === 1 && looks[0] ? chosen[0].lookId : null
    const first = looks[0]?.pieces ?? null
    const same = old.layout?.layout === layout.layout
    layout = cleanLayout({
      ...layout, photos: def.photos ? chosen.map((p) => p.url) : [],
      pieces: def.pieces ? (first ? layoutPicked(def, first, input.pieceIds) : same ? old.layout!.pieces : []) : [],
      captions: def.names ? (first ? [pieceLine(first)] : same ? old.layout!.captions : []) : layout.captions,
    })
    // A page of one piece is about that piece, not the rest of its outfit.
    if (def.pieces === 1) coming = coming.filter((p) => p.image_url === layout.pieces[0]?.image)
  }
  const wants = layoutWants(layout)
  if (wants) return { error: wants }

  const post = await claim(postId, 'generating', ['ready', 'failed'])
  if (!post) return { error: 'That post is busy or already posted' }
  const asItWas = { status: hasPicture(post.images) ? 'ready' : 'failed' }
  if (post.images[index]?.url !== input.was) { await updatePost(postId, asItWas); return { error: 'That page has changed since you opened it. Open it again' } }
  try {
    const url = await uploadImageBytesToCloudinary(await composeLayout(layout), 'image/jpeg', { folder: 'instagram-posts', publicId: `${layout.layout}-${index + 1}-${Date.now()}` })
    if (!url) throw new Error('The page was drawn but could not be saved')
    const images = post.images.map((s, i) => (i === index ? { ...layoutImage(layout, url), ...keptTags(s) } : s))
    const others = images.filter((_, i) => i !== index)
    const remade = others.some((s) => !!s.template_id)
    const pieces = await piecesAfter(post.pieces, old.layout ?? null, others, coming, layout.photos)
    const patch: Record<string, unknown> = { images, pieces, status: 'ready', caption: brandsInCaption(post.caption, brandsOn(post.images) ?? [], brandsOn(images) ?? []) }
    // The post's own photograph is what its remade pictures are taken from: it only moves when there are none.
    if (index === 0 && !remade) {
      patch.photo_url = brand || !layout.photos.length ? url : layout.photos[0]
      if (post.look_id) patch.look_id = lookId
    }
    await updatePost(postId, patch)
    return {}
  } catch (err) {
    console.error('[instagram-studio] redesign', err)
    await updatePost(postId, asItWas)
    return { error: said(err, 'The page could not be drawn') }
  }
}

/** The post's pieces once a page has changed: what only that page showed goes, what the new one shows comes. */
async function piecesAfter(had: PhotoPiece[], was: PostLayout | null, others: PostImage[], coming: PhotoPiece[], now: string[]): Promise<PhotoPiece[]> {
  const elsewhere = others.flatMap((s) => (s.layout ? [...s.layout.photos, ...s.layout.pieces.map((p) => p.image)] : []))
  const left = was ? [...was.photos, ...was.pieces.map((p) => p.image)].filter((u) => !elsewhere.includes(u) && !now.includes(u)) : []
  const shown = await piecesInPhotos([...left, ...elsewhere, ...now]).catch(() => new Map<string, string[]>())
  const kept = new Set([...elsewhere, ...now].flatMap((u) => shown.get(u) ?? []))
  const gone = new Set(left.flatMap((u) => shown.get(u) ?? []).filter((id) => !kept.has(id)))
  const stays = had.filter((p) => !gone.has(p.item_id) && !(left.some((u) => sameShopPicture(u, p.image_url)) && !elsewhere.some((u) => sameShopPicture(u, p.image_url))))
  return [...stays, ...coming].filter((p, i, all) => all.findIndex((x) => x.item_id === p.item_id) === i).slice(0, 30)
}

/** Another take of one slide; the old picture stays until the new one lands. */
export async function retakeSlide(postId: string, index: number): Promise<Result> {
  const film = await getPost(postId)
  if (film && filmOf(film)) return { error: A_VIDEO }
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
  await updatePost(postId, { images, status: hasPicture(images) ? 'ready' : 'failed', caption: brandsInCaption(post.caption, brandsOn(post.images) ?? [], brandsOn(images) ?? []) })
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
  // A video's caption is about the pieces that lead it, not every piece of every outfit in it.
  // Brand slides added to a post of outfits do not make it a post about brands.
  const outfits = post.images.some((s) => !s.app && !s.cover && !(s.layout && isBrandLayout(s.layout.layout)))
  const brands = outfits ? null : brandsOn(post.images)
  const heroes = filmOf(post) ? post.pieces.filter((p) => p.slot === 'anchor') : []
  const caption = await writeCaption({
    // A film with no pieces is an icon's: it is about her, and its title is "The Icon Edit: her name".
    about: waysOn(post.images) ?? wardrobeOn(post.images) ?? (brands ? brandAbout(post.project_title ?? 'Brands', brands) : heroes.length ? reelAbout(post.project_title ?? 'Untitled', heroes.length, first?.template_name) : filmOf(post) ? iconAbout((post.project_title ?? '').split(': ').slice(1).join(': ') || 'her') : null),
    pieces: heroes.length ? heroes : post.pieces, projectTitle: first?.layout && (layoutDef(first.layout.layout)?.pieces === 1 || layoutDef(first.layout.layout)?.ways) ? null : post.project_title, templateName: first?.template_name ?? null, templateNotes: template?.notes ?? null,
    wordsOnPicture: first?.text ?? null, examples: await captionExamples(), steer: steer?.trim() || null, previous: withoutHashtags(post.caption) || null,
    endsOnApp: endsOnApp(post.images) || post.images[post.images.length - 1]?.layout?.layout === 'wardrobe-style',
  })
  // Other words, the same hashtags: hers may be among them.
  return saveCaption(postId, closeWith(withoutHashtags(caption), hashtagsIn(post.caption).length ? hashtagsIn(post.caption) : chooseHashtags(post), CAPTION_LIMIT))
}

// ─── posting ─────────────────────────────────────────────────────────────────

export async function publishPost(postId: string): Promise<Result> {
  const before = await getPost(postId)
  if (!before) return { error: 'That post is no longer there' }
  if (before.images.some((s) => !s.url)) return { error: 'One picture is not made yet. Try it again or remove it first' }
  const post = await claim(postId, 'posting', ['ready'])
  if (!post) return { error: 'That post is busy or already posted' }
  try {
    const film = filmOf(post)
    const [tags] = await tagsFor([post], await handlesTyped())
    // Nothing goes up without hashtags, even a draft made and sent before this page was next read.
    const caption = closeWith(post.caption, chooseHashtags(post), CAPTION_LIMIT)
    const { mediaId, permalink, untagged } = await publishToInstagram(post.images.map((s) => s.url), caption, film ? { videoUrl: film } : undefined, handlesToSend(tags))
    const error = untagged.length ? `It is on Instagram, but Instagram would not let these be tagged: ${untagged.map((n) => `@${n}`).join(', ')}` : null
    await updatePost(postId, { status: 'posted', ig_media_id: mediaId, ig_permalink: permalink, posted_at: now(), caption, error })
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

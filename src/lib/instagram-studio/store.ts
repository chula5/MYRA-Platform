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
import { cleanLayout, isBrandLayout, isPictureAddress, layoutDef, layoutFewest, layoutPicked, layoutTakes, layoutWants, layoutWords, pieceLine, type PostLayout } from './layouts'
import { themeCaption } from './cover-store'
import { piecesInPhotos } from './look-change'
import { APP_SLIDE_NAME, DEFAULT_APP_SLIDE, appSlideTitle, type AppSlide } from './app-views'
import { creditLook } from './caption-looks'
import { writeCaption } from './caption'
import { piecesForBrandPost, type PostPieces } from './brand-pieces'
import { sameName, sameShopPicture } from './brand-piece-match'
import type { PhotoPiece } from '@/lib/review-photos'
import { iconAbout, reelAbout } from './reel-words'
import { PublishError, getConnection, publishToInstagram, recentAccountCaptions } from './publish'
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

// ─── ready templates ─────────────────────────────────────────────────────────

const layoutImage = (layout: PostLayout, url = ''): PostImage => ({ url, template_id: null, template_name: layoutDef(layout.layout)?.label ?? 'Template', text: layoutWords(layout) || null, layout })

/**
 * A new post in one of MYRA's own layouts (layouts.ts). A layout that shows one look makes a
 * slide for every photograph chosen; the others put them all on the one picture.
 */
export async function createLayoutPost(input: { layout: unknown; photos: { lookId: string; url: string }[]; pieceIds?: string[]; endWithApp?: boolean }): Promise<Result> {
  const base = cleanLayout(input.layout)
  const def = layoutDef(base.layout)
  if (!def?.live) return { error: 'That template is no longer there' }
  const chosen = input.photos.slice(0, layoutTakes(def, CAROUSEL_LIMIT - (input.endWithApp ? 1 : 0)))
  const needs = layoutFewest(def, base.screen)
  if (chosen.length < needs) return { error: needs === 1 ? 'Choose a photograph first' : `This template needs ${needs} photographs` }
  const looks = await Promise.all(chosen.map((p) => getLookPhoto(p.lookId, p.url)))
  if (looks.some((l) => !l)) return { error: 'One of those photos is no longer one of the project\'s photos' }
  const from = looks as NonNullable<(typeof looks)[number]>[]
  const layouts = def.each
    ? chosen.map((p, i) => cleanLayout({ ...base, photos: [p.url], ...(def.numbered && /^look \d+$/i.test(base.title) ? { title: `LOOK ${i + 1}` } : {}), ...(def.names ? { captions: [pieceLine(from[i].pieces)] } : {}) }))
    : [cleanLayout({ ...base, photos: chosen.map((p) => p.url), pieces: def.pieces ? layoutPicked(def, from[0].pieces, input.pieceIds) : [] })]
  const wants = layoutWants(layouts[0])
  if (wants) return { error: wants }
  const images: PostImage[] = []
  try {
    for (const layout of layouts) {
      const url = await uploadImageBytesToCloudinary(await composeLayout(layout), 'image/jpeg', { folder: 'instagram-posts', publicId: `${def.id}-${images.length + 1}-${Date.now()}` })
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
  const only = def.pieces === 1 ? layouts[0].pieces[0]?.image : null
  const pieces = from.flatMap((l) => l.pieces).filter((p, i, all) => (!only || p.image_url === only) && all.findIndex((x) => x.item_id === p.item_id) === i).slice(0, 30)
  const words = layoutWords(layouts[0]) || null
  // The phone on its own has no outfit to write about: the caption is hers.
  const caption = !chosen.length ? '' : oneLook
    ? await writeCaption({ pieces, projectTitle: only ? null : from[0].projectTitle, templateName: def.label, templateNotes: null, wordsOnPicture: words, examples: await captionExamples(), endsOnApp: input.endWithApp })
    : await themeCaption(base.title || from[0].projectTitle, null, from.map((l) => l.pieces))
  const { error } = await db().from('instagram_post').insert({
    look_id: oneLook ? chosen[0].lookId : null, project_id: from[0]?.projectId ?? null, project_title: from[0]?.projectTitle ?? 'The MYRA app', photo_url: chosen[0]?.url ?? images[0].url,
    pieces, images, caption, status: 'ready',
  })
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : {}
}

/** The brands a brand post shows, in the order they come; null for any other post. */
function brandsOn(images: PostImage[]): string[] | null {
  const slides = images.map((s) => s.layout).filter((l): l is PostLayout => !!l && isBrandLayout(l.layout) && l.layout !== 'brand-cover')
  if (!slides.length) return null
  return Array.from(new Set(slides.flatMap((l) => (l.captions.some(Boolean) ? l.captions.filter(Boolean) : [l.title])).filter(Boolean)))
}

const brandAbout = (title: string, brands: string[]) => `The post: a carousel called "${title}" that introduces these brands, one a slide: ${brands.join(', ')}. The pictures are the brands' own. There is no outfit to describe and there may be no pieces. Write one or two short lines, then every brand's name on its own line in capitals, in this order, spelt exactly so. You are given nothing about the brands but their names: say nothing about where they are from, who designs them, what they cost or how well known they are, and make no claim that depends on it.`

/**
 * A post about brands: a cover and a slide for each, drawn from the brands' own pictures. The
 * slides arrive as they stand on the BRANDS tab; nothing is taken from an outfit of ours.
 */
export async function createBrandPost(input: { title: string; slides: unknown[]; endWithApp?: boolean }): Promise<Result> {
  const layouts = input.slides.filter((s) => isBrandLayout((s as { layout?: unknown } | null)?.layout)).map(cleanLayout)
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
  const pieces: PhotoPiece[] = stock.items.map((i) => ({
    item_id: i.item_id, image_url: i.image_url ?? '', name: i.product_name, price: i.price_gbp ? `£${Math.round(i.price_gbp).toLocaleString('en-GB')}` : '', slot: i.item_type,
    brand: layouts.flatMap((l) => l.pieces).find((p) => sameShopPicture(p.image, i.image_url) || sameName(p.name, i.product_name))?.brand ?? null,
  }))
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
  const brands = brandsOn(images) ?? []
  const caption = await writeCaption({ about: brandAbout(title, brands), pieces: [], projectTitle: null, templateName: null, templateNotes: null, wordsOnPicture: title, examples: await captionExamples(), endsOnApp: input.endWithApp })
  const { error } = await db().from('instagram_post').insert({ project_title: title, photo_url: images[0].url, pieces, images, caption: caption || brands.map((b) => b.toUpperCase()).join('\n'), status: 'ready' })
  return error ? { error: missing(error.message) ? SETUP_HINT : error.message } : {}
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
  post.images = post.images.map((s, i) => (i === index ? layoutImage(layout, s.url) : s))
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
  if (old === to.url) return back('That is the photograph already there')
  const photos = was.photos.map((u, i) => (i === at ? to.url : u))
  // A layout that shows a look's pieces shows the new look's; one that names them names the new ones.
  const layout = cleanLayout({
    ...was, photos,
    pieces: def.pieces && at === 0 ? layoutPicked(def, coming.pieces) : was.pieces,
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
  const only = def.pieces === 1 ? layout.pieces[0]?.image : null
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
  post.images = post.images.map((s, i) => (i === index ? layoutImage(layout, s.url) : s))
  await updatePost(postId, { pieces: post.pieces, photo_url: post.photo_url, look_id: post.look_id, caption: post.caption })
  return fillSlide(post, index)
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
  // A video's caption is about the pieces that lead it, not every piece of every outfit in it.
  const brands = brandsOn(post.images)
  const heroes = filmOf(post) ? post.pieces.filter((p) => p.slot === 'anchor') : []
  const caption = await writeCaption({
    // A film with no pieces is an icon's: it is about her, and its title is "The Icon Edit: her name".
    about: brands ? brandAbout(post.project_title ?? 'Brands', brands) : heroes.length ? reelAbout(post.project_title ?? 'Untitled', heroes.length, first?.template_name) : filmOf(post) ? iconAbout((post.project_title ?? '').split(': ').slice(1).join(': ') || 'her') : null,
    pieces: heroes.length ? heroes : post.pieces, projectTitle: first?.layout && layoutDef(first.layout.layout)?.pieces === 1 ? null : post.project_title, templateName: first?.template_name ?? null, templateNotes: template?.notes ?? null,
    wordsOnPicture: first?.text ?? null, examples: await captionExamples(), steer: steer?.trim() || null, previous: post.caption || null,
    endsOnApp: endsOnApp(post.images),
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
    const film = filmOf(post)
    const { mediaId, permalink } = await publishToInstagram(post.images.map((s) => s.url), post.caption, film ? { videoUrl: film } : undefined)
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

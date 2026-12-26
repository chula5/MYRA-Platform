// INSTAGRAM STUDIO — which brands are tagged on each slide. Pure.
//
// A tag points at a real account in public, so a name is never guessed: it comes from the link
// on the brand's own website (brand-handles.ts) or from her typing it on a post. A brand with
// neither is shown as missing and is not tagged. What she changes is kept on the slide, by brand.

import type { PostImage, StudioPost } from './types'
import { isBrandLayout } from './layouts'
import { BRAND_HANDLES } from './brand-handles'

/** One brand on one slide. `handle` is null when its Instagram name is not known. */
export interface SlideTag { brand: string; handle: string | null; off: boolean }
/** What she has changed about a slide's tags, by brand key. */
export interface TagEdits { off?: string[]; handles?: Record<string, string> }
/** As Instagram takes it; x and y are parts of the picture's width and height. */
export interface UserTag { username: string; x: number; y: number }

type Post = Pick<StudioPost, 'images' | 'pieces' | 'look_id'>

/** Instagram's limit for one post. */
export const TAG_LIMIT = 20

export const brandKey = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/[^a-z0-9]/g, '')

/** "@Lemaire_Official " or a profile's address, as the bare name; null when it cannot be one. */
export function cleanHandle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase()
  return /^[a-z0-9._]{1,30}$/.test(name) && /[a-z0-9]/.test(name) && !name.endsWith('.') ? name : null
}

const own = (o: Record<string, string> | undefined, k: string) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined)

/** Every name she has typed on any post, so she is asked for a brand's once. Newest post first. */
export function typedHandles(posts: { images: PostImage[] | null }[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of posts) for (const s of p.images ?? []) for (const [k, v] of Object.entries(s.tag_edits?.handles ?? {})) {
    const h = cleanHandle(v)
    if (h && !own(out, k)) out[k] = h
  }
  return out
}

const unique = (names: (string | null | undefined)[]) => {
  const seen = new Set<string>()
  return names.map((n) => (n ?? '').trim()).filter((n) => { const k = brandKey(n); return !!k && !seen.has(k) && !!seen.add(k) })
}

/** The photographs on a slide: its template's, or the slide itself when it is a plain photo. */
export const photosOnSlide = (s: PostImage): string[] => (s.app || s.cover || s.phone || s.video_url ? [] : s.layout ? (isBrandLayout(s.layout.layout) ? [] : s.layout.photos) : s.template_id || !s.url ? [] : [s.photo || s.url])

/** The brands a slide shows. `shown`: the item ids worn in each photograph, where that is known. */
export function brandsOnSlide(post: Post, slide: PostImage, shown: Map<string, string[]> = new Map()): string[] {
  const all = post.pieces ?? []
  if (slide.video_url) return unique(all.map((p) => p.brand))
  if (slide.app || slide.cover || slide.phone) return []
  const l = slide.layout
  if (l?.layout === 'brand-cover') return []
  if (l && isBrandLayout(l.layout)) return unique(l.captions.some(Boolean) ? l.captions : [l.title])
  // Her own templates are always a picture of the post's one outfit.
  if (!l && slide.template_id) return unique(all.map((p) => p.brand))
  const photos = photosOnSlide(slide)
  const worn = new Set(photos.flatMap((u) => shown.get(u) ?? []))
  // Where a photograph's outfit is not known, the post's pieces are only certain to be on this
  // slide when the post is one outfit, or this is its only slide with photographs.
  const certain = !!post.look_id || post.images.filter((s) => photosOnSlide(s).length).length === 1
  const inPhotos = !photos.length ? [] : photos.every((u) => shown.get(u)?.length) || !certain ? all.filter((p) => worn.has(p.item_id)) : all
  return unique([...(l?.pieces ?? []).map((p) => p.brand), ...inPhotos.map((p) => p.brand)])
}

export function tagsOnSlide(post: Post, slide: PostImage, shown?: Map<string, string[]>, typed: Record<string, string> = {}): SlideTag[] {
  const off = new Set(slide.tag_edits?.off ?? [])
  return brandsOnSlide(post, slide, shown).map((brand) => {
    const k = brandKey(brand)
    return { brand, handle: cleanHandle(own(slide.tag_edits?.handles, k)) ?? cleanHandle(own(typed, k)) ?? own(BRAND_HANDLES, k) ?? null, off: off.has(k) }
  })
}

/** The accounts to tag on each slide, never more than Instagram takes for the whole post. */
export function handlesToSend(tags: SlideTag[][]): string[][] {
  let left = TAG_LIMIT
  return tags.map((slide) => {
    const names = Array.from(new Set(slide.filter((t) => t.handle && !t.off).map((t) => t.handle!))).slice(0, left)
    left -= names.length
    return names
  })
}

/** Laid out in twos up from the bottom, so no name sits on another. */
export function placeTags(names: string[]): UserTag[] {
  const step = Math.min(0.09, 0.8 / Math.max(Math.ceil(names.length / 2), 1))
  return names.map((username, i) => {
    const alone = names.length % 2 === 1 && i === names.length - 1
    return { username, x: alone ? 0.5 : i % 2 ? 0.72 : 0.28, y: Number((0.9 - Math.floor(i / 2) * step).toFixed(3)) }
  })
}

/** The accounts Instagram named in a refusal ("cannot be accessed: a, b"). */
export function refusedNames(message: string): string[] {
  const m = /cannot be accessed:\s*(.+)$/i.exec(message)
  return m ? m[1].split(/[,\s]+/).map((n) => cleanHandle(n.replace(/\.$/, ''))).filter((n): n is string => !!n) : []
}

/** A slide's edits with one brand changed. */
export function editTags(was: TagEdits | null | undefined, brand: string, patch: { off?: boolean; handle?: string | null }): TagEdits {
  const k = brandKey(brand)
  const off = new Set(was?.off ?? [])
  if (patch.off === true) off.add(k)
  if (patch.off === false || patch.handle) off.delete(k)
  return { off: Array.from(off), handles: { ...(was?.handles ?? {}), ...(patch.handle ? { [k]: patch.handle } : {}) } }
}

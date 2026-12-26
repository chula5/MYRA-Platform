// INSTAGRAM STUDIO — one post's slides put into another. Pure, so the page and the server agree
// on what will fit before anything is drawn or saved.

import { CAROUSEL_LIMIT, type PostImage } from './types'

const last = (s: PostImage | undefined) => !!s?.app?.button

/** Whether a slide can go into another post: made, not a film, not the download slide a post ends on. */
export const canJoin = (s: PostImage) => !!s.url && !s.video_url && !last(s)
/** A cover belongs to the post it opens: left behind unless she ticks it. */
export const isCover = (s: PostImage) => !!s.cover || s.layout?.layout === 'brand-cover'

/** How many more slides a post takes. */
export const roomIn = (images: PostImage[]) => Math.max(0, CAROUSEL_LIMIT - images.length)

/** The slides after those already there, the download slide staying last. */
export function joinSlides(into: PostImage[], add: PostImage[]): PostImage[] {
  const at = last(into[into.length - 1]) ? into.length - 1 : into.length
  return [...into.slice(0, at), ...add, ...into.slice(at)]
}

/**
 * The caption with the brands that came in. Under the last brand already named on a line of its
 * own, or after everything when there is none; her words are never changed.
 */
export function captionWith(caption: string, names: string[], already: string[] = []): string {
  const lines = caption.split('\n')
  const key = (s: string) => s.toLowerCase().trim()
  const here = new Set(lines.map(key))
  const fresh = names.filter((n, i) => n.trim() && !here.has(key(n)) && names.findIndex((x) => key(x) === key(n)) === i).map((n) => n.toUpperCase())
  if (!fresh.length) return caption
  const old = new Set(already.map(key))
  let at = -1
  lines.forEach((l, i) => { if (old.has(key(l))) at = i })
  if (at >= 0) return [...lines.slice(0, at + 1), ...fresh, ...lines.slice(at + 1)].join('\n')
  return caption.trim() ? `${caption.trimEnd()}\n\n${fresh.join('\n')}` : fresh.join('\n')
}

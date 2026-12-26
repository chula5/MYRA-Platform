// INSTAGRAM STUDIO — 3 WAYS: the themes to start from, the occasions, and the shapes the page
// and the server share. No server code here.

import type { PhotoPiece } from '@/lib/review-photos'
import type { ReviewItem } from '@/app/admin/outfit-review/actions'

export interface WaysTheme {
  id: string
  title: string
  /** What MYRA looks for in the library. */
  ask: string
  /** The three outfits, until she changes them. */
  occasions: [string, string, string]
  /** Set when the three are all for the same sort of day: they are dressed for it and carry no occasions. */
  mood?: string
}
/** What the three are called when they carry no occasions. */
export const WAYS_PLAIN = ['WAY 1', 'WAY 2', 'WAY 3']

/** Three good outfits, but none for one of the occasions MYRA chose itself: they become three ways with no occasions, a different occasion first in each. Null when they stand as they are. */
export function plainInstead<T extends { way_label: string | null }>(looks: T[], occasions: string[]): T[] | null {
  if (looks.length < 3 || occasions.every((o) => looks.some((l) => l.way_label === o))) return null
  const rows = occasions.map((o) => looks.filter((l) => l.way_label === o)), order: T[] = []
  for (let n = 0; order.length < looks.length; n++) for (const r of rows) if (r[n]) order.push(r[n])
  return order.map((l, i) => ({ ...l, way_label: WAYS_PLAIN[i % 3] }))
}

/** The occasions MYRA has a recipe for (lib/occasion-styling reads each of them). */
export const OCCASIONS = ['The office', 'The weekend', 'Dinner', 'Lunch', 'Party', 'Office party', 'With the girls', 'The theatre', 'Wedding', 'Country weekend', 'Christmas Day', 'New Year\u2019s Eve'] as const

export const WAYS_THEMES: WaysTheme[] = [
  { id: 'midi-skirt', title: 'THE MIDI SKIRT', ask: 'midi skirt', occasions: ['The office', 'The weekend', 'Dinner'] },
  { id: 'leather-skirt', title: 'THE LEATHER SKIRT', ask: 'leather skirt', occasions: ['The office', 'The weekend', 'With the girls'] },
  { id: 'sequin-skirt', title: 'THE SEQUIN SKIRT', ask: 'sequin skirt', occasions: ['Office party', 'New Year\u2019s Eve', 'The weekend'], mood: 'Party' },
  { id: 'satin-skirt', title: 'THE SATIN SKIRT', ask: 'satin skirt', occasions: ['The office', 'Lunch', 'Party'] },
  { id: 'wide-leg', title: 'THE WIDE LEG TROUSER', ask: 'wide leg trousers', occasions: ['The office', 'The weekend', 'Dinner'] },
  { id: 'straight-jean', title: 'THE STRAIGHT JEAN', ask: 'straight jeans', occasions: ['The weekend', 'Lunch', 'With the girls'] },
  { id: 'white-shirt', title: 'THE WHITE SHIRT', ask: 'white shirt', occasions: ['The office', 'The weekend', 'Dinner'] },
  { id: 'silk-blouse', title: 'THE SILK BLOUSE', ask: 'silk blouse', occasions: ['The office', 'Lunch', 'The theatre'] },
  { id: 'grey-knit', title: 'THE GREY KNIT', ask: 'grey knit', occasions: ['The weekend', 'The office', 'Lunch'] },
  { id: 'slip-dress', title: 'THE SLIP DRESS', ask: 'slip dress', occasions: ['Lunch', 'Dinner', 'Party'] },
  { id: 'blazer', title: 'THE BLAZER', ask: 'blazer', occasions: ['The office', 'The weekend', 'Dinner'] },
  { id: 'long-coat', title: 'THE LONG COAT', ask: 'long coat', occasions: ['The office', 'Country weekend', 'The theatre'] },
]

/** The labels her posts lead with, in her order (2026-12-24: "do Liberowe, jacques wei, dries, marni, items first and then do ME&Em"). */
export const WAYS_LABELS = ['Liberowe', 'Jacques Wei', 'Dries Van Noten', 'Marni', 'ME+EM']

/** Pieces from her labels first, then labels that have not had a post, then the rest; in each, the order they came. */
export function byLabel<T extends { brand?: { name?: string | null } | null }>(items: T[], featured: Set<string>): T[] {
  const key = (s?: string | null) => String(s ?? '').toLowerCase()
  const lead = WAYS_LABELS.map(key)
  const rank = (i: T) => { const k = key(i.brand?.name), at = lead.indexOf(k); return at >= 0 ? at : featured.has(k) ? lead.length + 1 : lead.length }
  return items.map((i, n) => ({ i, n, r: rank(i) })).sort((a, b) => a.r - b.r || a.n - b.n).map((x) => x.i)
}

/** The most posts one press starts, and the most pieces she can choose from the wall at once. */
export const WAYS_MOST = 6
export const WALL_MOST = 12

/** What the wall is sorted into. */
export const WALL_KINDS = [
  { id: '', title: 'EVERYTHING' }, { id: 'skirt', title: 'SKIRTS' }, { id: 'dress', title: 'DRESSES' }, { id: 'jacket', title: 'JACKETS' }, { id: 'coat', title: 'COATS' },
  { id: 'top', title: 'TOPS' }, { id: 'knitwear', title: 'KNITS' }, { id: 'trousers', title: 'TROUSERS' }, { id: 'jeans', title: 'JEANS' },
] as const
const KIND_TYPES: Record<string, string[]> = { jacket: ['jacket', 'blazer', 'gilet'], coat: ['coat', 'trench', 'cape'], top: ['top', 'shirt', 'blouse', 't-shirt', 'corset', 'bodysuit'], trousers: ['trousers', 'shorts'] }
export const ofKind = (itemType: string, kind: string) => !kind || (KIND_TYPES[kind] ?? [kind]).includes(itemType)

/** One from each label in turn, in the order the labels first come. */
export function inTurnByLabel<T extends { brand?: { name?: string | null } | null }>(items: T[]): T[] {
  const by = new Map<string, T[]>()
  for (const i of items) { const k = String(i.brand?.name ?? ''); by.set(k, [...(by.get(k) ?? []), i]) }
  const rows = Array.from(by.values()), out: T[] = []
  for (let n = 0; out.length < items.length; n++) for (const r of rows) if (r[n]) out.push(r[n])
  return out
}

/** The wall: every other piece is from her labels while they last, each label in turn. `items` come newest first. */
export function wallOrder<T extends { brand?: { name?: string | null } | null }>(items: T[], featured: Set<string>): T[] {
  const lead = new Set(WAYS_LABELS.map((l) => l.toLowerCase()))
  const own = (i: T) => lead.has(String(i.brand?.name ?? '').toLowerCase())
  const hers = inTurnByLabel(byLabel(items.filter(own), featured)), rest = inTurnByLabel(byLabel(items.filter((i) => !own(i)), featured))
  const out: T[] = []
  for (let n = 0; n < Math.max(hers.length, rest.length); n++) { if (hers[n]) out.push(hers[n]); if (rest[n]) out.push(rest[n]) }
  return out
}

/** Three occasions a piece can honestly do, when she leaves it to MYRA: how dressy it is decides. */
export function occasionsFor(it: { item_type?: string | null; product_name?: string | null; material_formality?: unknown }): [string, string, string] {
  const name = String(it.product_name ?? '').toLowerCase(), f = Number(it.material_formality ?? 3)
  if (f >= 4 || /\b(sequin|sequins|sequined|velvet|satin|lace|embellished|gown|taffeta|organza|crystal|feather)\b/.test(name)) return ['Dinner', 'Party', 'The theatre']
  if (f <= 2 || it.item_type === 'jeans' || it.item_type === 't-shirt') return ['The weekend', 'Lunch', 'With the girls']
  return ['The office', 'The weekend', 'Dinner']
}

export interface WaysLook {
  lookId: string
  pieces: PhotoPiece[]
  /** She (or MYRA, for this post) chose it and its photograph was asked for. */
  chosen: boolean
  photo: string | null
  shooting: boolean
  shootError: string | null
  /** MYRA has looked at the photos and it passed every check. */
  checked?: boolean
}
export interface WaysPost {
  key: string
  projectId: string
  index: number
  piece: PhotoPiece
  title: string
  /** The occasions in order, each with the outfits MYRA built for it, best first. */
  ways: { occasion: string; looks: WaysLook[] }[]
  /** The Instagram posts made from it: the photographs in each, and its template. */
  made: { postId: string; layout: string; photos: string[]; /** It is on Instagram: never changed. */ posted?: boolean }[]
}
export interface WaysRun {
  projectId: string
  title: string
  status: string
  error: string | null
  createdAt: string
  planned: number
  tried: number
  /** Pieces MYRA could not make three good outfits for, and why. */
  notes: string[]
  posts: WaysPost[]
}
/** A piece the search found; `styled` when it has been styled three ways before. */
export interface WaysFound extends PhotoPiece { styled: boolean }

/** What puts a change back: the pieces an outfit had, or which outfits go and which return. */
export interface WaysUndo { /** An outfit she turned down. */ restore?: string; lookId?: string; items?: ReviewItem[]; drop?: string[]; bring?: string[] }

/** The templates a post can be made in. The look sheet is hers ("I only want this one mainly"). */
export const WAYS_LAYOUTS = ['ways-sheet', 'ways-row'] as const
export type WaysLayout = (typeof WAYS_LAYOUTS)[number]

/** The post these photographs are already in; in this template, when one is named. */
export const madeWith = (post: Pick<WaysPost, 'made'>, photos: (string | null | undefined)[], layout?: string): string | null =>
  post.made.find((m) => (!layout || m.layout === layout) && photos.length === 3 && photos.every((u) => !!u && m.photos.includes(u)))?.postId ?? null

/** The post in this template these outfits can take the place of: the piece's own, not yet on Instagram. */
export const madeInstead = (post: Pick<WaysPost, 'made'>, photos: (string | null | undefined)[], layout: string): string | null =>
  madeWith(post, photos, layout) ? null : post.made.find((m) => m.layout === layout && !m.posted)?.postId ?? null

/** The outfit an arrow goes to: the next one no other way of the post is showing. */
export function flick(looks: WaysLook[], at: string | undefined, by: 1 | -1, taken: string[] = []): string | null {
  const free = looks.filter((l) => l.lookId === at || !taken.includes(l.lookId))
  const i = free.findIndex((l) => l.lookId === at)
  return free.length ? free[(Math.max(0, i) + by + free.length) % free.length].lookId : null
}

export interface WaysState { /** Pence spent today on checking outfits, and the most a day may cost. */ spent?: { pence: number; limit: number }; runs: WaysRun[]; shootsHere: boolean; error?: string }

/** The look a way uses: the one she is looking at, else the one chosen last, else MYRA's first. */
export const chosenLook = (looks: WaysLook[], shown?: string): WaysLook | null => looks.find((l) => l.lookId === shown) ?? looks.find((l) => l.chosen) ?? looks[0] ?? null

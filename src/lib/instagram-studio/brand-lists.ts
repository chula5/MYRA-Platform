// INSTAGRAM STUDIO — the lists brands are picked from on the BRANDS tab.
//
// Chloe, 2026-12-25: "it needs to be a lot easier, like select brand from brand topics or price
// points or niches… create different type of lists and I can select them".
//
// A brand is on a list by what MYRA already knows of it: its style is its onboarding group
// (brand-groups.ts), its price the bracket written by hand for it (brand-families.ts), and only
// where neither names it are its picker group, its middle price and its main kind of piece used.
// Chosen lists narrow each other: within one row any will do, across rows all must hold.
// No server code here, so the page can import it.

import { BRAND_GROUPS } from '@/app/onboarding/brand-groups'
import { brandBracket, brandFamily, familyKey, familyName, type Bracket } from '@/lib/brand-families'
import { cleanLayout, layoutDef, type LayoutId, type PostLayout } from './layouts'

export interface BrandRow {
  brand_id: string; name: string; aliases?: string[] | null; picker_group?: string | null
  core_category?: string | null; median_price_overall?: number | string | null; vector_item_count?: number | null; created_at?: string | null
}
export interface ShelfBrand {
  id: string
  name: string
  style: string | null
  price: Bracket | null
  makes: string
  /** What MYRA carries most of from a clothing label. */
  best: string | null
  known: boolean
  fresh: boolean
  pictures: string[]
}

/** Shops, not labels: nothing to introduce. */
const NOT_LABELS = new Set(['preloved', 'rental'])
/** Groups that say what a label makes rather than how it dresses. */
const KINDS: Record<string, string> = { finish: 'bags', shoes: 'shoes', jewellery: 'jewellery', hats: 'accessories' }
const FRESH_MS = 60 * 86_400_000

const bracketOf = (median: number): Bracket => (median < 150 ? 1 : median < 400 ? 2 : median < 900 ? 3 : 4)
const plainName = (name: string) => name.replace(/\.(com|co\.uk|co|net)$/i, '').trim()

/** Every row that is this label: the name, one of its other names, or the group's spelling of it. */
export function labelRows<R extends { name: string; aliases?: string[] | null }>(rows: R[], name: string): R[] {
  const key = familyKey(name), canon = familyName(name)
  if (!key) return []
  const same = rows.filter((r) => familyKey(plainName(r.name)) === key || (r.aliases ?? []).some((a) => familyKey(a) === key) || (!!canon && familyName(r) === canon))
  // "Tove" is TOVE Studio in the library.
  return same.length || key.length <= 3 ? same : rows.filter((r) => familyKey(r.name).startsWith(key))
}

/** The library's rows as brands to choose from: one for each label, its fullest row standing for it. */
export function shelfOf(rows: BrandRow[], now = Date.now()): (Omit<ShelfBrand, 'pictures'> & { ids: string[] })[] {
  const by = new Map<string, BrandRow[]>()
  for (const r of rows) {
    const key = familyKey(familyName(r) ?? plainName(r.name))
    if (key) by.set(key, [...(by.get(key) ?? []), r])
  }
  const known = new Set(BRAND_GROUPS.flatMap((g) => [...g.brands, ...(g.key === 'designer' ? g.more ?? [] : [])]).map(familyKey))
  const out = Array.from(by.entries()).map(([key, all]) => {
    const [main] = [...all].sort((a, b) => Number(b.vector_item_count ?? 0) - Number(a.vector_item_count ?? 0))
    const group = brandFamily(main) ?? (BRAND_GROUPS.some((g) => g.key === main.picker_group) ? main.picker_group! : null)
    const core = main.core_category ?? null
    const makes = (group && KINDS[group]) || (!group && ['bags', 'shoes', 'jewellery', 'accessories'].includes(core ?? '') ? core! : 'clothing')
    const median = Number(main.median_price_overall ?? 0)
    return {
      id: main.brand_id, ids: all.map((r) => r.brand_id), name: familyName(main) ?? plainName(main.name), group,
      style: group && !KINDS[group] ? group : null, price: brandBracket(main) ?? (median > 0 ? bracketOf(median) : null), makes,
      best: makes === 'clothing' && ['dresses', 'outerwear', 'tops', 'bottoms'].includes(core ?? '') ? core : null,
      known: known.has(key),
      fresh: all.every((r) => !!r.created_at && now - new Date(r.created_at).getTime() < FRESH_MS),
    }
  })
  return out.filter((b) => !b.group || !NOT_LABELS.has(b.group)).map(({ group: _group, ...b }) => b).sort((a, b) => a.name.localeCompare(b.name))
}

export interface BrandList { id: string; label: string; /** How a post with this list alone is called: "5 SCANDI BRANDS". */ word: string; has: (b: ShelfBrand) => boolean }
const WORDS: Record<string, string> = { quiet_luxury: 'MINIMALIST', tailoring: 'POLISHED', romantic: 'ROMANTIC', contemporary: 'COLOURFUL', designer: 'LUXURY', california: 'CALIFORNIA' }
const style = BRAND_GROUPS.filter((g) => !KINDS[g.key] && !NOT_LABELS.has(g.key)).map((g): BrandList => ({ id: `style:${g.key}`, label: g.name, word: WORDS[g.key] ?? g.name.toUpperCase(), has: (b) => b.style === g.key }))
const price = (['High street', 'Contemporary', 'Designer', 'Luxury'] as const).map((label, i): BrandList => ({ id: `price:${i + 1}`, label, word: label.toUpperCase(), has: (b) => b.price === i + 1 }))
const list = (id: string, label: string, word: string, has: BrandList['has']): BrandList => ({ id, label, word, has })

export const BRAND_LIST_ROWS: { id: string; label: string; lists: BrandList[] }[] = [
  { id: 'style', label: 'STYLE', lists: style },
  { id: 'price', label: 'PRICE', lists: price },
  { id: 'niche', label: 'HOW WELL KNOWN', lists: [
    list('niche:small', 'Niche', 'NICHE', (b) => !b.known),
    list('niche:known', 'Well known', '', (b) => b.known),
    list('niche:fresh', 'New to MYRA', 'NEW', (b) => b.fresh),
  ] },
  { id: 'makes', label: 'WHAT THEY MAKE', lists: [
    list('makes:clothing', 'Clothing', 'CLOTHING', (b) => b.makes === 'clothing'),
    list('makes:bags', 'Bags', 'BAG', (b) => b.makes === 'bags'),
    list('makes:shoes', 'Shoes', 'SHOE', (b) => b.makes === 'shoes'),
    list('makes:jewellery', 'Jewellery', 'JEWELLERY', (b) => b.makes === 'jewellery'),
    list('makes:accessories', 'Hats and belts', 'ACCESSORY', (b) => b.makes === 'accessories'),
  ] },
  { id: 'best', label: 'MYRA HAS MOST OF THEIR', lists: [
    list('best:dresses', 'Dresses', 'DRESS', (b) => b.best === 'dresses'),
    list('best:outerwear', 'Coats and jackets', 'COAT', (b) => b.best === 'outerwear'),
    list('best:tops', 'Tops and knits', 'KNITWEAR AND TOP', (b) => b.best === 'tops'),
    list('best:bottoms', 'Skirts and trousers', 'SKIRT AND TROUSER', (b) => b.best === 'bottoms'),
  ] },
]
const ALL = BRAND_LIST_ROWS.flatMap((r) => r.lists)

/** The brands on the chosen lists, and with these letters in their name. */
export function onLists(brands: ShelfBrand[], chosen: string[], q = ''): ShelfBrand[] {
  const rows = BRAND_LIST_ROWS.map((r) => r.lists.filter((l) => chosen.includes(l.id))).filter((r) => r.length)
  const letters = familyKey(q)
  return brands.filter((b) => (!letters || familyKey(b.name).includes(letters)) && rows.every((r) => r.some((l) => l.has(b))))
}

/** "5 SCANDI BRANDS": what the post is called until she writes her own title. */
export function listTitle(count: number, chosen: string[]): string {
  const words = ALL.filter((l) => chosen.includes(l.id) && l.word)
  // Two lists of one row ("Scandi" and "Parisian") name neither.
  const rows = BRAND_LIST_ROWS.map((r) => words.filter((w) => r.lists.includes(w))).filter((r) => r.length === 1).map((r) => r[0].word)
  const word = rows.filter((w) => w !== 'CLOTHING')[0] ?? ''
  return `${count} ${word ? `${word} ` : ''}${count === 1 ? 'BRAND' : 'BRANDS'}`
}

// ─── a brand's slides, filled from its own pictures ──────────────────────────

export interface Shot { url: string; name: string }
/** A brand's pictures in the order they are worth using: photographs first, and pieces that stand alone. */
export interface Ranked { photos: Shot[]; alone: Shot[] }

/** The slide in this style with the brand's pictures in its places; `turn` moves on to the next ones. */
export function filled(layout: LayoutId, brand: string, from: Ranked, turn = 0, words: Partial<PostLayout> = {}): PostLayout {
  const def = layoutDef(layout)!
  const take = <T,>(all: T[], n: number, start: number) => Array.from({ length: Math.min(n, all.length) }, (_, i) => all[(start + i) % all.length])
  const pieces = def.pieces ? take(from.alone, Math.min(2, def.pieces), turn * 2) : []
  // A piece laid on the slide is not also the photograph under it.
  const photos = from.photos.filter((p) => !pieces.some((x) => x.url === p.url))
  return cleanLayout({
    layout, title: brand, kicker: '', ...words, captions: [],
    photos: take(photos, def.photos, turn * def.photos).map((p) => p.url),
    pieces: pieces.map((p) => ({ image: p.url, name: p.name, brand, price: '' })),
  })
}

/** The post about one brand: every style, each on pictures of its own. `on`: in the post from the start. */
export const ONE_BRAND: { layout: LayoutId; on: boolean }[] = [
  { layout: 'brand-cover', on: true }, { layout: 'brand-collage', on: true }, { layout: 'brand-over', on: true },
  { layout: 'brand-four', on: true }, { layout: 'brand-name', on: false }, { layout: 'brand-side', on: false },
]
export function oneBrand(brand: string, from: Ranked): { l: PostLayout; on: boolean }[] {
  let used = 0
  return ONE_BRAND.map(({ layout, on }) => {
    const rest: Ranked = { photos: from.photos.length ? [...from.photos.slice(used % from.photos.length), ...from.photos.slice(0, used % from.photos.length)] : [], alone: layout === 'brand-over' && from.alone.length > 2 ? [...from.alone.slice(2), ...from.alone.slice(0, 2)] : from.alone }
    const l = filled(layout, brand, rest, 0, layout === 'brand-cover' ? { kicker: 'YOU NEED TO KNOW' } : {})
    used += l.photos.length
    return { l, on }
  })
}

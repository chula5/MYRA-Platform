// SIMILAR PIECES — which pieces in the library are really like this one.
//
// The piece sheet used to take any 700 pieces of the same type and order them
// by the cosine of their taste vectors alone. Most of the library is kept by
// Brand Watch before its dimensions are scored, so those vectors are nearly
// all defaults: a camel faux-fur coat at £385 sat next to a red toile
// housecoat and a £1,850 shearling, and a brown gingham midi kilt next to a
// floral mini (Chloe, 2026-12-13).
//
// So likeness is read from everything MYRA knows about a piece, each part on
// its own terms, and a part she does not know counts as "unknown", never as a
// match:
//
//   CLOTH    fur with fur, leather with leather — read off the label and name
//   STYLE    the words a shop names a cut with: kilt, pleated, car coat, v neck
//   COLOUR   the colour read from the photograph (colour_hex) before the tag
//   PATTERN  plain with plain, check with check
//   SHAPE    the scored dimensions and the taste vector, when both are scored
//   PRICE    the same money first: pieces far above or below wait at the back
//   BRAND    the same kind of label (family, price bracket, her own labels)
//
// Pure functions, so the rules can be tested without a database.

import { itemPseudoVector, brandCosine } from './brand-affinity'
import { brandBracket, brandFamily } from './brand-families'
import { MATERIAL_TERMS } from './search-taxonomy'

export interface SimilarRow {
  item_id: string
  product_name?: string | null
  item_type?: string | null
  colour_family?: string | null
  colour_hex?: string | null
  material_category?: string | null
  material_primary?: string | null
  pattern?: number | null
  length?: number | null
  fit?: number | null
  price_gbp?: number | string | null
  brand_id?: string | null
  brand?: { name?: string | null } | null
  [k: string]: unknown
}

const word = (hay: string, w: string) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i').test(hay)
const textOf = (it: SimilarRow) => `${it.product_name ?? ''} ${it.material_primary ?? ''}`.toLowerCase()

// ── cloth ────────────────────────────────────────────────────────────────────

/** Cloths that read as one thing to the eye. */
const CLOTH_GROUP: Record<string, string> = {
  fur: 'fur', shearling: 'fur', leather: 'leather', suede: 'suede', denim: 'denim', velvet: 'velvet',
  sequin: 'sequin', feather: 'feather', lace: 'lace', silk: 'silk', satin: 'silk', chiffon: 'sheer', organza: 'sheer', mesh: 'sheer',
  wool: 'wool', cashmere: 'wool', knit: 'knit', crochet: 'knit', tweed: 'tweed', jersey: 'jersey', cotton: 'cotton', linen: 'linen',
}
/** A piece IS these cloths: a fur coat is like other fur coats before it is like anything else. */
const IDENTITY = new Set(['fur', 'leather', 'suede', 'denim', 'velvet', 'sequin', 'feather', 'lace', 'tweed'])

/** Where a cloth is only a detail of the piece. */
const DETAIL = 'collar|trim|trims|trimmed|cuff|cuffs|lined|lining|panel|panels|detail|patch|hem|belt|strap|pocket|pockets|hood|lapel|piping'

export function clothsOf(it: SimilarRow): Set<string> {
  const t = textOf(it)
  const out = new Set<string>()
  for (const [family, terms] of Object.entries(MATERIAL_TERMS)) {
    const group = CLOTH_GROUP[family]
    if (group && terms.some((term) => word(t, term))) out.add(group)
  }
  // "Wool shearling" is a shearling; "faux leather" is leather to the eye.
  if (out.has('fur')) out.delete('wool')
  // A wool coat with a faux-fur collar is a wool coat: a cloth named only as a
  // trimming is not what the piece is made of.
  for (const g of Array.from(out)) {
    if (!IDENTITY.has(g)) continue
    const terms = Object.entries(MATERIAL_TERMS).filter(([fam]) => CLOTH_GROUP[fam] === g).flatMap(([, ts]) => ts)
    const hits = terms.filter((term) => word(t, term))
    // The terms are plain words (letters, spaces, accents): safe inside a pattern as they are.
    const trimmed = (term: string) => new RegExp(`${term}[a-z -]{0,14}\\b(${DETAIL})\\b|\\b(${DETAIL})\\b[a-z -]{0,10}${term}|\\bwith\\b[^|]*${term}`, 'i').test(t)
    if (hits.length && hits.every(trimmed)) out.delete(g)
  }
  return out
}

// ── style words ──────────────────────────────────────────────────────────────

/** Each row is one idea and the ways a shop writes it. */
const STYLE: Record<string, string[]> = {
  pleated: ['pleated', 'pleat', 'pleats', 'plisse', 'plissé', 'kilt'], kilt: ['kilt'], pencil: ['pencil'], wrap: ['wrap', 'wrapped'],
  aline: ['a-line', 'a line'], slip: ['slip'], tiered: ['tiered'], bias: ['bias'], circle: ['circle', 'full skirt'],
  mini: ['mini', 'micro'], midi: ['midi', 'knee length', 'knee-length', 'mid length', 'mid-length'], maxi: ['maxi', 'floor length', 'ankle length', 'full length'],
  wideleg: ['wide leg', 'wide-leg', 'palazzo'], straight: ['straight'], flared: ['flare', 'flared', 'bootcut', 'kick flare'], barrel: ['barrel', 'balloon', 'horseshoe'],
  slim: ['slim', 'skinny', 'cigarette'], cropped: ['cropped', 'crop'], oversized: ['oversized', 'boyfriend', 'relaxed'], longline: ['longline', 'long line'],
  puffer: ['puffer', 'padded', 'quilted'], trench: ['trench', 'mac'], carcoat: ['car coat'], duffle: ['duffle', 'duffel'], peacoat: ['pea coat', 'peacoat'],
  bomber: ['bomber'], biker: ['biker', 'moto'], cape: ['cape', 'poncho'], gilet: ['gilet', 'vest', 'waistcoat'], robe: ['housecoat', 'robe', 'kimono', 'dressing gown'],
  blazer: ['blazer'], cardigan: ['cardigan'], jumper: ['jumper', 'sweater', 'pullover'], vneck: ['v neck', 'v-neck', 'vneck'], crew: ['crew', 'crewneck', 'crew neck'], rollneck: ['roll neck', 'rollneck', 'turtleneck', 'polo neck', 'funnel'],
  cable: ['cable'], ribbed: ['rib', 'ribbed'], belted: ['belted', 'belt'], doublebreasted: ['double breasted', 'double-breasted'], hooded: ['hooded', 'hood', 'parka'],
  ruffle: ['ruffle', 'ruffled', 'frill', 'frilled'], embroidered: ['embroidered', 'embroidery', 'broderie'], embellished: ['embellished', 'beaded', 'crystal'],
  shirt: ['shirt'], cami: ['cami', 'camisole'], halter: ['halter', 'halterneck'], strapless: ['strapless', 'bandeau'], sleeveless: ['sleeveless', 'tank'],
  tailored: ['tailored', 'tailoring'], cargo: ['cargo', 'utility'], knee: ['knee high', 'knee-high'], ankle: ['ankle'], platform: ['platform'], slingback: ['slingback'],
  loafer: ['loafer', 'loafers'], ballet: ['ballet', 'ballerina'], kitten: ['kitten'], block: ['block heel'], stiletto: ['stiletto'],
}
/** How much pattern a name admits to, on the scored 1 (none) … 5 (statement) scale. */
const PATTERN_WORDS = ['gingham', 'check', 'checked', 'plaid', 'tartan', 'houndstooth', 'stripe', 'striped', 'stripes', 'floral', 'flower', 'print', 'printed', 'polka', 'dot', 'leopard', 'animal', 'zebra', 'snake', 'paisley', 'jouy', 'toile', 'jacquard', 'ikat', 'tie dye', 'abstract']

export function styleOf(it: SimilarRow): Set<string> {
  const t = String(it.product_name ?? '').toLowerCase()
  const out = new Set<string>()
  for (const [key, ways] of Object.entries(STYLE)) if (ways.some((w) => word(t, w))) out.add(key)
  return out
}

/** The words worth asking the database for: this piece's cloths and cuts as shops write them. */
export function nameWordsOf(it: SimilarRow): string[] {
  const t = textOf(it)
  const out: string[] = []
  for (const terms of Object.values(MATERIAL_TERMS)) for (const term of terms) if (word(t, term)) out.push(term)
  for (const ways of Object.values(STYLE)) for (const w of ways) if (word(t, w)) out.push(w)
  for (const w of PATTERN_WORDS) if (word(t, w)) out.push(w)
  return Array.from(new Set(out)).filter((w) => w.length >= 3 && !/[,()*%]/.test(w)).slice(0, 8)
}

export function patternOf(it: SimilarRow): number | null {
  if (typeof it.pattern === 'number') return it.pattern
  const t = String(it.product_name ?? '').toLowerCase()
  return PATTERN_WORDS.some((w) => word(t, w)) ? 4 : null
}

// ── colour ───────────────────────────────────────────────────────────────────

/** The colour family a hex belongs to, in the same words as item.colour_family. */
export function hexFamily(hex: string | null | undefined): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  if (l < 0.11) return 'black'
  if (s < 0.1) return l > 0.92 ? 'white' : l > 0.8 ? 'cream' : l < 0.2 ? 'black' : 'grey'
  const warm = h < 70 || h >= 345
  if (warm && s < 0.35) return l > 0.82 ? 'cream' : l > 0.45 ? 'camel' : 'brown'
  if (h >= 345 || h < 15) return l < 0.3 ? 'burgundy' : l > 0.75 ? 'pink' : 'red'
  if (h < 45) return l < 0.4 ? 'brown' : l > 0.85 ? 'cream' : s < 0.6 ? 'camel' : 'orange'
  if (h < 70) return l > 0.85 ? 'cream' : l < 0.35 ? 'green' : s < 0.5 ? 'camel' : 'yellow'
  if (h < 170) return 'green'
  if (h < 255) return l < 0.25 ? 'navy' : 'blue'
  if (h < 290) return 'purple'
  return l < 0.3 ? 'burgundy' : 'pink'
}

/** Colour words a shop only ever means as a colour (not "Rose" the dress or "Sky" the top). */
const NAME_COLOURS: Record<string, string> = {
  black: 'black', white: 'white', ivory: 'cream', cream: 'cream', ecru: 'cream', 'off white': 'cream', 'off-white': 'cream', oatmeal: 'cream',
  beige: 'camel', camel: 'camel', taupe: 'camel', brown: 'brown', chocolate: 'brown', cocoa: 'brown', espresso: 'brown', mocha: 'brown',
  grey: 'grey', gray: 'grey', charcoal: 'grey', navy: 'navy', blue: 'blue', green: 'green', khaki: 'green', olive: 'green',
  burgundy: 'burgundy', bordeaux: 'burgundy', oxblood: 'burgundy', maroon: 'burgundy', red: 'red', pink: 'pink', fuchsia: 'pink',
  yellow: 'yellow', mustard: 'yellow', orange: 'orange', purple: 'purple', lilac: 'purple',
}
function nameColours(it: SimilarRow): string[] {
  const t = String(it.product_name ?? '').toLowerCase()
  return Object.entries(NAME_COLOURS).filter(([w]) => word(t, w)).sort((a, b) => t.indexOf(a[0]) - t.indexOf(b[0])).map(([, fam]) => fam)
}

/**
 * The photograph's colour when MYRA has read it (colour_hex). Before a piece
 * is scored its tag is only Brand Watch's first guess — "Faux Fur Trim Coat |
 * Black" was tagged camel — so a colour the shop put in the name is believed
 * over a tag that disagrees with it.
 */
export function colourOf(it: SimilarRow): string | null {
  const read = hexFamily(it.colour_hex)
  if (read) return read
  const tag = it.colour_family ? String(it.colour_family) : null
  const named = nameColours(it)
  if (!named.length || (tag && named.includes(tag))) return tag
  return named[0]
}

const NEAR: [string, string][] = [
  ['camel', 'brown'], ['camel', 'cream'], ['cream', 'white'], ['black', 'navy'], ['black', 'grey'], ['navy', 'blue'],
  ['red', 'burgundy'], ['burgundy', 'purple'], ['pink', 'red'], ['orange', 'brown'], ['orange', 'red'], ['yellow', 'camel'], ['grey', 'white'], ['brown', 'burgundy'],
]
export function colourLikeness(a: string | null, b: string | null): number | null {
  if (!a || !b) return null
  if (a === b) return 1
  return NEAR.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? 0.5 : 0
}
/** The tags to pull candidates by: its own colour and the ones that sit beside it. */
export function coloursNear(c: string | null): string[] {
  if (!c) return []
  return [c, ...NEAR.filter(([x, y]) => x === c || y === c).map(([x, y]) => (x === c ? y : x))]
}

// ── shape ────────────────────────────────────────────────────────────────────

const DIMS = ['fit', 'length', 'structure', 'waist_definition', 'surface', 'sheen', 'material_weight', 'material_formality', 'sleeve', 'neckline', 'rise', 'leg_opening', 'shoulder'] as const
const scored = (it: SimilarRow) => typeof it.fit === 'number' || typeof it.length === 'number'
const LENGTH_MATTERS = new Set(['skirt', 'mini_dress', 'midi_dress', 'maxi_dress', 'shirt_dress', 'slip_dress', 'coat', 'trench', 'shorts'])

/** Short, mid or long, from the scored length or the name. */
function lengthBand(it: SimilarRow, style: Set<string>): number | null {
  if (typeof it.length === 'number') return it.length <= 2 ? 1 : it.length === 3 ? 2 : 3
  if (style.has('mini')) return 1
  if (style.has('midi')) return 2.5
  if (style.has('maxi')) return 3
  return null
}

function shapeLikeness(a: SimilarRow, b: SimilarRow): number | null {
  if (!scored(a) || !scored(b)) return null
  let sum = 0, n = 0
  for (const d of DIMS) {
    const x = a[d], y = b[d]
    if (typeof x === 'number' && typeof y === 'number') { sum += 1 - Math.min(4, Math.abs(x - y)) / 4; n++ }
  }
  if (n < 3) return null
  const c = brandCosine(itemPseudoVector(a), itemPseudoVector(b))
  // Scored single pieces all sit above 0.8 on the cosine: stretch what is left.
  const vec = Number.isFinite(c) ? Math.max(0, Math.min(1, (c - 0.8) / 0.2)) : sum / n
  return 0.6 * (sum / n) + 0.4 * vec
}

// ── price ────────────────────────────────────────────────────────────────────

const priceOf = (it: SimilarRow): number | null => { const p = Number(it.price_gbp); return Number.isFinite(p) && p > 0 ? p : null }
/** The same money is 1, two and a half times apart is 0, six times apart is −1. */
export function priceLikeness(a: number | null, b: number | null): number | null {
  if (!a || !b) return null
  return Math.max(-1, 1 - Math.log(Math.max(a, b) / Math.min(a, b)) / Math.log(2.5))
}
/** The money a similar piece may cost and still be shown before the rest. */
export const PRICE_WINDOW = { below: 0.45, above: 2 }

// ── the ranking ──────────────────────────────────────────────────────────────

export interface SimilarScore { total: number; parts: Record<string, number | null>; inWindow: boolean; identity: boolean }

const W = { cloth: 2.5, style: 1.8, colour: 1.6, pattern: 1.2, shape: 1.6, price: 2, brand: 1 }
/** What an unknown part is worth: less than a likeness, more than a difference. */
const UNKNOWN = 0.35

function overlap(a: Set<string>, b: Set<string>): number | null {
  if (!a.size) return null
  if (!b.size) return 0
  let hit = 0
  a.forEach((x) => { if (b.has(x)) hit++ })
  const union = new Set<string>([...Array.from(a), ...Array.from(b)]).size
  return hit / union
}

export function scoreSimilar(anchor: SimilarRow, it: SimilarRow, herBrands?: Map<string, number>): SimilarScore {
  const aCloth = clothsOf(anchor), bCloth = clothsOf(it)
  const aStyle = styleOf(anchor), bStyle = styleOf(it)
  let cloth = overlap(aCloth, bCloth)
  // Nothing named on either: the cloth category the scorer gave it is the next best thing.
  if (cloth == null && anchor.material_category && it.material_category) cloth = anchor.material_category === it.material_category ? 0.6 : 0.1
  const style = overlap(aStyle, bStyle)
  const colour = colourLikeness(colourOf(anchor), colourOf(it))
  const pa = patternOf(anchor), pb = patternOf(it)
  // A plain name next to a loud piece is a difference, not an unknown.
  const pattern = pa != null && pb != null ? 1 - Math.min(4, Math.abs(pa - pb)) / 4
    : (pa ?? pb) != null && (pa ?? pb)! >= 4 ? 0.1 : null
  let shape = shapeLikeness(anchor, it)
  if (LENGTH_MATTERS.has(String(anchor.item_type ?? ''))) {
    const la = lengthBand(anchor, aStyle), lb = lengthBand(it, bStyle)
    if (la != null && lb != null && Math.abs(la - lb) >= 1.5) shape = 0
  }
  const price = priceLikeness(priceOf(anchor), priceOf(it))

  let brand = 0
  const an = anchor.brand?.name ?? null, bn = it.brand?.name ?? null
  if (an && bn) {
    if (an === bn) brand += 0.3
    const fa = brandFamily(an), fb = brandFamily(bn)
    if (fa && fb && fa === fb) brand += 0.35
    const ba = brandBracket(an), bb = brandBracket(bn)
    if (ba && bb) brand += ba === bb ? 0.35 : Math.abs(ba - bb) === 1 ? 0.1 : -0.3
  }
  if (herBrands && it.brand_id) brand += 0.3 * Math.min(1, herBrands.get(String(it.brand_id)) ?? 0)

  const part = (v: number | null) => v ?? UNKNOWN
  const total = W.cloth * part(cloth) + W.style * part(style) + W.colour * part(colour) + W.pattern * part(pattern)
    + W.shape * part(shape) + W.price * (price ?? 0) + W.brand * brand
  const pA = priceOf(anchor), pB = priceOf(it)
  const inWindow = !pA || (!!pB && pB >= pA * PRICE_WINDOW.below && pB <= pA * PRICE_WINDOW.above)
  const needs = Array.from(aCloth).filter((c) => IDENTITY.has(c))
  const identity = !needs.length || needs.some((c) => bCloth.has(c))
  return { total, parts: { cloth, style, colour, pattern, shape, price, brand }, inWindow, identity }
}

/** One idea, not its five colourways: "Betty Car Coat in Wool Shearling" and "… in Viscose Twill". */
const ideaKey = (it: SimilarRow) => `${it.brand?.name ?? ''}|${String(it.product_name ?? '').toLowerCase().replace(/^\s*\[[^\]]*\]\s*/, '').split(/\s+[-–—|]\s+|\s+in\s+/)[0].replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 3).join(' ')}`

export interface RankOptions {
  count?: number
  /** Her taste graph, brand_id → weight: her own labels come forward a little. */
  herBrands?: Map<string, number>
  perBrand?: number
}

/**
 * The closest pieces, best first. Pieces that are the same thing at the same
 * money lead; the same thing at other money follows; anything else only fills
 * a row that would otherwise be short.
 */
export function rankSimilar<T extends SimilarRow>(anchor: T, candidates: T[], opts: RankOptions = {}): { it: T; score: SimilarScore }[] {
  const count = opts.count ?? 10
  const perBrand = opts.perBrand ?? 2
  const seen = new Set<string>([anchor.item_id])
  const scoredAll = candidates
    .filter((it) => it.item_id && !seen.has(it.item_id) && (seen.add(it.item_id), true))
    .map((it) => ({ it, score: scoreSimilar(anchor, it, opts.herBrands) }))
    .filter((x) => Number.isFinite(x.score.total))
  const tier = (x: { score: SimilarScore }) => (x.score.identity ? 0 : 2) + (x.score.inWindow ? 0 : 1)
  scoredAll.sort((a, b) => tier(a) - tier(b) || b.score.total - a.score.total)

  const out: { it: T; score: SimilarScore }[] = []
  const brands = new Map<string, number>()
  const ideas = new Set<string>([ideaKey(anchor)])
  for (const x of scoredAll) {
    if (out.length >= count) break
    // A row of real likenesses is not padded out with pieces that are not alike.
    if (out.length >= 4 && tier(x) >= 2) break
    const idea = ideaKey(x.it)
    if (ideas.has(idea)) continue
    const b = x.it.brand?.name ?? ''
    if ((brands.get(b) ?? 0) >= perBrand) continue
    ideas.add(idea); brands.set(b, (brands.get(b) ?? 0) + 1)
    out.push(x)
  }
  return out
}

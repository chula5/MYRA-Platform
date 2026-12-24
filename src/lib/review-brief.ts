// READING A PROJECT'S BRIEF — the parts that are rules, not a model.
//
//  - separateAsks: "purple dresses and knitwear" is two sorts of outfit. Read as one
//    outfit, a dress and a jumper clash and the project came back with nothing.
//  - occasionAsks: what an occasion is dressed in when the brief reader cannot be reached.
//    The day after a party is not the party: New Year's Day comes before New Year's Eve.
//  - bags: a brief about bags leads with the bag. Chloe, 2026-12-24, of "Bags For The List":
//    "it should pick some interesting bags like Dries".
//
// Pure: the library is handed in, so it can be tested.

import { matchesPiece, parseOutfitAsk, slotOfPiece, type AskItem, type PieceSpec } from '@/lib/outfit-ask'
import { slotForItemType, type Slot } from '@/lib/composer'
import { sellable } from '@/lib/stock-sellable'

// ─── one brief, several sorts of outfit ──────────────────────────────────────

const LAYERS = new Set<Slot>(['jewellery', 'accessory'])
function cannotBothBeWorn(a: PieceSpec, b: PieceSpec): boolean {
  const x = slotOfPiece(a), y = slotOfPiece(b)
  if (!x || !y || LAYERS.has(x) || LAYERS.has(y)) return false
  if (x === y) return true
  return (x === 'dress' && (y === 'top' || y === 'bottom')) || (y === 'dress' && (x === 'top' || x === 'bottom'))
}
const plainPiece = (p: PieceSpec) => !p.colours.length && !p.materials.length && !p.brand
const facetsOf = (p: PieceSpec) => [...p.colours, ...p.materials].join(p.either ? ' or ' : ' ')

/** The asks in a brief that names pieces: itself, or one for each piece that would take another's place. */
export function separateAsks(text: string, pieces: PieceSpec[]): string[] {
  const rivals = pieces.filter((p) => pieces.some((q) => q !== p && cannotBothBeWorn(p, q)))
  if (rivals.length < 2) return [text]
  const others = pieces.filter((p) => !rivals.includes(p)).map((p) => p.label)
  const asks: string[] = []
  const seen = new Set<string>()
  let last: PieceSpec | null = null
  for (const p of rivals) {
    // "faux fur coats and jackets": the jackets are faux fur too.
    const lent: string = plainPiece(p) && last ? facetsOf(last) : ''
    const key = [p.itemTypes.slice().sort().join(','), lent || facetsOf(p), p.brand ?? ''].join('|')
    if (!plainPiece(p)) last = p
    if (seen.has(key)) continue
    seen.add(key)
    asks.push([[lent, p.label].filter(Boolean).join(' '), ...others].join(' with '))
  }
  return asks
}

// ─── occasions ───────────────────────────────────────────────────────────────

/** First match wins: the narrower occasion stands before the wider one. */
const OCCASIONS: { test: RegExp; asks: string[]; occasion: string }[] = [
  { test: /new year['\u2019]?s? day|1st (of )?jan|first of january|1 jan|boxing day/i, asks: ['cashmere knitwear and tailored trousers', 'wool coat and jeans', 'knitwear and a midi skirt with boots', 'suede jacket and jeans'], occasion: 'winter lunch' },
  { test: /\bski\b|slopes|apr[e\u00e8]s|chalet/i, asks: ['shearling jacket and jeans', 'knitwear and trousers with boots', 'faux fur coat and jeans'], occasion: 'weekend' },
  { test: /new year|nye|party|cocktail|night out|going out|celebrat/i, asks: ['sequin mini dress and heels', 'satin slip dress and heels', 'velvet blazer and black trousers', 'metallic skirt and a black top'], occasion: 'party' },
  { test: /christmas|festive|xmas|december|lunch|dinner|supper/i, asks: ['velvet midi dress', 'knitwear and a midi skirt', 'silk blouse and tailored trousers', 'red dress and heels'], occasion: 'dinner' },
  { test: /wedding|guest|ceremony/i, asks: ['midi dress and heels', 'maxi dress', 'silk skirt and a blouse'], occasion: 'wedding' },
  { test: /work|office|meeting|desk|interview/i, asks: ['blazer and trousers', 'shirt and tailored trousers', 'knitwear and a midi skirt'], occasion: 'work' },
  { test: /weekend|casual|brunch|everyday|school run|errands/i, asks: ['jeans and knitwear', 'trench coat and jeans', 'shirt and jeans'], occasion: 'weekend' },
  { test: /holiday|beach|summer|vacation|resort/i, asks: ['linen trousers and a shirt', 'maxi dress and sandals', 'shorts and a blouse'], occasion: 'holiday' },
  { test: /date|dinner date|evening/i, asks: ['slip dress and heels', 'silk blouse and a midi skirt', 'black dress and heels'], occasion: 'date night' },
]
export const occasionAsks = (text: string) => OCCASIONS.find((o) => o.test.test(text)) ?? null

// ─── bags ────────────────────────────────────────────────────────────────────

const isBagSpec = (p: PieceSpec) => p.itemTypes.length > 0 && p.itemTypes.every((t) => slotForItemType(t as any) === 'bag')

/** The bag a brief is about, when bags are all it names; else null. */
export function isBagBrief(brief: string, knownBrands: string[]): PieceSpec | null {
  const { pieces } = parseOutfitAsk(brief, knownBrands)
  return pieces.length > 0 && pieces.every(isBagSpec) ? pieces[0] : null
}

/** What the bags are worn with, in turn. "bag" itself stands for the anchor. */
export function bagAsks(brief: string): string[] {
  return /christmas|festive|party|evening|new year|nye|dinner|night/i.test(brief)
    ? ['bag with a velvet dress', 'bag with a silk blouse and trousers', 'bag with knitwear and a midi skirt', 'bag with a midi dress and a coat']
    : ['bag with a coat, knitwear and trousers', 'bag with a midi dress', 'bag with a shirt and jeans', 'bag with knitwear and a midi skirt']
}

const CHARACTER = /\b(bead(ed|s)?|sequin(ned|s)?|embroider(ed|y)|embellish(ed|ment|ments)?|velvet|jacquard|brocade|tapestry|metallic|crystals?|rhinestone|fringed?|feathers?|floral|flowers?|leopard|zebra|tassels?|patchwork|pearls?|bows?|satin|fur|shearling|minaudi[e\u00e8]re|sculptural|pleated|ruffled?|ruched|paisley|print(ed)?)\b/gi
/** Labels known for a bag you would ask about. */
const CHARACTER_LABELS = /dries van noten|staud|chylak|farm rio|simone rocha|cult gaia|shrimps|loeffler randall|oscar de la renta|rosantica|vanessa bruno|yves salomon|aquazzura|jacquemus|loewe|marni/i
/** Filed as bags, but not one to build an outfit around. */
const NOT_A_BAG = /\b(dress|necklace|shawl|scarf|belt|charm|strap|case|pouch|wallet|purse insert|coin purse|card ?holder|key ?ring|gift|set of)\b/i

export interface BagItem extends AskItem { image_url?: string | null; price_gbp?: number | string | null; stock_class?: string | null; pattern?: number | null }

export function bagCharacter(b: BagItem): number {
  const words = new Set((String(b.product_name ?? '').match(CHARACTER) ?? []).map((w) => w.toLowerCase()))
  return Math.min(3, words.size) + (words.size && CHARACTER_LABELS.test(b.brand?.name ?? '') ? 1 : 0) + (Number(b.pattern) >= 3 ? 1 : 0)
}

/** The bags to build outfits around: the most characterful first, one a label before a second from any. */
export function pickBagAnchors<T extends BagItem>(library: T[], spec: PieceSpec, count: number): T[] {
  const ranked = library
    .filter((i) => i.image_url && Number(i.price_gbp) > 0 && sellable(i as any) && i.stock_class !== 'unique' && !NOT_A_BAG.test(i.product_name ?? '') && matchesPiece(i, spec))
    .map((i) => ({ i, s: bagCharacter(i) }))
    .sort((a, b) => b.s - a.s || String(b.i.created_at ?? '').localeCompare(String(a.i.created_at ?? '')))
  const out: T[] = []
  const used = new Map<string, number>()
  for (let most = 1; most <= 3 && out.length < count; most++) {
    for (const { i, s } of ranked) {
      if (out.length >= count) break
      const label = String(i.brand?.name ?? '')
      if (out.includes(i) || (used.get(label) ?? 0) >= most || (most < 3 && s === 0)) continue
      out.push(i)
      used.set(label, (used.get(label) ?? 0) + 1)
    }
  }
  return out
}

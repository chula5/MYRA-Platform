// THE STYLING CHECKS — what MYRA asks of a look before she picks it for Chloe.
//
// Outfit Review composed six looks an anchor and left every one for Chloe to
// read. On a labels project (2026-12-20) that was 225 looks, and what she saw
// first was knee-high boots under leather trousers and one shoe label in half
// of them. These are the questions a stylist asks at a glance, written down so
// MYRA can ask them of every look, pick the one most likely to be a yes, send
// it to Higgsfield, and compose the anchor again when nothing passes
// (lib/review-autopick).
//
// A check answers pass, fail or unknown. Unknown is honest: seven pieces in
// ten have never been scored, so "is this shoe as dressy as the dress" often
// has no answer in the data — those are left to MYRA's eye on the photos
// (lib/review-eye), which runs last on the look that is about to be picked.
//
// Pure: pieces in, answers out. No 'server-only', so it can be tested.

import { NEUTRALS } from '@/lib/house-style'
import { pricePointViolation } from '@/lib/price-point'
import { sellable } from '@/lib/stock-sellable'
import { toHouseItem } from '@/lib/house-item'

export type CheckStatus = 'pass' | 'fail' | 'unknown'
export type CheckGroup = 'ready' | 'colour' | 'shoes' | 'bag' | 'clothes' | 'taste' | 'eye'

export interface LookCheckResult {
  key: string
  group: CheckGroup
  /** The question, as the card shows it. */
  label: string
  status: CheckStatus
  /** Why, in a few words — always given on a fail. */
  note?: string
  /** The pieces to change (item ids), so a redo can leave them out. */
  pieces?: string[]
}

/** A piece of the look: the library row and the slot it fills. The anchor comes first. */
export interface LookPiece { item: any; slot: string }

export const CHECK_GROUP_NAMES: Record<CheckGroup, string> = {
  ready: 'READY TO SHOOT',
  colour: 'COLOUR',
  shoes: 'SHOES',
  bag: 'BAG',
  clothes: 'THE CLOTHES TOGETHER',
  taste: 'YOUR TASTE',
  eye: 'MYRA’S EYE ON THE PHOTOS',
}

// ── Reading a piece ───────────────────────────────────────────────────────────

const lower = (s: unknown) => String(s ?? '').toLowerCase()
const nameOf = (it: any) => `${lower(it?.product_name)} ${lower(it?.material_primary)}`
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const labelOf = (it: any) => [it?.brand?.name, it?.product_name].filter(Boolean).join(' ') || 'a piece'
const GARMENT_SLOTS = new Set(['top', 'bottom', 'dress', 'outerwear'])
const garmentsOf = (pieces: LookPiece[]) => pieces.filter((p) => GARMENT_SLOTS.has(p.slot))
const bySlot = (pieces: LookPiece[], slot: string) => pieces.find((p) => p.slot === slot)?.item ?? null

// Metallic accessories sit with anything, as a neutral does.
const METALLIC = /\b(gold|silver|bronze|pewter|metallic|gunmetal|champagne)\b/
export const isNeutralPiece = (it: any) => {
  const c = lower(it?.colour_family)
  return (!!c && NEUTRALS.has(c)) || METALLIC.test(nameOf(it))
}
const colourOf = (it: any): string | null => lower(it?.colour_family) || null

const TALL_BOOT = /\b(knee|over[- ]the[- ]knee|otk|thigh|tall|riding|cuissard|mid[- ]?calf|high boots?|long boots?)\b/
const ANKLE_BOOT = /\b(ankle|chelsea|bootie|booties|shoe boots?|court shoe boot|sock boots?|desert|chukka)\b/
/** A boot's shaft, as far as the data says: 'tall', 'ankle', or null when nothing tells. */
export function bootHeight(it: any): 'tall' | 'ankle' | null {
  if (lower(it?.item_type) !== 'boot') return null
  const name = nameOf(it)
  if (TALL_BOOT.test(name)) return 'tall'
  if (ANKLE_BOOT.test(name)) return 'ankle'
  const len = num(it?.length)
  if (len != null) return len >= 4 ? 'tall' : 'ankle'
  return null
}

/**
 * The kind of shoe she would call it: a knee-high boot and an ankle boot are
 * two different answers, a heel and a flat two more. What "a variety of
 * shoes" is counted in. Null for anything that is not a shoe.
 */
export type ShoeKind = 'heel' | 'tall_boot' | 'ankle_boot' | 'flat' | 'mule' | 'sandal' | 'sneaker'
export function shoeKind(it: any): ShoeKind | null {
  const t = lower(it?.item_type)
  if (t === 'boot') return bootHeight(it) === 'tall' ? 'tall_boot' : 'ankle_boot'
  return ['heel', 'flat', 'mule', 'sandal', 'sneaker'].includes(t) ? (t as ShoeKind) : null
}

const NOT_A_SHOE = /\b(tights|stockings?|leggings?|socks|boot[- ]?cut|pants|trousers|jumpsuit|culottes?|skirt|dungarees|jeans|insoles?|shoe ?laces?|boot trees?|shoe trees?)\b/
/** Filed as a shoe, named as something else: "Low Rise Bootcut Pants", "Merino Wool Lace Tights". */
export const isNotAShoe = (it: any) => NOT_A_SHOE.test(lower(it?.product_name))

const CROPPED = /\b(crop|cropped|capri|culotte|culottes|bermuda|knee[- ]length|pedal)\b/
/** Trousers or jeans that reach the shoe — what a tall boot cannot go under. */
export const isFullLengthTrouser = (it: any) =>
  ['trousers', 'jeans'].includes(lower(it?.item_type)) && !CROPPED.test(nameOf(it))

const OPEN_SHOE = /\b(sandal|sandals|slide|slides|flip[- ]?flop|thong|espadrille|espadrilles|open[- ]toe|peep[- ]toe|strappy)\b/
export const isOpenShoe = (it: any) => lower(it?.item_type) === 'sandal' || OPEN_SHOE.test(nameOf(it))
const WINTER_BOOT = /\b(shearling|snow|fur[- ]lined|lug sole|moon boot|ugg|wellington|rain boot)\b/
const EVENING_DETAIL = /\b(crystal|crystals|strass|rhinestone|embellish|embellished|satin|glitter|sequin|sequins|lam[eé]|jewel|jewelled|diamant[eé]|sparkle|feather|pvc|mesh|beaded|pearl)\b/
export const isEveningShoe = (it: any) => lower(it?.item_type) !== 'sneaker' && EVENING_DETAIL.test(nameOf(it))
export const isEveningBag = (it: any) =>
  lower(it?.item_type) === 'clutch' || /\b(clutch|minaudi[eè]re|evening|crystal|sequin|beaded|satin pouch)\b/.test(nameOf(it))
export const isDayBag = (it: any) =>
  lower(it?.item_type) === 'tote' || /\b(tote|shopper|basket|raffia|canvas|backpack|weekender|market bag)\b/.test(nameOf(it))

/** Small leather goods that shops file under bags: not something to carry an outfit. */
const NOT_A_BAG = /\b(wallet|card ?holder|cardholder|card case|passport|journal|notebook|diary|agenda|cover|key ?ring|keychain|key holder|coin purse|phone case|airpods?|luggage tag|bag charm|bag strap|shoulder strap|dust bag|cosmetic|wash bag|make-?up bag|laptop sleeve)\b/
export const isNotABag = (it: any) => NOT_A_BAG.test(nameOf(it))

const CASUAL_GARMENT = /\b(hoodie|hooded|sweatshirt|sweatpant|track|jogger|cargo|denim|jean|jeans|t-shirt|tee|sweat)\b/
const EVENING_GARMENT = /\b(sequin|sequins|satin|velvet|gown|lam[eé]|crystal|lace|tuxedo|taffeta|charmeuse|chiffon|organza|beaded|embellished|cocktail)\b/
const isCasualGarment = (it: any) =>
  ['jeans', 't-shirt', 'shorts'].includes(lower(it?.item_type)) || CASUAL_GARMENT.test(nameOf(it)) || (num(it?.material_formality) ?? 3) <= 1
const isEveningGarment = (it: any) => EVENING_GARMENT.test(nameOf(it)) || (num(it?.material_formality) ?? 3) >= 5

const HEAVY = /\b(wool|cashmere|shearling|tweed|mohair|alpaca|boucl[eé]|fleece|corduroy|cord|velvet|puffer|quilted|flannel|felt|fur)\b/
const LIGHT = /\b(linen|poplin|voile|chiffon|broderie|crochet|seersucker|gauze|organza|mesh|georgette|cheesecloth)\b/
/** 'heavy' (winter cloth), 'light' (summer cloth) or null, from the weight score first and the cloth words second. */
function clothWeight(it: any): 'heavy' | 'light' | null {
  const w = num(it?.material_weight)
  if (w != null) return w >= 4 ? 'heavy' : w <= 2 ? 'light' : null
  const name = nameOf(it)
  if (HEAVY.test(name) || ['coat', 'knitwear'].includes(lower(it?.item_type))) return 'heavy'
  if (LIGHT.test(name)) return 'light'
  return null
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
/** How dressy the clothes are, 1–5, from the pieces that have been scored. */
const clothesFormality = (pieces: LookPiece[]) =>
  mean(garmentsOf(pieces).map((p) => num(p.item?.material_formality)).filter((x): x is number => x != null))

const priceGbp = (p: LookPiece): number | null => {
  const v = toHouseItem(p.item, p.slot).price
  return typeof v === 'number' && v > 0 ? v : null
}

const pass = (key: string, group: CheckGroup, label: string, note?: string): LookCheckResult => ({ key, group, label, status: 'pass', ...(note ? { note } : {}) })
const fail = (key: string, group: CheckGroup, label: string, note: string, pieces: any[] = []): LookCheckResult =>
  ({ key, group, label, status: 'fail', note, pieces: pieces.filter(Boolean).map((it) => String(it.item_id)) })
const unknown = (key: string, group: CheckGroup, label: string, note: string): LookCheckResult => ({ key, group, label, status: 'unknown', note })

// ── The checks on the pieces themselves ───────────────────────────────────────

const L = {
  complete: 'A whole outfit: clothes, shoes and a bag',
  stock: 'Every piece can be bought today',
  priced: 'Every piece is priced, at one price point',
  colourCount: 'No more than two colours beside the neutrals',
  colourAccessories: 'Shoes and bag are neutral, repeat a colour in the clothes, or are the one pop',
  hem: 'The shoe suits the hem (no tall boots under trousers)',
  season: 'Shoes are in the same season as the clothes',
  shoeDress: 'Shoes are as dressy as the clothes',
  bagReal: 'The bag is a bag (not a wallet, card holder or passport cover)',
  bagOccasion: 'The bag suits the occasion the clothes are dressed for',
  oneLoud: 'Shoes and bag are not both shouting',
  clothesWeight: 'The clothes are in one season with each other',
}

/**
 * Everything that can be asked of the pieces alone. `pieces` is the whole
 * look, anchor first.
 */
export function stylingChecks(pieces: LookPiece[]): LookCheckResult[] {
  const out: LookCheckResult[] = []
  const anchor = pieces[0]?.item
  const garments = garmentsOf(pieces)
  const shoe = bySlot(pieces, 'shoe')
  const bag = bySlot(pieces, 'bag')
  const clothes = garments.map((g) => g.item)

  // READY — a whole outfit.
  const hasDress = pieces.some((p) => p.slot === 'dress')
  const hasSeparates = pieces.some((p) => p.slot === 'top') && pieces.some((p) => p.slot === 'bottom')
  const missing = [!(hasDress || hasSeparates) && 'the clothes', !shoe && 'shoes', !bag && 'a bag'].filter(Boolean) as string[]
  out.push(missing.length ? fail('ready.complete', 'ready', L.complete, `Missing ${missing.join(' and ')}`) : pass('ready.complete', 'ready', L.complete))

  // READY — in stock.
  const gone = pieces.filter((p) => !sellable(p.item))
  out.push(gone.length
    ? fail('ready.stock', 'ready', L.stock, `${gone.map((p) => labelOf(p.item)).join(', ')} cannot be bought right now`, gone.map((p) => p.item))
    : pass('ready.stock', 'ready', L.stock))

  // READY — priced, one price point.
  const unpriced = pieces.filter((p) => priceGbp(p) == null)
  if (unpriced.length) {
    out.push(fail('ready.priced', 'ready', L.priced, `${unpriced.map((p) => labelOf(p.item)).join(', ')} ${unpriced.length === 1 ? 'has' : 'have'} no price, so the price point cannot be judged`, unpriced.filter((p) => p.item !== anchor).map((p) => p.item)))
  } else if (pricePointViolation(pieces.map((p) => ({ ...(p.item as any), slot: p.slot })))) {
    const priced = pieces.map((p) => ({ p, v: priceGbp(p)! })).sort((a, b) => a.v - b.v)
    const odd = priced[0].p.item === anchor ? priced[priced.length - 1].p.item : priced[0].p.item
    out.push(fail('ready.priced', 'ready', L.priced, `£${Math.round(priced[0].v)} beside £${Math.round(priced[priced.length - 1].v)} mixes price points`, [odd]))
  } else out.push(pass('ready.priced', 'ready', L.priced))

  // COLOUR — how many.
  const untagged = pieces.filter((p) => !colourOf(p.item))
  const families = Array.from(new Set(pieces.map((p) => colourOf(p.item)).filter((c): c is string => !!c)))
  const bolds = families.filter((c) => !NEUTRALS.has(c))
  if (bolds.length > 2) {
    const clothesColours = new Set(clothes.map(colourOf))
    const extra = pieces.filter((p) => p.item !== anchor && !isNeutralPiece(p.item) && (!GARMENT_SLOTS.has(p.slot) || !clothesColours.has(colourOf(p.item))))
    out.push(fail('colour.count', 'colour', L.colourCount, `${bolds.join(', ')} together is too many colours`, extra.map((p) => p.item)))
  } else if (untagged.length) out.push(unknown('colour.count', 'colour', L.colourCount, `${untagged.map((p) => labelOf(p.item)).join(', ')}: colour not read yet`))
  else out.push(pass('colour.count', 'colour', L.colourCount, families.join(' + ')))

  // COLOUR — the accessories against the clothes.
  if (!shoe && !bag) out.push(unknown('colour.accessories', 'colour', L.colourAccessories, 'No shoes or bag to judge'))
  else {
    const clothesColours = new Set(clothes.map(colourOf).filter(Boolean))
    const pops = [shoe, bag].filter((a) => a && colourOf(a) && !isNeutralPiece(a) && !clothesColours.has(colourOf(a)))
    const clothesBolds = Array.from(clothesColours).filter((c) => !NEUTRALS.has(c as string))
    if (pops.length === 2 && colourOf(pops[0]) !== colourOf(pops[1])) {
      out.push(fail('colour.accessories', 'colour', L.colourAccessories, `${colourOf(shoe)} shoes and a ${colourOf(bag)} bag are two colour pops against ${Array.from(clothesColours).join(' and ') || 'the clothes'}`, [bag]))
    } else if (pops.length >= 1 && clothesBolds.length >= 2) {
      out.push(fail('colour.accessories', 'colour', L.colourAccessories, `A ${colourOf(pops[0])} ${pops[0] === shoe ? 'shoe' : 'bag'} adds a third colour to ${clothesBolds.join(' and ')}`, pops))
    } else if ([shoe, bag].some((a) => a && !colourOf(a))) {
      out.push(unknown('colour.accessories', 'colour', L.colourAccessories, 'An accessory’s colour has not been read yet'))
    } else out.push(pass('colour.accessories', 'colour', L.colourAccessories, pops.length ? `one pop: ${colourOf(pops[0])}` : undefined))
  }

  // SHOES — the hem.
  if (!shoe) out.push(unknown('shoes.hem', 'shoes', L.hem, 'No shoes'))
  else {
    const trousers = clothes.find(isFullLengthTrouser)
    const height = bootHeight(shoe)
    if (lower(shoe.item_type) === 'boot' && trousers) {
      if (height === 'tall') out.push(fail('shoes.hem', 'shoes', L.hem, `${labelOf(shoe)} is a tall boot under ${lower(trousers.item_type) === 'jeans' ? 'jeans' : 'trousers'} — it wants an ankle boot, a loafer or a pump`, [shoe]))
      else if (height == null) out.push(unknown('shoes.hem', 'shoes', L.hem, `${labelOf(shoe)}: boot height not known — under ${lower(trousers.item_type)} it has to be ankle height`))
      else out.push(pass('shoes.hem', 'shoes', L.hem, 'ankle boot under trousers'))
    } else out.push(pass('shoes.hem', 'shoes', L.hem))
  }

  // SHOES — the season.
  if (!shoe) out.push(unknown('shoes.season', 'shoes', L.season, 'No shoes'))
  else {
    const weights = clothes.map(clothWeight)
    const hasCoat = pieces.some((p) => p.slot === 'outerwear' && ['coat', 'trench', 'cape'].includes(lower(p.item?.item_type)))
    const wintry = hasCoat || (weights.some((w) => w === 'heavy') && !weights.some((w) => w === 'light'))
    const summery = weights.length > 0 && weights.every((w) => w === 'light')
    if (isOpenShoe(shoe) && wintry) out.push(fail('shoes.season', 'shoes', L.season, `${labelOf(shoe)} is an open shoe with winter-weight clothes`, [shoe]))
    else if (WINTER_BOOT.test(nameOf(shoe)) && summery) out.push(fail('shoes.season', 'shoes', L.season, `${labelOf(shoe)} is a winter boot with summer-weight clothes`, [shoe]))
    else if (isOpenShoe(shoe) && weights.every((w) => w == null)) out.push(unknown('shoes.season', 'shoes', L.season, 'The clothes’ weight has not been read yet'))
    else out.push(pass('shoes.season', 'shoes', L.season))
  }

  // SHOES — dressiness.
  const lookFormality = clothesFormality(pieces)
  const casual = clothes.some(isCasualGarment) && !clothes.some(isEveningGarment)
  const evening = clothes.some(isEveningGarment)
  if (!shoe) out.push(unknown('shoes.dressiness', 'shoes', L.shoeDress, 'No shoes'))
  else {
    const sf = num(shoe.material_formality)
    if (isEveningShoe(shoe) && casual) out.push(fail('shoes.dressiness', 'shoes', L.shoeDress, `${labelOf(shoe)} is an evening shoe with casual clothes`, [shoe]))
    else if (lower(shoe.item_type) === 'sneaker' && evening) out.push(fail('shoes.dressiness', 'shoes', L.shoeDress, 'Trainers with evening clothes', [shoe]))
    else if (sf != null && lookFormality != null && Math.abs(sf - lookFormality) >= 2) out.push(fail('shoes.dressiness', 'shoes', L.shoeDress, `Shoes at ${sf}/5 dressy against clothes at ${lookFormality.toFixed(1)}/5`, [shoe]))
    else if (sf == null || lookFormality == null) out.push(unknown('shoes.dressiness', 'shoes', L.shoeDress, 'Not every piece has been scored for dressiness'))
    else out.push(pass('shoes.dressiness', 'shoes', L.shoeDress))
  }

  // BAG — is one.
  if (bag) out.push(isNotABag(bag) ? fail('bag.real', 'bag', L.bagReal, `${labelOf(bag)} is not a bag to carry`, [bag]) : pass('bag.real', 'bag', L.bagReal))

  // BAG — the occasion.
  if (!bag) out.push(unknown('bag.occasion', 'bag', L.bagOccasion, 'No bag'))
  else {
    const bf = num(bag.material_formality)
    if (isEveningBag(bag) && casual) out.push(fail('bag.occasion', 'bag', L.bagOccasion, `${labelOf(bag)} is an evening bag with casual clothes`, [bag]))
    else if (isEveningBag(bag) && !evening && lookFormality != null && lookFormality < 3.5) out.push(fail('bag.occasion', 'bag', L.bagOccasion, `${labelOf(bag)} is an evening bag with day clothes`, [bag]))
    else if (isDayBag(bag) && evening) out.push(fail('bag.occasion', 'bag', L.bagOccasion, `${labelOf(bag)} is a day bag with evening clothes`, [bag]))
    else if (bf != null && lookFormality != null && Math.abs(bf - lookFormality) >= 2.5) out.push(fail('bag.occasion', 'bag', L.bagOccasion, `Bag at ${bf}/5 dressy against clothes at ${lookFormality.toFixed(1)}/5`, [bag]))
    else if (isEveningBag(bag) && lookFormality == null && !evening) out.push(unknown('bag.occasion', 'bag', L.bagOccasion, 'An evening bag, and the clothes have not been scored for dressiness'))
    else out.push(pass('bag.occasion', 'bag', L.bagOccasion))
  }

  // BAG + SHOES — one of them may shout.
  const loud = (it: any) => !!it && ((num(it.pattern) ?? 1) >= 4 || EVENING_DETAIL.test(nameOf(it)) || (!isNeutralPiece(it) && (num(it.sheen) ?? 1) >= 4))
  out.push(loud(shoe) && loud(bag)
    ? fail('bag.one_loud', 'bag', L.oneLoud, `${labelOf(shoe)} and ${labelOf(bag)} are both statement pieces`, [bag])
    : pass('bag.one_loud', 'bag', L.oneLoud))

  // CLOTHES — one season.
  const worn = garments.filter((g) => g.slot !== 'outerwear').map((g) => g.item)
  if (worn.length < 2) out.push(pass('clothes.weight', 'clothes', L.clothesWeight))
  else {
    const ws = worn.map((it) => ({ it, w: num(it.material_weight) })).filter((x): x is { it: any; w: number } => x.w != null)
    if (ws.length < 2) out.push(unknown('clothes.weight', 'clothes', L.clothesWeight, 'Not every garment has been scored for weight'))
    else {
      const lo = ws.reduce((a, b) => (b.w < a.w ? b : a)); const hi = ws.reduce((a, b) => (b.w > a.w ? b : a))
      out.push(hi.w - lo.w >= 3
        ? fail('clothes.weight', 'clothes', L.clothesWeight, `${labelOf(hi.it)} is winter weight beside ${labelOf(lo.it)}`, [hi.it === anchor ? lo.it : hi.it])
        : pass('clothes.weight', 'clothes', L.clothesWeight))
    }
  }

  return out
}

// ── The checks that need to know Chloe and the project ───────────────────────

/** A look sits this close (0–1) to the five most similar looks Chloe has said yes to, or it is not picked for her. */
export const TASTE_FLOOR = 0.8

export interface TasteInput {
  /** Average cosine to the five nearest looks she approved; null when she has approved none. */
  similarity: number | null
  /** Learned pairings in this look that she has skipped more often than approved ("boot + trousers"), as words. */
  skippedPairs: string[]
  /** Pieces in this look she has swapped out of a look like it before. */
  ejected: { item_id: string; label: string }[]
  /** The House Style Constitution's soft notes on this look (white with cream, discordant colours…). */
  houseNotes: string[]
}

const LT = {
  near: 'Close to looks you have said yes to',
  skips: 'No pairing you usually skip',
  ejected: 'No piece you have swapped out of a look like this',
  house: 'No note from the house rules',
}

export function tasteChecks(input: TasteInput): LookCheckResult[] {
  const out: LookCheckResult[] = []
  if (input.similarity == null) out.push(unknown('taste.near', 'taste', LT.near, 'No approved looks to compare with yet'))
  else if (input.similarity < TASTE_FLOOR) out.push(fail('taste.near', 'taste', LT.near, `${Math.round(input.similarity * 100)} — further from your yeses than MYRA picks on (${Math.round(TASTE_FLOOR * 100)})`))
  else out.push(pass('taste.near', 'taste', LT.near, String(Math.round(input.similarity * 100))))

  out.push(input.skippedPairs.length
    ? fail('taste.skips', 'taste', LT.skips, `You usually skip ${input.skippedPairs.slice(0, 3).join('; ')}`)
    : pass('taste.skips', 'taste', LT.skips))

  out.push(input.ejected.length
    ? { key: 'taste.ejected', group: 'taste', label: LT.ejected, status: 'fail', note: `You have swapped out ${input.ejected.map((e) => e.label).join(', ')} before`, pieces: input.ejected.map((e) => e.item_id) }
    : pass('taste.ejected', 'taste', LT.ejected))

  out.push(input.houseNotes.length
    ? fail('clothes.house', 'clothes', LT.house, input.houseNotes.slice(0, 2).join('; '))
    : pass('clothes.house', 'clothes', LT.house, 'one statement, an echo, balanced shapes'))
  return out
}

const LP = { fresh: 'Not a repeat of another pick in this project' }
/** How many of a project's picks one piece may be in before MYRA looks for something else. */
export const MAX_PICKS_PER_PIECE = 2

/**
 * Variety across the project: the look is not one already picked, and none of
 * its pieces (the anchor aside) is already in two other picks — the same pump
 * in every shoot is not forty pieces of content.
 */
export function projectChecks(pieces: LookPiece[], picks: { itemIds: string[] }[]): LookCheckResult[] {
  const ids = pieces.map((p) => String(p.item.item_id))
  const key = ids.slice().sort().join('|')
  if (picks.some((p) => p.itemIds.slice().sort().join('|') === key)) return [fail('ready.fresh', 'ready', LP.fresh, 'This exact look is already picked')]
  const uses = new Map<string, number>()
  for (const p of picks) for (const id of p.itemIds) uses.set(id, (uses.get(id) ?? 0) + 1)
  const worn = pieces.slice(1).filter((p) => (uses.get(String(p.item.item_id)) ?? 0) >= MAX_PICKS_PER_PIECE)
  return [worn.length
    ? fail('ready.fresh', 'ready', LP.fresh, `${worn.map((p) => labelOf(p.item)).join(', ')} ${worn.length === 1 ? 'is' : 'are'} already in ${MAX_PICKS_PER_PIECE} picks`, worn.map((p) => p.item))
    : pass('ready.fresh', 'ready', LP.fresh)]
}

// ── Reading the answers ──────────────────────────────────────────────────────

export const checksPass = (checks: LookCheckResult[]) => !checks.some((c) => c.status === 'fail')
export const failedChecks = (checks: LookCheckResult[]) => checks.filter((c) => c.status === 'fail')
/** Every piece a failed check names, for the redo to leave out. */
export const blamedPieces = (checks: LookCheckResult[]) =>
  Array.from(new Set(failedChecks(checks).flatMap((c) => c.pieces ?? [])))

/**
 * The gate the composer itself uses (lookGate): a look MYRA can already tell
 * is wrong from the pieces — a tall boot under trousers, sandals with a coat,
 * evening shoes with jeans, two colour pops — is never composed at all.
 */
export const COMPOSER_GATE = new Set(['shoes.hem', 'shoes.season', 'shoes.dressiness', 'bag.real', 'bag.occasion', 'bag.one_loud', 'colour.accessories'])
/**
 * The part of the gate that holds even when it leaves an anchor short of
 * looks: these are wrong whatever else is true.
 */
export const COMPOSER_GATE_CORE = new Set(['shoes.hem', 'shoes.season', 'bag.real'])
export function passesStylingGate(pieces: LookPiece[], keys: Set<string> = COMPOSER_GATE): boolean {
  return !stylingChecks(pieces).some((c) => c.status === 'fail' && keys.has(c.key))
}

/**
 * Which passing look MYRA would put in front of Chloe first: how close it
 * sits to her yeses, then how well the pieces sit with each other, less a
 * little for every question the data could not answer.
 */
export function pickScore(input: { similarity: number | null; coherence: number | null; checks: LookCheckResult[]; fromProjectLabels?: number }): number {
  const unknowns = input.checks.filter((c) => c.status === 'unknown').length
  return 0.55 * (input.similarity ?? 0.5) + 0.3 * (input.coherence ?? 0.5) + 0.1 * (input.fromProjectLabels ?? 0) - 0.02 * unknowns
}

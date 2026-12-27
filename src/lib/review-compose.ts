// THE OUTFIT REVIEW RECIPE, shared.
//
// /admin/outfit-review is the composer that works: quick, brand-coherent,
// and every look it proposes has been through the House Style Constitution
// before Chloe sees it. This module is that recipe lifted out of the review
// action so other surfaces — the Outfit Quality Lab first — compose exactly the
// same way, with hooks for whose taste the shortlist is pulled towards.
//
//   1. Library minus outerwear, the anchor, and any duplicate listing of it;
//      minus anything the ejection constraints quarantine in this context.
//   2. Per slot, the top `perSlotPool` pieces by pairwise compatibility with
//      the anchor (plus any `shortlistAdjust` pull), brand tiers kept in band
//      (high-street / contemporary never with luxury / ultra; premium bridges),
//      and only brands from the anchor's family within one price bracket
//      (lib/brand-families: the onboarding groups, bracketed by hand).
//   3. Cartesian product of the slot pools: the other garment (for a
//      separates anchor) + shoes + bag. Review itself never composes
//      outerwear or jewellery (styled on by hand); a member's look may ask for
//      them as EXTRA slots, where a coat has to earn its place.
//   4. House Style Constitution hard rules discard a combo before scoring;
//      the learned skip-list is a soft penalty inside the verdict.
//   5. Style Brain blend on top of the hand-tuned coherence score.
//   6. Diversity: no piece in more than `maxUsesPerItem` of the picks, and
//      no two picks sharing all but one piece (no same-look-new-shoes twins).
//
// Pure: string-in, looks-out. Loading the model, learned pairs and ejection
// constraints is the caller's job.

import type { ItemWithBrand } from '@/lib/admin-queries'
import { generateCandidates, pairCompat, slotForItemType, slotPlanForAnchor, type ComposerCandidate, type Slot } from '@/lib/composer'
import { evaluateHouseStyle, statementKind, type HouseVerdict, type RuleHit } from '@/lib/house-style'
import { toHouseItem } from '@/lib/house-item'
import { blendedScore, emptyModel, type FeatureItem, type StyleModel } from '@/lib/style-brain'
import { formalityBand, hardSkipPairs, isExcluded, itemNeedsScoring, type EjectionConstraints } from '@/lib/pipeline'
import { judgeLook, type MemberRules } from '@/lib/style-rules'
import { isNotAShoe, shoeKind } from '@/lib/review-checks'
import { familyFits } from '@/lib/brand-families'
import { pricePointViolation } from '@/lib/price-point'
import { priceOfItem } from '@/lib/brand-affinity'
import { isOwnedItem } from '@/lib/wardrobe/owned-items'

// Anchor garments a review look is built around.
export const REVIEW_DRESS = new Set(['mini_dress', 'midi_dress', 'maxi_dress', 'shirt_dress', 'slip_dress'])
export const REVIEW_TOP = new Set(['shirt', 'blouse', 't-shirt', 'knitwear', 'corset', 'bodysuit'])
export const REVIEW_BOTTOM = new Set(['skirt', 'trousers', 'jeans'])
export const REVIEW_ANCHOR_TYPES = new Set<string>([...REVIEW_DRESS, ...REVIEW_TOP, ...REVIEW_BOTTOM])
export const REVIEW_OUTERWEAR = new Set(['coat', 'trench', 'jacket', 'blazer', 'gilet', 'cape'])

export const REVIEW_PER_SLOT_POOL = 5
export const REVIEW_PICK_COUNT = 6
export const REVIEW_MAX_USES_PER_ITEM = 2

export type ReviewAnchorCategory = 'dress' | 'top' | 'bottom'

export function reviewAnchorCategory(itemType: string | null | undefined): ReviewAnchorCategory | null {
  const t = String(itemType ?? '')
  if (REVIEW_DRESS.has(t)) return 'dress'
  if (REVIEW_TOP.has(t)) return 'top'
  if (REVIEW_BOTTOM.has(t)) return 'bottom'
  return null
}

// price_tier 1 HIGH STREET · 2 CONTEMPORARY · 3 PREMIUM · 4 LUXURY · 5 ULTRA.
// Don't pair ≤2 with ≥4; premium (3) bridges.
export function tierBandViolation(tiers: (number | null | undefined)[]): boolean {
  const t = tiers.filter((x): x is number => typeof x === 'number')
  return t.some((x) => x <= 2) && t.some((x) => x >= 4)
}

/**
 * May `it` sit in `slot` beside `anchor`? The one partner test of every
 * composer: the recipe's shortlists below and the sentence composer
 * (composer/ask-actions), which went without it until 2026-12-22 and offered
 * £71 trousers under a £700 blouse. strictness 0 holds the brand tiers, the
 * brand families and her price point (lib/price-point); 1 keeps only the price
 * point, for a garment slot the families left empty; 2 is the recipe's last
 * widening of a shortlist, whose looks are still refused by the price point.
 */
export function partnerFits(anchor: ItemWithBrand, anchorSlot: string, it: ItemWithBrand, slot: string, strictness: 0 | 1 | 2 = 0): boolean {
  if (strictness === 0 && (tierBandViolation([anchor.brand?.price_tier ?? null, it.brand?.price_tier ?? null]) || !familyFits(anchor.brand, it.brand, slot))) return false
  if (strictness < 2 && pricePointViolation([{ ...(anchor as any), slot: anchorSlot }, { ...(it as any), slot }])) return false
  return true
}

/**
 * Is the whole look at one price point? Two pieces can each sit beside the
 * anchor and still be far from each other (£120 trousers and £750 boots
 * around a £300 knit), so the look is read as well as each partner. `hers`
 * marks the pieces she already has (pinned, or from her wardrobe): they keep
 * to the brand tiers and are not held to a price point or a bracket.
 */
export function lookFits(
  anchor: ItemWithBrand,
  anchorSlot: string,
  items: { item: ItemWithBrand; slot: string }[],
  hers?: (item: ItemWithBrand) => boolean,
): boolean {
  if (tierBandViolation([anchor.brand?.price_tier ?? null, ...items.map((i) => i.item.brand?.price_tier ?? null)])) return false
  const held = hers ? items.filter((i) => !hers(i.item)) : items
  return !pricePointViolation([{ ...(anchor as any), slot: anchorSlot }, ...held.map((i) => ({ ...(i.item as any), slot: i.slot }))])
}

type GenerateOpts = Parameters<typeof generateCandidates>[0]

/**
 * The older generator (lib/composer generateCandidates) held to the same two
 * tests. The admin Composer page and the styling sets are built on it and had
 * neither until 2026-12-22: over twelve anchors, 113 of 118 Composer looks and
 * 20 of 22 set looks broke the price point (an £82 dress with £815 shoes and
 * a £20 bag). Every composer on that generator calls this instead, and a test
 * (review-compose.test) fails if one calls the generator directly. It lives
 * here, not in lib/composer, because a browser page imports that file and
 * the price rules read server code.
 *
 *  - A partner must pass partnerFits beside the anchor. A top or bottom the
 *    brand families leave with nothing loosens the families, as in the
 *    recipe; the price point is never loosened, so an anchor with nothing at
 *    its price gets no look.
 *  - The look as a whole must pass lookFits.
 *  - A shop piece with no pound price is not offered, because the price point
 *    cannot see it (the sentence composer does the same). An anchor with no
 *    price is held by its brand's tier, family and bracket, and its partners
 *    still sit at one price point with each other.
 *  - A piece she owns is hers already and is held to none of this.
 */
export function generateCandidatesAtPricePoint(opts: GenerateOpts & {
  /** Called for each combination refused for mixing price points, so an empty result can say why. */
  onOffPricePoint?: () => void
}): ComposerCandidate[] {
  const { onOffPricePoint, ...generate } = opts
  const { anchor, library, shortlistFilter, houseGate } = generate
  const anchorSlot = slotForItemType(anchor.item_type)
  const hers = (it: ItemWithBrand) => isOwnedItem(it as any)
  const beside = (it: ItemWithBrand, slot: string, strictness: 0 | 1) =>
    hers(it) || (priceOfItem(it as any).gbp != null && partnerFits(anchor, anchorSlot, it, slot, strictness))
  const callerKeeps = (it: ItemWithBrand, slot: Slot) => !shortlistFilter || shortlistFilter(it, slot)

  const skip = new Set([anchor.item_id, ...(generate.excludeItemIds ?? [])])
  const loosened = new Set<string>()
  for (const slot of slotPlanForAnchor(anchorSlot).required) {
    if (FINISH_SLOTS.has(slot)) continue
    const inFamily = library.some((it) =>
      !skip.has(it.item_id) && slotForItemType(it.item_type) === slot && callerKeeps(it, slot) && beside(it, slot, 0))
    if (!inFamily) loosened.add(slot)
  }

  return generateCandidates({
    ...generate,
    shortlistFilter: (it, slot) => callerKeeps(it, slot) && beside(it, slot, loosened.has(slot) ? 1 : 0),
    houseGate: (items) => {
      if (!lookFits(anchor, anchorSlot, items, hers)) { onOffPricePoint?.(); return false }
      return !houseGate || houseGate(items)
    },
  })
}

/** The slots a review look fills for an anchor: the other garment, shoes, bag. */
export function reviewSlotsFor(cat: ReviewAnchorCategory): { garment: 'top' | 'bottom' | null; slots: string[] } {
  const garment = cat === 'top' ? 'bottom' : cat === 'bottom' ? 'top' : null
  return { garment, slots: [...(garment ? [garment] : []), 'shoe', 'bag'] }
}

// A coat or jacket can also be the piece a look is built AROUND (Outfit
// Review's type filter: "fur coat outfits"). Kept out of reviewAnchorCategory
// on purpose: the Lab and the member composers pick their own anchors from the
// garments, and only Review offers outerwear as an anchor.
export type ReviewAnchorKind = ReviewAnchorCategory | 'outerwear'

export function reviewAnchorKind(itemType: string | null | undefined): ReviewAnchorKind | null {
  return reviewAnchorCategory(itemType) ?? (REVIEW_OUTERWEAR.has(String(itemType ?? '')) ? 'outerwear' : null)
}

/**
 * The shapes a look can take for an anchor, one slot list per shape. A garment
 * anchor has one shape (the other garment + shoes + bag); an outerwear anchor
 * goes over separates OR over a dress, and the two shapes compete on score.
 */
export function reviewSlotPlansFor(kind: ReviewAnchorKind): string[][] {
  if (kind === 'outerwear') return [['top', 'bottom', 'shoe', 'bag'], ['dress', 'shoe', 'bag']]
  return [reviewSlotsFor(kind).slots]
}

/**
 * Library minus outerwear, the anchor, and any duplicate listing of it (same
 * image or same name), minus what the ejection constraints exclude for this
 * anchor's formality band.
 */
export function reviewLibrary(
  library: ItemWithBrand[],
  anchor: ItemWithBrand,
  constraints?: EjectionConstraints | null,
  opts: { keepOuterwear?: boolean } = {},
): ItemWithBrand[] {
  const anchorImg = String(anchor.image_url ?? '')
  const anchorName = String(anchor.product_name ?? '').toLowerCase().trim()
  const band = formalityBand([anchor])
  return library.filter(
    (it) =>
      (opts.keepOuterwear || !REVIEW_OUTERWEAR.has(String(it.item_type))) &&
      it.item_id !== anchor.item_id &&
      !(anchorImg && String(it.image_url) === anchorImg) &&
      !(anchorName && String(it.product_name ?? '').toLowerCase().trim() === anchorName) &&
      !(constraints && isExcluded(constraints, it.item_id, slotForItemType(it.item_type), band)),
  )
}

// Coherence of a combo: average pairwise compat, anchor pairs weighted 2×.
export function reviewComboScore(anchor: ItemWithBrand, additions: ItemWithBrand[]): number {
  let sum = 0
  let w = 0
  for (const it of additions) { sum += 2 * pairCompat(anchor, it).total; w += 2 }
  for (let i = 0; i < additions.length; i++) {
    for (let j = i + 1; j < additions.length; j++) { sum += pairCompat(additions[i], additions[j]).total; w += 1 }
  }
  return w ? sum / w : 0
}

export function reviewFeature(it: ItemWithBrand): FeatureItem {
  return {
    item_type: (it.item_type ?? null) as string | null,
    colour_family: (it.colour_family ?? null) as string | null,
    // The item's 1-5 pattern score, passed through unchanged (the model keys
    // on its string form either way).
    pattern: (it.pattern ?? null) as unknown as string | null,
    material_formality: it.material_formality ?? null,
    brand_name: it.brand?.name ?? null,
    price_tier: it.brand?.price_tier ?? null,
  }
}

export interface ExtraSlot {
  slot: string
  /** A required extra slot with nothing to fill it means no look; an optional one competes with being left out. */
  required: boolean
  perSlotPool?: number
}

export interface ReviewComposeOpts {
  anchor: ItemWithBrand
  /** Already a `reviewLibrary` (or anything narrower). */
  library: ItemWithBrand[]
  /** Whose learned taste re-ranks: Chloe's live model in Review, the frozen stylist model in the Lab. */
  styleModel?: StyleModel | null
  /**
   * THE HOUSE BASE under `styleModel`: Chloe's learned model when the look is
   * being composed for another stylist. Both blend in at their own confidence
   * and their skip-pairs are pooled, so a stylist with ten decisions still
   * composes on everything Chloe has taught, and her own ten narrow it. Leave
   * unset when `styleModel` IS Chloe's — the same model twice would count double.
   */
  baseStyleModel?: StyleModel | null
  learnedPairs?: { approved: Set<string>; rejected: Set<string> } | null
  perSlotPool?: number
  count?: number
  maxUsesPerItem?: number
  /**
   * Per-piece pull on each slot's shortlist, added to the pairwise compat
   * before the top `perSlotPool` are taken: a member's loves and history, a
   * stylist's envelope, a variety penalty. Omitted = ranked by compat alone.
   */
  shortlistAdjust?: (item: ItemWithBrand) => number
  /** Extra score for a whole combination (anchor included), in ~[-1, 1] units already scaled. */
  comboBonus?: (all: ItemWithBrand[]) => number
  /** A further hard gate on the whole look (anchor first): a member's rule layer, say. */
  lookGate?: (all: ItemWithBrand[]) => boolean
  /**
   * A MEMBER'S RULE LAYER (lib/style-rules). When given, the House Style
   * Constitution is judged through her codes — global bans for everyone, her
   * persona's constitution or Chloe's — instead of the whole constitution:
   * a blocked code discards the combo, a soft one (the statement rule) lowers
   * its score. This is how a persona that dropped the statement rule keeps it
   * dropped, and how the relaxed pass can hand in the global bans alone.
   */
  rules?: MemberRules | null
  /**
   * Slots beyond the review shape (other garment + shoes + bag): outerwear
   * when the weather calls for it, jewellery to finish. An optional slot's
   * pool carries "leave it out", so a coat has to earn its place.
   */
  extraSlots?: ExtraSlot[]
  /** Pieces fixed in their slot before anything is chosen: an owned bag or coat the look is built around. */
  pinned?: { item: ItemWithBrand; slot: string }[]
  /** The occasion, for the constitution's occasion rules. */
  occasion?: string | null
  /**
   * Show fewer looks rather than pad the set with near-twins (Outfit Review,
   * where every pick is shown side by side). Off, the twins still go to the
   * back of the list — callers that run their own distinctness passes over a
   * wide candidate list (pilot composer, Quality Lab) keep every candidate.
   */
  noTwins?: boolean
  /**
   * Taken off a piece's rank, and off a look's score once per piece, when the
   * piece has never been scored (lib/pipeline itemNeedsScoring). pairCompat
   * leaves an unknown dimension out of its average, so an unscored piece in
   * the anchor's colour comes out at a perfect 1.00 on colour and brand tier
   * alone: on a labels project (2026-12-20) one unscored shoe label was in 111
   * of 225 looks, every one "COHERENCE 100". A piece nobody has read should
   * not outrank one that is known to match.
   */
  unscoredPenalty?: number
  /**
   * The most places one label may hold in a shoe or bag shortlist, so five
   * pumps from one house cannot be the whole choice. Unset = no cap.
   */
  finishBrandCap?: number
  /**
   * Fill the shoe shortlist a kind at a time (the best heel, the best tall
   * boot, the best flat…) instead of straight down the ranking. Five places
   * ranked by fit alone are often five of the same kind.
   */
  mixShoeKinds?: boolean
}

export interface ReviewPick {
  /** The additions, anchor excluded, each at its slot. */
  items: { item: ItemWithBrand; slot: string }[]
  score: number
  verdict: HouseVerdict
}

export interface ReviewComposeResult {
  picks: ReviewPick[]
  /** Every hard-rule violation that discarded a combo — for the rejection ledger. */
  rejectionHits: RuleHit[]
  /** How many picks the strict pass gave (no piece in more than `maxUsesPerItem`, no twins) before any loosening. */
  strictCount?: number
}

const EXTRA_SLOT_POOL = 3

/** Slots that finish a look rather than make it: swapping one of these alone is not a new outfit. */
const FINISH_SLOTS = new Set(['shoe', 'bag', 'jewellery'])

/**
 * How many pieces two picks may share before they read as the same outfit.
 * One, whatever the look's size: on a four-piece look, sharing two (same
 * jumper + same boots, another skirt) still read as a twin side by side
 * (2026-10-12).
 */
export function maxSharedWith(_n: number): number {
  return 1
}
/** Shortlist places kept for statement pieces when the anchor is plain. */
const STATEMENT_RESERVE = 2

/**
 * Compose, widening the per-slot shortlist when nothing passes. Five pieces
 * per slot is the right width when the shortlist has range; on a large
 * library it can be five near-identical pieces (the same camel knit five
 * times), and then the constitution refuses every combination for want of a
 * fitted piece, an echo or a statement. Doubling the shortlist twice gives
 * the rules something to choose from before the anchor is given up on.
 */
export function composeReviewLooks(opts: ReviewComposeOpts): ReviewComposeResult {
  const base = opts.perSlotPool ?? REVIEW_PER_SLOT_POOL
  const count = opts.count ?? REVIEW_PICK_COUNT
  let result = composeReviewLooksOnce({ ...opts, perSlotPool: base })
  // Widen too when the set is only full because the per-piece cap was
  // dropped: a dress anchor whose five shortlisted shoes hold one black
  // loafer came back with that loafer in every look (Chloe, 2026-11-12).
  for (const size of [base * 2, base * 4]) {
    if ((result.strictCount ?? result.picks.length) >= count || size > REVIEW_MAX_SLOT_POOL) break
    const wider = composeReviewLooksOnce({ ...opts, perSlotPool: size })
    if ((wider.strictCount ?? 0) > (result.strictCount ?? 0) || wider.picks.length > result.picks.length) result = wider
  }
  return result
}

/** The widest a slot shortlist is allowed to grow (20³ = 8,000 combinations). */
const REVIEW_MAX_SLOT_POOL = 20

function composeReviewLooksOnce(opts: ReviewComposeOpts): ReviewComposeResult {
  const {
    anchor,
    perSlotPool = REVIEW_PER_SLOT_POOL,
    count = REVIEW_PICK_COUNT,
    maxUsesPerItem = REVIEW_MAX_USES_PER_ITEM,
    shortlistAdjust,
    comboBonus,
    lookGate,
    rules,
    unscoredPenalty = 0,
    finishBrandCap,
  } = opts
  const unscored = new Map<string, boolean>()
  const isUnscored = (it: ItemWithBrand) => {
    let u = unscored.get(it.item_id)
    if (u == null) { u = itemNeedsScoring(it as unknown as Record<string, unknown>); unscored.set(it.item_id, u) }
    return u
  }
  const styleModel = opts.styleModel ?? emptyModel()
  const baseModel = opts.baseStyleModel ?? null
  const cat = reviewAnchorKind(anchor.item_type)
  if (!cat) return { picks: [], rejectionHits: [] }
  const anchorSlot = slotForItemType(anchor.item_type)
  const pinned = opts.pinned ?? []
  const pinnedIds = new Set(pinned.map((p) => p.item.item_id))
  const library = pinnedIds.size ? opts.library.filter((it) => !pinnedIds.has(it.item_id)) : opts.library

  // Top-ranked, brand-tier-coherent pieces per slot. When the anchor is a
  // plain piece, the last STATEMENT_RESERVE places go to the best statement
  // pieces (a hero print, a bold accessory, a colour pop) if the top of the
  // list has none — the constitution wants exactly one statement element,
  // and a shortlist of five perfectly compatible plain pieces can never
  // provide it. Measured 2026-10-11 on a 7k library: an Isabel Marant black
  // sweater produced 125 combinations and the rule refused every one.
  const anchorIsStatement = statementKind(toHouseItem(anchor)) != null
  const shortlistFor = (slot: string, strictness: 0 | 1 | 2) => library
      .filter((it) => slotForItemType(it.item_type) === slot)
      // Brand tiers, brand families and her price point: a £40 jumper never reaches the shortlist beside a £1,695 skirt.
      .filter((it) => partnerFits(anchor, anchorSlot, it, slot, strictness))
  const pool = (slot: string, size: number) => {
    // A garment slot left empty means no look at all: a £849 Dries skirt had
    // 16 tops at its price point and the brand-family filter took all 16
    // (2026-11-16). Loosen family/tier first, then the price point — never
    // the finish slots, which a look can do without.
    let candidates = shortlistFor(slot, 0)
    if (!candidates.length && !FINISH_SLOTS.has(slot)) candidates = shortlistFor(slot, 1)
    if (!candidates.length && !FINISH_SLOTS.has(slot)) candidates = shortlistFor(slot, 2)
    let ranked = candidates
      .map((it) => ({ it, rank: pairCompat(anchor, it).total + (shortlistAdjust ? shortlistAdjust(it) : 0) - (unscoredPenalty && isUnscored(it) ? unscoredPenalty : 0) }))
      .sort((a, b) => b.rank - a.rank)
    if (finishBrandCap && FINISH_SLOTS.has(slot)) {
      // One label's pieces past its cap go to the back of the list, not out of
      // it: a slot only that label can fill is still filled.
      const seen = new Map<string, number>()
      const lead: typeof ranked = []
      const rest: typeof ranked = []
      for (const r of ranked) {
        const b = String(r.it.brand?.name ?? '')
        const n = seen.get(b) ?? 0
        seen.set(b, n + 1)
        ;(n < finishBrandCap ? lead : rest).push(r)
      }
      ranked = [...lead, ...rest]
    }
    if (opts.mixShoeKinds && slot === 'shoe') {
      ranked = ranked.filter((r) => !isNotAShoe(r.it))
      const turn = new Map<string, number>()
      ranked = ranked
        .map((r, at) => {
          const kind = shoeKind(r.it) ?? 'other'
          const round = turn.get(kind) ?? 0
          turn.set(kind, round + 1)
          return { r, at, round }
        })
        .sort((a, b) => a.round - b.round || a.at - b.at)
        .map((x) => x.r)
    }
    const top = ranked.slice(0, size).map((x) => x.it)
    if (anchorIsStatement || top.some((it) => statementKind(toHouseItem(it, slot)) != null)) return top
    const statements = ranked.filter((x) => statementKind(toHouseItem(x.it, slot)) != null).slice(0, STATEMENT_RESERVE).map((x) => x.it)
    if (statements.length === 0) return top
    return [...top.slice(0, Math.max(0, size - statements.length)), ...statements]
  }

  type Choice = { item: ItemWithBrand; slot: string } | null
  // One cartesian product per shape the look can take (a garment anchor has
  // one; an outerwear anchor goes over separates or over a dress), all scored
  // together below.
  const combos: Choice[][] = []
  for (const coreSlots of reviewSlotPlansFor(cat)) {
    const slotChoices: Choice[][] = []
    const extras = (opts.extraSlots ?? []).filter((e) => !coreSlots.includes(e.slot) && e.slot !== anchorSlot)
    let viable = true
    for (const slot of coreSlots) {
      const pin = pinned.find((p) => p.slot === slot)
      const items = pin ? [pin.item] : pool(slot, perSlotPool)
      if (items.length === 0) {
        // Best-effort for a missing shoe or bag; a missing garment means this
        // shape has no clothes (a coat over nothing), so the shape is out.
        if (!FINISH_SLOTS.has(slot)) { viable = false; break }
        continue
      }
      slotChoices.push(items.map((item) => ({ item, slot })))
    }
    for (const extra of extras) {
      const pin = pinned.find((p) => p.slot === extra.slot)
      const items = pin ? [pin.item] : pool(extra.slot, extra.perSlotPool ?? EXTRA_SLOT_POOL)
      if (items.length === 0) {
        if (extra.required) { viable = false; break }
        continue
      }
      const choices: Choice[] = items.map((item) => ({ item, slot: extra.slot }))
      if (!extra.required && !pin) choices.push(null) // leave it out
      slotChoices.push(choices)
    }
    if (!viable || slotChoices.length === 0) continue

    // Cartesian product of this shape's slot pools.
    let shapeCombos: Choice[][] = [[]]
    for (const choices of slotChoices) {
      const next: Choice[][] = []
      for (const combo of shapeCombos) for (const c of choices) next.push([...combo, c])
      shapeCombos = next
    }
    // One at a time: a wide shortlist makes 100k+ combinations, and spreading
    // that many as arguments overflows the stack (every tap failed, 2026-11-16).
    for (const c of shapeCombos) combos.push(c)
  }
  if (combos.length === 0) return { picks: [], rejectionHits: [] }

  // HOUSE STYLE CONSTITUTION — the pre-score gate. Hard rules discard the
  // combo before it is scored; the learned skip-list is a SOFT penalty inside
  // the verdict, not a ban. Written rules override learned statistics. For a
  // member the verdict is read through her rule layer (judgeLook).
  const houseOpts = {
    occasion: opts.occasion ?? null,
    learnedApprovedPairs: opts.learnedPairs?.approved,
    learnedRejectedPairs: opts.learnedPairs?.rejected,
    softSkipPairs: baseModel
      ? new Set([...hardSkipPairs(baseModel), ...hardSkipPairs(styleModel)])
      : hardSkipPairs(styleModel),
  }
  const verdicts = new Map<string, HouseVerdict>()
  const houseItemsOf = (items: { item: ItemWithBrand; slot: string }[]) =>
    [toHouseItem(anchor), ...items.map((i) => toHouseItem(i.item, i.slot))]
  const verdictFor = (items: { item: ItemWithBrand; slot: string }[]) => {
    const key = items.map((i) => i.item.item_id).sort().join('|')
    let v = verdicts.get(key)
    if (!v) {
      v = evaluateHouseStyle(houseItemsOf(items), houseOpts)
      verdicts.set(key, v)
    }
    return v
  }
  const rejectionHits: RuleHit[] = []
  // Pass / penalty through the whole constitution (Review), or through her codes.
  const judge = (items: { item: ItemWithBrand; slot: string }[]): { pass: boolean; penalty: number } => {
    if (!rules) {
      const v = verdictFor(items)
      if (!v.pass) rejectionHits.push(...v.violations)
      return { pass: v.pass, penalty: 0 }
    }
    const j = judgeLook(houseItemsOf(items), rules, houseOpts)
    if (j.blocked) rejectionHits.push(...j.violations)
    return { pass: !j.blocked, penalty: j.penalty }
  }

  const scored = combos
    .map((combo) => combo.filter((c): c is { item: ItemWithBrand; slot: string } => c != null))
    .filter((items) => items.length > 0)
    // Pinned pieces are hers already — her wardrobe isn't held to a bracket or a price point.
    .filter((items) => lookFits(anchor, anchorSlot, items, (it) => pinnedIds.has(it.item_id)))
    .map((items) => ({ items, judged: judge(items) }))
    .filter(({ judged }) => judged.pass)
    .filter(({ items }) => !lookGate || lookGate([anchor, ...items.map((i) => i.item)]))
    .map(({ items, judged }) => {
      const all = [anchor, ...items.map((i) => i.item)]
      const features = all.map(reviewFeature)
      const coherence = reviewComboScore(anchor, items.map((i) => i.item))
      // The house base first, the stylist's own learning on top of it.
      const base = blendedScore(styleModel, baseModel ? blendedScore(baseModel, coherence, features) : coherence, features)
      const unread = unscoredPenalty ? items.filter((i) => isUnscored(i.item)).length * unscoredPenalty * 0.5 : 0
      const score = Math.max(0, Math.min(1, base - judged.penalty - unread + (comboBonus ? comboBonus(all) : 0)))
      return { items, score, verdict: verdictFor(items) }
    })
    .sort((a, b) => b.score - a.score)

  // Diversity: no single piece in more than `maxUsesPerItem` picks, and no
  // pick a near-twin of one already taken. The per-piece cap alone let the
  // top two scores through as the same dress + same bag with only the shoes
  // swapped (2026-10-11: "the same outfit twice every time"), because two
  // uses each is exactly what a twin needs. Any two picks share at most
  // `maxSharedWith` pieces — one. Top up in loosening passes only if that leaves the set
  // short: drop the per-piece cap first, then (last resort, unless
  // `noTwins`) the twin rule.
  const use = new Map<string, number>()
  const picked: (typeof scored)[number][] = []
  const shared = (a: (typeof scored)[number], b: (typeof scored)[number]) => {
    const ids = new Set(b.items.map(({ item }) => item.item_id))
    return a.items.filter(({ item }) => ids.has(item.item_id)).length
  }
  // The clothes make the outfit: the same top + trousers under the same coat
  // with other shoes and another bag is the same look (2026-10-11, the Rixo
  // coat and the Isabel Marant gilet each came back as two pairs of twins
  // that the piece count let through). Shoes, bag and jewellery are finishes.
  const clothesKey = (s: (typeof scored)[number]) =>
    s.items.filter(({ slot }) => !FINISH_SLOTS.has(slot)).map(({ item }) => item.item_id).sort().join('|')
  const isTwin = (s: (typeof scored)[number]) =>
    picked.some((p) =>
      shared(s, p) > maxSharedWith(Math.min(s.items.length, p.items.length)) ||
      (clothesKey(s) !== '' && clothesKey(s) === clothesKey(p)))
  const passes: ((s: (typeof scored)[number]) => boolean)[] = [
    (s) => !isTwin(s) && !s.items.some(({ item }) => (use.get(item.item_id) ?? 0) >= maxUsesPerItem),
    (s) => !isTwin(s),
    ...(opts.noTwins ? [] : [() => true]),
  ]
  let strictCount = 0
  for (const [pass, ok] of passes.entries()) {
    for (const s of scored) {
      if (picked.length >= count) break
      if (picked.includes(s) || !ok(s)) continue
      s.items.forEach(({ item }) => use.set(item.item_id, (use.get(item.item_id) ?? 0) + 1))
      picked.push(s)
    }
    if (pass === 0) strictCount = picked.length
    if (picked.length >= count) break
  }
  return { picks: picked, rejectionHits, strictCount }
}

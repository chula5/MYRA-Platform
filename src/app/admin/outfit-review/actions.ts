// NOT a 'use server' module, on purpose: every export of a 'use server' file is
// callable by anyone from the browser, and these run without an admin session
// (cron, src/lib pipelines, /me client actions). The admin UI calls the admin-gated
// wrappers in ./actions.gated.ts. Don't add 'use server' here.

import { createAdminClient } from '@/lib/supabase-server'
import { priceOfItem } from '@/lib/brand-affinity'
import { getItem, getReadyAndLiveItems } from '@/lib/admin-queries'
import { loadAskContext } from '@/app/admin/composer/ask-actions'
import { pairCompat, slotForItemType, slotPlanForAnchor, deriveSlotScores, deriveOutfitLevelScores } from '@/lib/composer'
import { recordStyleOffers } from '@/lib/style-brain-store'
import {
  formalityBand,
  deriveOccasionScores,
  confidenceGate,
} from '@/lib/pipeline'
import { recordHouseRejections } from '@/lib/house-style-store'
import { composeReviewLooks, reviewLibrary, reviewFeature, tierBandViolation, REVIEW_ANCHOR_TYPES, REVIEW_OUTERWEAR, REVIEW_PICK_COUNT, REVIEW_MAX_USES_PER_ITEM } from '@/lib/review-compose'
import { vectorForCandidate } from '@/lib/pipeline-store'
import { passesStylingGate, COMPOSER_GATE_CORE } from '@/lib/review-checks'
import { sellable } from '@/lib/stock-sellable'
import { weeksOld } from '@/lib/review-brand-brief'

/** "New" for the Review queue: arrived within this many weeks, and not marked down. */
const RECENT_WEEKS = 8

/** An unscored piece gives this much away to a scored one in the Review shortlist (see ReviewComposeOpts.unscoredPenalty). */
const REVIEW_UNSCORED_PENALTY = 0.1
/** One label holds at most this many places in a shoe or bag shortlist. */
const REVIEW_FINISH_BRAND_CAP = 2

// Anchor garments we generate review outfits for (the shared review recipe).
const ANCHOR_TYPES = REVIEW_ANCHOR_TYPES

const TARGET = 3

/** A piece's price in POUNDS when it can be converted (a 298,000 ₩ flat is £165), else as listed. */
function fmtItemPrice(it: { price?: unknown; price_gbp?: unknown; currency?: unknown }): string {
  const { gbp } = priceOfItem(it)
  if (gbp != null && String(it.currency ?? 'GBP').toUpperCase() !== 'GBP') return `£${Math.round(gbp)}`
  return fmtPrice(it.price as string | null | undefined, it.currency as string | null | undefined)
}

function fmtPrice(price: string | null | undefined, currency: string | null | undefined): string {
  if (!price) return ''
  const sym: Record<string, string> = { GBP: '£', USD: '$', EUR: '€', AUD: 'A$', CAD: 'C$', JPY: '¥' }
  const s = sym[currency ?? 'GBP'] ?? ''
  const clean = String(price).replace(/\.00$/, '')
  return s ? `${s}${clean}` : clean
}

export interface ReviewAnchor {
  item_id: string
  product_name: string
  brand_name: string | null
  image_url: string
  item_type: string
  colour_family: string | null
  price: string
  existingCount: number
  stock_status?: 'in_stock' | 'low_stock' | 'out_of_stock' | 'unknown' | null
  stock_sizes?: string[] | null
}

/** The queue's filters — brand is its own argument; these AND with it. */
export interface QueueFilters {
  /** Free text over name, brand, type, colour and material: "fur", "leopard", "wide leg". */
  q?: string
  itemType?: string
  colour?: string
  /** Offer coats and jackets as anchors too (the Review pages do; the autonomous pipeline does not). */
  includeOuterwear?: boolean
}

export interface QueueFacet {
  value: string
  count: number
}

// What a text search reads on a piece: name, brand, type, colour, material.
// "fur" finds a faux-fur coat by its name or its material either way.
function itemSearchText(it: any): string {
  return [
    it.product_name,
    it.brand?.name,
    String(it.item_type ?? '').replace(/_/g, ' '),
    it.colour_family,
    it.material_primary,
    it.material_category,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export interface ReviewItem {
  slot: string
  item_id: string
  product_name: string
  brand_name: string | null
  image_url: string
  price: string
  compat: number
  stock_status?: 'in_stock' | 'low_stock' | 'out_of_stock' | 'unknown' | null
  stock_sizes?: string[] | null
}

export interface ReviewCandidate {
  candidateIndex: number
  score: number
  // Confidence gate (see pipeline.ts): similarity to approved history minus
  // ejection / colour / brand penalties, with the reasons it scored low.
  similarity: number
  confidence: number
  lane: 'fast' | 'standard'
  reasons: string[]
  // House Style Constitution read-out.
  statement: string | null
  echoes: string[]
  items: ReviewItem[]
}

// mode 'needs-more' → anchors with fewer than TARGET outfits (default Review).
// mode 'exactly-one' → anchors styled into exactly ONE outfit so far (the "Extra
// Style Outfits" area: give already-started pieces more looks).
export async function getReviewQueue(
  limit = 60,
  shuffle = false,
  mode: 'needs-more' | 'exactly-one' = 'needs-more',
  brand: string | null = null,
  filters: QueueFilters = {},
): Promise<{ anchors: ReviewAnchor[]; brands: { name: string; count: number }[]; types: QueueFacet[]; colours: QueueFacet[]; error?: string }> {
  try {
    const admin = createAdminClient()
    // The pool and the outfit counts are read together, and a pool up to 30
    // minutes old is fine for choosing anchors (a fresh one is read behind it).
    const [library, { data: outfits }] = await Promise.all([
      getReadyAndLiveItems({ allowStale: true }),
      admin
        .from('outfit')
        .select('outfit_id, outfit_item(item_id, slot)')
        .neq('status', 'archived'),
    ])

    const count = new Map<string, number>()
    // A coat counts wherever it is worn: an outfit anchored on a top still
    // counts as one of the coat's outfits.
    const wornAsOuterwear = new Map<string, number>()
    for (const o of (outfits ?? []) as any[]) {
      const items = (o.outfit_item ?? []) as { item_id: string; slot: string }[]
      const bySlot = (s: string) => items.find((i) => i.slot === s)?.item_id
      const anchorId = bySlot('dress') || bySlot('top') || bySlot('bottom') || bySlot('outerwear') || items[0]?.item_id
      if (anchorId) count.set(anchorId, (count.get(anchorId) ?? 0) + 1)
      for (const i of items) {
        if (i.slot === 'outerwear') wornAsOuterwear.set(i.item_id, (wornAsOuterwear.get(i.item_id) ?? 0) + 1)
      }
    }

    const isAnchor = (t: string) => ANCHOR_TYPES.has(t) || (!!filters.includeOuterwear && REVIEW_OUTERWEAR.has(t))
    const ageOf = new Map<string, number>()
    const rows = (library as any[])
      .filter((it) => isAnchor(String(it.item_type)) && it.image_url)
      .map((it) => {
        const type = String(it.item_type)
        const anchor: ReviewAnchor = {
          item_id: it.item_id,
          product_name: it.product_name,
          brand_name: it.brand?.name ?? null,
          image_url: it.image_url,
          item_type: type,
          colour_family: it.colour_family ?? null,
          price: fmtItemPrice(it),
          existingCount: (REVIEW_OUTERWEAR.has(type) ? wornAsOuterwear : count).get(it.item_id) ?? 0,
          stock_status: it.stock_status ?? null,
          stock_sizes: it.stock_sizes ?? null,
        }
        ageOf.set(it.item_id, weeksOld(it as any))
        return { anchor, text: itemSearchText(it) }
      })
      .filter(({ anchor: a }) => (mode === 'exactly-one' ? a.existingCount === 1 : a.existingCount < TARGET))
    const mapped: ReviewAnchor[] = rows.map((r) => r.anchor)

    // Facets (brand, type, colour) with counts across ALL anchors that still
    // need outfits — computed before the filters + limit so every chip stays
    // selectable and its count is complete.
    const tally = (key: (a: ReviewAnchor) => string | null | undefined): QueueFacet[] => {
      const counts = new Map<string, number>()
      for (const a of mapped) {
        const v = (key(a) ?? '').trim()
        if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
      }
      return [...counts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    }
    const brands = tally((a) => a.brand_name).map(({ value, count }) => ({ name: value, count }))
    const types = tally((a) => a.item_type)
    const colours = tally((a) => a.colour_family)

    // Narrow to the chosen brand / type / colour and the text query (all AND).
    const q = (filters.q ?? '').trim().toLowerCase()
    const typeFilter = (filters.itemType ?? '').trim()
    const colourFilter = (filters.colour ?? '').trim().toLowerCase()
    const pool = rows
      .filter(({ anchor: a, text }) =>
        (!brand || (a.brand_name ?? '') === brand) &&
        (!typeFilter || a.item_type === typeFilter) &&
        (!colourFilter || (a.colour_family ?? '').toLowerCase() === colourFilter) &&
        (!q || text.includes(q)))
      .map((r) => r.anchor)

    // Refresh = reshuffle so different anchors surface each time. We still keep
    // most-needed (fewest existing outfits) first; the shuffle randomises ties,
    // and Array.sort is stable so that random order is preserved within a band.
    if (shuffle) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[pool[i], pool[j]] = [pool[j], pool[i]]
      }
    }
    // NEWEST FIRST (2026-12-20): among anchors that need outfits equally, the
    // newest arrivals lead and marked-down or archive pieces come last. A
    // refresh still reshuffles, within "arrived in the last two months" and
    // "older", so old stock no longer leads a fresh page.
    const age = (a: ReviewAnchor) => ageOf.get(a.item_id) ?? 520
    const band = (a: ReviewAnchor) => (age(a) <= RECENT_WEEKS ? 0 : 1)
    const anchors = pool
      .sort((a, b) => a.existingCount - b.existingCount || (shuffle ? band(a) - band(b) : age(a) - age(b) || a.product_name.localeCompare(b.product_name)))
      .slice(0, limit)

    return { anchors, brands, types, colours }
  } catch (err) {
    console.error('[getReviewQueue]', err)
    return { anchors: [], brands: [], types: [], colours: [], error: err instanceof Error ? err.message : 'Failed to load queue' }
  }
}

export interface ComposeForReviewOpts {
  /** Narrow the library before composing: THREE WAYS keeps one companion type per way. */
  libraryFilter?: (it: any) => boolean
  count?: number
  occasion?: string | null
  /** Pieces to leave out altogether: what the styling checks blamed when an anchor is composed again. */
  exclude?: Set<string>
  /** A pull on each slot's shortlist: a labels project leans to its own labels' shoes and bags. */
  prefer?: (it: any) => number
  /** Hold every look to the whole of the styling checks (a redo), not only the ones the composer always applies. */
  strictGate?: (all: any[]) => boolean
}

export async function composeForReview(anchorItemId: string, opts: ComposeForReviewOpts = {}): Promise<{
  anchor?: { item_id: string; product_name: string; brand_name: string | null; image_url: string; item_type: string; price: string; stock_status?: string | null; stock_sizes?: string[] | null }
  candidates?: ReviewCandidate[]
  error?: string
}> {
  try {
    // Every anchor on the page composes in turn (server actions queue), so
    // the context is the minute-long shared read the ask bar uses and the
    // anchor comes from the pool — no per-anchor DB round trips.
    const [[styleModel, constraints, approvedVectors, config, learnedPairs], library] = await Promise.all([
      loadAskContext(),
      getReadyAndLiveItems({ allowStale: true }),
    ])
    const anchor: any = library.find((it) => it.item_id === anchorItemId) ?? await getItem(anchorItemId)
    if (!anchor) return { error: 'Anchor not found' }

    // THE REVIEW RECIPE (lib/review-compose): brand-tier-coherent slot pools,
    // House Style Constitution gate, Style Brain blend, diversity cap. Shared
    // with the Quality Lab so both surfaces compose the same way.
    let narrowed = reviewLibrary(library, anchor, constraints)
    if (opts.libraryFilter) narrowed = narrowed.filter(opts.libraryFilter)
    if (opts.exclude?.size) narrowed = narrowed.filter((it) => !opts.exclude!.has(it.item_id))
    // A piece with no pound price slips past the price point (nothing to
    // compare) and cannot be shown with a price: a hundred Aquazzura pieces
    // read from the UAE shop in dirhams were styled into everything
    // (2026-12-20). Not composed until it has one.
    // Nor is a piece that cannot be bought: the pool here is every ready
    // piece, sold-out ones included (a sold-out The Row trouser was styled
    // under a coat the same day).
    narrowed = narrowed.filter((it: any) => Number(it.price_gbp) > 0 && sellable(it))
    // What MYRA can already tell is wrong from the pieces is never composed:
    // a tall boot under trousers, sandals with a coat, evening shoes with
    // jeans, two colour pops (lib/review-checks).
    const asPieces = (all: any[]) => all.map((item) => ({ item, slot: slotForItemType(item.item_type) }))
    const base = {
      anchor,
      library: narrowed,
      styleModel,
      learnedPairs,
      noTwins: true,
      count: opts.count,
      occasion: opts.occasion ?? null,
      shortlistAdjust: opts.prefer,
      finishBrandCap: REVIEW_FINISH_BRAND_CAP,
    }
    const fullGate = (all: any[]) => passesStylingGate(asPieces(all)) && (!opts.strictGate || opts.strictGate(all))
    const coreGate = (all: any[]) => passesStylingGate(asPieces(all), COMPOSER_GATE_CORE)
    // Three rungs, each used only if the one before left the set short:
    //   1. the whole gate, pieces MYRA has not read yet held back (their
    //      colour match reads as a false 100, which is how one label's shoes
    //      came to lead half a project);
    //   2. the whole gate, unread pieces let in at face value — a sparse
    //      anchor (a marked-down gown with twenty combinations in all) has
    //      little else;
    //   3. only what is wrong whatever else is true. The styling checks say
    //      on the card what each of those gets wrong. A redo (strictGate)
    //      never reaches this rung: it exists to find a look that passes.
    const rungs: (() => ReturnType<typeof composeReviewLooks>)[] = [
      () => composeReviewLooks({ ...base, unscoredPenalty: REVIEW_UNSCORED_PENALTY, lookGate: fullGate }),
      () => composeReviewLooks({ ...base, lookGate: fullGate }),
      ...(opts.strictGate ? [] : [() => composeReviewLooks({ ...base, lookGate: coreGate })]),
    ]
    type Pick = ReturnType<typeof composeReviewLooks>['picks'][number]
    const want = opts.count ?? REVIEW_PICK_COUNT
    const picks: Pick[] = []
    const rejectionHits: ReturnType<typeof composeReviewLooks>['rejectionHits'] = []
    const use = new Map<string, number>()
    const keyOf = (p: Pick) => p.items.map((i) => i.item.item_id).sort().join('|')
    const clothesOf = (p: Pick) => p.items.filter((i) => i.slot !== 'shoe' && i.slot !== 'bag' && i.slot !== 'jewellery').map((i) => i.item.item_id).sort().join('|')
    const take = (list: Pick[], cap: number) => {
      for (const p of list) {
        if (picks.length >= want) return
        if (picks.some((t) => keyOf(t) === keyOf(p) || (clothesOf(t) !== '' && clothesOf(t) === clothesOf(p)))) continue
        if (p.items.some((i) => (use.get(i.item.item_id) ?? 0) >= cap)) continue
        p.items.forEach((i) => use.set(i.item.item_id, (use.get(i.item.item_id) ?? 0) + 1))
        picks.push(p)
      }
    }
    const made: Pick[][] = []
    for (const rung of rungs) {
      if (picks.length >= want) break
      const res = rung()
      if (!made.length) rejectionHits.push(...res.rejectionHits)
      made.push(res.picks)
      take(res.picks, REVIEW_MAX_USES_PER_ITEM)
    }
    // Last resort: the same shoe a third time rather than fewer looks.
    for (const list of made) take(list, Infinity)
    void recordHouseRejections(rejectionHits, anchorItemId)

    const candidates = reviewCandidatesFromPicks(anchor, picks, { styleModel, constraints, approvedVectors, config })

    // Every shown candidate is an OFFER — the denominator of approval rates.
    void recordStyleOffers(
      picks.map((s) => ({
        items: [reviewFeature(anchor), ...s.items.map((i) => reviewFeature(i.item))],
        anchorItemId,
        itemIds: [anchor.item_id, ...s.items.map((i) => i.item.item_id)],
      })),
      'review',
    )

    return { anchor: anchorPayload(anchor), candidates }
  } catch (err) {
    console.error('[composeForReview]', err)
    return { error: err instanceof Error ? err.message : 'Failed to compose' }
  }
}

/**
 * The Review card's read-out for each pick: vector + confidence gate, the
 * House verdict's statement and echoes, the pieces with prices. Shared with
 * the project composer (lib/review-projects), which stores what it returns.
 */
export function reviewCandidatesFromPicks(
  anchor: any,
  picks: ReturnType<typeof composeReviewLooks>['picks'],
  ctx: { styleModel: any; constraints: any; approvedVectors: any; config: { fast_lane_threshold: number } },
): ReviewCandidate[] {
  const { styleModel, constraints, approvedVectors, config } = ctx
  const anchorItemId = anchor.item_id
  {
    const feat = reviewFeature
    const candidates: ReviewCandidate[] = picks.map((s, idx) => {
      // Vector + confidence gate at composition time.
      const entries = [
        { item: anchor, slot: slotForItemType(anchor.item_type) },
        ...s.items.map(({ item }) => ({ item, slot: slotForItemType(item.item_type) })),
      ]
      const occasion = deriveOccasionScores(entries)
      const vector = vectorForCandidate(
        entries,
        occasion,
        deriveOutfitLevelScores(anchor, entries.slice(1)),
        deriveSlotScores(entries),
      )
      const gate = confidenceGate({
        vector,
        approvedVectors,
        items: entries.map((e) => feat(e.item)),
        itemIds: entries.map((e) => e.item.item_id),
        itemLabels: entries.map((e) => [e.item.brand?.name, e.item.product_name].filter(Boolean).join(' ')),
        slotByItemId: Object.fromEntries(entries.map((e) => [e.item.item_id, e.slot])),
        band: formalityBand(entries.map((e) => e.item)),
        constraints,
        model: styleModel,
      })
      // House verdict: soft penalties fold into confidence; statement + echoes
      // travel with the candidate for display.
      const hv = s.verdict
      const confidence = gate.confidence - hv.penaltyTotal
      const statementIt = hv.statement
        ? [anchor, ...s.items.map((i) => i.item)].find((i: any) => i.item_id === hv.statement!.itemId)
        : null
      return {
        candidateIndex: idx,
        score: Number(s.score.toFixed(3)),
        similarity: Number(gate.similarity.toFixed(3)),
        confidence: Number(confidence.toFixed(3)),
        lane: confidence >= config.fast_lane_threshold ? 'fast' as const : 'standard' as const,
        reasons: [...gate.reasons, ...hv.penalties.map((p) => p.message)],
        statement: statementIt
          ? `${[statementIt.brand?.name, statementIt.product_name].filter(Boolean).join(' ')} (${hv.statement!.kind})`
          : null,
        echoes: hv.echoes,
        items: s.items.map(({ item: it }: any) => ({
          slot: slotForItemType(it.item_type),
          item_id: it.item_id,
          product_name: it.product_name,
          brand_name: it.brand?.name ?? null,
          image_url: it.image_url,
          price: fmtItemPrice(it),
          compat: Number(pairCompat(anchor, it).total.toFixed(3)),
          stock_status: it.stock_status ?? null,
          stock_sizes: it.stock_sizes ?? null,
        })),
      }
    })
    return candidates
  }
}

export function anchorPayload(anchor: any) {
  return {
    item_id: anchor.item_id,
    product_name: anchor.product_name,
    brand_name: anchor.brand?.name ?? null,
    image_url: anchor.image_url,
    item_type: String(anchor.item_type),
    price: fmtItemPrice(anchor),
    stock_status: anchor.stock_status ?? null,
    stock_sizes: anchor.stock_sizes ?? null,
  }
}

// Swap options (with price), brand-tier-coherent, no outerwear.
// ADD an item to a candidate: returns the best items for the slots NOT yet
// filled for this anchor (e.g. add a bag, shoes, jewellery, or a bottom),
// ranked by compatibility. A query searches the whole library instead.
export async function getReviewAddOptions(
  anchorItemId: string,
  presentSlots: string[],
  excludeItemIds: string[],
  query: string,
  brand: string | null = null,
  filters: PickerFilters = {},
): Promise<{ options: ReviewItem[]; missingSlots: string[]; brands: { name: string; count: number }[] }> {
  try {
    const { library, anchor } = await pickerContext(anchorItemId)
    if (!anchor) return { options: [], missingSlots: [], brands: [] }
    const anchorTier = anchor.brand?.price_tier ?? null
    const exclude = new Set(excludeItemIds)
    const q = query.trim().toLowerCase()

    const plan = slotPlanForAnchor(slotForItemType(anchor.item_type))
    const valid = new Set<string>([...plan.required, ...plan.optional])
    const present = new Set(presentSlots)
    const missing = Array.from(valid).filter((s) => !present.has(s))

    let pool = reviewLibrary(library, anchor).filter((it: any) => !exclude.has(it.item_id))
    if (q) {
      pool = pool.filter((it: any) => itemSearchText(it).includes(q))
    } else if (!filters.itemType) {
      pool = pool.filter((it: any) => missing.includes(slotForItemType(it.item_type)))
    }
    pool = applyPickerFilters(pool, filters)
    pool = pool.filter((it: any) => !tierBandViolation([anchorTier, it.brand?.price_tier ?? null]))

    const brands = brandsFromPool(pool)
    const bf = (brand ?? '').trim().toLowerCase()
    const filtered = bf ? pool.filter((it: any) => (it.brand?.name ?? '').trim().toLowerCase() === bf) : pool

    const options: ReviewItem[] = filtered
      .map((it: any) => ({
        slot: slotForItemType(it.item_type),
        item_id: it.item_id,
        product_name: it.product_name,
        brand_name: it.brand?.name ?? null,
        image_url: it.image_url,
        price: fmtItemPrice(it),
        compat: Number(pairCompat(anchor, it).total.toFixed(3)),
        stock_status: it.stock_status ?? null,
        stock_sizes: it.stock_sizes ?? null,
      }))
      .sort((a, b) => b.compat - a.compat)
      .slice(0, 30)

    return { options, missingSlots: missing, brands }
  } catch (err) {
    console.error('[getReviewAddOptions]', err)
    return { options: [], missingSlots: [], brands: [] }
  }
}

// The swap / add picker answers a keystroke, so it never waits: the library
// is whatever pool is in memory (refreshed behind it) and the anchor comes
// from that pool — a database read only for a piece outside it (a screenshot
// draft), remembered once it has been read.
const anchorMemory = new Map<string, { at: number; item: any }>()
const ANCHOR_MEMORY_MS = 10 * 60_000
async function pickerContext(anchorItemId: string): Promise<{ library: any[]; anchor: any | null }> {
  const library = await getReadyAndLiveItems({ allowStale: true, neverBlock: true })
  let anchor: any = library.find((it) => it.item_id === anchorItemId) ?? null
  if (!anchor) {
    const kept = anchorMemory.get(anchorItemId)
    if (kept && Date.now() - kept.at < ANCHOR_MEMORY_MS) anchor = kept.item
    else {
      anchor = await getItem(anchorItemId)
      if (anchor) anchorMemory.set(anchorItemId, { at: Date.now(), item: anchor })
    }
  }
  return { library, anchor }
}

/** The picker's one-tap colour and type chips. */
export interface PickerFilters {
  colour?: string
  itemType?: string
}

// The picker always sent colour and type, but nothing read them, so those
// chips did nothing. A chosen type widens past the slot (sneakers from a
// heel's slot); colour narrows whatever the pool is.
function applyPickerFilters(pool: any[], filters: PickerFilters): any[] {
  return pool.filter((it: any) =>
    (!filters.itemType || it.item_type === filters.itemType) &&
    (!filters.colour || String(it.colour_family ?? '').toLowerCase() === filters.colour))
}

// Distinct brands present in a pool, with counts, alphabetically. Used to
// populate the swap/add brand filter dropdown.
function brandsFromPool(pool: any[]): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const it of pool) {
    const b = (it.brand?.name ?? '').trim()
    if (b) counts.set(b, (counts.get(b) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function getReviewSwapOptions(
  anchorItemId: string,
  slot: string,
  excludeItemIds: string[],
  query: string,
  brand: string | null = null,
  filters: PickerFilters = {},
): Promise<{ options: ReviewItem[]; brands: { name: string; count: number }[] }> {
  try {
    const { library, anchor } = await pickerContext(anchorItemId)
    if (!anchor) return { options: [], brands: [] }
    const exclude = new Set(excludeItemIds)
    const anchorTier = anchor.brand?.price_tier ?? null
    const q = query.trim().toLowerCase()

    let pool = reviewLibrary(library, anchor).filter((it: any) => !exclude.has(it.item_id))

    if (q) {
      pool = pool.filter((it: any) => itemSearchText(it).includes(q))
    } else if (!filters.itemType) {
      pool = pool.filter((it: any) => slotForItemType(it.item_type) === slot)
    }
    pool = applyPickerFilters(pool, filters)

    pool = pool.filter((it: any) => !tierBandViolation([anchorTier, it.brand?.price_tier ?? null]))

    // Brand list from the full (pre brand-filter) pool, so every brand stays
    // selectable; then narrow to the chosen brand if one is set.
    const brands = brandsFromPool(pool)
    const bf = (brand ?? '').trim().toLowerCase()
    const filtered = bf ? pool.filter((it: any) => (it.brand?.name ?? '').trim().toLowerCase() === bf) : pool

    const options: ReviewItem[] = filtered
      .map((it: any) => ({
        slot: slotForItemType(it.item_type),
        item_id: it.item_id,
        product_name: it.product_name,
        brand_name: it.brand?.name ?? null,
        image_url: it.image_url,
        price: fmtItemPrice(it),
        compat: Number(pairCompat(anchor, it).total.toFixed(3)),
        stock_status: it.stock_status ?? null,
        stock_sizes: it.stock_sizes ?? null,
      }))
      .sort((a, b) => b.compat - a.compat)
      .slice(0, 30)

    return { options, brands }
  } catch (err) {
    console.error('[getReviewSwapOptions]', err)
    return { options: [], brands: [] }
  }
}

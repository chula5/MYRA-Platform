'use client'

import { useState, useTransition, useEffect, useRef } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import { composeForAnchor, searchAnchorItems, approveCandidate, getSwapOptions, rescoreCandidate, recordSwap } from './actions.gated'
import { composeFromAsk } from './ask-actions.gated'
import type { ComposedCandidatePayload, HouseRejectionSummary, SlotPlanPayload, SwapOption } from './actions'
import type { AskPiece, AskResult } from './ask-actions'

type Slot = 'outerwear' | 'top' | 'bottom' | 'dress' | 'shoe' | 'bag' | 'jewellery' | 'accessory'

type CandidateItem = ComposedCandidatePayload['items'][number]

interface AnchorItem {
  item_id: string
  product_name: string
  image_url: string
  item_type: string
  brand_name: string | null
}

interface BrandOption {
  brand_id: string
  name: string
}

interface ComposerClientProps {
  initialAnchorId: string | null
  initialAnchor: AnchorItem | null
  initialItems: AnchorItem[]
  libraryCount: number
  brands?: BrandOption[]
  /** A sentence handed over from the item library (?ask=) — composed on arrival. */
  initialAsk?: string
}

const SLOT_LABEL: Record<string, string> = {
  outerwear: 'OUTERWEAR',
  top: 'TOP',
  bottom: 'BOTTOM',
  dress: 'DRESS',
  shoe: 'SHOE',
  bag: 'BAG',
  jewellery: 'JEWELLERY',
  accessory: 'ACCESSORY',
}

// Map an item_type to its slot. Mirrors composer.ts so we don't have to wait
// on the server response to decide which slots are optional.
const ITEM_TYPE_TO_SLOT_CLIENT: Record<string, Slot> = {
  coat: 'outerwear', trench: 'outerwear', jacket: 'outerwear',
  blazer: 'outerwear', gilet: 'outerwear', cape: 'outerwear',
  shirt: 'top', blouse: 'top', 't-shirt': 'top',
  knitwear: 'top', corset: 'top', bodysuit: 'top',
  trousers: 'bottom', jeans: 'bottom', shorts: 'bottom', skirt: 'bottom',
  mini_dress: 'dress', midi_dress: 'dress', maxi_dress: 'dress',
  shirt_dress: 'dress', slip_dress: 'dress',
  boot: 'shoe', heel: 'shoe', flat: 'shoe',
  sneaker: 'shoe', mule: 'shoe', sandal: 'shoe',
  tote: 'bag', shoulder_bag: 'bag', clutch: 'bag',
  crossbody: 'bag', structured_bag: 'bag',
  belt: 'accessory', scarf: 'accessory', hat: 'accessory',
  gloves: 'accessory', sunglasses: 'accessory', hair_accessory: 'accessory',
  necklace: 'jewellery', earrings: 'jewellery', bracelet: 'jewellery',
  ring: 'jewellery', brooch: 'jewellery',
}

function deriveSlotPlanFromItemType(itemType: string): { required: Slot[]; optional: Slot[] } {
  const anchorSlot = ITEM_TYPE_TO_SLOT_CLIENT[itemType] ?? 'top'
  switch (anchorSlot) {
    case 'dress':
      return { required: ['shoe'], optional: ['outerwear', 'bag', 'jewellery'] }
    case 'top':
      return { required: ['bottom', 'shoe'], optional: ['outerwear', 'bag', 'jewellery'] }
    case 'bottom':
      return { required: ['top', 'shoe'], optional: ['outerwear', 'bag', 'jewellery'] }
    case 'outerwear':
      return { required: ['top', 'bottom', 'shoe'], optional: ['bag', 'jewellery'] }
    case 'shoe':
      return { required: ['top', 'bottom'], optional: ['outerwear', 'bag', 'jewellery'] }
    case 'bag':
      return { required: ['top', 'bottom', 'shoe'], optional: ['outerwear', 'jewellery'] }
    case 'jewellery':
    case 'accessory':
      return { required: ['top', 'bottom', 'shoe'], optional: ['outerwear', 'bag'] }
  }
}

export default function ComposerClient({
  initialAnchor,
  initialItems,
  libraryCount,
  brands = [],
  initialAsk = '',
}: ComposerClientProps) {
  const [anchor, setAnchor] = useState<AnchorItem | null>(initialAnchor)
  const [searchOpen, setSearchOpen] = useState(initialAnchor === null && !initialAsk)
  // BUILD FROM WORDS — the sentence, how it was read, and the other pieces
  // that fit its lead piece (tap one to rebuild around it).
  const [askText, setAskText] = useState(initialAsk)
  const [asked, setAsked] = useState<{ text: string; pieces: NonNullable<AskResult['pieces']>; notes: string[]; alternatives: AskPiece[] } | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [brandFilter, setBrandFilter] = useState('')
  const [searchResults, setSearchResults] = useState<AnchorItem[]>(initialItems)
  const [searching, startSearch] = useTransition()
  // A plain flag, not useTransition: on React 18 an async transition stops
  // pending at its first await, so the page read "no compatible compositions"
  // while the composer was still working.
  const [composing, setComposing] = useState(false)
  const [candidates, setCandidates] = useState<ComposedCandidatePayload[]>([])
  const [error, setError] = useState<string | null>(null)
  const [approvalState, setApprovalState] = useState<Record<number, { approving: boolean; approved: boolean; outfitId?: string; projectId?: string }>>({})
  const [dismissed, setDismissed] = useState<Set<number>>(new Set())
  const [slotPlan, setSlotPlan] = useState<SlotPlanPayload | null>(null)
  const [rejections, setRejections] = useState<HouseRejectionSummary | null>(null)
  // Per-candidate edits — if present, these override the original server items/score
  const [edits, setEdits] = useState<Record<number, CandidateItem[]>>({})
  const [editScores, setEditScores] = useState<Record<number, number>>({})
  const [rescoring, setRescoring] = useState<Record<number, boolean>>({})
  // Swap modal state
  const [swap, setSwap] = useState<{ candidateIdx: number; itemIdx: number | null; slot: Slot } | null>(null)
  const [swapOptions, setSwapOptions] = useState<SwapOption[]>([])
  const [swapLoading, setSwapLoading] = useState(false)
  const [swapQuery, setSwapQuery] = useState('')
  const swapDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Auto-compose if landed with an anchor (or a sentence) in the URL
  useEffect(() => {
    if (initialAsk.trim()) runAsk(initialAsk, initialAnchor?.item_id ?? null)
    else if (initialAnchor && candidates.length === 0) {
      compose(initialAnchor.item_id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Compose from her words — around the current anchor when there is one,
  // else around the piece the words lead with.
  function runAsk(text: string, anchorId: string | null, fromAlternatives = false) {
    const q = text.trim()
    if (!q) return
    setError(null)
    setComposing(true)
    setSearchOpen(false)
    void (async () => {
      const res = await composeFromAsk(q, anchorId, { surface: 'composer', anchorFromAsk: fromAlternatives }).catch((e: unknown) => ({
        error: e instanceof Error ? e.message : 'Compose failed',
      } as AskResult))
      setComposing(false)
      if (res.anchor) {
        const a = res.anchor
        setAnchor({ item_id: a.item_id, product_name: a.product_name, image_url: a.image_url, item_type: a.item_type, brand_name: a.brand_name })
      }
      // A fresh build brings its alternatives; a rebuild around one of them
      // keeps that list, with the anchor it replaced swapped in.
      const previous = anchor && anchor.item_id !== anchorId ? [{ ...anchor, colour_family: null, price: '' }] : []
      const alternatives = fromAlternatives
        ? [...previous, ...(asked?.alternatives ?? []).filter((x) => x.item_id !== anchorId)]
        : res.anchorAlternatives ?? []
      setAsked({ text: q, pieces: res.pieces ?? [], notes: res.notes ?? [], alternatives })
      if (res.error) {
        setError(res.error)
        setCandidates([])
        setSlotPlan(null)
        setRejections(null)
        return
      }
      setCandidates((res.candidates ?? []) as unknown as ComposedCandidatePayload[])
      setSlotPlan(null)
      setRejections(null)
      setApprovalState({})
      setDismissed(new Set())
      setEdits({})
      setEditScores({})
    })()
  }

  function compose(anchorId: string) {
    setError(null)
    setAsked(null)
    setComposing(true)
    void (async () => {
      const res = await composeForAnchor(anchorId).catch((e: unknown) => ({
        error: e instanceof Error ? e.message : 'Compose failed',
      } as Awaited<ReturnType<typeof composeForAnchor>>))
      setComposing(false)
      if (res.error) {
        setError(res.error)
        setCandidates([])
        setSlotPlan(null)
        setRejections(null)
        return
      }
      setCandidates(res.candidates ?? [])
      setSlotPlan(res.slotPlan ?? null)
      setRejections(res.houseRejections ?? null)
      setApprovalState({})
      setDismissed(new Set())
      setEdits({})
      setEditScores({})
    })()
  }

  function itemsFor(idx: number, candidate: ComposedCandidatePayload): CandidateItem[] {
    return edits[idx] ?? candidate.items
  }

  function scoreFor(idx: number, candidate: ComposedCandidatePayload): number {
    return editScores[idx] ?? candidate.score
  }

  function effectivePlan(): { required: Slot[]; optional: Slot[] } {
    if (slotPlan) return { required: slotPlan.required, optional: slotPlan.optional }
    if (anchor) return deriveSlotPlanFromItemType(anchor.item_type)
    return { required: [], optional: [] }
  }

  function isOptionalSlot(slot: Slot): boolean {
    return effectivePlan().optional.includes(slot)
  }

  function slotsNotFilled(idx: number, candidate: ComposedCandidatePayload): Slot[] {
    const plan = effectivePlan()
    if (plan.optional.length === 0) return []
    const filled = new Set(itemsFor(idx, candidate).map((i) => i.slot as Slot))
    return plan.optional.filter((s) => !filled.has(s))
  }

  // Shared fetch for the swap/add picker. `query` empty → relevant same-slot
  // suggestions; non-empty → search the whole library across every slot.
  async function fetchSwapOptions(slot: Slot, excludeIds: string[], query: string) {
    if (!anchor) { setSwapLoading(false); return }
    setSwapLoading(true)
    const res = await getSwapOptions(anchor.item_id, slot, excludeIds, query)
    setSwapOptions(res.options ?? [])
    setSwapLoading(false)
  }

  async function openSwap(candidateIdx: number, itemIdx: number, slot: Slot) {
    setSwap({ candidateIdx, itemIdx, slot })
    setSwapQuery('')
    setSwapOptions([])
    const candidate = candidates[candidateIdx]
    const current = itemsFor(candidateIdx, candidate)
    await fetchSwapOptions(slot, current.map((i) => i.item_id), '')
  }

  async function openAddSlot(candidateIdx: number, slot: Slot) {
    setSwap({ candidateIdx, itemIdx: null, slot })
    setSwapQuery('')
    setSwapOptions([])
    const candidate = candidates[candidateIdx]
    const current = itemsFor(candidateIdx, candidate)
    await fetchSwapOptions(slot, current.map((i) => i.item_id), '')
  }

  // Debounced search inside the swap picker — searches the full library.
  function onSwapQueryChange(q: string) {
    setSwapQuery(q)
    if (!swap) return
    const candidate = candidates[swap.candidateIdx]
    const current = itemsFor(swap.candidateIdx, candidate)
    const excludeIds = current.map((i) => i.item_id)
    if (swapDebounce.current) clearTimeout(swapDebounce.current)
    swapDebounce.current = setTimeout(() => {
      fetchSwapOptions(swap.slot, excludeIds, q)
    }, 220)
  }

  async function performSwap(option: SwapOption) {
    if (!swap || !anchor) return
    const candidate = candidates[swap.candidateIdx]
    const current = itemsFor(swap.candidateIdx, candidate)
    const replacement: CandidateItem = {
      // Use the picked item's OWN slot so a cross-slot pick lands correctly.
      slot: option.slot,
      item_id: option.item_id,
      product_name: option.product_name,
      brand_name: option.brand_name,
      image_url: option.image_url,
      compat: option.compat,
    }
    // Style Brain: a replacement is an EJECTION — record the from→to delta and
    // context so the pipeline learns which items keep getting swapped out.
    if (swap.itemIdx !== null && current[swap.itemIdx]) {
      void recordSwap(anchor.item_id, current[swap.itemIdx].item_id, option.item_id, {
        candidateItemIds: [anchor.item_id, ...current.map((i) => i.item_id)],
      })
    }
    const next =
      swap.itemIdx === null
        ? [...current, replacement] // adding a new slot
        : current.map((it, i) => (i === swap.itemIdx ? replacement : it))
    setEdits((e) => ({ ...e, [swap.candidateIdx]: next }))
    setSwap(null)
    setSwapOptions([])
    await applyRescore(swap.candidateIdx, next)
  }

  async function removeItem(candidateIdx: number, itemIdx: number) {
    if (!anchor) return
    const candidate = candidates[candidateIdx]
    const current = itemsFor(candidateIdx, candidate)
    // A removal is an ejection too (no replacement).
    if (current[itemIdx]) {
      void recordSwap(anchor.item_id, current[itemIdx].item_id, null, {
        candidateItemIds: [anchor.item_id, ...current.map((i) => i.item_id)],
      })
    }
    const next = current.filter((_, i) => i !== itemIdx)
    setEdits((e) => ({ ...e, [candidateIdx]: next }))
    await applyRescore(candidateIdx, next)
  }

  async function applyRescore(candidateIdx: number, items: CandidateItem[]) {
    if (!anchor) return
    setRescoring((r) => ({ ...r, [candidateIdx]: true }))
    const res = await rescoreCandidate(
      anchor.item_id,
      items.map((i) => ({ itemId: i.item_id, slot: i.slot })),
    )
    setRescoring((r) => ({ ...r, [candidateIdx]: false }))
    if (res.score === undefined) return
    setEditScores((s) => ({ ...s, [candidateIdx]: res.score! }))
    // Also update per-item compats so the detail strip shows fresh numbers
    setEdits((e) => {
      const list = e[candidateIdx]
      if (!list) return e
      return {
        ...e,
        [candidateIdx]: list.map((it) => ({
          ...it,
          compat: res.itemCompat?.[it.item_id] ?? it.compat,
        })),
      }
    })
  }

  function pickAnchor(item: AnchorItem) {
    setAnchor(item)
    setSearchOpen(false)
    setSearchQuery('')
    compose(item.item_id)
  }

  function runSearch(q: string, brand: string) {
    setSearchQuery(q)
    setBrandFilter(brand)
    startSearch(async () => {
      const res = await searchAnchorItems(q, brand || undefined)
      if (res.data) setSearchResults(res.data)
    })
  }

  async function approve(candidateIdx: number, candidate: ComposedCandidatePayload) {
    if (!anchor) return
    const items = itemsFor(candidateIdx, candidate)
    setApprovalState(s => ({ ...s, [candidateIdx]: { approving: true, approved: false } }))
    const res = await approveCandidate(
      anchor.item_id,
      items.map(i => i.item_id),
      items.map(i => i.slot),
      { score: candidate.score },
    )
    if (res.error) {
      setApprovalState(s => ({ ...s, [candidateIdx]: { approving: false, approved: false } }))
      setError(res.error)
      return
    }
    setApprovalState(s => ({
      ...s,
      [candidateIdx]: { approving: false, approved: true, outfitId: res.outfitId, projectId: res.projectId },
    }))
  }

  function discard(candidateIdx: number) {
    setDismissed(s => {
      const next = new Set(Array.from(s))
      next.add(candidateIdx)
      return next
    })
  }

  const visibleCandidates = candidates.filter((_, i) => !dismissed.has(i))

  return (
    <div>
      {/* BUILD FROM WORDS — around the anchor when there is one */}
      <form
        onSubmit={(e) => { e.preventDefault(); runAsk(askText, anchor?.item_id ?? null) }}
        className="mb-4 flex flex-col sm:flex-row gap-2"
      >
        <div className="relative flex-1">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[10px] text-[#7C838B]">✦</span>
          <input
            value={askText}
            onChange={(e) => setAskText(e.target.value)}
            placeholder={anchor
              ? 'ASK AROUND THIS ANCHOR — E.G. FIND A LONG DRESS AND BROWN BOOTS TO GO WITH IT'
              : 'DESCRIBE THE OUTFIT — E.G. A BLUE SILK DRESS, BROWN ISABEL MARANT HEELS AND A LEATHER JACKET'}
            aria-label="Describe the outfit"
            className="w-full border border-[#0A0A0A] bg-white pl-9 pr-4 py-3 text-[13px] tracking-[0.04em] text-[#4A4E57] placeholder:text-[11px] placeholder:tracking-[0.09em] placeholder:text-[#A8A8A4] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={composing || !askText.trim()}
          className="bg-[#0A0A0A] text-white px-6 py-3 text-[10px] tracking-[0.09em] hover:bg-[#333] transition-colors duration-300 disabled:opacity-50"
        >
          {composing ? 'COMPOSING…' : anchor ? 'COMPOSE AROUND ANCHOR →' : 'COMPOSE →'}
        </button>
        {anchor && (
          <button
            type="button"
            onClick={() => { setAnchor(null); setCandidates([]); runAsk(askText, null) }}
            disabled={composing || !askText.trim()}
            title="Ignore the anchor and build the whole look from the words"
            className="border border-[#E2E0DB] text-[#6B6B6B] px-4 py-3 text-[10px] tracking-[0.09em] hover:border-[#0A0A0A] hover:text-[#4A4E57] transition-colors disabled:opacity-50"
          >
            NEW LOOK FROM WORDS
          </button>
        )}
      </form>

      {asked && (
        <div className="mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[9px] tracking-[0.113em] text-[#A8A8A4]">READ AS</span>
            {asked.pieces.map((p, i) => (
              <span
                key={i}
                title={p.relaxed ?? undefined}
                className={`px-2.5 py-1 text-[9px] tracking-[0.09em] border ${p.found === 0 ? 'border-[#E8B4B4] text-[#B83A3A]' : 'border-[#E2E0DB] text-[#4A4E57]'}`}
              >
                {p.label.toUpperCase()}
                <span className="text-[#A8A8A4]"> · {p.byAnchor ? 'ANCHOR' : p.found === 0 ? 'NONE' : `${p.found} FOUND`}{p.relaxed ? ' ▲' : ''}</span>
              </span>
            ))}
          </div>
          {asked.notes.map((n, i) => (
            <p key={i} className="mt-2 text-[9px] tracking-[0.08em] text-[#7C838B]">▲ {n.toUpperCase()}</p>
          ))}
          {asked.alternatives.length > 0 && (
            <div className="mt-3">
              <p className="text-[9px] tracking-[0.113em] text-[#A8A8A4] mb-2">ALSO FITS YOUR WORDS — TAP ONE TO BUILD AROUND IT</p>
              <div data-lenis-prevent className="flex gap-2 overflow-x-auto pb-1">
                {asked.alternatives.map((alt) => (
                  <button
                    key={alt.item_id}
                    type="button"
                    onClick={() => runAsk(asked.text, alt.item_id, true)}
                    disabled={composing}
                    title={[alt.brand_name, alt.product_name].filter(Boolean).join(' — ')}
                    className="flex-shrink-0 w-20 text-left group disabled:opacity-50"
                  >
                    <div className="aspect-[3/4] bg-[#F2F2F0] overflow-hidden group-hover:opacity-85 transition-opacity">
                      <img src={thumbUrl(alt.image_url, 240)} alt={alt.product_name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                    </div>
                    <p className="text-[8px] tracking-[0.068em] text-[#A8A8A4] mt-1 truncate">{(alt.brand_name ?? '—').toUpperCase()}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Anchor strip */}
      <div className="bg-white border border-[#E2E0DB] mb-8 p-6 flex items-start gap-6">
        <div className="w-32 h-40 flex-shrink-0 bg-[#F2F2F0] overflow-hidden">
          {anchor ? (
            <img src={thumbUrl(anchor.image_url, 600)} alt={anchor.product_name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-[9px] tracking-[0.09em] text-[#A8A8A4]">NO ANCHOR</span>
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] tracking-[0.113em] text-[#6B6B6B] mb-2">ANCHOR ITEM</p>
          {anchor ? (
            <>
              <p className="text-[11px] tracking-[0.09em] text-[#A8A8A4] mb-1">
                {(anchor.brand_name ?? '—').toUpperCase()}
              </p>
              <p className="text-[18px] tracking-[0.036em] text-[#4A4E57] mb-2">
                {anchor.product_name.toUpperCase()}
              </p>
              <p className="text-[10px] tracking-[0.09em] text-[#6B6B6B]">
                {anchor.item_type.replace(/_/g, ' ').toUpperCase()}
              </p>
            </>
          ) : (
            <p className="text-[13px] tracking-[0.045em] text-[#6B6B6B]">
              PICK AN ITEM FROM YOUR LIBRARY TO ANCHOR THE COMPOSITION.
            </p>
          )}
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSearchOpen(o => !o)}
              className="bg-[#0A0A0A] text-white px-6 py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#333] transition-colors duration-300"
            >
              {anchor ? 'CHANGE ANCHOR' : 'PICK ANCHOR'}
            </button>
            {anchor && (
              <button
                type="button"
                onClick={() => compose(anchor.item_id)}
                disabled={composing}
                className="border border-[#0A0A0A] text-[#4A4E57] px-6 py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors duration-300 disabled:opacity-50"
              >
                {composing ? 'COMPOSING…' : 'RECOMPOSE'}
              </button>
            )}
            <span className="text-[10px] tracking-[0.09em] text-[#A8A8A4]">
              LIBRARY: {libraryCount} READY/LIVE ITEMS
            </span>
          </div>
        </div>
      </div>

      {/* Anchor picker drawer */}
      {searchOpen && (
        <div className="bg-white border border-[#E2E0DB] mb-8 p-6">
          <p className="text-[10px] tracking-[0.113em] text-[#6B6B6B] mb-4">SELECT ANCHOR</p>
          <div className="flex gap-3 mb-4">
            <input
              type="text"
              placeholder="SEARCH BY PRODUCT NAME"
              value={searchQuery}
              onChange={(e) => runSearch(e.target.value, brandFilter)}
              className="flex-1 border border-[#E2E0DB] bg-white px-4 py-2.5 text-[12px] tracking-[0.045em] text-[#4A4E57] focus:outline-none focus:border-[#0A0A0A]"
            />
            <select
              value={brandFilter}
              onChange={(e) => runSearch(searchQuery, e.target.value)}
              title="Filter anchor items by brand"
              className="w-[200px] border border-[#E2E0DB] bg-white px-3 py-2.5 text-[11px] tracking-[0.054em] text-[#4A4E57] focus:outline-none focus:border-[#0A0A0A]"
            >
              <option value="">ALL BRANDS</option>
              {brands.map((b) => (
                <option key={b.brand_id} value={b.brand_id}>{b.name.toUpperCase()}</option>
              ))}
            </select>
          </div>
          <div data-lenis-prevent className="grid grid-cols-6 gap-3 max-h-[480px] overflow-y-auto">
            {searching && searchResults.length === 0 && (
              <p className="col-span-6 text-[10px] tracking-[0.09em] text-[#A8A8A4]">SEARCHING…</p>
            )}
            {searchResults.length === 0 && !searching && (
              <p className="col-span-6 text-[10px] tracking-[0.09em] text-[#A8A8A4]">NO MATCHES</p>
            )}
            {searchResults.map((item) => (
              <button
                key={item.item_id}
                type="button"
                onClick={() => pickAnchor(item)}
                className="group text-left"
              >
                <div className="aspect-[3/4] bg-[#F2F2F0] overflow-hidden mb-2 group-hover:opacity-85 transition-opacity">
                  {item.image_url ? (
                    <img src={thumbUrl(item.image_url, 384)} alt={item.product_name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <span className="text-[9px] tracking-[0.068em] text-[#A8A8A4]">NO IMAGE</span>
                    </div>
                  )}
                </div>
                <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] truncate">
                  {(item.brand_name ?? '—').toUpperCase()}
                </p>
                <p className="text-[10px] tracking-[0.045em] text-[#4A4E57] truncate">
                  {item.product_name.toUpperCase()}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="mb-6 p-4 border border-[#E8B4B4] bg-[#FDECEC]">
          <p className="text-[10px] tracking-[0.09em] text-[#B83A3A]">{error.toUpperCase()}</p>
        </div>
      )}

      {/* Candidates */}
      {composing && (
        <div className="py-20 text-center">
          <p className="text-[11px] tracking-[0.113em] text-[#A8A8A4]">COMPOSING…</p>
        </div>
      )}

      {!composing && anchor && visibleCandidates.length === 0 && candidates.length === 0 && !error && (
        <div className="py-20 text-center">
          <p className="text-[11px] tracking-[0.113em] text-[#A8A8A4]">
            NO COMPATIBLE COMPOSITIONS FOUND IN THE CURRENT LIBRARY.
          </p>
          {rejections && rejections.tried > 0 ? (
            <div className="mt-6 mx-auto max-w-2xl text-left border border-[#E5E5E0] bg-white p-6">
              <p className="text-[11px] tracking-[0.113em] text-[#4A4E57]">
                {rejections.tried.toLocaleString()} LOOKS TRIED
                {rejections.widestPool > 4 ? ` · SHORTLIST WIDENED TO ${rejections.widestPool} PIECES PER SLOT` : ''}
              </p>
              <p className="text-[10px] tracking-[0.09em] text-[#6B6B6B] mt-2">
                {rejections.passed > 0
                  ? `${rejections.passed.toLocaleString()} PASSED THE HOUSE RULES BUT SCORED BELOW THE COHERENCE FLOOR. THE REST WERE REFUSED BY:`
                  : 'THE HOUSE RULES REFUSED EVERY ONE. WHY:'}
              </p>
              {rejections.byCode.length > 0 && (
                <ul className="mt-4 space-y-3">
                  {rejections.byCode.slice(0, 6).map((r) => (
                    <li key={r.code} className="flex items-baseline gap-4">
                      <span className="text-[11px] tracking-[0.09em] text-[#4A4E57] w-16 shrink-0 text-right tabular-nums">
                        {r.count.toLocaleString()}
                      </span>
                      <span>
                        <span className="block text-[10px] tracking-[0.113em] text-[#4A4E57]">{r.rule.toUpperCase()}</span>
                        <span className="block text-[12px] text-[#6B6B6B] mt-0.5">e.g. {r.message}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[10px] tracking-[0.09em] text-[#A8A8A4] mt-5">
                COUNTS ARE RULE BREAKS — ONE LOOK CAN BREAK SEVERAL. PICK A DIFFERENT ANCHOR OR ADD PIECES THAT FIX THE TOP REASON.
              </p>
            </div>
          ) : (
            <p className="text-[10px] tracking-[0.09em] text-[#A8A8A4] mt-2">
              {rejections?.offPricePoint
                ? `${rejections.offPricePoint.toLocaleString()} LOOKS MIXED PRICE POINTS AND WERE NOT SHOWN. NOTHING ELSE IN THE LIBRARY SITS AT THIS ANCHOR'S PRICE.`
                : 'ADD MORE READY/LIVE ITEMS OR PICK A DIFFERENT ANCHOR.'}
            </p>
          )}
        </div>
      )}

      {!composing && visibleCandidates.length > 0 && (
        <div>
          <div className="flex items-baseline justify-between mb-6">
            <p className="text-[10px] tracking-[0.113em] text-[#6B6B6B]">
              {visibleCandidates.length} CANDIDATE COMPOSITION{visibleCandidates.length === 1 ? '' : 'S'}
            </p>
            <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4]">
              RANKED BY COMPOSITIONAL COHERENCE
            </p>
          </div>
          <div className="grid grid-cols-2 gap-6">
            {candidates.map((candidate, idx) => {
              if (dismissed.has(idx)) return null
              const state = approvalState[idx]
              const items = itemsFor(idx, candidate)
              const score = scoreFor(idx, candidate)
              const isEdited = !!edits[idx]
              const missingOptionalSlots = slotsNotFilled(idx, candidate)
              const isRescoring = !!rescoring[idx]
              return (
                <div key={idx} className="bg-white border border-[#E2E0DB] p-5">
                  <div className="flex items-baseline justify-between mb-2">
                    <p className="text-[10px] tracking-[0.113em] text-[#4A4E57]">
                      COMPOSITION {String(idx + 1).padStart(2, '0')}
                      {candidate.lane === 'fast' && (
                        <span className="ml-2 bg-[#3D7A50] text-white text-[8px] tracking-[0.09em] px-1.5 py-0.5 rounded">FAST LANE</span>
                      )}
                      {isEdited && (
                        <span className="ml-2 text-[9px] tracking-[0.09em] text-[#C4A882]">EDITED</span>
                      )}
                    </p>
                    <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4]">
                      {isRescoring ? 'RESCORING…' : `COHERENCE ${(score * 100).toFixed(0)}`}
                      {typeof candidate.confidence === 'number' && !isRescoring && (
                        <span> · CONFIDENCE {(candidate.confidence * 100).toFixed(0)}</span>
                      )}
                    </p>
                  </div>
                  {/* House Style read-out: statement + echo */}
                  {(candidate.statement || (candidate.echoes?.length ?? 0) > 0) && (
                    <p className="mb-2 text-[8px] tracking-[0.06em] text-[#A8A8A4] leading-relaxed">
                      {candidate.statement && <span className="text-[#4A4E57]">STATEMENT: {candidate.statement.toUpperCase()}</span>}
                      {candidate.statement && (candidate.echoes?.length ?? 0) > 0 && ' · '}
                      {(candidate.echoes?.length ?? 0) > 0 && <span>ECHO: {candidate.echoes[0].toUpperCase()}</span>}
                    </p>
                  )}
                  {/* Confidence-gate penalties — why this isn't a fast-lane outfit */}
                  {(candidate.reasons?.length ?? 0) > 0 && (
                    <ul className="mb-3 space-y-0.5">
                      {candidate.reasons.map((r, ri) => (
                        <li key={ri} className="text-[8px] tracking-[0.06em] text-[#7C838B] leading-relaxed">▲ {r.toUpperCase()}</li>
                      ))}
                    </ul>
                  )}

                  {/* Item grid: anchor + additions */}
                  <div className="grid grid-cols-4 gap-2 mb-5">
                    {anchor && (
                      <div className="relative">
                        <div className="aspect-[3/4] bg-[#F2F2F0] overflow-hidden">
                          <img src={thumbUrl(anchor.image_url, 600)} alt={anchor.product_name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                        </div>
                        <div className="absolute top-1 left-1 bg-[#0A0A0A] text-white px-1.5 py-0.5 text-[8px] tracking-[0.068em]">
                          ANCHOR
                        </div>
                        <p className="text-[8px] tracking-[0.068em] text-[#A8A8A4] mt-1 truncate">
                          {(anchor.brand_name ?? '—').toUpperCase()}
                        </p>
                      </div>
                    )}
                    {items.map((item, itemIdx) => {
                      const optional = isOptionalSlot(item.slot as Slot)
                      return (
                        <div key={`${item.item_id}-${itemIdx}`} className="relative group">
                          <div className="aspect-[3/4] bg-[#F2F2F0] overflow-hidden">
                            {item.image_url ? (
                              <img src={thumbUrl(item.image_url, 384)} alt={item.product_name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                            ) : (
                              <div className="w-full h-full" />
                            )}
                          </div>
                          {/* Hover overlay with actions */}
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors duration-200 flex flex-col items-center justify-center gap-1 opacity-0 group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => openSwap(idx, itemIdx, item.slot as Slot)}
                              className="bg-white text-[#4A4E57] px-2 py-1 text-[9px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors"
                            >
                              SWAP
                            </button>
                            {optional && (
                              <button
                                type="button"
                                onClick={() => removeItem(idx, itemIdx)}
                                className="bg-white/90 text-[#4A4E57] px-2 py-1 text-[9px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors"
                              >
                                REMOVE
                              </button>
                            )}
                          </div>
                          <p className="text-[8px] tracking-[0.09em] text-[#6B6B6B] mt-1">
                            {SLOT_LABEL[item.slot] ?? item.slot.toUpperCase()}
                          </p>
                          <p className="text-[8px] tracking-[0.068em] text-[#A8A8A4] truncate">
                            {(item.brand_name ?? '—').toUpperCase()}
                          </p>
                        </div>
                      )
                    })}
                  </div>

                  {/* Missing optional slots — add buttons */}
                  {missingOptionalSlots.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 mb-5">
                      <span className="text-[9px] tracking-[0.09em] text-[#A8A8A4]">ADD:</span>
                      {missingOptionalSlots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => openAddSlot(idx, slot)}
                          className="border border-[#E2E0DB] text-[#6B6B6B] px-2 py-1 text-[9px] tracking-[0.09em] hover:border-[#0A0A0A] hover:text-[#4A4E57] transition-colors"
                        >
                          + {SLOT_LABEL[slot] ?? slot.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Detail strip */}
                  <div className="border-t border-[#E2E0DB] pt-3 mb-4 space-y-1">
                    {items.map((item, itemIdx) => (
                      <div key={`${item.item_id}-${itemIdx}-row`} className="flex items-center justify-between text-[10px] tracking-[0.045em]">
                        <span className="text-[#4A4E57] truncate flex-1 mr-3">
                          <span className="text-[#6B6B6B] mr-2">{SLOT_LABEL[item.slot] ?? item.slot}</span>
                          {item.product_name}
                        </span>
                        <span className="text-[#A8A8A4] flex-shrink-0">
                          {(item.compat * 100).toFixed(0)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    {state?.approved && state.outfitId && state.projectId ? (
                      <a
                        href={`/admin/projects/${state.projectId}/outfits/${state.outfitId}/edit`}
                        className="flex-1 bg-[#C4A882] text-white px-4 py-2.5 text-[10px] tracking-[0.09em] text-center hover:opacity-85 transition-opacity"
                      >
                        APPROVED → EDIT DRAFT
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={state?.approving || isRescoring}
                        onClick={() => approve(idx, candidate)}
                        className="flex-1 bg-[#0A0A0A] text-white px-4 py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#333] transition-colors duration-300 disabled:opacity-50"
                      >
                        {state?.approving ? 'APPROVING…' : 'APPROVE TO DRAFT'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => discard(idx)}
                      className="border border-[#E2E0DB] text-[#6B6B6B] px-4 py-2.5 text-[10px] tracking-[0.09em] hover:border-[#0A0A0A] hover:text-[#4A4E57] transition-colors duration-300"
                    >
                      DISCARD
                    </button>
                  </div>

                  {state?.approved && (
                    <p className="mt-3 text-[9px] tracking-[0.081em] text-[#C4A882] leading-relaxed">
                      ✦ REFINED HIGGSFIELD SHOOT GENERATING IN THE BACKGROUND (~30–60S) — IT&rsquo;LL BE SAVED TO CLOUDINARY AND SET AS THE DRAFT&rsquo;S DISPLAY IMAGE.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Swap modal */}
      {swap && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center pt-16"
          onClick={() => setSwap(null)}
        >
          <div
            data-lenis-prevent
            className="bg-white border border-[#E2E0DB] w-full max-w-3xl mx-6 p-6 max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-baseline justify-between mb-4 pb-3 border-b border-[#E2E0DB]">
              <div>
                <p className="text-[10px] tracking-[0.113em] text-[#6B6B6B]">
                  {swap.itemIdx === null ? 'ADD' : 'SWAP'} · {SLOT_LABEL[swap.slot] ?? swap.slot.toUpperCase()}
                </p>
                <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mt-1">
                  {swapQuery.trim()
                    ? 'SEARCHING ALL ITEMS · MOST RELEVANT FIRST'
                    : 'SUGGESTED FOR THIS SLOT · SEARCH TO PICK ANY ITEM'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwap(null)}
                className="text-[18px] text-[#A8A8A4] hover:text-[#4A4E57] transition-colors"
              >
                ×
              </button>
            </div>

            {/* Search the entire library — pick any item, any slot */}
            <input
              type="text"
              autoFocus
              placeholder="SEARCH ANY ITEM BY NAME, BRAND OR TYPE…"
              value={swapQuery}
              onChange={(e) => onSwapQueryChange(e.target.value)}
              className="w-full border border-[#E2E0DB] bg-white px-4 py-2.5 text-[12px] tracking-[0.045em] text-[#4A4E57] focus:outline-none focus:border-[#0A0A0A] mb-5"
            />

            {swapLoading ? (
              <p className="text-[10px] tracking-[0.09em] text-[#A8A8A4] py-10 text-center">LOADING…</p>
            ) : swapOptions.length === 0 ? (
              <p className="text-[10px] tracking-[0.09em] text-[#A8A8A4] py-10 text-center">
                {swapQuery.trim() ? 'NO ITEMS MATCH THAT SEARCH.' : 'NO ITEMS IN THIS SLOT — SEARCH TO PICK ANY ITEM.'}
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-3">
                {swapOptions.map((opt) => (
                  <button
                    key={opt.item_id}
                    type="button"
                    onClick={() => performSwap(opt)}
                    className="group text-left"
                  >
                    <div className="aspect-[3/4] bg-[#F2F2F0] overflow-hidden mb-2 group-hover:opacity-85 transition-opacity">
                      {opt.image_url ? (
                        <img src={thumbUrl(opt.image_url, 384)} alt={opt.product_name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                      ) : (
                        <div className="w-full h-full" />
                      )}
                    </div>
                    <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] truncate">
                      {(opt.brand_name ?? '—').toUpperCase()}
                    </p>
                    <p className="text-[10px] tracking-[0.045em] text-[#4A4E57] truncate">
                      {opt.product_name.toUpperCase()}
                    </p>
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-[9px] tracking-[0.09em] text-[#A8A8A4]">
                        COMPAT {(opt.compat * 100).toFixed(0)}
                      </span>
                      {!opt.sameSlot && (
                        <span className="text-[8px] tracking-[0.068em] text-[#C4A882]">
                          → {SLOT_LABEL[opt.slot] ?? opt.slot.toUpperCase()}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

'use client'

// BLACK FRIDAY — the sales at her own brands: the SALE page from the price tag
// in the corner, and the sale door on For You.
//
// Drawn only while one of her brands is on sale with pieces in her size
// (lib/sales/picks). The pieces come in a stylist's order: what fills a gap in
// her wardrobe, what she was waiting for, what her searches found, then the
// rest from her labels. Every piece shows what it costs now and what it cost.
// Fetched by itself after the page opens, so the sale never holds the curtain.
//
// Redesign 2026-11-29: a big count for a heading, the brands as one picker
// plus a sliding row of chips (never a wall of names — Chloe, 2026-11-22),
// and the pieces two across in fixed columns of rounded photos.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useScrollTo } from '@/lib/smooth-scroll'
import FallbackImage from '@/components/FallbackImage'
import SavePieceHeart from '@/components/me/SavePieceHeart'
import WaysToWear from '@/components/me/WaysToWear'
import { ArrowUpRightIcon, BackIcon, SlidersIcon } from '@/components/me/AppIcons'
import { loadMySale, type SaleView, type SalePiece } from './sale-actions'

const FIRST = 24

const SLOT_WORD: Record<string, string> = {
  top: 'tops', bottom: 'trousers and skirts', shoe: 'shoes', outerwear: 'coats', dress: 'dresses', bag: 'bags', jewellery: 'jewellery', accessory: 'accessories',
}

/** `standalone`: the SALE page from the price tag — more pieces, and says so when nothing is on sale. */
/** `initial`: the view already read (the sale door on For You). `inPanel`: drawn inside that door, which carries the heading. */
export default function BlackFriday({ testMemberId, standalone = false, initial, inPanel = false }: {
  testMemberId?: string
  standalone?: boolean
  initial?: (SaleView & { blackFriday: boolean }) | null
  inPanel?: boolean
}) {
  const router = useRouter()
  const [view, setView] = useState<(SaleView & { blackFriday: boolean }) | null>(initial ?? null)
  const [brand, setBrand] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  // The piece she tapped, open in the mirror — the shop is the last step.
  const [opened, setOpened] = useState<SalePiece | null>(null)
  // A brand narrows the pieces beneath; when the grid is below the fold it
  // comes up into view (a member tapped brand after brand without seeing them).
  const gridRef = useRef<HTMLDivElement>(null)
  const pickerRef = useRef<HTMLSelectElement>(null)
  const scrollTo = useScrollTo()
  const cols = useSaleColumns()
  const siteFor = (name: string): string | null => {
    const p = (view?.pieces ?? []).find((x) => x.brand === name && x.url)
    try { return p?.url ? new URL(p.url).origin : null } catch { return null }
  }
  const pick = (name: string | null) => {
    const next = name && brand !== name ? name : null
    setBrand(next); setAll(false)
    const el = gridRef.current
    if (next && el && el.getBoundingClientRect().top > window.innerHeight * 0.55) scrollTo(el, { offset: -120 })
  }

  useEffect(() => {
    if (initial) return
    let live = true
    loadMySale(testMemberId, standalone ? 160 : 48).then((v) => { if (live) setView(v) }).catch(() => { /* no sale section is no loss */ })
    return () => { live = false }
  }, [testMemberId, standalone, initial])

  const shown = useMemo(() => {
    const list = view?.pieces ?? []
    return brand ? list.filter((p) => p.brand === brand) : list
  }, [view, brand])

  const back = () => { if (window.history.length > 1) router.back(); else router.push('/me') }

  const topBar = standalone && (
    <div className="relative flex items-center justify-between mb-5">
      <button type="button" onClick={back} aria-label="Back" className="app-circle"><BackIcon /></button>
      {view && <p className="absolute left-1/2 -translate-x-1/2 text-[17px] font-semibold text-[#0B0C0E]">{view.blackFriday ? 'Black Friday' : 'The sale'}</p>}
      {view && view.pieces.length > 0 ? (
        // The filter circle opens the phone's own brand picker.
        <label className="app-circle cursor-pointer" aria-label="Filter by brand">
          <SlidersIcon />
          {brand && <span aria-hidden className="app-dot" />}
          <select
            ref={pickerRef}
            aria-label="Filter by brand"
            value={brand ?? ''}
            onChange={(e) => pick(e.target.value || null)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-[16px]"
          >
            <option value="">All brands · {view.pieces.length}</option>
            {view.brands.map((b) => <option key={b.brand_id} value={b.name}>{b.name} · {b.line}</option>)}
          </select>
        </label>
      ) : <span className="w-12" />}
    </div>
  )

  if (standalone && !view) return <div className="pt-2">{topBar}</div>
  if (standalone && view && !view.pieces.length) {
    return (
      <section className="pt-2">
        {topBar}
        <h1 className="app-h1">Nothing of yours is on sale today.</h1>
        <p className="app-body text-[#5B5F66] mt-4 max-w-[620px]">
          MYRA checks your brands every few hours and tells you the moment one starts. Ring Wait for sale on a saved piece to hear when that one drops.
        </p>
      </section>
    )
  }
  if (!view || !view.pieces.length) return null
  const gapLine = view.gaps.length ? `Your wardrobe is short of ${view.gaps.slice(0, 2).map((g) => SLOT_WORD[g.slot] ?? g.slot).join(' and ')} — those come first.` : null
  // The honest count: every piece on sale for her, not only the ones on this page.
  const n = view.total ?? view.pieces.length

  return (
    <section id="black-friday" className={`${inPanel ? '' : 'mb-16 pt-2'} scroll-mt-28`}>
      {topBar}
      {!inPanel && (
        <>
          <h1 className="app-h1">{n} of your {n === 1 ? 'piece is' : 'pieces are'} cheaper today</h1>
          <p className="app-sub mt-2">Your brands, in your size.</p>
        </>
      )}
      {gapLine && <p className="app-sub mt-1 !text-[#0B0C0E]">{gapLine}</p>}

      {/* All brands first (with the picker's chevron), then her brands on sale as chips that slide. */}
      <div className="app-row mt-5 -mx-5 px-5 scroll-px-5 sm:mx-0 sm:px-0 sm:scroll-px-0 pb-1">
        <button type="button" onClick={() => (brand ? pick(null) : pickerRef.current?.showPicker?.())}
          className={`${brand ? 'app-chip' : 'app-chip-on'} shrink-0`}>
          All brands · {n}
          {!brand && standalone && <svg aria-hidden viewBox="0 0 12 8" className="w-3 h-2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M1 1.5 6 6.5l5-5" /></svg>}
        </button>
        {view.brands.map((b) => (
          <button key={b.brand_id} type="button" onClick={() => pick(b.name)} className={`${brand === b.name ? 'app-chip-on' : 'app-chip'} shrink-0`}>
            {b.name}
          </button>
        ))}
      </div>

      {brand && (
        <p className="app-sub mt-4 !text-[#0B0C0E]">
          {shown.length} {shown.length === 1 ? 'piece' : 'pieces'} at {brand}
          {siteFor(brand) && <> · <a href={siteFor(brand) as string} target="_blank" rel="noreferrer" className="app-link inline-flex items-center gap-1">Go to {brand} <ArrowUpRightIcon className="w-3.5 h-3.5" /></a></>}
        </p>
      )}
      {/* Two across on a phone, the photos at their own heights — real columns
          filled in a fixed order (piece i → column i % n), not CSS `columns`,
          which Safari misaligned and reshuffled as more pieces came in. */}
      <div ref={gridRef} className="flex items-start gap-3 sm:gap-4 mt-5 scroll-mt-28">
        {Array.from({ length: cols }, (_, c) => (all || standalone ? shown : shown.slice(0, FIRST)).filter((_, i) => i % cols === c)).map((col, c) => (
          <div key={c} className="flex-1 min-w-0 flex flex-col">
            {col.map((p) => <SaleCard key={p.item_id} piece={p} onOpen={setOpened} />)}
          </div>
        ))}
      </div>
      {!all && !standalone && shown.length > FIRST && (
        <div className="text-center mt-8">
          <button type="button" onClick={() => setAll(true)} className="app-pill">See all {shown.length}</button>
        </div>
      )}

      {opened && (
        <WaysToWear
          itemId={opened.item_id}
          piece={{ item_id: opened.item_id, product_name: opened.product_name, brand: opened.brand, image_url: opened.image_url, url: opened.url, price_gbp: opened.price_gbp }}
          testMemberId={testMemberId}
          autoStart={false}
          startLabel="Build outfits with it"
          onClose={() => setOpened(null)}
        />
      )}
    </section>
  )
}

/** Columns for the sale wall: 2 on a phone, 3 from sm, 4 from xl, 6 from 2xl. */
function useSaleColumns(): number {
  const [n, setN] = useState(2)
  useEffect(() => {
    const qs = [window.matchMedia('(min-width: 640px)'), window.matchMedia('(min-width: 1280px)'), window.matchMedia('(min-width: 1536px)')]
    const read = () => setN(qs[2].matches ? 6 : qs[1].matches ? 4 : qs[0].matches ? 3 : 2)
    read()
    qs.forEach((q) => q.addEventListener?.('change', read))
    return () => qs.forEach((q) => q.removeEventListener?.('change', read))
  }, [])
  return n
}

function SaleCard({ piece: p, onOpen }: { piece: SalePiece; onOpen: (p: SalePiece) => void }) {
  const [gone, setGone] = useState(false)
  if (!p.image_url || gone) return null
  return (
    <div className="relative mb-5">
      <button type="button" onClick={() => onOpen(p)} className="block w-full text-left group" aria-label={`Open ${p.product_name}`}>
        <div className="app-photo isolate relative bg-[#DADBDE] min-h-[160px]">
          <FallbackImage src={p.image_url} thumbWidth={500} alt={p.product_name} onGone={() => setGone(true)} className="block w-full h-auto object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
          <span className="absolute top-2.5 left-2.5 rounded-full bg-[#0B0C0E] text-white px-2.5 py-1 text-[13.5px] font-bold">−{p.off}%</span>
        </div>
        <p className="mt-2.5 text-[15px] sm:text-[17px] text-[#0B0C0E] leading-[1.25] line-clamp-1">{p.product_name}</p>
        {p.brand && <p className="text-[15px] sm:text-[16px] text-[#5B5F66] leading-[1.25] line-clamp-1">{p.brand}</p>}
        <p className="text-[15px] sm:text-[17px] text-[#0B0C0E] mt-0.5">
          <span className="text-[#7C838B] line-through mr-1.5">£{Math.round(p.was_price_gbp)}</span>£{Math.round(p.price_gbp)}
        </p>
      </button>
      <SavePieceHeart itemId={p.item_id} className="absolute top-2.5 right-2.5" />
    </div>
  )
}

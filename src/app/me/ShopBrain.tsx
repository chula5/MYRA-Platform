'use client'

// MYRA WORKED WHILE YOU SHOPPED.
//
// Three answers to a question she has not asked yet, sitting above her looks:
// more like the pieces she kept out there, more from the labels she was
// reading, and those pieces already styled. She hearts something on a brand's
// own site and by the time she opens MYRA the thinking has been done.
//
// Each answer is one card — a cover picture and a clear title. Hover and the
// card turns over to show a grid of what is inside; tap and the whole section
// opens underneath as a grid she can shop or style from.
//
// It draws nothing at all until she has kept something — an empty promise is
// worse than no promise.

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import FallbackImage from '@/components/FallbackImage'
import ComposedLookCard from '@/components/me/ComposedLookCard'
import WaysToWear from '@/components/me/WaysToWear'
import StylingBadge from '@/components/me/StylingBadge'
import { PIECE_SAVED_EVENT } from '@/components/me/SaveScreenshot'
import { STYLING_OPEN_EVENT, clearStylingReady, getStylingProgress, keepWatchingStyling, publishStyling, stopWatchingStyling } from '@/components/me/styling-progress'
import { WAYS } from '@/lib/styled-ways-core'
import StylingBar from '@/components/me/StylingBar'
import { useScrollTo } from '@/lib/smooth-scroll'
import { CloseIcon, TagIcon } from '@/components/me/AppIcons'
import { loadShopBrain, type ShopBrainView, type ShopPiece } from './shop-brain-actions'
import { loadMySale, type SaleView } from './sale-actions'
import BlackFriday from './BlackFriday'
import { warmUpShopBrain, pollWaysMany, openWaysToWear } from './ways/actions'
import type { StyledLook } from '@/app/admin/private-stylist/actions'
import type { StyledWayLook } from '@/lib/styled-ways-core'

type Door = 'sale' | 'similar' | 'brands' | 'styled'

const FLIP = 'transition-transform duration-[600ms] [transition-timing-function:cubic-bezier(0.175,0.885,0.32,1.275)]'

// ONE PIECE in an open door. A tap opens it in the mirror — its pictures, the
// studio's outfits with it, MYRA's ways, her avatar, VIEW ON SITE — never
// straight out to the shop (Chloe, 2026-11-11).
function Piece({ piece, onOpen }: { piece: ShopPiece; onOpen: (p: ShopPiece) => void }) {
  const [gone, setGone] = useState(false)
  if (gone || !piece.image_url) return null
  const body = (
    <>
      <div className="relative aspect-[3/4] bg-[#DADBDE] overflow-hidden rounded-[20px]">
        <FallbackImage src={piece.image_url} thumbWidth={400} alt={piece.product_name} onGone={() => setGone(true)} className="absolute inset-0 w-full h-full object-cover" />
      </div>
      <p className="mt-2.5 text-[16px] xl:text-[19px] font-semibold text-[#0B0C0E] leading-[1.2]">{piece.brand ?? piece.product_name}</p>
      <p className="text-[15px] xl:text-[18px] text-[#5B5F66] leading-[1.25] line-clamp-1">{piece.product_name}</p>
      {piece.price_gbp != null && <p className="text-[15px] xl:text-[18px] text-[#0B0C0E]">£{Math.round(piece.price_gbp)}</p>}
    </>
  )
  return (
    <button type="button" onClick={() => onOpen(piece)} className="block w-full text-left group" aria-label={`Open ${piece.product_name}`}>
      {body}
    </button>
  )
}

const PIECE_GRID = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-3 sm:gap-x-5 gap-y-7'

const SameIcon = () => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden><rect x="4" y="5" width="7" height="14" rx="1.5" /><rect x="13" y="5" width="7" height="14" rx="1.5" /></svg>
)
const HouseIcon = () => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 10.5 12 4l8 6.5V20H4z" /><path d="M10 20v-5h4v5" /></svg>
)

// ONE BENTO TILE. `hero` spans the row with the picture filling it; the others
// sit two by two with the piece cut out beneath the count; `dark` is the sale, in ink.
function Tile({ kicker, icon, count, line, note, image, onClick, hero = false, dark = false, cutout = false }: {
  kicker: string; icon?: ReactNode; count: number; line: string; note?: string; image: string | null
  onClick: () => void; hero?: boolean; dark?: boolean; cutout?: boolean
}) {
  if (hero) {
    return (
      <button type="button" onClick={onClick} className="app-photo relative col-span-2 lg:row-span-2 aspect-[4/3.4] lg:aspect-auto lg:min-h-[640px] 2xl:min-h-[min(78vh,900px)] text-left group">
        {image && <FallbackImage src={image} thumbWidth={1600} alt="" className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />}
        <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" aria-hidden />
        <span className="absolute left-4 top-4 rounded-full bg-white/85 backdrop-blur px-3.5 py-1.5 text-[15px] font-semibold text-[#0B0C0E]">{kicker}</span>
        <span className="absolute left-5 right-5 bottom-5 text-white">
          <span className="block text-[clamp(26px,3vw,40px)] font-extrabold tracking-[-0.03em] leading-[1.05]">{count} {line}</span>
          {note && <span className="block mt-1.5 text-[15px] sm:text-[17px] text-white/85">{note}</span>}
        </span>
      </button>
    )
  }
  // The sale runs the full row in ink: the count on the left, the piece on the right.
  if (dark) {
    return (
      <button type="button" onClick={onClick} className="app-card-dark relative col-span-2 flex items-stretch gap-4 text-left p-5 min-h-[180px] overflow-hidden group">
        <span className="flex flex-col flex-1 min-w-0">
          <span className="flex items-center gap-2 text-[15px] font-semibold text-white/85">{icon}{kicker}</span>
          <span className="block mt-auto pt-6 text-[clamp(44px,4.4vw,64px)] font-extrabold tracking-[-0.04em] leading-none">{count}</span>
          <span className="block mt-1.5 text-[15px] sm:text-[17px] leading-snug text-white/85">{line}</span>
        </span>
        {image && (
          <span className="relative w-[38%] max-w-[220px] shrink-0 rounded-[18px] overflow-hidden bg-[#3A3D42]">
            <FallbackImage src={image} thumbWidth={400} alt="" className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-[1.04]" />
          </span>
        )}
      </button>
    )
  }
  // A door with a piece: the picture fills the whole tile, no frame, and the
  // words sit on it (Chloe, 2026-12-04: "no border just full and then the text
  // on top of them").
  if (cutout && image) {
    return (
      <button type="button" onClick={onClick} className="app-photo relative lg:row-span-2 flex flex-col justify-between text-left min-h-[280px] sm:min-h-[340px] overflow-hidden group !bg-[#DADBDE]">
        <FallbackImage src={image} thumbWidth={1000} alt="" className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-[1.04]" />
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
        <span className="relative self-start m-3 inline-flex items-center gap-1.5 rounded-full bg-white/85 backdrop-blur px-3 py-1.5 text-[14px] font-semibold text-[#0B0C0E]">{icon}{kicker}</span>
        <span className="relative px-4 pb-4 text-white">
          <span className="block text-[clamp(32px,3.2vw,48px)] font-extrabold tracking-[-0.04em] leading-none">{count}</span>
          <span className="block mt-1.5 text-[15px] sm:text-[16px] leading-snug text-white/90">{line}</span>
        </span>
      </button>
    )
  }
  return (
    <button type="button" onClick={onClick} className={`${dark ? 'app-card-dark' : 'app-card'} relative flex flex-col text-left p-4 sm:p-5 min-h-[250px] overflow-hidden group`}>
      <span className={`flex items-center gap-2 text-[15px] font-semibold ${dark ? 'text-white/85' : 'text-[#3A3D42]'}`}>{icon}{kicker}</span>
      {cutout && image && (
        <span className="relative flex-1 my-3 min-h-[110px] rounded-[16px] overflow-hidden bg-[#DADBDE]">
          <FallbackImage src={image} thumbWidth={400} alt="" className={`absolute inset-0 w-full h-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-[1.04] ${dark ? 'opacity-90' : ''}`} />
        </span>
      )}
      <span className={`block text-[clamp(32px,3.2vw,48px)] font-extrabold tracking-[-0.04em] leading-none ${cutout && image ? '' : 'mt-auto'}`}>{count}</span>
      <span className={`block mt-1.5 text-[15px] sm:text-[16px] leading-snug ${dark ? 'text-white/80' : 'text-[#5B5F66]'}`}>{line}</span>
    </button>
  )
}

// Once a door is open the three fold into a row of pills at the top and what
// is behind the open one sits straight beneath — on a phone the doors stack
// full height, and a section drawn under all three was a long way down
// (Chloe, 2026-10-16). CLOSE stands the doors back up.
const DOOR_TABS: { id: Door; label: string; short: string }[] = [
  { id: 'sale', label: 'Black Friday', short: 'Sale' },
  { id: 'similar', label: 'More of the same', short: 'Same' },
  { id: 'brands', label: 'Your brands', short: 'Brands' },
  { id: 'styled', label: 'Styled for you', short: 'Styled' },
]

// ONE OUTFIT, small — only ever as its model photo. A look without one is
// left out (rule 2026-12-04: no piece grid as a stand-in).
function LookThumb({ look }: { look: StyledLook; heroId?: string }) {
  const [gone, setGone] = useState(false)
  // No model photo: the outfit as four of its pieces, so a styled piece always shows its outfits.
  if (!look.image_url || gone) {
    const pics = (look.items ?? []).map((it) => it.image_url).filter((u): u is string => !!u).slice(0, 4)
    if (!pics.length) return null
    return (
      <div className="aspect-[3/4] bg-white rounded-[10px] overflow-hidden grid grid-cols-2 grid-rows-2 gap-px">
        {pics.map((u, i) => (
          <div key={i} className="relative bg-[#F1F2F4]"><FallbackImage src={u} thumbWidth={200} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>
        ))}
      </div>
    )
  }
  return (
    <div className="relative aspect-[3/4] bg-[#DADBDE] rounded-[10px] overflow-hidden">
      <FallbackImage src={look.image_url} thumbWidth={360} alt="" onGone={() => setGone(true)} className="absolute inset-0 w-full h-full object-cover object-top" />
    </div>
  )
}

// THREE OUTFITS for one of her pieces, side by side — or quiet placeholders
// while MYRA is still putting them together.
function ThreeLooks({ looks, heroId, working, note }: { looks?: StyledLook[]; heroId?: string; working?: boolean; note?: string }) {
  const shot = looks?.filter((l) => l.image_url || l.items?.some((it) => it.image_url))
  if (shot?.length) {
    return (
      <div className="grid grid-cols-3 gap-2">
        {shot.slice(0, 3).map((l, i) => <LookThumb key={i} look={l} heroId={heroId} />)}
      </div>
    )
  }
  if (note && !working) return <p className="text-[17px] xl:text-[19px] text-[#5B5F66] py-2">{note}</p>
  return (
    <div className="grid grid-cols-3 gap-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="aspect-[3/4] rounded-[10px] bg-gradient-to-r from-[#E9E9E7] via-[#F4F4F2] to-[#E9E9E7] animate-pulse" />
      ))}
    </div>
  )
}

// ONE OF HER PIECES in the open section: the piece on white; hover and its
// three outfits turn up over it, the same way the doors turn.
function StyledPiece({ piece, looks, working, note, active, onPick }: {
  piece: ShopPiece; looks?: StyledLook[]; working: boolean; note?: string; active: boolean; onPick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={`See your ${piece.brand ?? piece.product_name} styled`}
      className={`group block w-full text-left outline-none focus:outline-none`}
    >
      {/* No card, no frame: the piece sits on the page the way it does in
          every other grid, and only its own picture holds the eye. */}
      <div className="relative aspect-[3/4] bg-[#DADBDE] rounded-[20px] overflow-hidden">
        {piece.image_url && <FallbackImage src={piece.image_url} thumbWidth={600} alt={piece.product_name} className="absolute inset-0 w-full h-full object-cover" />}
      </div>
      {/* Its outfits sit right under it, already there — no loader to flip
          over, nothing to wait for (Chloe, 2026-12-04). */}
      {looks?.length ? (
        <div className="mt-2"><ThreeLooks looks={looks} heroId={piece.item_id} /></div>
      ) : (
        // Not styled yet: say so, rather than let "styled for you" promise outfits that are not there.
        <p className="mt-2 text-[15px] font-medium text-[#5B5F66]">{working ? 'Styling…' : 'Tap to style'}</p>
      )}
      {/* The piece whose outfits are open below says so in its name — there is
          no card left to shade. */}
      <p className={`mt-2.5 text-[16px] xl:text-[19px] font-semibold text-[#0B0C0E] leading-[1.2] ${active ? 'underline underline-offset-4' : ''}`}>{piece.brand ?? piece.product_name}</p>
      <p className="text-[15px] xl:text-[18px] text-[#5B5F66] leading-[1.25] line-clamp-1">{piece.product_name}</p>
    </button>
  )
}

/** Does this view draw anything at all? Mirrors the early return below. */
const hasContent = (v: ShopBrainView | null) => !!v && (v.saved.length > 0 || v.similar.length > 0 || v.fromBrands.length > 0)

export default function ShopBrain({ testMemberId, initialView, onReady, onSale, hideSale = false }: {
  testMemberId?: string
  /** How many price drops in her size, once read (For You's SAVE tile shows it). */
  onSale?: (count: number) => void
  /** For You draws the sale as its own tile, so the bento leaves it out. */
  hideSale?: boolean
  /** Gathered on the server behind the mirror — drawn at once, no fetch. */
  initialView?: ShopBrainView
  /** Called once the section knows what it has — so the page's curtain can
   *  wait for it, and so an empty page can say so instead of staying blank. */
  onReady?: (hasContent: boolean) => void
}) {
  const [view, setView] = useState<ShopBrainView | null>(initialView ?? null)
  const onReadyRef = useRef(onReady)
  useEffect(() => { onReadyRef.current = onReady }, [onReady])
  const told = useRef(false)
  const tell = (has: boolean) => { if (told.current) return; told.current = true; onReadyRef.current?.(has) }
  const [door, setDoor] = useState<Door | null>(null)
  // The piece she tapped, open in the mirror.
  const [opened, setOpened] = useState<ShopPiece | null>(null)
  const [anchor, setAnchor] = useState<string | null>(null)
  const [looks, setLooks] = useState<Record<string, StyledLook[]>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState<Record<string, string>>({})
  // BLACK FRIDAY: her brands' sales, read on their own so they never hold the
  // curtain. The door stands only while one of her brands is on sale for her.
  const [sale, setSale] = useState<(SaleView & { blackFriday: boolean }) | null>(null)
  const onSaleRef = useRef(onSale)
  useEffect(() => { onSaleRef.current = onSale }, [onSale])
  useEffect(() => {
    let live = true
    loadMySale(testMemberId, 96).then((v) => { if (live) { setSale(v); onSaleRef.current?.(v.total ?? v.pieces.length) } }).catch(() => { if (live) onSaleRef.current?.(0) })
    return () => { live = false }
  }, [testMemberId])
  const queued = useRef(false)
  const openRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<HTMLDivElement>(null)
  const outfitsRef = useRef<HTMLDivElement>(null)
  const scrollTo = useScrollTo()
  // Pieces MYRA is styling on this visit (the pill at the top counts them),
  // the ones she tapped herself, and the last of those to come back ready.
  const [track, setTrack] = useState<string[]>([])
  const trackRef = useRef<string[]>([])
  trackRef.current = track
  const tapped = useRef<Set<string>>(new Set())
  // A piece that came back ready while she was in another room is still READY here.
  const [ready, setReady] = useState<string | null>(() => getStylingProgress().ready)
  const [hintGone, setHintGone] = useState(false)
  // A phone gets her outfits as a sheet in from the right; a wider screen
  // opens them in the grid, straight under the piece she tapped.
  const [phone, setPhone] = useState(false)
  const [sheet, setSheet] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const on = () => setPhone(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const [, bump] = useState(0)
  const pageLive = useRef(true)
  useEffect(() => { pageLive.current = true; return () => { pageLive.current = false } }, [])

  // The mark in the corner is shared with every room (components/me/
  // styling-progress): this page counts while it is open, and hands the
  // count on when she leaves with pieces still being styled.
  useEffect(() => {
    stopWatchingStyling('/me')
    return () => {
      const pending = trackRef.current.filter((id) => !done.current.has(id))
      if (pending.length) keepWatchingStyling(pending, Array.from(tapped.current), testMemberId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testMemberId])
  // Tapped in another room: the mark brings her here with ?styled=1. The
  // Mirror's panel sends her to a door by name: ?door=similar.
  const wantDoor = useRef<Door | null>((() => {
    if (typeof window === 'undefined') return null
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('styled') === '1') return 'styled'
    const d = sp.get('door')
    // A sale note opens the BLACK FRIDAY door (?door=sale, or the older #black-friday).
    if (d === 'sale' || window.location.hash === '#black-friday') return 'sale'
    return d === 'similar' || d === 'brands' || d === 'styled' ? d : null
  })())

  // The section draws nothing until the view arrives, and on a phone the call
  // can be dropped with the page — a suspended tab, a flaky network — so it
  // retries, and picks the load back up when she returns with nothing shown.
  const viewRef = useRef<ShopBrainView | null>(initialView ?? null)
  useEffect(() => {
    let live = true
    const load = async (attempt: number) => {
      try {
        // Already here from the server: skip straight to the fresh check.
        const v = attempt === 0 && viewRef.current ? viewRef.current : await loadShopBrain(testMemberId)
        if (!live) return
        viewRef.current = v
        setView(v)
        tell(hasContent(v))
        // That was her kept view, there at once. Now the fresh one, quietly:
        // swapped in only if it says something different, and never an empty
        // answer (a failed rebuild) over one that had pieces in it.
        if (attempt === 0) void loadShopBrain(testMemberId, { fresh: true }).then((f) => {
          if (!live || (!hasContent(f) && hasContent(v))) return
          if (JSON.stringify(f) === JSON.stringify(v)) return
          viewRef.current = f
          setView(f)
        }).catch(() => {})
      } catch {
        if (live && attempt < 2) setTimeout(() => void load(attempt + 1), 1500 * (attempt + 1))
        else if (live) tell(false)
      }
    }
    void load(0)
    const onVisible = () => { if (document.visibilityState === 'visible' && !viewRef.current) void load(1) }
    document.addEventListener('visibilitychange', onVisible)
    // A screenshot saved on this page: MORE OF THE SAME is rebuilt around it
    // now, not on her next visit. The fresh view replaces the kept one.
    const onSaved = () => {
      void loadShopBrain(testMemberId, { fresh: true }).then((f) => {
        if (!live) return
        viewRef.current = f
        setView(f)
        tell(hasContent(f))
      }).catch(() => {})
    }
    window.addEventListener(PIECE_SAVED_EVENT, onSaved)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(PIECE_SAVED_EVENT, onSaved)
    }
  }, [testMemberId])

  // The pieces she kept are styled without being asked. The work is queued
  // on the server (lib/styled-ways-queue) and judged before it is shown, so
  // it is done — and kept — whether or not she stays on the page; this only
  // watches the shelf fill. A piece never styled before reads as "working";
  // one MYRA could not style says so.
  const done = useRef<Set<string>>(new Set())
  // When each piece's styling began, for the bar that says how long is left.
  const startedAt = useRef<Record<string, number>>({})
  const mountedAt = useRef(Date.now())
  // Her kept outfits have been read: the tile can say how many pieces are styled.
  const [warmed, setWarmed] = useState(false)

  // Watch pieces until MYRA has finished them. A piece she tapped herself
  // turns the pill to READY when its outfits land.
  async function pollUntilDone(ids: string[], live: () => boolean) {
    let pending = ids.filter((id) => !done.current.has(id))
    let polls = 0
    while (live() && pending.length && polls++ < 40) {
      await new Promise((r) => setTimeout(r, 3000))
      pending = pending.filter((id) => !done.current.has(id))
      if (!pending.length) break
      const r = await pollWaysMany(pending, testMemberId).catch(() => ({} as Awaited<ReturnType<typeof pollWaysMany>>))
      if (!live()) return
      for (const id of pending) {
        const x = r[id]
        if (!x) continue
        if (x.looks.length) setLooks((l) => ({ ...l, [id]: x.looks }))
        if (x.status !== 'working') {
          done.current.add(id)
          if (!x.looks.length) setFailed((f) => ({ ...f, [id]: x.error ?? 'Nothing MYRA would put with it yet.' }))
          else if (tapped.current.has(id)) setReady(id)
        }
      }
      pending = pending.filter((id) => !done.current.has(id))
      bump((n) => n + 1)
    }
  }

  useEffect(() => {
    if (!view?.saved.length || queued.current) return
    queued.current = true
    setAnchor((a) => a ?? view.saved[0].item_id)
    let live = true
    const ids = view.saved.slice(0, 12).map((s) => s.item_id)
    void (async () => {
      const w = await warmUpShopBrain(testMemberId).catch(() => ({ looks: {} as Record<string, StyledWayLook[]>, working: [] as string[], capped: false }))
      if (!live) return
      setLooks((l) => ({ ...l, ...w.looks }))
      setWarmed(true)
      for (const id of ids) if ((w.looks[id]?.length ?? 0) >= 3) done.current.add(id)
      let pending = ids.filter((id) => !done.current.has(id))
      for (const id of pending) if (!w.working.includes(id) && !w.looks[id]) {
        setFailed((f) => ({ ...f, [id]: 'Tap to see it styled.' }))
        done.current.add(id)
      }
      pending = pending.filter((id) => !done.current.has(id))
      setTrack((t) => Array.from(new Set([...t, ...pending])))
      await pollUntilDone(pending, () => live)
    })()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  // A TAP: her piece comes forward, the page goes down to its outfits, and a
  // piece without its three is styled now — a tap job jumps the warm-ups.
  async function pick(id: string) {
    setAnchor(id)
    setHintGone(true)
    setSheet(true)
    if (ready === id) setReady(null)
    // Keep the bottom of her piece in view above its outfits.
    if (!phone) setTimeout(() => { if (outfitsRef.current) scrollTo(outfitsRef.current, { offset: -220 }) }, 50)
    if ((looks[id]?.length ?? 0) >= WAYS) return
    done.current.delete(id)
    tapped.current.add(id)
    startedAt.current[id] = Date.now()
    setFailed((f) => { const n = { ...f }; delete n[id]; return n })
    setTrack((t) => (t.includes(id) ? t : [...t, id]))
    const r = await openWaysToWear(id, {}, testMemberId).catch(() => null)
    if (!pageLive.current) return
    if (r?.looks.length) setLooks((l) => ({ ...l, [id]: r.looks as StyledWayLook[] }))
    if (!r || r.status !== 'working') {
      done.current.add(id)
      if (!r?.looks.length) setFailed((f) => ({ ...f, [id]: r?.error ?? 'MYRA could not style this piece just now.' }))
      bump((n) => n + 1)
      return
    }
    await pollUntilDone([id], () => pageLive.current)
  }

  // The pill: tap it and she is at the outfits, whichever door was open.
  function goToReady() {
    setDoor('styled')
    if (ready) setAnchor(ready)
    setReady(null)
    clearStylingReady()
    setSheet(true)
    if (!phone) setTimeout(() => { if (outfitsRef.current) scrollTo(outfitsRef.current, { offset: -220 }) }, 80)
  }

  function toggle(d: Door) {
    const next = door === d ? null : d
    setDoor(next)
    // Land on the row of pills, with the open section right under it.
    if (next) setTimeout(() => { const el = tabsRef.current ?? openRef.current; if (el) scrollTo(el, { offset: -24 }) }, 50)
  }

  // Tell the corner (it ignores a repeat of the same numbers).
  useEffect(() => { publishStyling({ total: track.length, finished: track.filter((id) => done.current.has(id)).length, ready, origin: '/me?styled=1', mode: 'blend' }) })
  // The mark was tapped on this page, or brought her here from another room.
  useEffect(() => {
    const onOpen = () => goToReady()
    window.addEventListener(STYLING_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(STYLING_OPEN_EVENT, onOpen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, phone])
  useEffect(() => {
    const want = wantDoor.current
    if (!want || !view) return
    // The sale door waits for the sale to be read; no sale for her, no door to open.
    if (want === 'sale' && !sale) return
    wantDoor.current = null
    if (want === 'sale' && !sale!.pieces.length) return
    try { window.history.replaceState(null, '', window.location.pathname) } catch { /* fine */ }
    // STYLED lands on her outfits; any other door opens as a tap on its pill would.
    setTimeout(want === 'styled' ? goToReady : () => toggle(want), 120)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, sale])

  const saleOn = !!sale?.pieces.length
  const showSale = saleOn && !hideSale
  if (!view || (!view.saved.length && !view.similar.length && !view.fromBrands.length && !showSale)) return null
  const saleTitle = sale?.blackFriday ? 'Black Friday' : 'In the sale'

  const labels = view.brands.slice(0, 2)
  const current = anchor ? view.saved.find((s) => s.item_id === anchor) ?? view.saved[0] : view.saved[0]
  const shown = current ? looks[current.item_id] : undefined
  const stillWorking = track.filter((id) => !done.current.has(id))
  const finishedCount = track.length - stillWorking.length
  const currentWorking = !!current && !done.current.has(current.item_id)
  const brandsTitle = view.fromBrandsKind === 'like' ? 'Similar brands' : 'Your brands'
  const brandsNote = 'New in from the brands you love.'

  // The tapped piece's outfits — drawn under it in the grid, or in the sheet
  // on a phone.
  const outfitsPanel = (
    <>
      {current && (
        <p ref={outfitsRef} className="text-[22px] xl:text-[26px] text-[#3A3D42] scroll-mt-6">
          {current.brand ?? current.product_name}
          {current.host ? <span className="text-[#7C838B]"> · {current.kind === 'viewed' ? 'you looked at this on ' : ''}{current.host}</span> : null}
        </p>
      )}
      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {shown?.length ? (
          // Each outfit shows the moment it is judged; the rest keep their place.
          <>
            {shown.map((l, i) => <ComposedLookCard key={i} look={l} heroId={current?.item_id} saveable testMemberId={testMemberId} />)}
            {/* More on the way: a quiet line, never grey boxes standing in for outfits. */}
            {currentWorking && shown.length < WAYS && (
              <p className="text-[16px] text-[#5B5F66] animate-pulse self-center">More on the way…</p>
            )}
          </>
        ) : current && currentWorking && !failed[current.item_id] ? (
          <StylingBar since={startedAt.current[current.item_id] ?? mountedAt.current} />
        ) : (
          <p className="text-[19px] xl:text-[21px] text-[#5B5F66]">{(current && failed[current.item_id]) ?? 'Tap a piece to see it styled.'}</p>
        )}
      </div>
    </>
  )
  const styledCount = view.saved.filter((s) => (looks[s.item_id]?.length ?? 0) > 0).length
  const firstLook = current ? looks[current.item_id]?.[0] : undefined
  const styledCover = firstLook?.image_url ?? current?.image_url ?? null
  return (
    <section className="mb-16 pt-1">
      {/* HER VIEW has no For You heading, so the section says what it is there. */}
      {testMemberId && (
        <div className="mb-6">
          <p className="app-kicker">MYRA worked while you shopped</p>
          {view.fromLooking && <p className="app-sub mt-1">From what you looked at{view.searches.length ? ' and searched for' : ''}</p>}
        </div>
      )}

      {/* The dress form that says what MYRA is styling lives in the member
          chrome now, so it follows her into every room. HER VIEW has no
          chrome, so it stands here for Chloe. */}
      {testMemberId && <StylingBadge onOpen={goToReady} />}

      {/* Once a door is open the tiles fold into a row of chips and what is
          behind the open one sits straight beneath. */}
      {door ? (
        <div ref={tabsRef} role="tablist" aria-label="MYRA worked while you shopped" className="app-row -mx-5 px-5 scroll-px-5 sm:mx-0 sm:px-0 sm:scroll-px-0 pb-1 scroll-mt-24">
          {DOOR_TABS.filter((t) => (t.id !== 'styled' || view.saved.length > 0) && (t.id !== 'sale' || saleOn)).map((t) => {
            const on = door === t.id
            return (
              <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => toggle(t.id)} className={on ? 'app-chip-on shrink-0' : 'app-chip shrink-0'}>
                {t.id === 'brands' ? brandsTitle : t.id === 'sale' ? saleTitle : t.label}
              </button>
            )
          })}
        </div>
      ) : (
        // THE BENTO (redesign 2026-11-29): one large tile for what MYRA made
        // of her saves, then the doors two by two, the sale in ink. Every count
        // is the real length of what is behind the tile; an empty door is not drawn.
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {view.saved.length > 0 ? (
            <Tile hero kicker="For you" count={view.saved.length} line={!warmed || styledCount >= view.saved.length ? `${view.saved.length === 1 ? 'piece' : 'pieces'} styled for you` : `saved ${view.saved.length === 1 ? 'piece' : 'pieces'} · ${styledCount} styled`}
              note="Outfits built around what you save, try on and keep." image={styledCover} onClick={() => toggle('styled')} />
          ) : view.similar.length > 0 ? (
            <Tile hero kicker="For you" count={view.similar.length} line={`new ${view.similar.length === 1 ? 'pick' : 'picks'} for you`}
              note="Close to the pieces you keep." image={view.similar[0]?.image_url ?? null} onClick={() => toggle('similar')} />
          ) : null}
          {view.similar.length > 0 && view.saved.length > 0 && (
            <Tile kicker="More of the same" icon={<SameIcon />} count={view.similar.length} line="More pieces like the ones you keep saving."
              image={view.similar[0]?.image_url ?? null} cutout onClick={() => toggle('similar')} />
          )}
          {view.fromBrands.length > 0 && (
            <Tile kicker={brandsTitle} icon={<HouseIcon />} count={view.fromBrands.length}
              line={view.fromBrandsKind === 'like' ? 'New in from brands like the ones you love.' : 'New in from the brands you already love.'}
              image={view.fromBrands[0]?.image_url ?? null} cutout onClick={() => toggle('brands')} />
          )}
          {showSale && (
            <Tile dark kicker={sale!.blackFriday ? 'Black Friday' : 'Save'} icon={<TagIcon className="w-[18px] h-[18px]" />} count={sale!.pieces.length}
              line={`price ${sale!.pieces.length === 1 ? 'drop' : 'drops'} in your size`} image={sale!.pieces[0]?.image_url ?? null} cutout onClick={() => toggle('sale')} />
          )}
        </div>
      )}

      {/* The open door: the whole section as a grid, straight under the pills. */}
      {door && (
        <div ref={openRef} className="app-card mt-4 px-5 md:px-10 py-7 md:py-9 scroll-mt-6">
          {/* The heading wraps and the links on the right wrap too: on a phone
              the row used to run off the right edge and crop (a member's STYLED
              screenshot, 2026-11-17). */}
          <div className="flex items-start justify-between gap-4 sm:gap-6 mb-6">
            <div className="min-w-0 flex-1">
              <p className="app-h2">{door === 'sale' ? saleTitle : door === 'similar' ? 'More of the same' : door === 'brands' ? brandsTitle : 'Styled for you'}</p>
              <p className="app-sub mt-1">
                {door === 'sale' ? 'Your brands on sale, in your size.' : door === 'similar' ? 'Close to what you kept.' : door === 'brands' ? brandsNote : 'Tap a piece to style it.'}
              </p>
              {door === 'styled' && !testMemberId && (
                // On a phone the link sits under the heading, where there is room for it.
                <Link href="/me/dressing-room?tab=saved" className="sm:hidden inline-block mt-3 app-link">
                  All your saved pieces →
                </Link>
              )}
            </div>
            <div className="flex flex-col items-end gap-2 shrink-0">
              <button type="button" onClick={() => setDoor(null)} aria-label="Close" className="app-circle shrink-0"><CloseIcon />
              </button>
              {door === 'styled' && !testMemberId && (
                // Where the saved pieces live for good: the SAVED shelf of her Dressing Room.
                <Link href="/me/dressing-room?tab=saved" className="hidden sm:block app-link whitespace-nowrap">
                  All your saved pieces →
                </Link>
              )}
            </div>
          </div>

          {door === 'sale' && sale && <BlackFriday initial={sale} inPanel testMemberId={testMemberId} />}

          {door === 'similar' && (
            view.similar.length ? (
              <>
                <div className={PIECE_GRID}>{view.similar.map((p) => <Piece key={p.item_id} piece={p} onOpen={setOpened} />)}</div>
                {view.similar[0]?.because && <p className="text-[15px] text-[#7C838B] mt-5">{view.similar[0].because}.</p>}
              </>
            ) : (
              <p className="text-[19px] text-[#5B5F66]">Nothing close enough yet — MYRA would rather show you nothing than something near it.</p>
            )
          )}

          {door === 'brands' && (
            view.fromBrands.length ? (
              <div className={PIECE_GRID}>{view.fromBrands.map((p) => <Piece key={p.item_id} piece={p} onOpen={setOpened} />)}</div>
            ) : (
              <p className="text-[19px] text-[#5B5F66]">Nothing from {labels.length ? labels.join(' or ') : 'those labels'} or their neighbours yet. MYRA is watching them.</p>
            )
          )}

          {door === 'styled' && (
            <>
              {/* Stays up the whole time the section is open — she asked for
                  it to be there, and big, not gone after the first tap. */}
              <div className="flex justify-center mb-10">
                <p
                  className={`${hintGone ? '' : 'animate-bounce'} max-w-full text-center app-pill !text-[17px] sm:!text-[19px]`}
                  style={{ animationIterationCount: 3 }}
                >
                  ♥ Tap a piece to style it ↓
                </p>
              </div>
              {/* Dense flow: the outfits panel follows the tapped piece and
                  spans the row, and the pieces after it close up the gap — so
                  her outfits open directly beneath the piece, never down past
                  the whole grid where she might miss them. */}
              <div className="grid grid-flow-row-dense grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-6 gap-y-10">
                {view.saved.map((s) => (
                  <Fragment key={s.item_id}>
                    <StyledPiece
                      piece={s}
                      looks={looks[s.item_id]}
                      working={busy === s.item_id || !done.current.has(s.item_id)}
                      note={failed[s.item_id]}
                      active={current?.item_id === s.item_id}
                      onPick={() => void pick(s.item_id)}
                    />
                    {!phone && current?.item_id === s.item_id && (
                      <div className="col-span-full rounded-[22px] bg-[#F4F4F2] px-5 md:px-8 py-7 -mt-4">
                        {outfitsPanel}
                      </div>
                    )}
                  </Fragment>
                ))}
              </div>

              {phone && sheet && current && (
                <div className="fixed inset-x-0 top-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-[90]">
                  <div className="absolute inset-0 bg-black/30" onClick={() => setSheet(false)} />
                  <div data-lenis-prevent className="myra-sheet-in-right absolute inset-y-0 right-0 w-full bg-[#F7F7F5] overflow-y-auto overscroll-contain px-5 pt-[calc(24px+env(safe-area-inset-top,0px))] pb-16">
                    <button type="button" onClick={() => setSheet(false)} className="text-[19px] text-[#3A3D42] underline underline-offset-4 mb-4">
                      ← Your pieces
                    </button>
                    {outfitsPanel}
                  </div>
                </div>
              )}
            </>
          )}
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

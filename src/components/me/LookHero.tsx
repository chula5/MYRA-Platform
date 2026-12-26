'use client'

// ONE OF HER LOOKS, OPEN (redesign 2026-11-29, quietened 2026-12-02). The
// outfit fills the screen; four white words down the right (Find similar,
// Explore styles, Style it again, Style an item), and at the foot
// her answer (Not for me / I'd wear it),
// the pieces numbered beneath and on the picture, and Try it on.
//
// Drawn only by OutfitDetailClient when a host page hands it `host.look`
// (her Looks room). The public feed's detail view never comes here.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import FallbackImage from '@/components/FallbackImage'
import TryOnAvatarButton from '@/components/me/TryOnAvatarButton'
import SavePieceHeart from '@/components/me/SavePieceHeart'
import { BackIcon, CloseIcon, HeartIcon } from '@/components/me/AppIcons'
import { tryOnMyOutfit } from '@/app/me/dressing-room/styled-actions'
import { loadMyAvatar } from '@/app/me/avatar/actions'
import type { TryOn } from '@/lib/avatar/try-on'

// Her avatar's face for the ON YOU switch — read once a page, not per look.
let myPortrait: Promise<string | null> | null = null
const portrait = () => (myPortrait ??= loadMyAvatar().then((v) => ('avatar' in v ? (v.avatar?.portrait_url ?? v.avatar?.base_url ?? null) : null)).catch(() => null))
// The outfit on her, per set of pieces, kept for the page so swiping back finds it.
const onYouKnown = new Map<string, TryOn>()

export interface LookHeroPiece {
  item_id: string | null
  image_url: string | null
  product_name: string
  brand: string
  owned: boolean
  price_gbp: number | null
  slot: string | null
}

/** A plain white word on the picture (Chloe, 2026-12-02: no icons, no
 *  circles — just the words, readable on any shoot). */
// On a look with no shoot yet (pale grid of pieces) the words are ink instead.
function SideLink({ label, onClick, pressed, dark }: { label: string; onClick: () => void; pressed?: boolean; dark?: boolean }) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }} aria-pressed={pressed}
      className={`pointer-events-auto text-right text-[16px] leading-tight ${dark ? 'text-[#0B0C0E]' : 'text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.75),0_0_12px_rgba(0,0,0,0.4)]'} active:opacity-70 ${pressed ? 'font-bold underline underline-offset-4' : 'font-semibold'}`}>
      {label}
    </button>
  )
}

// Which way the next look comes in: set as one leaves, read as the next one mounts.
let enterFrom: -1 | 0 | 1 = 0

export default function LookHero({
  imageUrl, title, pieces, index, total, positionOf,
  onBack, onSwipe, onSource, sourceOpen, overlay, onSimilar, onExplore, onStyle, onStyleItem, onOpenPiece,
  verdict: initialVerdict, onVerdict, onAnswered, reasons, share, readOnly = false, activeMode,
  hasPrev = false, hasNext = false, more,
}: {
  /** The last look of one of her asks: five more for the same occasion. */
  more?: { busy: boolean; onMore: () => void; note: string | null }
  imageUrl: string | null
  title: string
  pieces: LookHeroPiece[]
  /** 1-based place of this look among hers; 0 when she reached it from a result. */
  index: number
  total: number
  positionOf: (slot: string) => { x: number; y: number }
  onBack: () => void
  onSwipe: (dir: -1 | 1) => void
  hasPrev?: boolean
  hasNext?: boolean
  /** After her answer has been kept and the look has left the screen: show the next one. */
  onAnswered?: (v: 'yes' | 'no') => void
  onSource: () => void
  sourceOpen: boolean
  /** Shop the look, drawn over the picture while Source is open. */
  overlay?: ReactNode
  onSimilar: () => void
  onExplore: () => void
  onStyle?: () => void
  /** Style an item: one of the look's pieces, styled in more ways (its ways sheet). */
  onStyleItem?: (piece: LookHeroPiece) => void
  /** A numbered piece, on the picture or in the strip: its own view. */
  onOpenPiece: (piece: LookHeroPiece) => void
  verdict: 'yes' | 'no' | null
  onVerdict?: (v: 'yes' | 'no', reasons: string[], words: string) => Promise<{ error?: string }>
  reasons: { id: string; label: string }[]
  share?: ReactNode
  readOnly?: boolean
  activeMode?: 'similar' | 'explore' | null
}) {
  const [verdict, setVerdict] = useState(initialVerdict)
  const [asking, setAsking] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [words, setWords] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 2600); return () => clearTimeout(t) }, [note])

  // ON THE MODEL | ON YOU (Chloe, 2026-12-02 mockup): the same outfit on her avatar.
  const outfitKey = pieces.map((p) => p.item_id).filter(Boolean).join(",")
  const [view, setView] = useState<"model" | "you">("model")
  const [you, setYou] = useState<TryOn | undefined>(() => onYouKnown.get(outfitKey))
  const [face, setFace] = useState<string | null>(null)
  useEffect(() => { if (!readOnly) void portrait().then(setFace) }, [readOnly])
  const youLive = useRef(true)
  useEffect(() => { youLive.current = true; return () => { youLive.current = false } }, [])
  async function showOnYou() {
    setView("you")
    const ids = pieces.map((p) => p.item_id).filter((x): x is string => !!x && !x.startsWith("unlinked-"))
    if (you?.state === "ready" || you?.state === "making") return
    const keep = (t: TryOn) => { onYouKnown.set(outfitKey, t); if (youLive.current) setYou(t) }
    let t = await tryOnMyOutfit(ids, true).catch((): TryOn => ({ state: "failed", message: "That did not work. Try again." }))
    keep(t)
    const until = Date.now() + 6 * 60_000
    while (t.state === "making" && Date.now() < until && youLive.current) {
      await new Promise((ok) => setTimeout(ok, 2500))
      t = await tryOnMyOutfit(ids, false).catch((): TryOn => ({ state: "making" }))
      keep(t)
    }
  }
  const youImage = view === "you" && you?.state === "ready" ? (you.image_url ?? null) : null

  const shown = pieces.filter((p) => p.image_url)

  // Try it on: the piece that makes the outfit — a dress, else the top, else the first she does not own.
  const order = ['dress', 'top', 'outerwear', 'bottom']
  const tryPiece = [...pieces].filter((p) => p.item_id && !p.owned && !p.item_id.startsWith('unlinked-'))
    .sort((a, b) => (order.indexOf(a.slot ?? '') + 99) % 99 - (order.indexOf(b.slot ?? '') + 99) % 99)[0]

  // Hotspots: one numbered circle per piece with a picture, nudged apart when two share a place.
  const used = new Map<string, number>()
  const spots = shown.map((p, i) => {
    const base = positionOf(p.slot ?? '')
    const k = `${base.x}-${base.y}`
    const n = used.get(k) ?? 0
    used.set(k, n + 1)
    return { p, n: i + 1, x: Math.min(88, base.x + n * 9), y: base.y + n * 3 }
  })

  async function answer(v: 'yes' | 'no', swiped = false) {
    if (!onVerdict || busy) { setDragX(0); return }
    setBusy(true)
    const r = await onVerdict(v, v === 'no' ? picked : [], v === 'no' ? words : '')
    setBusy(false)
    if (r.error) { setNote(r.error); setDragX(0); return }
    setVerdict(v)
    setAsking(false)
    // The look leaves — up and away for a yes (kept), off to the side for a no — and the next comes in.
    if (onAnswered) {
      setNote(v === 'yes' ? 'Liked — saved to your looks' : 'Skipped — MYRA has noted it')
      setLeaving(swiped ? (v === 'yes' ? 'right' : 'left') : v === 'yes' ? 'up' : 'left')
      enterFrom = 1
      setTimeout(() => onAnswered(v), 420)
      return
    }
    setNote(v === 'yes' ? 'Loved — noted.' : 'Noted, thank you.')
  }

  // SWIPE UP for the next look, down for the one before (Chloe, 2026-12-02):
  // the picture follows her finger, then slides away and the next slides in.
  const root = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number; t: number; axis: 'x' | 'y' | null } | null>(null)
  const [drag, setDrag] = useState(0)
  // SWIPE RIGHT to like, LEFT to skip (Chloe, 2026-12-04): the look follows
  // her finger sideways and leaves to that side; up / down still move between looks.
  const [dragX, setDragX] = useState(0)
  const canAnswer = !!onVerdict && !readOnly && !sourceOpen
  const answerRef = useRef(answer)
  answerRef.current = answer
  const canAnswerRef = useRef(canAnswer)
  canAnswerRef.current = canAnswer
  const [leaving, setLeaving] = useState<'up' | 'down' | 'left' | 'right' | null>(null)
  const [entering, setEntering] = useState<-1 | 0 | 1>(() => { const e = enterFrom; enterFrom = 0; return e })
  useEffect(() => {
    if (!entering) return
    // A beat after mounting off-screen, slide in (a timer, not a frame: frames stall in a hidden page).
    const t = setTimeout(() => setEntering(0), 30)
    return () => clearTimeout(t)
  }, [entering])
  const go = (dir: -1 | 1) => {
    if (leaving || (dir === 1 ? !hasNext : !hasPrev)) { setDrag(0); return }
    setLeaving(dir === 1 ? 'up' : 'down')
    enterFrom = dir
    setTimeout(() => onSwipe(dir), 260)
  }
  const goRef = useRef(go)
  goRef.current = go
  // The look is drawn at the top of a scrolling sheet (her Similar / Explore
  // results sit beneath it): a vertical drag on the picture moves between
  // looks only while the whole picture is on screen; otherwise it scrolls.
  useEffect(() => {
    const el = root.current
    if (!el) return
    const atTop = () => el.getBoundingClientRect().top >= -2
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      const inRow = (e.target as HTMLElement | null)?.closest('[data-look-row], textarea, [data-look-sheet]')
      start.current = inRow || !atTop() ? null : { x: t.clientX, y: t.clientY, t: Date.now(), axis: null }
    }
    const onMove = (e: TouchEvent) => {
      const s = start.current
      if (!s) return
      const t = e.touches[0]
      const dx = t.clientX - s.x, dy = t.clientY - s.y
      if (!s.axis && Math.hypot(dx, dy) > 8) s.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x'
      // Safari: until the axis is decided, hold the page still so iOS never
      // starts its own scroll under the drag; a sideways swipe is let go.
      if (!s.axis) { if (e.cancelable) e.preventDefault(); return }
      if (s.axis === 'y') { if (e.cancelable) e.preventDefault(); setDrag(dy) }
      else if (s.axis === 'x' && canAnswerRef.current) { if (e.cancelable) e.preventDefault(); setDragX(dx) }
    }
    const onEnd = (e: TouchEvent) => {
      const s = start.current
      start.current = null
      if (!s) return
      const t = e.changedTouches[0]
      const dx = t.clientX - s.x, dy = t.clientY - s.y
      const fast = Math.abs(dy) / Math.max(1, Date.now() - s.t) > 0.5
      if (s.axis === 'y' && (Math.abs(dy) > 90 || (fast && Math.abs(dy) > 30))) goRef.current(dy < 0 ? 1 : -1)
      else if (s.axis === 'x' && canAnswerRef.current) {
        const fastX = Math.abs(dx) / Math.max(1, Date.now() - s.t) > 0.5
        if (Math.abs(dx) > 100 || (fastX && Math.abs(dx) > 40)) { void answerRef.current(dx > 0 ? 'yes' : 'no', true) }
        else setDragX(0)
      }
      setDrag(0)
    }
    const onCancel = () => { start.current = null; setDrag(0); setDragX(0) }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onCancel)
    return () => { el.removeEventListener('touchstart', onStart); el.removeEventListener('touchmove', onMove); el.removeEventListener('touchend', onEnd); el.removeEventListener('touchcancel', onCancel) }
  }, [])
  // Arrow keys on a desktop: down / up step through her looks.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowDown') { e.preventDefault(); goRef.current(1) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); goRef.current(-1) }
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && canAnswerRef.current) { e.preventDefault(); void answerRef.current(e.key === 'ArrowRight' ? 'yes' : 'no', true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const shift = leaving === 'up' ? 'translateY(-100%)' : leaving === 'down' ? 'translateY(100%)' : leaving === 'left' ? 'translateX(-115%) rotate(-6deg)'
    : leaving === 'right' ? 'translateX(115%) rotate(6deg)'
    : entering === 1 ? 'translateY(100%)' : entering === -1 ? 'translateY(-100%)'
    : dragX ? `translateX(${dragX}px) rotate(${dragX / 28}deg)` : `translateY(${drag * 0.85}px)`
  const moving = !!leaving || (entering === 0 && drag === 0 && dragX === 0)
  // How far into a like (>0) or a skip (<0) her finger is, 0–1.
  const lean = Math.max(-1, Math.min(1, dragX / 100))

  return (
    <div
      ref={root}
      className="relative isolate select-none [-webkit-touch-callout:none] w-full overflow-hidden rounded-b-[34px] sm:rounded-[34px] sm:max-w-[620px] sm:mx-auto sm:mt-6 bg-[#DADBDE] h-[calc(100vh-68px-env(safe-area-inset-bottom)-env(safe-area-inset-top))] supports-[height:100dvh]:h-[calc(100dvh-68px-env(safe-area-inset-bottom)-env(safe-area-inset-top))] sm:h-[min(calc(100vh-48px),1100px)] sm:supports-[height:100dvh]:h-[min(calc(100dvh-48px),1100px)] min-h-[560px]"
    >
      <div
        className="absolute inset-0 flex flex-col"
        style={{
          transform: shift,
          opacity: leaving === 'left' || leaving === 'right' ? 0 : 1,
          transition: moving ? 'transform 300ms cubic-bezier(0.2,0.8,0.2,1), opacity 300ms ease' : 'none',
        }}
      >
      {/* HEAD TO SHOES (Chloe, 2026-12-26): the picture has the room above the
          pieces to itself and always shows its full height, so nothing sits
          on her feet. */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
      {youImage ? (
        <FullLengthPhoto key="you" src={youImage} alt={`${title}, on you`} />
      ) : imageUrl ? (
        <FullLengthPhoto key="model" src={imageUrl} alt={title} />
      ) : (
        // Not shot yet: a calm frame, never a grid of pieces standing in for the outfit.
        <div className="absolute inset-0 bg-[#DADBDE] flex items-center justify-center">
          <p className="text-[15px] text-[#5B5F66]">Being photographed</p>
        </div>
      )}
      {view === "you" && !youImage && (
        <div className="absolute inset-0 z-10 bg-[rgba(225,226,230,0.78)] flex flex-col items-center justify-center gap-3 px-10 text-center">
          {you?.state === "no_avatar" ? (
            <>
              <p className="text-[18px] font-semibold text-[#0B0C0E]">Make your avatar to see this on you</p>
              <a href="/me/avatar" className="app-pill-dark">Make my avatar</a>
            </>
          ) : you?.state === "failed" || you?.state === "unwearable" ? (
            <>
              <p className="text-[18px] font-semibold text-[#0B0C0E]">{you.state === "unwearable" ? "Nothing here your avatar can wear" : (you.message || "That did not work")}</p>
              {you.state === "failed" && <button type="button" onClick={() => { onYouKnown.delete(outfitKey); setYou(undefined); void showOnYou() }} className="app-pill-dark">Try again</button>}
            </>
          ) : (
            <>
              <p className="text-[17px] font-semibold text-[#3A3D42] animate-pulse">Putting it on you…</p>
              <p className="text-[15px] text-[#5B5F66]">About 30 seconds</p>
            </>
          )}
        </div>
      )}
      </div>

      {sourceOpen && overlay && <div aria-hidden className="absolute inset-0 z-20 bg-[rgba(11,12,14,0.38)] backdrop-blur-[2px]" />}
      {sourceOpen && overlay && <div data-look-sheet className="absolute inset-x-0 top-[72px] bottom-[176px] z-30" onClick={(e) => e.stopPropagation()}>{overlay}</div>}

      {/* Top: back, and ON THE MODEL | ON YOU. */}
      <div className="absolute inset-x-0 top-0 z-40 flex items-center gap-3 px-4 pt-4 pointer-events-none">
        <button type="button" onClick={onBack} aria-label="Back" className="app-circle pointer-events-auto !bg-white/55 backdrop-blur-md"><BackIcon /></button>
        {!readOnly && (
          <div role="tablist" className="pointer-events-auto flex items-center gap-1 rounded-full bg-white/45 backdrop-blur-md p-1 ring-1 ring-white/60">
            <button type="button" role="tab" aria-selected={view === "model"} onClick={() => setView("model")}
              className={`rounded-full px-4 h-[40px] text-[15px] font-semibold transition-colors ${view === "model" ? "bg-white text-[#0B0C0E] shadow-[0_2px_8px_-4px_rgba(0,0,0,0.3)]" : "text-[#3A3D42]"}`}>
              On the model
            </button>
            <button type="button" role="tab" aria-selected={view === "you"} onClick={() => void showOnYou()}
              className={`inline-flex items-center gap-2 rounded-full pl-1.5 pr-4 h-[40px] text-[15px] font-semibold transition-colors ${view === "you" ? "bg-white text-[#0B0C0E] shadow-[0_2px_8px_-4px_rgba(0,0,0,0.3)]" : "text-[#3A3D42]"}`}>
              <span className="relative w-7 h-7 rounded-full overflow-hidden bg-[#C9CBD0] shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {face && <img src={face} alt="" className="absolute inset-0 w-full h-full object-cover object-top" />}
              </span>
              On you
            </button>
          </div>
        )}
      </div>

      {/* The foot, beneath the picture and never over it: the pieces, Style it. */}
      <div className="relative shrink-0 z-30 px-4 pt-3 pb-5 bg-[#EEEFF1]">
        {more && (
          <div className="mb-3 flex items-center gap-3">
            <button type="button" onClick={more.onMore} disabled={more.busy}
              className="app-pill-dark !py-2.5 !text-[15px] disabled:opacity-80">
              {more.busy ? <span className="animate-pulse">Styling 5 more…</span> : '5 more looks'}
            </button>
            {more.note && <span className="text-[14px] text-[#3A3D42]">{more.note}</span>}
          </div>
        )}
        {/* No title or pieces / price line on the picture (Chloe, 2026-12-13): the name is kept for screen readers only. */}
        <h2 className="sr-only">{title}</h2>
        <div className="flex items-end gap-3">
          <div className="app-row flex-1 min-w-0 !gap-2 pb-0.5" data-lenis-prevent data-look-row>
            {shown.map((p, i) => (
              <StripTile key={`${p.item_id ?? p.product_name}-${i}`} onClick={() => onOpenPiece(p)}
                label={`${p.brand} ${p.product_name}`} src={p.image_url as string}
                heart={!readOnly && !p.owned && p.item_id && !p.item_id.startsWith('unlinked-') ? p.item_id : null}>{null}</StripTile>
            ))}
          </div>
          {onStyle && (
            <button type="button" onClick={onStyle}
              className="shrink-0 rounded-full bg-white/80 backdrop-blur-md ring-1 ring-white/70 px-5 h-[50px] text-[16px] font-semibold text-[#0B0C0E] shadow-[0_4px_14px_-8px_rgba(0,0,0,0.35)] active:scale-[0.98]">
              Style it
            </button>
          )}
        </div>
      </div>

      </div>
      {canAnswer && !leaving && (
        // A word and an arrow on each side, stronger as she leans — and a real
        // button, so a click or a tap answers where there is no swipe (a laptop).
        <>
          <button type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); void answer('no', true) }} aria-label="Skip this look"
            className="absolute left-2 top-[44%] z-[35] flex items-center gap-1 rounded-full bg-white/70 backdrop-blur-sm px-3.5 h-[40px] text-[15px] font-semibold text-[#0B0C0E] transition-opacity hover:!opacity-100 active:scale-[0.97] disabled:pointer-events-none"
            style={{ opacity: lean < 0 ? 0.7 + 0.3 * -lean : 0.7 - 0.5 * lean }}>‹ Skip</button>
          <button type="button" disabled={busy} onClick={(e) => { e.stopPropagation(); void answer('yes', true) }} aria-label="Like this look"
            className="absolute right-2 top-[44%] z-[35] flex items-center gap-1 rounded-full bg-white/70 backdrop-blur-sm px-3.5 h-[40px] text-[15px] font-semibold text-[#0B0C0E] transition-opacity hover:!opacity-100 active:scale-[0.97] disabled:pointer-events-none"
            style={{ opacity: lean > 0 ? 0.7 + 0.3 * lean : 0.7 + 0.5 * lean }}>Like ›</button>
        </>
      )}
      {note && (
        <div role="status" className="absolute left-1/2 -translate-x-1/2 top-20 z-50 app-pill-dark !py-2.5 !text-[15px] pointer-events-none whitespace-nowrap">{note}</div>
      )}
    </div>
  )
}

/** The whole photo, hair to shoes: it starts beneath the On the model | On you
 *  switch and its full height is always shown. The studio wall carries on up
 *  behind the switch and out to the sides: each strip is the photo's own
 *  outermost edge drawn out, softened and tucked
 *  just behind the photo, so it meets the photo with no line or band. */
const WALL: { box: string; origin: string; scale: string }[] = [
  { box: 'bottom-[calc(100%-10px)] left-0 w-full h-[96px]', origin: 'top', scale: 'scale(1, 120)' },
  { box: 'top-0 h-full right-[calc(100%-10px)] w-screen', origin: 'left', scale: 'scale(120, 1)' },
  { box: 'top-0 h-full left-[calc(100%-10px)] w-screen', origin: 'right', scale: 'scale(120, 1)' },
  { box: 'bottom-[calc(100%-10px)] right-[calc(100%-10px)] h-[96px] w-screen', origin: 'top left', scale: 'scale(120, 120)' },
  { box: 'bottom-[calc(100%-10px)] left-[calc(100%-10px)] h-[96px] w-screen', origin: 'top right', scale: 'scale(120, 120)' },
]
function FullLengthPhoto({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="absolute top-[66px] bottom-0 left-1/2 -translate-x-1/2 w-max">
      {WALL.map((w) => (
        <span key={w.box} aria-hidden className={`absolute overflow-hidden blur-[2px] ${w.box}`}>
          <FallbackImage src={src} thumbWidth={1100} alt="" loading="eager" draggable={false} style={{ transform: w.scale, transformOrigin: w.origin }} className="absolute inset-0 w-full h-full max-w-none object-fill" />
        </span>
      ))}
      <FallbackImage src={src} thumbWidth={1100} alt={alt} loading="eager" draggable={false} className="relative block h-full w-auto max-w-none" />
    </div>
  )
}

/** A piece in the strip. A dead picture takes its whole tile with it — never a "?" box. */
function StripTile({ src, label, onClick, heart = null, children }: { src: string; label: string; onClick: () => void; heart?: string | null; children: ReactNode }) {
  const [gone, setGone] = useState(false)
  if (gone) return null
  return (
    <div className="relative shrink-0 w-[60px] h-[60px]">
      <button type="button" onClick={onClick} aria-label={label}
        className="absolute inset-0 rounded-[12px] bg-white overflow-hidden ring-[1.5px] ring-white shadow-[0_4px_12px_-6px_rgba(0,0,0,0.3)]">
        <FallbackImage src={src} thumbWidth={160} alt="" onGone={() => setGone(true)} className="absolute inset-0 w-full h-full object-cover" />
        {children}
      </button>
      {/* A mini heart: like the piece on its own (Chloe, 2026-12-04). */}
      {heart && <SavePieceHeart itemId={heart} mini className="absolute top-1 right-1" />}
    </div>
  )
}

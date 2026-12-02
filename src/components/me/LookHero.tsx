'use client'

// ONE OF HER LOOKS, OPEN (redesign 2026-11-29, quietened 2026-12-02). The
// outfit fills the screen; four white words down the right (Find similar,
// Explore styles, Style it again, Style an item), and at the foot the
// occasion, what it costs to complete, her answer (Not for me / I'd wear it),
// the pieces numbered beneath and on the picture, and Try it on.
//
// Drawn only by OutfitDetailClient when a host page hands it `host.look`
// (her Looks room). The public feed's detail view never comes here.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import FallbackImage from '@/components/FallbackImage'
import TryOnAvatarButton from '@/components/me/TryOnAvatarButton'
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
  hasPrev = false, hasNext = false,
}: {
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
      await new Promise((ok) => setTimeout(ok, 5000))
      t = await tryOnMyOutfit(ids, false).catch((): TryOn => ({ state: "making" }))
      keep(t)
    }
  }
  const youImage = view === "you" && you?.state === "ready" ? (you.image_url ?? null) : null

  const shown = pieces.filter((p) => p.image_url)
  const owned = pieces.filter((p) => p.owned).length
  const toComplete = Math.round(pieces.reduce((n, p) => n + (p.owned ? 0 : (p.price_gbp ?? 0)), 0))
  const line = [
    `${pieces.length} piece${pieces.length === 1 ? '' : 's'}`,
    owned ? `${owned} yours` : null,
    toComplete > 0 ? `£${toComplete.toLocaleString("en-GB")} to complete` : null,
  ].filter(Boolean).join(' · ')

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

  async function answer(v: 'yes' | 'no') {
    if (!onVerdict || busy) return
    setBusy(true)
    const r = await onVerdict(v, v === 'no' ? picked : [], v === 'no' ? words : '')
    setBusy(false)
    if (r.error) { setNote(r.error); return }
    setVerdict(v)
    setAsking(false)
    // The look leaves — up and away for a yes (kept), off to the side for a no — and the next comes in.
    if (onAnswered) {
      setNote(v === 'yes' ? 'Saved to your looks' : 'Gone — MYRA has noted why')
      setLeaving(v === 'yes' ? 'up' : 'left')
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
  const [leaving, setLeaving] = useState<'up' | 'down' | 'left' | null>(null)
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
      if (s.axis === 'y') { e.preventDefault(); setDrag(dy) }
    }
    const onEnd = (e: TouchEvent) => {
      const s = start.current
      start.current = null
      if (!s) return
      const t = e.changedTouches[0]
      const dx = t.clientX - s.x, dy = t.clientY - s.y
      const fast = Math.abs(dy) / Math.max(1, Date.now() - s.t) > 0.5
      if (s.axis === 'y' && (Math.abs(dy) > 90 || (fast && Math.abs(dy) > 30))) goRef.current(dy < 0 ? 1 : -1)
      else if (s.axis === 'x' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goRef.current(dx < 0 ? 1 : -1)
      setDrag(0)
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    return () => { el.removeEventListener('touchstart', onStart); el.removeEventListener('touchmove', onMove); el.removeEventListener('touchend', onEnd) }
  }, [])
  // Arrow keys on a desktop: down / up step through her looks.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowDown') { e.preventDefault(); goRef.current(1) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); goRef.current(-1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const shift = leaving === 'up' ? 'translateY(-100%)' : leaving === 'down' ? 'translateY(100%)' : leaving === 'left' ? 'translateX(-110%) rotate(-4deg)'
    : entering === 1 ? 'translateY(100%)' : entering === -1 ? 'translateY(-100%)' : `translateY(${drag * 0.85}px)`
  const moving = !!leaving || (entering === 0 && drag === 0)

  return (
    <div
      ref={root}
      className="relative w-full overflow-hidden rounded-b-[34px] sm:rounded-[34px] sm:max-w-[620px] sm:mx-auto sm:mt-6 bg-[#DADBDE] h-[calc(100dvh-68px-env(safe-area-inset-bottom)-env(safe-area-inset-top))] sm:h-[min(calc(100dvh-48px),1100px)] min-h-[560px]"
    >
      <div
        className="absolute inset-0"
        style={{
          transform: shift,
          opacity: leaving === 'left' ? 0 : 1,
          transition: moving ? 'transform 300ms cubic-bezier(0.2,0.8,0.2,1), opacity 300ms ease' : 'none',
        }}
      >
      {youImage ? (
        <FallbackImage key="you" src={youImage} thumbWidth={1100} alt={`${title}, on you`} loading="eager" className="absolute inset-0 w-full h-full object-cover object-top" />
      ) : imageUrl ? (
        <FallbackImage src={imageUrl} thumbWidth={1100} alt={title} loading="eager" className="absolute inset-0 w-full h-full object-cover object-top" />
      ) : (
        // Not shot yet: the pieces laid out together, so it is still the outfit.
        <div className={`absolute inset-0 grid ${shown.length > 4 ? 'grid-cols-3' : 'grid-cols-2'} auto-rows-fr gap-1.5 p-2 pr-[124px] pt-[76px] pb-[244px]`}>
          {shown.slice(0, 6).map((p, i) => (
            <div key={i} className="relative bg-white rounded-[14px] overflow-hidden">
              <FallbackImage src={p.image_url as string} thumbWidth={360} alt={p.product_name} className="absolute inset-0 w-full h-full object-cover" />
            </div>
          ))}
        </div>
      )}
      {/* The foot of the picture fades to the room's pale ground, so the words read on any shoot. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[34%] bg-gradient-to-t from-[rgba(238,239,241,0.97)] via-[rgba(238,239,241,0.6)] to-transparent pointer-events-none" />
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
            <p className="text-[17px] font-semibold text-[#3A3D42] animate-pulse">
              Putting it on you…{you?.total ? ` ${you.done ?? 0} of ${you.total}` : ""}
            </p>
          )}
        </div>
      )}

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

      {/* The foot: the occasion, what it takes, the pieces, Style it. */}
      <div className="absolute inset-x-0 bottom-0 z-30 px-4 pb-5">
        <h2 className="text-[clamp(28px,7.6vw,40px)] leading-[1.04] tracking-[-0.03em] font-bold text-[#0B0C0E]">{title}</h2>
        <p className="mt-1 text-[15px] text-[#3A3D42]">{line}</p>
        <div className="mt-3 flex items-end gap-3">
          <div className="app-row flex-1 min-w-0 !gap-2 pb-0.5" data-lenis-prevent data-look-row>
            {shown.map((p, i) => (
              <StripTile key={`${p.item_id ?? p.product_name}-${i}`} onClick={() => onOpenPiece(p)}
                label={`${p.brand} ${p.product_name}`} src={p.image_url as string}>{null}</StripTile>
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
      {note && (
        <div role="status" className="absolute left-1/2 -translate-x-1/2 top-20 z-50 app-pill-dark !py-2.5 !text-[15px] pointer-events-none whitespace-nowrap">{note}</div>
      )}
    </div>
  )
}

/** A piece in the strip. A dead picture takes its whole tile with it — never a "?" box. */
function StripTile({ src, label, onClick, children }: { src: string; label: string; onClick: () => void; children: ReactNode }) {
  const [gone, setGone] = useState(false)
  if (gone) return null
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className="relative shrink-0 w-[60px] h-[60px] rounded-[12px] bg-white overflow-hidden ring-[1.5px] ring-white shadow-[0_4px_12px_-6px_rgba(0,0,0,0.3)]">
      <FallbackImage src={src} thumbWidth={160} alt="" onGone={() => setGone(true)} className="absolute inset-0 w-full h-full object-cover" />
      {children}
    </button>
  )
}

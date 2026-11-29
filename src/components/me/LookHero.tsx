'use client'

// ONE OF HER LOOKS, OPEN (redesign 2026-11-29). The outfit fills the screen;
// round white buttons down the right (Source, Similar, Explore, Style), her
// answer at the foot of that column (Not for me / I'd wear it), the occasion
// and what it costs to complete bottom-left, the pieces numbered beneath it
// and on the picture, and Try it on.
//
// Drawn only by OutfitDetailClient when a host page hands it `host.look`
// (her Looks room). The public feed's detail view never comes here.

import { useEffect, useState, type ReactNode } from 'react'
import FallbackImage from '@/components/FallbackImage'
import TryOnAvatarButton from '@/components/me/TryOnAvatarButton'
import { BackIcon, CloseIcon, HeartIcon, SlidersIcon, SparkleIcon, TagIcon } from '@/components/me/AppIcons'

export interface LookHeroPiece {
  item_id: string | null
  image_url: string | null
  product_name: string
  brand: string
  owned: boolean
  price_gbp: number | null
  slot: string | null
}

const GridIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
    <rect x="4.5" y="4.5" width="6" height="6" rx="1.5" /><rect x="13.5" y="4.5" width="6" height="6" rx="1.5" />
    <rect x="4.5" y="13.5" width="6" height="6" rx="1.5" /><rect x="13.5" y="13.5" width="6" height="6" rx="1.5" />
  </svg>
)

/** A round white button with its word underneath, on the picture. */
function SideButton({ label, onClick, children, dark = false, pressed, disabled }: {
  label: string; onClick: () => void; children: ReactNode; dark?: boolean; pressed?: boolean; disabled?: boolean
}) {
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onClick() }} aria-label={label} aria-pressed={pressed} disabled={disabled}
      className="pointer-events-auto flex flex-col items-center gap-1.5 disabled:opacity-60">
      <span className={dark
        ? 'w-[50px] h-[50px] rounded-full bg-[#0B0C0E] text-white flex items-center justify-center shadow-[0_8px_22px_-8px_rgba(0,0,0,0.6)] ring-2 ring-white/80 [&_svg]:w-[22px] [&_svg]:h-[22px]'
        : 'app-circle !w-[46px] !h-[46px]'}>
        {children}
      </span>
      <span className="text-[12.5px] font-semibold text-[#1C1D20] [text-shadow:0_0_8px_rgba(255,255,255,0.95)]">{label}</span>
    </button>
  )
}

export default function LookHero({
  imageUrl, title, pieces, index, total, positionOf,
  onBack, onSwipe, onSource, sourceOpen, overlay, onSimilar, onExplore, onStyle, onOpenPiece,
  verdict: initialVerdict, onVerdict, reasons, share, readOnly = false, activeMode,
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
  onSource: () => void
  sourceOpen: boolean
  /** Shop the look, drawn over the picture while Source is open. */
  overlay?: ReactNode
  onSimilar: () => void
  onExplore: () => void
  onStyle?: () => void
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
  const [picked, setPicked] = useState<string[]>([])
  const [words, setWords] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 2600); return () => clearTimeout(t) }, [note])

  const shown = pieces.filter((p) => p.image_url)
  const owned = pieces.filter((p) => p.owned).length
  const toComplete = Math.round(pieces.reduce((n, p) => n + (p.owned ? 0 : (p.price_gbp ?? 0)), 0))
  const line = [
    `${pieces.length} piece${pieces.length === 1 ? '' : 's'}`,
    owned ? `${owned} yours` : null,
    toComplete > 0 ? `£${toComplete} to complete` : null,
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
    setNote(v === 'yes' ? 'Loved — noted.' : 'Noted, thank you.')
  }

  // Swipe between her looks: a clear sideways move wins over a scroll.
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null)

  return (
    <div
      className="relative w-full overflow-hidden rounded-b-[34px] sm:rounded-[34px] sm:max-w-[620px] sm:mx-auto sm:mt-6 bg-[#DADBDE] h-[calc(100dvh-68px-env(safe-area-inset-bottom)-env(safe-area-inset-top))] sm:h-[min(calc(100dvh-48px),1100px)] min-h-[560px]"
      onTouchStart={(e) => setTouch({ x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        if (!touch) return
        const dx = e.changedTouches[0].clientX - touch.x
        const dy = e.changedTouches[0].clientY - touch.y
        setTouch(null)
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1)
      }}
    >
      {imageUrl ? (
        <FallbackImage src={imageUrl} thumbWidth={1100} alt={title} loading="eager" className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        // Not shot yet: the pieces laid out together, so it is still the outfit.
        <div className={`absolute inset-0 grid ${shown.length > 4 ? 'grid-cols-3' : 'grid-cols-2'} auto-rows-fr gap-1.5 p-2 pr-[72px] pt-[84px] pb-[200px]`}>
          {shown.slice(0, 6).map((p, i) => (
            <div key={i} className="relative bg-white rounded-[14px] overflow-hidden">
              <FallbackImage src={p.image_url as string} thumbWidth={360} alt={p.product_name} className="absolute inset-0 w-full h-full object-contain p-2" />
            </div>
          ))}
        </div>
      )}
      {/* The foot of the picture fades to the room's pale ground, so the words read on any shoot. */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-[rgba(238,239,241,0.97)] via-[rgba(238,239,241,0.6)] to-transparent pointer-events-none" />

      {/* Numbered pieces on the picture. */}
      {imageUrl && !sourceOpen && spots.map(({ p, n, x, y }) => (
        <button key={`${p.item_id ?? p.product_name}-${n}`} type="button" onClick={() => onOpenPiece(p)}
          aria-label={`${n}. ${p.brand} ${p.product_name}`}
          style={{ left: `${x}%`, top: `${y}%` }}
          className="absolute z-10 -translate-x-1/2 -translate-y-1/2 w-[30px] h-[30px] rounded-full bg-white/85 backdrop-blur-sm text-[13px] font-semibold text-[#0B0C0E] shadow-[0_2px_10px_rgba(0,0,0,0.18)] flex items-center justify-center active:scale-95 transition-transform">
          {n}
        </button>
      ))}

      {sourceOpen && overlay && <div aria-hidden className="absolute inset-0 z-20 bg-[rgba(11,12,14,0.38)] backdrop-blur-[2px]" />}
      {sourceOpen && overlay && <div className="absolute inset-x-0 top-[72px] bottom-[176px] z-30" onClick={(e) => e.stopPropagation()}>{overlay}</div>}

      {/* Her place among her looks, down the left edge. */}
      {total > 1 && index > 0 && (
        <div aria-hidden className="absolute left-2 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-[5px]">
          {Array.from({ length: Math.min(total, 14) }, (_, i) => {
            const at = Math.min(index - 1, 13)
            return <span key={i} className={`w-[3px] rounded-full ${i === at ? 'h-[18px] bg-[#0B0C0E]' : 'h-[6px] bg-white/80'}`} />
          })}
        </div>
      )}

      {/* Top: back and where she is; share on the right. */}
      <div className="absolute inset-x-0 top-0 z-40 flex items-start justify-between px-4 pt-4 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button type="button" onClick={onBack} aria-label="Back" className="app-circle"><BackIcon /></button>
          {index > 0 && total > 0 && (
            <span className="app-chip !py-2 !px-4 !text-[14px]">Look {index} of {total}</span>
          )}
        </div>
        {share && <div className="pointer-events-auto">{share}</div>}
      </div>

      {/* Down the right: what to do with the look on top, her answer at the foot. */}
      <div className="absolute right-3 top-[84px] bottom-[172px] z-40 flex flex-col items-center justify-between gap-3 pointer-events-none">
        <div className="flex flex-col items-center gap-3">
        <SideButton label="Source" onClick={onSource} pressed={sourceOpen}><TagIcon /></SideButton>
        <SideButton label="Similar" onClick={onSimilar} pressed={activeMode === 'similar'}><SparkleIcon /></SideButton>
        <SideButton label="Explore" onClick={onExplore} pressed={activeMode === 'explore'}><GridIcon /></SideButton>
        {onStyle && <SideButton label="Style it" onClick={onStyle}><SlidersIcon /></SideButton>}
        </div>
      {!readOnly && onVerdict && (
        <div className="flex flex-col items-center gap-3">
          <SideButton label="Not for me" onClick={() => setAsking((v) => !v)} pressed={verdict === 'no'} disabled={busy}><CloseIcon /></SideButton>
          <SideButton label={verdict === 'yes' ? 'Loved' : "I'd wear it"} dark onClick={() => { if (verdict !== 'yes') void answer('yes') }} pressed={verdict === 'yes'} disabled={busy}>
            <HeartIcon filled={verdict === 'yes'} />
          </SideButton>
        </div>
      )}
      </div>

      {/* The occasion, what it takes, the pieces, Try it on. */}
      <div className="absolute inset-x-0 bottom-0 z-30 px-4 pb-5">
        <h2 className="text-[clamp(30px,8.4vw,44px)] leading-[1.02] tracking-[-0.035em] font-extrabold text-[#0B0C0E] pr-20">{title}</h2>
        <p className="mt-1.5 text-[15px] text-[#3A3D42]">{line}</p>
        <div className="mt-3.5 flex items-center gap-3">
          <div className="app-row flex-1 min-w-0 !gap-2 pb-0.5" data-lenis-prevent>
            {shown.map((p, i) => (
              <button key={`${p.item_id ?? p.product_name}-${i}`} type="button" onClick={() => onOpenPiece(p)}
                aria-label={`${i + 1}. ${p.brand} ${p.product_name}`}
                className="relative shrink-0 w-[50px] h-[64px] rounded-[12px] bg-white overflow-hidden ring-1 ring-white shadow-[0_4px_12px_-6px_rgba(0,0,0,0.3)]">
                <FallbackImage src={p.image_url as string} thumbWidth={160} alt="" className="absolute inset-0 w-full h-full object-cover" />
                <span className={`absolute left-1 top-1 min-w-[17px] h-[17px] px-1 rounded-full text-[10.5px] font-bold flex items-center justify-center ${p.owned ? 'bg-white text-[#0B0C0E] ring-1 ring-[#0B0C0E]' : 'bg-[#0B0C0E] text-white'}`}>{i + 1}</span>
              </button>
            ))}
          </div>
          {!readOnly && tryPiece?.item_id && (
            <TryOnAvatarButton itemId={tryPiece.item_id} label="Try it on"
              className="shrink-0 !bg-[#0B0C0E] !text-white !min-h-[48px] !pl-4 !pr-5 [&_span]:!normal-case [&_span]:!tracking-normal [&_span]:!text-[16px] [&_span]:font-semibold" />
          )}
        </div>
      </div>

      {/* Not for me: why, in as many reasons as apply. */}
      {asking && (
        <div className="absolute inset-x-0 bottom-0 z-50 app-card !rounded-b-none !bg-white/95 px-5 pt-5 pb-6" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <p className="text-[18px] font-bold text-[#0B0C0E]">Why not for you?</p>
            <button type="button" onClick={() => setAsking(false)} aria-label="Close" className="app-circle !w-10 !h-10"><CloseIcon /></button>
          </div>
          <p className="text-[15px] text-[#5B5F66] mt-1">Pick as many as apply.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {reasons.map((r) => {
              const on = picked.includes(r.id)
              return (
                <button key={r.id} type="button" aria-pressed={on}
                  onClick={() => setPicked((rs) => on ? rs.filter((x) => x !== r.id) : [...rs, r.id])}
                  className={on ? 'app-chip-on' : 'app-chip !border-[rgba(11,12,14,0.12)]'}>{r.label}</button>
              )
            })}
          </div>
          <textarea value={words} onChange={(e) => setWords(e.target.value)} rows={2}
            placeholder="In your own words — the most useful part"
            className="mt-3 w-full rounded-[18px] bg-[#F1F2F4] px-4 py-3 text-[16px] text-[#0B0C0E] placeholder:text-[#7A7E85] focus:outline-none" />
          <button type="button" onClick={() => void answer('no')} disabled={busy || !picked.length}
            className="app-pill-dark w-full mt-3 disabled:opacity-40">{busy ? 'Sending…' : 'Send'}</button>
        </div>
      )}

      {note && (
        <div role="status" className="absolute left-1/2 -translate-x-1/2 top-20 z-50 app-pill-dark !py-2.5 !text-[15px] pointer-events-none">{note}</div>
      )}
    </div>
  )
}

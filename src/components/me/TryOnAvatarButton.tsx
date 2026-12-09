'use client'

// The person on a piece: "Try it on". A tap asks MYRA to make the
// picture (a real shoot, about half a minute, so a hover never starts one); once it
// exists the button turns dark, resting the cursor on it shows her wearing the
// piece, and a tap opens the picture. Sits under the heart wherever a piece is
// shown on its own.

import { useEffect, useRef, useState } from 'react'
import { tryOnMyPiece } from '@/app/me/avatar/try-on-actions'
import type { TryOn } from '@/lib/avatar/try-on'
import { CloseIcon, PersonIcon } from '@/components/me/AppIcons'

const POLL_MS = 2500
const WAIT_MS = 6 * 60_000
// One answer per piece for the whole page: the same piece in two looks is one ask.
const known = new Map<string, TryOn>()

// The avatar speaks in two phrases only (consistency rules, 2026-12-04):
// "Try it on" (the action) and "On you" (the picture). Callers may still pass
// older words as `label`; they only switch the words on — the words themselves
// always come from here.
function labelFor(st: TryOn | undefined): string {
  if (!st || st.state === 'idle') return 'Try it on'
  if (st.state === 'making') return 'Putting it on you…'
  if (st.state === 'ready') return 'On you'
  if (st.state === 'no_avatar') return 'Make my avatar'
  return 'Try again'
}

export default function TryOnAvatarButton({ itemId, className = '', label: wordsLabel, wide = false }: { itemId: string; className?: string; /** Words beside the person, in the button: the whole pill is the tap, and it says where it has got to. */ label?: string; /** The piece sheet's full-width black button, in sentence case (redesign 2026-12-02). */ wide?: boolean }) {
  const [st, setSt] = useState<TryOn | undefined>(() => known.get(itemId))
  const [hover, setHover] = useState(false)
  const [open, setOpen] = useState(false)
  const live = useRef(true)
  const running = useRef(false)
  // She tapped and is waiting: the picture opens on its own when it lands (a phone has no hover to find it).
  const asked = useRef(false)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])

  const keep = (next: TryOn) => { known.set(itemId, next); if (live.current) setSt(next) }

  async function run(start: boolean) {
    if (running.current) return
    running.current = true
    try {
      let next = await tryOnMyPiece(itemId, start).catch((): TryOn => ({ state: 'failed', message: 'That did not work — try again' }))
      // A quiet look that finds nothing leaves the button as it was.
      if (!start && next.state !== 'ready' && next.state !== 'making') return
      keep(next)
      const until = Date.now() + WAIT_MS
      while (next.state === 'making' && Date.now() < until && live.current) {
        await new Promise((ok) => setTimeout(ok, POLL_MS))
        next = await tryOnMyPiece(itemId, false).catch((): TryOn => ({ state: 'making' }))
        if (next.state === 'idle') next = { state: 'failed', message: 'That did not work — try again' }
        keep(next)
      }
      if (asked.current && next.state === 'ready' && next.image_url && live.current) { asked.current = false; setOpen(true) }
    } finally { running.current = false }
  }

  function tap(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (st?.state === 'no_avatar') { window.location.href = '/me/avatar'; return }
    if (st?.state === 'ready') { setOpen(true); return }
    if (st?.state === 'making') return
    asked.current = true
    keep({ state: 'making' })
    void run(true)
  }

  const ready = st?.state === 'ready' && !!st.image_url
  const label = labelFor(st)
  // Any words a caller passes just mean "show words"; which words is ours.
  const showWords = wide || !!wordsLabel
  return (
    <>
      <button
        type="button"
        onClick={tap}
        onMouseEnter={() => { setHover(true); if (!st) void run(false) }}
        onMouseLeave={() => setHover(false)}
        aria-label={label}
        title={label}
        className={wide
          ? `relative w-full h-[54px] rounded-full bg-[#0B0C0E] text-white flex items-center justify-center gap-2.5 text-[17px] font-semibold ${st?.state === 'making' ? 'animate-pulse' : ''} ${className}`
          : `${showWords ? 'min-h-10 py-1.5 pl-2 pr-4 gap-2 text-left' : 'w-9 h-9'} rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.15)] flex items-center justify-center ${ready ? 'bg-[#0B0C0E] text-white' : 'bg-white/90 text-[#0B0C0E]'} ${st?.state === 'making' ? 'animate-pulse' : ''} ${st?.state === 'failed' ? 'text-[#B83A3A]' : ''} ${className}`}
      >
        <PersonIcon className="w-[19px] h-[19px] shrink-0" aria-hidden="true" />
        {showWords && <span className={wide ? 'leading-snug' : 'text-[15px] font-medium leading-snug'}>{label}</span>}
        {ready && hover && !open && (
          <span className="hidden md:block absolute right-full top-1/2 -translate-y-1/2 mr-3 w-[264px] rounded-2xl overflow-hidden bg-[#E4E2DD] shadow-[0_14px_44px_rgba(11,12,14,0.28)] z-50 pointer-events-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={st!.image_url!} alt="On you" className="block w-full aspect-[3/4] object-cover object-top" />
          </span>
        )}
      </button>
      {ready && open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="On you"
          data-lenis-prevent
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(false) }}
          className="fixed inset-0 z-[200] bg-[#0B0C0E]/70 flex items-center justify-center p-5"
        >
          <div className="relative max-h-full w-full max-w-[460px] rounded-2xl overflow-hidden bg-[#E4E2DD]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={st!.image_url!} alt="On you" className="block w-full aspect-[3/4] max-h-[82vh] supports-[height:100dvh]:max-h-[82dvh] object-cover object-top" />
            <button type="button" aria-label="Close" className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/90 text-[#0B0C0E] flex items-center justify-center"><CloseIcon className="w-5 h-5" /></button>
          </div>
        </div>
      )}
    </>
  )
}

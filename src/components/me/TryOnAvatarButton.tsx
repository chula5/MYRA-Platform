'use client'

// The person on a piece: "Try it on". A tap asks MYRA to make the picture (a
// real shoot, about twenty seconds, so a hover never starts one); once it
// exists the button turns dark, resting the cursor on it shows her wearing the
// piece, and a tap opens the picture. Sits under the heart wherever a piece is
// shown on its own.
//
// The making lives in try-on-store, not here: she can close the piece and keep
// browsing, and the chip in the corner (TryOnTray) brings the picture to her.

import { useEffect, useState } from 'react'
import type { TryOn } from '@/lib/avatar/try-on'
import { PersonIcon } from '@/components/me/AppIcons'
import { peekTryOn, showTryOn, startTryOn, useTryOns, watchPiece } from '@/components/me/try-on-store'

// The avatar speaks in two phrases only (consistency rules, 2026-12-04):
// "Try it on" (the action) and "On you" (the picture). Callers may still pass
// older words as `label`; they only switch the words on — the words themselves
// always come from here.
function labelFor(st: TryOn | undefined): string {
  if (!st || st.state === 'idle') return 'Try it on'
  if (st.state === 'making') return 'Putting it on you…'
  if (st.state === 'ready') return 'On you'
  if (st.state === 'no_avatar') return 'Make my avatar'
  if (st.state === 'unwearable') return 'Not one for the avatar yet'
  return 'Try again'
}

export default function TryOnAvatarButton({ itemId, className = '', label: wordsLabel, wide = false, name = null }: { itemId: string; className?: string; /** Words beside the person, in the button: the whole pill is the tap, and it says where it has got to. */ label?: string; /** The piece sheet's full-width black button, in sentence case (redesign 2026-12-02). */ wide?: boolean; /** The piece's name, for the chip that follows her while it is made. */ name?: string | null }) {
  const st = useTryOns().byItem.get(itemId)
  const [hover, setHover] = useState(false)
  useEffect(() => watchPiece(itemId), [itemId])
  // The sheet's own button knows at once whether she has tried this on before.
  useEffect(() => { if (wide) void peekTryOn(itemId) }, [wide, itemId])

  function tap(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (st?.state === 'no_avatar') { window.location.href = '/me/avatar'; return }
    if (st?.state === 'unwearable') return
    if (st?.state === 'ready') { showTryOn(itemId); return }
    if (st?.state === 'making') return
    startTryOn(itemId, name)
  }

  const ready = st?.state === 'ready' && !!st.image_url
  const making = st?.state === 'making'
  const label = labelFor(st)
  // Any words a caller passes just mean "show words"; which words is ours.
  const showWords = wide || !!wordsLabel
  const button = (
    <button
      type="button"
      onClick={tap}
      onMouseEnter={() => { setHover(true); void peekTryOn(itemId) }}
      onMouseLeave={() => setHover(false)}
      aria-label={label}
      title={label}
      className={wide
        ? `relative w-full h-[54px] rounded-full bg-[#0B0C0E] text-white flex items-center justify-center gap-2.5 text-[17px] font-semibold ${making ? 'animate-pulse' : ''} ${className}`
        : `${showWords ? 'min-h-10 py-1.5 pl-2 pr-4 gap-2 text-left' : 'w-9 h-9'} rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.15)] flex items-center justify-center ${ready ? 'bg-[#0B0C0E] text-white' : 'bg-white/90 text-[#0B0C0E]'} ${making ? 'animate-pulse' : ''} ${st?.state === 'failed' ? 'text-[#B83A3A]' : ''} ${className}`}
    >
      <PersonIcon className="w-[19px] h-[19px] shrink-0" aria-hidden="true" />
      {showWords && <span className={wide ? 'leading-snug' : 'text-[15px] font-medium leading-snug'}>{label}</span>}
      {ready && hover && (
        <span className="hidden md:block absolute right-full top-1/2 -translate-y-1/2 mr-3 w-[264px] rounded-2xl overflow-hidden bg-[#E4E2DD] shadow-[0_14px_44px_rgba(11,12,14,0.28)] z-50 pointer-events-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={st!.image_url!} alt="On you" className="block w-full aspect-[3/4] object-cover object-top" />
        </span>
      )}
    </button>
  )
  if (!wide) return button
  return (
    <>
      {button}
      {making && <p aria-live="polite" className="text-center text-[15px] text-[#5B5F66]">About 20 seconds. Keep browsing, it will pop up when it is ready.</p>}
      {st?.state === 'failed' && <p aria-live="polite" className="text-center text-[15px] text-[#B83A3A]">{st.message ?? 'That did not work. Try again.'}</p>}
    </>
  )
}

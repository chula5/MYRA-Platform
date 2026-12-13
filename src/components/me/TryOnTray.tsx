'use client'

// HER AVATAR, FOLLOWING HER. She taps "Try it on" and carries on browsing:
// this chip sits above the tab bar in every room, the person pulsing while the
// picture is made, then her picture itself with "On you" when it lands. A tap
// opens it full screen. Mounted once in the member chrome (MeChrome).

import { CloseIcon, PersonIcon } from '@/components/me/AppIcons'
import { closeTryOn, dismissWaiting, showTryOn, useTryOns } from '@/components/me/try-on-store'

export default function TryOnTray() {
  const { byItem, waiting, showing } = useTryOns()
  const st = waiting ? byItem.get(waiting.itemId) : undefined
  const ready = st?.state === 'ready' && !!st.image_url
  const failed = st?.state === 'failed'
  const chip = waiting && st && (st.state === 'making' || ready || failed)

  return (
    <>
      {chip && !showing && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-3 sm:left-8 bottom-[calc(env(safe-area-inset-bottom,0px)+92px)] sm:bottom-8 z-[150] flex items-center gap-1 rounded-full bg-white shadow-[0_10px_30px_-10px_rgba(11,12,14,0.55)] pl-1.5 pr-1 py-1.5 max-w-[calc(100vw-96px)]"
        >
          <button type="button" onClick={() => { if (ready) showTryOn(waiting!.itemId) }} disabled={!ready} className="flex items-center gap-2.5 min-w-0 text-left">
            <span className={`relative flex-none w-11 h-11 rounded-full overflow-hidden flex items-center justify-center ${ready ? 'bg-[#E4E2DD]' : 'bg-[#0B0C0E] text-white'} ${st!.state === 'making' ? 'animate-pulse' : ''}`}>
              {ready
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={st!.image_url!} alt="" className="absolute inset-0 w-full h-full object-cover object-top" />
                : <PersonIcon className="w-6 h-6" aria-hidden="true" />}
            </span>
            <span className="min-w-0 pr-1">
              <span className="block text-[15px] font-semibold text-[#0B0C0E] leading-tight truncate">
                {ready ? 'On you. See it' : failed ? 'That did not work' : 'Putting it on you…'}
              </span>
              <span className="block text-[15px] text-[#5B5F66] leading-tight truncate">
                {ready ? (waiting!.name ?? 'Your avatar is ready') : failed ? 'Open the piece to try again' : 'Keep browsing while it loads'}
              </span>
            </span>
          </button>
          <button type="button" onClick={dismissWaiting} aria-label="Hide" className="flex-none w-9 h-9 rounded-full flex items-center justify-center text-[#5B5F66]">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      )}
      {showing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="On you"
          data-lenis-prevent
          onClick={closeTryOn}
          className="fixed inset-0 z-[200] bg-[#0B0C0E]/70 flex items-center justify-center p-5"
        >
          <div className="relative max-h-full w-full max-w-[460px] rounded-2xl overflow-hidden bg-[#E4E2DD]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={showing} alt="On you" className="block w-full aspect-[3/4] max-h-[82vh] supports-[height:100dvh]:max-h-[82dvh] object-cover object-top" />
            <button type="button" aria-label="Close" className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/90 text-[#0B0C0E] flex items-center justify-center"><CloseIcon className="w-5 h-5" /></button>
          </div>
        </div>
      )}
    </>
  )
}

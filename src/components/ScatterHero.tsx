'use client'

import { useEffect, useRef } from 'react'
import ApplyButton, { BIG_APPLY_CLASS } from '@/components/ApplyButton'

// Self-opening collage: the images begin as a tight stack in the centre and, once
// they have loaded, spread out by themselves to their scattered resting places,
// uncovering the headline in the middle. Nothing here depends on scrolling.
// Positions are viewport-relative (vw/vh) so the spread scales with the screen; widths clamp so nothing dwarfs a phone.
//
// x/y are the FINAL offsets from centre (once spread), r the final rotation,
// wvw/wpx the width (vw, capped at wpx), z the stacking order in the pile.
type Piece = {
  src: string; x: number; y: number; r: number; wvw: number; wpx: number; z: number
  // Phones: a row above the headline and a row below, smaller, so nothing
  // sits behind the text.
  mx: number; my: number; mw: number
}

const PIECES: Piece[] = [
  { src: '/scatter/1.webp', x: -20, y: -32, r: -3, wvw: 46, wpx: 560, z: 9, mx: -12, my: -31, mw: 30 },
  { src: '/scatter/2.webp', x: -36, y: -15, r: -5, wvw: 27, wpx: 410, z: 3, mx: -36, my: -29, mw: 26 },
  { src: '/scatter/3.webp', x: 15, y: -30, r: 3, wvw: 27, wpx: 410, z: 5, mx: 13, my: -32, mw: 26 },
  { src: '/scatter/4.webp', x: 35, y: -15, r: 6, wvw: 28, wpx: 425, z: 6, mx: 37, my: -28, mw: 26 },
  { src: '/scatter/5.webp', x: -34, y: 24, r: -4, wvw: 28, wpx: 425, z: 4, mx: -36, my: 31, mw: 26 },
  { src: '/scatter/6.webp', x: -9, y: 35, r: 2, wvw: 26, wpx: 400, z: 7, mx: -12, my: 34, mw: 26 },
  { src: '/scatter/7.webp', x: 34, y: 24, r: 4, wvw: 28, wpx: 425, z: 6, mx: 13, my: 31, mw: 26 },
  // Sits clear of the green dress (7) rather than tucked under it.
  { src: '/scatter/8.webp', x: 14, y: 38, r: 5, wvw: 25, wpx: 385, z: 5, mx: 37, my: 34, mw: 26 },
]

const HOLD_MS = 500 // the stack is seen before it opens
const SPREAD_MS = 2200
const LOAD_WAIT_MS = 2500 // open anyway if a photo is slow

export default function ScatterHero() {
  const pieceRefs = useRef<(HTMLDivElement | null)[]>([])
  const textRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let raf = 0
    let timer = 0
    let cancelled = false
    let p = 0 // 0 = stacked, 1 = spread

    const apply = () => {
      // easeInOutCubic — slow start, so the stack holds a beat before it opens.
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2

      // Big at the start (a hero image), a touch smaller once spread so the
      // scattered pieces sit clear of the headline.
      const scale = 1 - 0.15 * e
      const phone = window.innerWidth < 640
      for (let i = 0; i < PIECES.length; i++) {
        const el = pieceRefs.current[i]
        if (!el) continue
        const pc = PIECES[i]
        const x = phone ? pc.mx : pc.x
        const y = phone ? pc.my : pc.y
        el.style.width = phone ? `${pc.mw}vw` : `clamp(88px, ${pc.wvw}vw, ${pc.wpx}px)`
        el.style.transform =
          `translate(-50%, -50%) translate(${x * e}vw, ${y * e}vh) rotate(${pc.r * e}deg) scale(${scale})`
      }
      if (textRef.current) {
        // Headline fades in over the middle third of the spread.
        textRef.current.style.opacity = String(Math.min(1, Math.max(0, (p - 0.35) / 0.45)))
      }
    }

    const open = () => {
      let start: number | null = null
      const step = (now: number) => {
        if (start === null) start = now
        p = Math.min(1, (now - start) / SPREAD_MS)
        apply()
        if (p < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      p = 1
      apply()
    } else {
      apply()
      const loaded = pieceRefs.current.map((el) => el?.querySelector('img')?.decode().catch(() => {}))
      const patience = new Promise((done) => window.setTimeout(done, LOAD_WAIT_MS))
      Promise.race([Promise.all(loaded), patience]).then(() => {
        if (!cancelled) timer = window.setTimeout(open, HOLD_MS)
      })
    }

    window.addEventListener('resize', apply)
    return () => {
      cancelled = true
      window.removeEventListener('resize', apply)
      window.clearTimeout(timer)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <section className="myra-texture relative">
      <div className="relative h-screen overflow-hidden">
        {PIECES.map((pc, i) => (
          <div
            key={pc.src}
            ref={(el) => { pieceRefs.current[i] = el }}
            className="absolute left-1/2 top-1/2 will-change-transform"
            style={{ width: `clamp(88px, ${pc.wvw}vw, ${pc.wpx}px)`, zIndex: pc.z, transform: 'translate(-50%, -50%)' }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pc.src}
              alt={`An outfit styled by MYRA, look ${i + 1}`}
              loading="eager"
              className="w-full h-auto block shadow-[0_24px_60px_rgba(0,0,0,0.16)]"
            />
          </div>
        ))}

        {/* Headline + CTA, revealed as the pile opens. */}
        <div
          ref={textRef}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center px-4 sm:px-6 pointer-events-none"
          style={{ opacity: 0 }}
        >
          <h1 className="text-[#0A0A0A] font-semibold uppercase tracking-[0.01em] leading-[0.95] whitespace-nowrap text-[clamp(30px,9vw,420px)] sm:text-[clamp(36px,5.1vw,200px)]">
            OUTFITS, NOT ITEMS
          </h1>
          <ApplyButton
            label="TRY MYRA"
            opens="try"
            className={`mt-[clamp(40px,4.5vw,120px)] ${BIG_APPLY_CLASS}`}
          />
        </div>
      </div>
    </section>
  )
}

'use client'

// HOW LONG NOW? A bar that fills while MYRA styles a piece, so she knows it
// is working and roughly when it will be done (Chloe, 2026-12-13). A piece
// takes about forty seconds to compose and judge; the bar runs to that, then
// creeps, and never claims to be finished before the outfits are there.

import { useEffect, useState } from 'react'

const TYPICAL_MS = 40_000

export default function StylingBar({ since, label = 'Styling it' }: { /** When the styling began (ms). */ since: number; label?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [])
  const gone = Math.max(0, now - since)
  // Straight to 90% over the usual time, then the last tenth closes ever more slowly.
  const share = gone <= TYPICAL_MS ? 0.9 * (gone / TYPICAL_MS) : 0.9 + 0.09 * (1 - Math.exp(-(gone - TYPICAL_MS) / 60_000))
  const left = Math.ceil((TYPICAL_MS - gone) / 1000)
  return (
    <div role="status" aria-live="polite" className="w-full max-w-[520px]">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[17px] font-semibold text-[#0B0C0E]">{label}</p>
        <p className="text-[15px] text-[#5B5F66]">{left > 1 ? `About ${left} seconds` : 'Nearly there'}</p>
      </div>
      <div className="mt-2.5 h-2 rounded-full bg-[#DADBDE] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
        <div className="h-full rounded-full bg-[#0B0C0E] transition-[width] duration-500 ease-linear" style={{ width: `${Math.round(share * 1000) / 10}%` }} />
      </div>
      <p className="mt-2 text-[15px] text-[#5B5F66]">Three outfits, checked before you see them. Keep browsing if you like.</p>
    </div>
  )
}

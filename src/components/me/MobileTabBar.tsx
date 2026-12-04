'use client'

// THE TAB BAR (redesign 2026-11-29) — on a phone the rooms float at the foot
// in a glass pill, icon over word; the room she is in sits in a white pill.
//
// The bar ends exactly 68px above the safe area (8px gap + 60px pill): every
// full-screen sheet in the member area stops at
// bottom-[calc(68px+env(safe-area-inset-bottom))], so nothing shows between.
//
// The tour finds its buttons with querySelector, first match wins: the
// room-<id> marks here are the ones it lights on a phone.

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useScrollTo } from '@/lib/smooth-scroll'
import { ROW_ROOMS, RoomIcon, type RoomId } from './RoomNav'

/** The rooms keep their own drawn line art (Chloe, 2026-11-29: "use the icons that we had before"). */
export function TabIcon({ id }: { id: RoomId }) {
  return <RoomIcon id={id} />
}

export default function MobileTabBar({ active }: { active: RoomId }) {
  const pathname = usePathname()
  const scrollTo = useScrollTo()
  // The indicator moves at touch-down, not when the next room arrives.
  const [selected, setSelected] = useState(active)
  useEffect(() => setSelected(active), [active])

  // A second tap while the room is still coming is ignored, never restarted.
  const pending = useRef<string | null>(null)
  useEffect(() => { pending.current = null }, [pathname])

  return (
    <nav
      aria-label="Your rooms"
      data-tour="rooms"
      className="fixed inset-x-0 bottom-0 z-40 sm:hidden px-3 pointer-events-none [-webkit-touch-callout:none]"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 8px)' }}
    >
      {/* A solid band from the middle of the pill to the bottom of the screen,
          so nothing scrolls past underneath the bar (Chloe, 2026-12-02). */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[calc(env(safe-area-inset-bottom)+38px)] bg-[#E1E2E6]" />
      <div className="app-tabbar relative pointer-events-auto h-[60px] rounded-full flex items-center px-1.5">
        {ROW_ROOMS.map((r) => {
          const on = r.id === selected
          return (
            <Link
              key={r.id}
              data-tour={`room-${r.id}`}
              href={r.href}
              prefetch
              onClick={(e) => {
                if (pathname === r.href) { e.preventDefault(); scrollTo(0); return }
                if (pending.current === r.href) { e.preventDefault(); return }
                pending.current = r.href
                setSelected(r.id)
              }}
              aria-label={r.label}
              aria-current={on ? 'page' : undefined}
              className={`flex-1 h-[50px] rounded-full flex flex-col items-center justify-center gap-[3px] touch-manipulation select-none [-webkit-touch-callout:none] transition-[background-color,color] ${on ? 'app-tab-on text-[#0B0C0E]' : 'text-[#7C8087]'}`}
            >
              <span className="block w-[30px] h-[30px]"><TabIcon id={r.id} /></span>
              <span className={`text-[11.5px] leading-none ${on ? 'font-semibold' : ''}`}>{r.short}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

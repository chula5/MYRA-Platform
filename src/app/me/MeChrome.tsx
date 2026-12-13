'use client'

// The top of every one of her pages (redesign 2026-11-29): MYRA on the left,
// the same four round buttons on the right of EVERY room — sale, wardrobe
// heart, chat, her — and the rooms in a floating pill at the foot on a phone,
// down the left on a desktop. A client component so it knows which room she is in.

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ROOMS, ROW_ROOMS, type RoomId } from '@/components/me/RoomNav'
import YouButton from '@/components/me/YouButton'
import ShareButton from '@/components/me/ShareButton'
import WardrobeButton from '@/components/me/WardrobeButton'
import SaleButton from '@/components/me/SaleButton'
import MobileTabBar, { TabIcon } from '@/components/me/MobileTabBar'
import StylingBadge from '@/components/me/StylingBadge'
import TryOnTray from '@/components/me/TryOnTray'
import { MEMBER_HOME } from '@/lib/member-home'

function activeRoom(path: string): RoomId {
  // Pages that live inside a room without sharing its address: adding to her
  // wardrobe is Dressing Room work (Chloe, 2026-10-18).
  const ALIASES: Record<string, RoomId> = { '/me/wardrobe': 'dressing_room', '/me/sale': 'for_you' }
  const aliased = Object.entries(ALIASES).find(([p]) => path === p || path.startsWith(`${p}/`))?.[1]
  // The longest matching room wins, so /me/dressing-room/123 stays lit.
  return aliased ?? ([...ROOMS].sort((a, b) => b.href.length - a.href.length)
    .find((r) => path === r.href || path.startsWith(`${r.href}/`))?.id) ?? 'for_you'
}

/** The four, in the same order on every page. */
function CornerButtons({ active }: { active: RoomId }) {
  return (
    <div className="flex items-center gap-2 lg:gap-3">
      <SaleButton showLabel={false} />
      <WardrobeButton showLabel={false} />
      <ShareButton active={active === 'sharing'} showLabel={false} />
      <YouButton active={active === 'profile'} showLabel={false} />
    </div>
  )
}

export default function MeChrome() {
  const path = usePathname() ?? '/me'
  const active = activeRoom(path)

  return (
    <>
      {/* Desktop: the rooms down the left, icon beside word, hers in a white pill. */}
      <nav aria-label="Your rooms" data-tour="rooms" className="hidden sm:flex fixed inset-y-0 left-0 z-40 w-[250px] flex-col gap-1.5 px-4 pt-8 bg-[rgba(240,241,243,0.7)] backdrop-blur-xl border-r border-white/80">
        <Link href={MEMBER_HOME} className="block px-4 pb-10">
          <img src="/myra-logo-black.png" alt="MYRA" className="h-10 w-auto" />
        </Link>
        {ROW_ROOMS.map((room) => {
          const on = room.id === active
          return (
            <Link key={room.id} href={room.href} prefetch aria-label={room.label} aria-current={on ? 'page' : undefined}
              className={`flex items-center gap-4 rounded-full px-5 py-3.5 text-[19px] transition-colors ${on ? 'app-tab-on text-[#0B0C0E] font-semibold' : 'text-[#5B5F66] hover:text-[#0B0C0E] hover:bg-white/50'}`}>
              <span className="block w-11 h-11 -my-1.5"><TabIcon id={room.id} /></span>
              {room.short}
            </Link>
          )
        })}
      </nav>
      {/* Fixed, not sticky (Chloe, 2026-12-02): on the iPhone a sticky bar
          rode the page when it bounced. The spacer below holds its place;
          its heights match the two rows here exactly (66px phone, 80/88 desktop). */}
      <header className="fixed inset-x-0 top-[env(safe-area-inset-top,0px)] z-30 bg-[rgba(238,239,241,0.94)] backdrop-blur-xl">
        {/* No search in the bar (Chloe, 2026-11-29): Browse and Looks carry their own. */}
        <div className="hidden sm:flex items-center justify-end gap-6 pl-[290px] pr-10 h-[80px] lg:h-[88px]">
          <CornerButtons active={active} />
        </div>
        {/* Phone: MYRA and the four, pinned under the clock on every page. */}
        <div className="sm:hidden flex items-center justify-between px-5 h-[66px]">
          <Link href={MEMBER_HOME} aria-label="MYRA — Looks">
            <img src="/myra-logo-black.png" alt="MYRA" className="h-[26px] w-auto" />
          </Link>
          <CornerButtons active={active} />
        </div>
      </header>
      <div aria-hidden className="h-[66px] sm:h-[80px] lg:h-[88px]" />
      <MobileTabBar active={active} />
      {/* The dress form that says what MYRA is styling: it follows her from room to room. */}
      <StylingBadge />
      {/* Her avatar being dressed: the chip that says keep browsing, then shows her the picture. */}
      <TryOnTray />
    </>
  )
}

'use client'

// Her rooms, as a row of drawn icons across the whole screen — a search over
// them, the rooms under it. The same bar serves her own pages (each room is a
// link) and HER VIEW in the admin (each room is a button), so what Chloe tests
// is the bar the client uses.
//
// The icons are drawn here as line art rather than loaded: one stroke weight,
// one colour, and they stay crisp at any size.

import Link from 'next/link'
import { useState } from 'react'
import MicButton from './MicButton'

export type RoomId = 'for_you' | 'browse' | 'all_looks' | 'dressing_room' | 'events' | 'magazine' | 'profile' | 'sharing'

export interface Room {
  id: RoomId
  label: string
  /** What the room is called when the bar sits in the header. */
  short: string
  href: string
}

// LOOKS first: it is where she lands, the editorial room (Chloe, 2026-11-29).
export const ROOMS: Room[] = [
  { id: 'all_looks', label: 'Looks', short: 'Looks', href: '/me/looks' },
  { id: 'for_you', label: 'For You', short: 'For you', href: '/me' },
  { id: 'browse', label: 'Browse', short: 'Browse', href: '/me/browse' },
  { id: 'dressing_room', label: 'Dressing Room', short: 'Dressing', href: '/me/dressing-room' },
  { id: 'events', label: 'Events', short: 'Events', href: '/me/events' },
  { id: 'magazine', label: 'MYRA Magazine', short: 'Magazine', href: '/me/magazine' },
  { id: 'profile', label: 'You', short: 'You', href: '/me/profile' },
  { id: 'sharing', label: 'Sharing', short: 'Sharing', href: '/me/sharing' },
]

/**
 * Rooms that exist but are not shown to her yet — still being built. They keep
 * their definition, their icon and their page (reachable by typing the address,
 * and in HER VIEW, so the work can go on); they are only taken out of her
 * navigation. Empty this list to put one back.
 */
export const HIDDEN_ROOMS: RoomId[] = ['magazine']

/** What she is actually offered. */
export const VISIBLE_ROOMS = ROOMS.filter((r) => !HIDDEN_ROOMS.includes(r.id))

/** YOU and SHARING stand on their own, in the top corner of every page — never in the row or the tab bar. */
export const CORNER_ROOMS: RoomId[] = ['profile', 'sharing']

/** The rooms that sit in the row. */
export const ROW_ROOMS = VISIBLE_ROOMS.filter((r) => !CORNER_ROOMS.includes(r.id))

/** Written out in full so Tailwind keeps them — a room hidden changes the count. */
const ROOM_COLUMNS: Record<number, string> = {
  3: 'grid-cols-3 sm:grid-cols-3 lg:grid-cols-3',
  4: 'grid-cols-4 sm:grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-5 sm:grid-cols-3 lg:grid-cols-5',
  6: 'grid-cols-6 sm:grid-cols-3 lg:grid-cols-6',
  7: 'grid-cols-7 sm:grid-cols-4 lg:grid-cols-7',
}

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** A four-point sparkle with concave sides, the way the reference draws them. */
function sparkle(cx: number, cy: number, r: number): string {
  const w = r * 0.2
  return `M${cx} ${cy - r}Q${cx + w} ${cy - w} ${cx + r} ${cy}Q${cx + w} ${cy + w} ${cx} ${cy + r}Q${cx - w} ${cy + w} ${cx - r} ${cy}Q${cx - w} ${cy - w} ${cx} ${cy - r}Z`
}

/** A garment on a hanger, hanging from the rail at y. */
function hanging(x: number, y: number): string {
  return `M${x} ${y}v3M${x - 4} ${y + 3}h8M${x - 7} ${y + 6}l3-3M${x + 7} ${y + 6}l-3-3`
    + `M${x - 7} ${y + 6}l-1.5 4 2 1.5 1-2v13h11v-13l1 2 2-1.5-1.5-4`
}

/** Drawn line-art icons for the rooms — also used by the phone's tab bar. */
export function RoomIcon({ id }: { id: RoomId }) {
  const common = { viewBox: '0 0 64 64', className: 'w-full h-full', 'aria-hidden': true } as const
  switch (id) {
    case 'for_you': // her mirror, standing
      return (
        <svg {...common}>
          <rect x="21" y="8" width="22" height="38" rx="2" {...S} />
          <path d="M26 14l-2 9M31 14l-2 9" {...S} opacity="0.55" />
          <path d="M43 46l6 8M21 46l-6 8" {...S} />
          <path d="M26 46v10M38 46v10" {...S} />
        </svg>
      )
    case 'browse': // the glass, for looking something up
      return (
        <svg {...common}>
          <circle cx="27" cy="27" r="15" {...S} />
          <path d="M38 38l14 14" {...S} strokeWidth="3" />
          <path d={sparkle(26, 27, 7)} {...S} opacity="0.85" />
        </svg>
      )
    case 'all_looks': // a rail of clothes, on its feet
      return (
        <svg {...common}>
          <path d="M10 14h44" {...S} />
          <path d="M13 14v40M51 14v40M8 54h10M46 54h10" {...S} />
          <path d={hanging(24, 14)} {...S} />
          <path d={hanging(38, 14)} {...S} />
          <path d={hanging(31, 14)} {...S} opacity="0.85" />
        </svg>
      )
    case 'dressing_room': // the wardrobe, doors open, stool inside
      return (
        <svg {...common}>
          <rect x="21" y="10" width="22" height="34" {...S} />
          <path d="M21 10L9 6v42l12-4z" {...S} />
          <path d="M43 10l12-4v42l-12-4z" {...S} />
          <path d="M18 27v4M46 27v4" {...S} />
          <rect x="26" y="34" width="12" height="7" rx="2" {...S} />
          <path d="M28 41v3M36 41v3" {...S} />
        </svg>
      )
    case 'events': // a calendar, for what she is dressing for next
      return (
        <svg {...common}>
          <rect x="12" y="16" width="40" height="36" rx="3" {...S} />
          <path d="M12 28h40M22 10v12M42 10v12" {...S} />
          <rect x="20" y="34" width="7" height="7" rx="1" {...S} />
          <rect x="37" y="34" width="7" height="7" rx="1" {...S} />
          <path d={sparkle(32, 46, 6)} {...S} />
        </svg>
      )
    case 'magazine': // an open magazine: a dress on one page, pieces on the other
      return (
        <svg {...common}>
          <path d="M32 16v34" {...S} />
          <path d="M32 16c-5-4-12-5-20-4v34c8-1 15 0 20 4M32 16c5-4 12-5 20-4v34c-8-1-15 0-20 4" {...S} />
          <path d="M22 24l3 2 3-2 2 6-2 2 2 10h-10l2-10-2-2z" {...S} />
          <path d="M39 24l2 1.5 2-1.5 1.5 4-1.5 1.5 1.5 6h-7l1.5-6-1.5-1.5z" {...S} />
          <rect x="38" y="38" width="8" height="6" rx="1" {...S} />
        </svg>
      )
    case 'profile':
      return (
        <svg {...common}>
          <circle cx="32" cy="23" r="10" {...S} />
          <path d="M14 52c2-10 9.5-15 18-15s16 5 18 15" {...S} />
        </svg>
      )
    case 'sharing': // two speech bubbles, one over the other: a conversation between friends
      return (
        <svg {...common}>
          <path d="M26 12h28a4 4 0 014 4v18a4 4 0 01-4 4h-6v8l-9-8h-5" {...S} />
          <path d="M34 22h16M34 28h12" {...S} opacity="0.55" />
          <path d="M8 26h26a4 4 0 014 4v14a4 4 0 01-4 4H22l-9 8v-8H8a4 4 0 01-4-4V30a4 4 0 014-4z" {...S} />
          <circle cx="14" cy="37" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="21" cy="37" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="28" cy="37" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      )
  }
}

/**
 * The search pill (after uiverse.io/ahmedyasserdev/funny-treefrog-48): white,
 * softly lifted, the glass on the left to search and a cross on the right to
 * clear. The focus ring is MYRA's ink rather than the original's blue.
 *
 * On its own so it can stand anywhere the rooms do — under her front door's
 * logo (`hero`), or beside MYRA in the header (`header`).
 */
export function RoomSearch({
  onSearch, placeholder = 'Search your looks, your pieces, your inspiration', variant = 'hero',
}: {
  onSearch?: (query: string) => void
  placeholder?: string
  variant?: 'hero' | 'header'
}) {
  const [query, setQuery] = useState('')
  const compact = variant === 'header'

  const run = (raw: string) => {
    const q = raw.trim()
    if (!q) return
    if (onSearch) onSearch(q)
    else window.location.href = `/me/looks?q=${encodeURIComponent(q)}`
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    run(query)
  }

  const iconSize = compact
    ? 'w-[clamp(20px,1.2vw,40px)] h-[clamp(20px,1.2vw,40px)]'
    : 'w-5 h-5 sm:w-[clamp(24px,1.4vw,48px)] sm:h-[clamp(24px,1.4vw,48px)]'

  return (
    <form
      onSubmit={submit}
      onReset={() => setQuery('')}
      data-tour="search"
      className={`relative ${compact ? 'w-full max-w-[clamp(200px,14vw,520px)]' : 'w-full md:w-1/2 mx-auto'}`}
    >
      <button type="submit" aria-label="Search" className={`absolute top-1/2 -translate-y-1/2 p-1 text-[#55534E] hover:text-[#2B2B2B] ${compact ? 'left-3' : 'left-4 sm:left-[clamp(20px,1.3vw,44px)]'}`}>
        <svg viewBox="0 0 17 16" fill="none" className={iconSize} aria-hidden>
          <path d="M7.667 12.667A5.333 5.333 0 107.667 2a5.333 5.333 0 000 10.667zM14.334 14l-2.9-2.9" stroke="currentColor" strokeWidth="1.333" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={compact ? 'Search' : placeholder}
        aria-label="Search"
        type="text"
        className={`w-full rounded-full bg-white border-2 border-transparent shadow-md transition-all duration-300 focus:outline-none focus:border-[#2B2B2B] text-[#2B2B2B] placeholder:text-[#8C8A85] ${compact
          ? 'text-[clamp(19px,1.15vw,40px)] pl-[clamp(44px,2.8vw,88px)] pr-[clamp(88px,5vw,150px)] py-[clamp(8px,0.6vw,22px)]'
          : 'text-[16px] sm:text-[clamp(21px,1.3vw,44px)] pl-12 sm:pl-[clamp(64px,4.2vw,140px)] pr-24 sm:pr-[clamp(110px,7vw,220px)] py-3 sm:py-[clamp(16px,1vw,36px)]'}`}
      />
      {/* Speak the search: the words fill the pill as she says them and run when she stops. */}
      <MicButton
        size="sm"
        onText={(t, final) => { setQuery(t); if (final) run(t) }}
        className={`absolute top-1/2 -translate-y-1/2 ${compact ? 'right-1.5' : 'right-1.5 sm:right-[clamp(10px,0.8vw,30px)]'}`}
      />
      {query && (
        <button type="reset" aria-label="Clear search" className={`absolute top-1/2 -translate-y-1/2 p-1 text-[#55534E] hover:text-[#2B2B2B] ${compact ? 'right-12' : 'right-12 sm:right-[clamp(56px,3.6vw,96px)]'}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={iconSize} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </form>
  )
}

/**
 * The bar. `onSelect` makes each room a button (HER VIEW); without it each
 * room is a link (her own pages).
 */
export default function RoomNav({
  active, onSelect, onSearch, compact = false, searchPlaceholder = 'Search your looks, your pieces, your inspiration',
  showHidden = false,
}: {
  active: RoomId
  onSelect?: (id: RoomId) => void
  onSearch?: (query: string) => void
  /** Sits in the header beside MYRA, rooms and search on one line to the right. */
  compact?: boolean
  searchPlaceholder?: string
  /** HER VIEW shows the rooms she cannot see yet, so they can be worked on. */
  showHidden?: boolean
}) {
  const rooms = showHidden ? ROOMS.filter((r) => !CORNER_ROOMS.includes(r.id)) : ROW_ROOMS
  const room = (r: Room) => {
    const on = r.id === active
    const inner = (
      <>
        <span className={`block ${compact ? 'w-[clamp(42px,2.9vw,104px)] h-[clamp(42px,2.9vw,104px)]' : 'w-[clamp(68px,4vw,150px)] h-[clamp(68px,4vw,150px)]'} mx-auto transition-colors ${on ? 'text-[#2B2B2B]' : 'text-[#55534E] group-hover:text-[#2B2B2B]'}`}>
          <RoomIcon id={r.id} />
        </span>
        <span className={`block ${compact ? 'mt-1.5 text-[clamp(18px,1.15vw,40px)]' : 'mt-3 text-[clamp(22px,1.35vw,46px)]'} tracking-[0.02em] transition-colors ${on ? 'text-[#2B2B2B]' : 'text-[#55534E] group-hover:text-[#2B2B2B]'}`}>
          {compact ? r.short : r.label}
        </span>
        <span className={`block mx-auto ${compact ? 'mt-1' : 'mt-2'} h-px w-10 ${on ? 'bg-[#2B2B2B]' : 'bg-transparent'}`} />
      </>
    )
    const cls = compact ? 'group text-center px-2 shrink-0 w-[clamp(124px,7.6vw,280px)] whitespace-nowrap' : 'group text-center px-1'
    return onSelect ? (
      <button key={r.id} type="button" data-tour={`room-${r.id}`} onClick={() => onSelect(r.id)} className={cls}>{inner}</button>
    ) : (
      <Link key={r.id} href={r.href} data-tour={`room-${r.id}`} className={cls}>{inner}</Link>
    )
  }

  if (compact) {
    return (
      <div className="flex items-center justify-end gap-4 w-full">
        <RoomSearch variant="header" onSearch={onSearch} placeholder="Search" />
        <nav data-lenis-prevent data-tour="rooms" className="flex items-start gap-1 overflow-x-auto">
          {rooms.map(room)}
        </nav>
      </div>
    )
  }

  return (
    <div className="w-full">
      <div className="w-full px-5 sm:px-10 pt-4 sm:pt-7 pb-5 sm:pb-6">
        {/* Search — the same pill as the header's, at her front door's scale */}
        <RoomSearch onSearch={onSearch} placeholder={searchPlaceholder} />

        {/* The rooms, spread across the screen. On a phone they are one row
            of icons with no words — the tab bar at the foot carries the same
            six, always a thumb away. */}
        <nav data-lenis-prevent data-tour="rooms" className={`mt-5 sm:mt-9 w-full grid ${ROOM_COLUMNS[rooms.length] ?? ROOM_COLUMNS[6]} gap-x-1 sm:gap-x-2 gap-y-8 items-start`}>
          {rooms.map((r) => {
            const on = r.id === active
            const inner = (
              <>
                <span className={`block w-10 h-10 sm:w-[clamp(54px,4vw,150px)] sm:h-[clamp(54px,4vw,150px)] mx-auto transition-colors ${on ? 'text-[#2B2B2B]' : 'text-[#55534E] group-hover:text-[#2B2B2B]'}`}>
                  <RoomIcon id={r.id} />
                </span>
                <span className={`hidden sm:block mt-[clamp(12px,0.8vw,28px)] text-[clamp(20px,1.35vw,46px)] tracking-[0.02em] transition-colors ${on ? 'text-[#2B2B2B]' : 'text-[#55534E] group-hover:text-[#2B2B2B]'}`}>
                  {r.label}
                </span>
                <span className={`block mx-auto mt-1.5 sm:mt-2 h-px w-6 sm:w-10 ${on ? 'bg-[#2B2B2B]' : 'bg-transparent'}`} />
              </>
            )
            const cls = 'group text-center px-1'
            return onSelect ? (
              <button key={r.id} type="button" data-tour={`room-${r.id}`} onClick={() => onSelect(r.id)} className={cls}>{inner}</button>
            ) : (
              <Link key={r.id} href={r.href} data-tour={`room-${r.id}`} className={cls}>{inner}</Link>
            )
          })}
        </nav>
      </div>
    </div>
  )
}

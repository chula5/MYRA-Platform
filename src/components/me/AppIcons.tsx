// The app's icon set (redesign 2026-11-29): one 24px grid, one 1.6 stroke,
// drawn here so every room, button and tab shares the same hand.

import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement>
const base = (p: P): P => ({
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, ...p,
})

export const TagIcon = (p: P) => (
  <svg {...base(p)}><path d="M3.5 12.6 11 5.1a1.8 1.8 0 0 1 1.3-.5h5.3c1 0 1.8.8 1.8 1.8v5.3c0 .5-.2 1-.5 1.3l-7.5 7.5a1.8 1.8 0 0 1-2.5 0L3.5 15.1a1.8 1.8 0 0 1 0-2.5Z" /><circle cx="15.3" cy="8.7" r="1.3" /></svg>
)
export const HeartIcon = (p: P & { filled?: boolean }) => {
  const { filled, ...rest } = p
  return <svg {...base(rest)} fill={filled ? 'currentColor' : 'none'}><path d="M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z" /></svg>
}
export const ChatIcon = (p: P) => (
  <svg {...base(p)}><path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16H10l-4.2 3.5V16H7a2.5 2.5 0 0 1-2.5-2.5v-7Z" /></svg>
)
export const UserIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="8.2" r="3.7" /><path d="M4.8 20c.9-3.9 3.7-6 7.2-6s6.3 2.1 7.2 6" /></svg>
)
export const BackIcon = (p: P) => <svg {...base(p)}><path d="M14.5 5.5 8 12l6.5 6.5" /></svg>
export const ArrowIcon = (p: P) => <svg {...base(p)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
/** Out to a shop: drawn, because iOS paints the ↗ character as a blue emoji. */
export const ArrowUpRightIcon = (p: P) => <svg {...base(p)}><path d="M7 17 17 7M9 7h8v8" /></svg>
export const PlusIcon = (p: P) => <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>
export const CloseIcon = (p: P) => <svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>
export const SearchIcon = (p: P) => <svg {...base(p)}><circle cx="11" cy="11" r="6.2" /><path d="m20 20-4.6-4.6" /></svg>
export const MicIcon = (p: P) => (
  <svg {...base(p)}><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" /></svg>
)
export const SlidersIcon = (p: P) => (
  <svg {...base(p)}><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></svg>
)
export const ShareIcon = (p: P) => <svg {...base(p)}><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" /></svg>
export const CalendarIcon = (p: P) => (
  <svg {...base(p)}><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></svg>
)
export const ImageIcon = (p: P) => (
  <svg {...base(p)}><rect x="4" y="4.5" width="16" height="15" rx="2.5" /><circle cx="9.5" cy="9.5" r="1.6" /><path d="m5 18 5-5 3 3 2.5-2.5L20 18" /></svg>
)
export const MailIcon = (p: P) => <svg {...base(p)}><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7 7.5 6 7.5-6" /></svg>
export const InstagramIcon = (p: P) => (
  <svg {...base(p)}><rect x="4" y="4" width="16" height="16" rx="4.5" /><circle cx="12" cy="12" r="3.6" /><circle cx="16.8" cy="7.3" r=".6" fill="currentColor" /></svg>
)
export const GlobeIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="8" /><path d="M4 12h16M12 4c2.2 2.3 3.3 5 3.3 8s-1.1 5.7-3.3 8c-2.2-2.3-3.3-5-3.3-8S9.8 6.3 12 4Z" /></svg>
)
export const PersonIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="5.5" r="2" /><path d="M8.5 10.5c1-1 2.2-1.5 3.5-1.5s2.5.5 3.5 1.5M12 9v6m0 0-2.5 5.5M12 15l2.5 5.5M9 12l-2 2M15 12l2 2" /></svg>
)
/** Four-point sparkle — the stylist's mark. */
export const SparkleIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 3.5c.6 4.2 2.3 6 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.5 5.9-2.3 6.5-6.5Z" /><path d="M18.5 16v4M16.5 18h4" /></svg>
)

/* ── The five rooms ─────────────────────────────────────────── */
/** LOOKS — the standing mirror. */
export const LooksIcon = (p: P) => (
  <svg {...base(p)}><path d="M7 21V8a5 5 0 0 1 10 0v13" /><path d="M5 21h14M9.5 9.5l2-2M10 13l4-4" /></svg>
)
/** FOR YOU — a ribbon bookmark with her sparkle. */
export const ForYouIcon = (p: P) => (
  <svg {...base(p)}><path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1Z" /><path d="M12 7.2c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5Z" /></svg>
)
/** BROWSE — the glass with a plus. */
export const BrowseIcon = (p: P) => (
  <svg {...base(p)}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.8-4.8M10.5 7.8v5.4M7.8 10.5h5.4" /></svg>
)
/** DRESSING ROOM — the wardrobe. */
export const DressingIcon = (p: P) => (
  <svg {...base(p)}><rect x="4.5" y="3.5" width="15" height="16" rx="1.5" /><path d="M12 3.5v16M10 11v1.5M14 11v1.5M6 19.5V21M18 19.5V21" /></svg>
)
/** EVENTS — the calendar with a plus. */
export const EventsIcon = (p: P) => (
  <svg {...base(p)}><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M12 12.5v5M9.5 15h5" /></svg>
)

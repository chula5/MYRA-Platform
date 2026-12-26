// What the pieces of the BRANDS tab share: where they read from, and how they look.
import { createContext } from 'react'

/** Where the tab reads from: the studio's own routes, unless the page says otherwise. */
export const Api = createContext('/api/admin/instagram')
export const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
export const DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
export const SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
/** What can be done to a slide: a button that looks like one (Chloe, 2026-12-25), never small grey words. */
export const PILL = 'rounded-full border border-[#0A0A0A] bg-white px-3 py-1.5 text-[11px] tracking-[0.1em] text-[#0A0A0A] transition-colors hover:bg-[#0A0A0A] hover:text-white disabled:opacity-35 disabled:hover:bg-white disabled:hover:text-[#0A0A0A]'
export const LINE = `${BTN} border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white`
export const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
export const LABEL = 'text-[11px] tracking-[0.16em] text-[#6B6B6B]'
export const small = (url: string, width: number) => (url.startsWith('https://cdn.shopify.com/') ? `${url.split('?')[0]}?width=${width}` : url)

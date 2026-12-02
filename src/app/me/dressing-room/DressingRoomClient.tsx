'use client'

// DRESSING ROOM — the room across the top, her rail under it, and MYRA
// working down the right.
//
// Tapping a piece stands it up on the right with the looks she ALREADY has
// with it — free, instant, her own looks. Building new outfits is a deliberate
// press, because that composes and checks for real. The piece's own page (how
// it has been styled, STYLE THIS by occasion, the finders) is one tap further in.

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import FallbackImage from '@/components/FallbackImage'
import type { DressingRoomPiece, DressingRoomView, StyledLook } from '@/app/admin/private-stylist/actions'
import { keepStyledLook, myLooksWithPiece, styleMyPiece, studioLooksForPiece } from './actions'
import StudioLookSheet, { type SheetLook } from '@/components/me/StudioLookSheet'
import type { StudioLook } from '@/lib/studio-looks'
import BuiltOutfit from './BuiltOutfit'
import SavedPieces from './SavedPieces'
import SaveScreenshot from '@/components/me/SaveScreenshot'
import MicButton from '@/components/me/MicButton'
import EmailFinds from './EmailFinds'
import FoundPieces from './FoundPieces'
import SavedSearches from './SavedSearches'
import StyledOutfits from './StyledOutfits'
import { loadEmailPanel } from './email-actions'
import { useScrollTo } from '@/lib/smooth-scroll'
import { MailIcon, InstagramIcon, ImageIcon } from '@/components/me/AppIcons'

const TYPES: { id: string; label: string; slots: string[] }[] = [
  { id: 'all', label: 'Everything', slots: [] },
  { id: 'top', label: 'Tops', slots: ['top'] },
  { id: 'bottom', label: 'Bottoms', slots: ['bottom'] },
  { id: 'dress', label: 'Dresses', slots: ['dress'] },
  { id: 'outerwear', label: 'Coats', slots: ['outerwear'] },
  { id: 'shoe', label: 'Shoes', slots: ['shoe'] },
  { id: 'bag', label: 'Bags', slots: ['bag'] },
  { id: 'jewellery', label: 'Jewellery', slots: ['jewellery', 'accessory'] },
]

const CARD = 'app-card'

// The room is three shelves, one open at a time (Chloe, 2026-10-15: the
// pieces she saved out shopping sat under the wardrobe where nobody would
// look): her own pieces, what she saved from the shops, and what her order
// emails turned up. A link can open a shelf — /me/dressing-room?tab=saved,
// or the old #saved-pieces / #email-finds / ?piece= — and the tour asks for
// one with the DRESSING_TAB_EVENT.
export type DressingTab = 'wardrobe' | 'styled' | 'saved' | 'email' | 'searches'
export const DRESSING_TAB_EVENT = 'myra:dressing-tab'
const TABS: { id: DressingTab; label: string }[] = [
  // Two short words each, so all four sit side by side on a phone.
  { id: 'wardrobe', label: 'Your wardrobe' },
  { id: 'styled', label: 'Styled' },
  { id: 'saved', label: 'Saved pieces' },
  { id: 'email', label: 'Email finds' },
  { id: 'searches', label: 'Your searches' },
]
function tabFromUrl(): DressingTab {
  if (typeof window === 'undefined') return 'wardrobe'
  const q = new URLSearchParams(window.location.search)
  const t = q.get('tab')
  if (t === 'saved' || t === 'email' || t === 'wardrobe' || t === 'searches' || t === 'styled') return t
  if (q.get('piece') || window.location.hash === '#saved-pieces') return 'saved'
  if (window.location.hash === '#email-finds') return 'email'
  return 'wardrobe'
}
// Her avatar: a head and shoulders, the mark on the MY AVATAR button and on every tile.
function PersonIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}
// Build an outfit: a hanger.
function HangerIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M12 4.5a2 2 0 1 1 2 2c-1.1 0-2 .9-2 2v1.2M12 9.7 3.6 15.3A1.6 1.6 0 0 0 4.5 18.2h15a1.6 1.6 0 0 0 .9-2.9L12 9.7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function DressingRoomClient({
  view, testMemberId, onOpenPiece,
}: {
  view: DressingRoomView
  testMemberId?: string
  /** HER VIEW opens the piece's own page in place rather than navigating. */
  onOpenPiece?: (itemId: string) => void
}) {
  const [typeFilter, setTypeFilter] = useState('all')
  // Which shelf is open, and whether the saved shelf is bare (its empty note is written here).
  const [tab, setTab] = useState<DressingTab>('wardrobe')
  const [savedCount, setSavedCount] = useState<number | null>(null)
  useEffect(() => {
    setTab(tabFromUrl())
    const onAsk = (e: Event) => {
      const t = (e as CustomEvent).detail
      if (t === 'wardrobe' || t === 'styled' || t === 'saved' || t === 'email' || t === 'searches') setTab(t)
    }
    window.addEventListener(DRESSING_TAB_EVENT, onAsk)
    return () => window.removeEventListener(DRESSING_TAB_EVENT, onAsk)
  }, [])
  // Is an inbox connected? Decides what the button in the room says.
  const [inboxes, setInboxes] = useState<number | null>(null)
  const scrollTo = useScrollTo()
  useEffect(() => {
    let live = true
    loadEmailPanel(testMemberId).then((v) => { if (live) setInboxes(v.connections.filter((c) => c.status !== 'disconnected').length) }).catch(() => { if (live) setInboxes(0) })
    return () => { live = false }
  }, [testMemberId])
  const emailSync = () => {
    setTab('email')
    setTimeout(() => { const el = document.getElementById('email-finds'); if (el) scrollTo(el, { offset: -24 }) }, 60)
    if (inboxes) window.dispatchEvent(new CustomEvent('myra:email-sync'))
  }
  const [picked, setPicked] = useState<DressingRoomPiece | null>(null)
  // What she already has with this piece, and what MYRA makes when she asks.
  const [worn, setWorn] = useState<StyledLook[]>([])
  const [looks, setLooks] = useState<StyledLook[]>([])
  const [loadingWorn, setLoadingWorn] = useState(false)
  const [styling, setStyling] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  // Only the latest tap's outfits are shown, however fast she moves.
  const wanted = useRef<string | null>(null)
  // Under a tapped tile: the studio outfits the piece is in (read once per piece) and the look she opened.
  const [studioFor, setStudioFor] = useState<Record<string, StudioLook[]>>({})
  const [openLook, setOpenLook] = useState<{ look: SheetLook; heroId: string } | null>(null)
  const paneRef = useRef<HTMLElement | null>(null)


  /** Tapping a piece shows the looks she already has with it — free and instant. */
  async function pick(p: DressingRoomPiece) {
    setPicked(p)
    setWorn([])
    setLooks([])
    setNote(null)
    setLoadingWorn(true)
    wanted.current = p.item_id
    if (!studioFor[p.item_id]) {
      studioLooksForPiece(p.item_id, testMemberId)
        .then((s) => setStudioFor((cur) => (cur[p.item_id] ? cur : { ...cur, [p.item_id]: s.looks })))
        .catch(() => setStudioFor((cur) => (cur[p.item_id] ? cur : { ...cur, [p.item_id]: [] })))
    }
    const r = await myLooksWithPiece(p.item_id, testMemberId)
    if (wanted.current !== p.item_id) return
    setLoadingWorn(false)
    setWorn(r.looks ?? [])
    if (r.error) setNote(r.error)
  }

  /** The tile's hanger: pick the piece and have MYRA build around it at once, then show the pane. */
  async function buildFromTile(p: DressingRoomPiece) {
    void pick(p)
    setTimeout(() => { if (paneRef.current && window.innerWidth < 1280) scrollTo(paneRef.current, { offset: -16 }) }, 60)
    await styleNow(p)
  }

  /** What the avatar room can wear (lib/avatar/wardrobe families): the SEE ON MY AVATAR mark is only on those. */
  const avatarWears = (p: DressingRoomPiece) =>
    ['top', 'bottom', 'dress', 'outerwear', 'shoe'].includes(p.slot ?? '') || ['belt', 'scarf'].includes(String(p.item_type ?? ''))

  /** The small looks under a tapped tile: her own looks with it, then the studio's. */
  const tileLooks = (p: DressingRoomPiece): SheetLook[] => {
    const mine: SheetLook[] = picked?.item_id === p.item_id ? worn : []
    const studio: SheetLook[] = (studioFor[p.item_id] ?? []).map((l) => ({ image_url: l.image_url, items: l.items, why: l.why, occasion_id: l.occasion_id ?? null, occasion_label: l.occasion_label }))
    return [...mine, ...studio].slice(0, 6)
  }

  /** New outfits are built only when she asks: real composing, checked before it shows. */
  async function styleNow(p: DressingRoomPiece, opts: { shuffle?: number; query?: string } = {}) {
    setStyling(true)
    setNote(null)
    wanted.current = p.item_id
    const r = await styleMyPiece(p.item_id, { shuffle: opts.shuffle ?? 0, query: opts.query ?? null }, testMemberId)
    if (wanted.current !== p.item_id) return
    setStyling(false)
    setLooks(r.looks ?? [])
    setNote(r.error ?? (r.looks?.length ? null : 'Nothing in the library goes with this one yet.'))
  }

  // The stylist can accept a built outfit into her looks (HER VIEW only).
  const [keptIdx, setKeptIdx] = useState<Record<number, 'saving' | 'done' | string>>({})
  async function acceptLook(i: number, items: any[], why: string) {
    setKeptIdx((k) => ({ ...k, [i]: 'saving' }))
    const r = await keepStyledLook(items, why, null, testMemberId)
    setKeptIdx((k) => ({ ...k, [i]: r.error ? r.error : 'done' }))
  }

  // Ask again for different answers, or ask for something in particular.
  const [shuffle, setShuffle] = useState(0)
  const [ask, setAsk] = useState('')
  function reshuffle(p: DressingRoomPiece) {
    const next = shuffle + 1
    setShuffle(next)
    void styleNow(p, { shuffle: next, query: ask })
  }

  const openPiece = (itemId: string) => { if (onOpenPiece) onOpenPiece(itemId) }

  /** One piece on a shelf: the cut-out on white, build + avatar marks in its corner, its looks under it once tapped. */
  const tile = (p: DressingRoomPiece, cls: string) => {
    const on = picked?.item_id === p.item_id
    const under = on ? tileLooks(p) : []
    return (
      <div key={p.item_id} className={`relative bg-white rounded-[22px] overflow-hidden transition-shadow ${on ? 'ring-2 ring-[#0B0C0E]' : 'shadow-[0_1px_2px_rgba(20,22,26,0.04),0_8px_22px_-14px_rgba(20,22,26,0.25)]'} ${cls}`}>
        <button onClick={() => pick(p)} className="block w-full text-left" aria-label={`${p.product_name}: see its looks`}>
          <div className="relative aspect-[4/5] bg-white overflow-hidden">
            {p.image_url && <FallbackImage src={p.image_url} thumbWidth={600} alt={p.product_name} className="absolute inset-[8%] w-[84%] h-[84%] object-contain" />}
          </div>
        </button>
        <div className="absolute top-2 right-2 flex flex-col gap-1.5">
          <button type="button" onClick={(e) => { e.stopPropagation(); void buildFromTile(p) }} aria-label={`Build an outfit around ${p.product_name}`} title="Build an outfit"
            className="grid h-9 w-9 place-items-center rounded-full bg-white/95 text-[#0B0C0E] shadow-[0_2px_8px_rgba(20,22,26,0.16)] hover:bg-[#0B0C0E] hover:text-white transition-colors">
            <HangerIcon />
          </button>
          {!testMemberId && avatarWears(p) && (
            <Link href={`/me/avatar?item=${encodeURIComponent(p.item_id)}`} onClick={(e) => e.stopPropagation()} aria-label={`See ${p.product_name} on my avatar`} title="See it on my avatar"
              className="grid h-9 w-9 place-items-center rounded-full bg-white/95 text-[#0B0C0E] shadow-[0_2px_8px_rgba(20,22,26,0.16)] hover:bg-[#0B0C0E] hover:text-white transition-colors">
              <PersonIcon className="w-5 h-5" />
            </Link>
          )}
        </div>
        {on && (
          <div className="px-2 pb-2 pt-1">
            {under.length > 0 ? (
              <div data-lenis-prevent className="flex gap-1.5 overflow-x-auto" aria-label={`Looks with ${p.product_name}`}>
                {under.map((l, i) => (
                  <button key={i} type="button" onClick={() => setOpenLook({ look: l, heroId: p.item_id })} aria-label={`Open look ${i + 1}`}
                    className="relative shrink-0 w-[48px] aspect-[3/4] rounded-[8px] overflow-hidden bg-[#F1F2F4] ring-1 ring-black/5 hover:ring-[#0B0C0E]">
                    {l.image_url ? (
                      <FallbackImage src={l.image_url} thumbWidth={200} alt="" className="absolute inset-0 w-full h-full object-cover" />
                    ) : (
                      <div className="absolute inset-0 grid grid-cols-2 gap-px bg-[#EDEEF0]">
                        {l.items.slice(0, 4).map((it, j) => (
                          <div key={j} className="relative bg-white overflow-hidden">
                            {it.image_url && <FallbackImage src={it.image_url} thumbWidth={120} alt="" className="absolute inset-0 w-full h-full object-contain" />}
                          </div>
                        ))}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[15px] text-[#6B6F76] leading-snug px-1">{loadingWorn ? 'Looking…' : 'No looks yet'}</p>
            )}
          </div>
        )}
      </div>
    )
  }

  // The wardrobe as shelves by kind, each with its count (Chloe, 2026-11-29).
  const shelves = [
    ...TYPES.filter((t) => t.id !== 'all').map((t) => ({ id: t.id, label: t.label, pieces: view.pieces.filter((p) => t.slots.includes(p.slot ?? '')) })),
    { id: 'other', label: 'Everything else', pieces: view.pieces.filter((p) => !TYPES.some((t) => t.slots.includes(p.slot ?? ''))) },
  ].filter((sh) => sh.pieces.length > 0)
  const openShelf = typeFilter === 'all' ? null : shelves.find((sh) => sh.id === typeFilter) ?? null

  const pane = picked ? (
                <aside ref={paneRef} data-tour="styling-pane" className="app-card p-5 sm:p-7 space-y-4 mt-3">
                  {picked && (
                    <>
                      <div className="flex gap-4 items-start">
                        <div className="relative w-[120px] xl:w-[150px] 2xl:w-[200px] aspect-[3/4] bg-white rounded-[14px] overflow-hidden shrink-0 shadow-[0_1px_8px_rgba(43,43,43,0.06)]">
                          {picked.image_url && (
                            <FallbackImage src={picked.image_url} thumbWidth={400} alt={picked.product_name} className="absolute inset-0 w-full h-full object-contain" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[21px] xl:text-[24px] 2xl:text-[28px] text-[#2B2B2B] leading-tight">{picked.product_name}</p>
                          <p className="text-[19px] xl:text-[22px] 2xl:text-[26px] text-[#6E6B65] mt-1">
                            {[picked.item_type?.replace(/_/g, ' '), picked.colour_family].filter(Boolean).join(' · ')}
                          </p>
                          <p className="text-[18px] xl:text-[21px] tracking-[0.12em] text-[#6E6B65] mt-3">ASK MYRA TO BUILD AN OUTFIT</p>
                          <button
                            onClick={() => styleNow(picked)}
                            disabled={styling}
                            className="mt-3 text-[19px] xl:text-[22px] 2xl:text-[26px] px-5 py-2.5 rounded-full bg-[#2B2B2B] text-white disabled:opacity-40"
                          >
                            {styling ? 'Building…' : looks.length ? 'Build more' : 'Build outfit'}
                          </button>
                          {looks.length > 0 && (
                            <button
                              onClick={() => reshuffle(picked)}
                              disabled={styling}
                              className="mt-3 ml-3 text-[19px] xl:text-[22px] 2xl:text-[26px] px-5 py-2.5 rounded-full bg-white text-[#2B2B2B] shadow-[0_8px_18px_-12px_rgba(43,43,43,0.5)] disabled:opacity-40"
                            >
                              Reshuffle
                            </button>
                          )}
                        </div>
                      </div>
  
                      {/* Ask for something in particular: "a white shirt to go with this". */}
                      <form
                        onSubmit={(e) => { e.preventDefault(); void styleNow(picked, { shuffle, query: ask }) }}
                        className="flex flex-wrap gap-3 items-center"
                      >
                        <input
                          value={ask}
                          onChange={(e) => setAsk(e.target.value)}
                          placeholder="Find a black top to go with these bottoms…"
                          className="myra-guide-text flex-1 min-w-[240px] rounded-full bg-white px-6 py-3 text-[19px] xl:text-[22px] 2xl:text-[26px] outline-none border-2 border-transparent focus:border-[#C9C9C9]"
                        />
                        <MicButton size="sm" onText={(t, final) => { setAsk(t); if (final && t.trim() && !styling) void styleNow(picked, { shuffle, query: t }) }} />
                        <button type="submit" disabled={styling || !ask.trim()} className="text-[19px] xl:text-[22px] 2xl:text-[26px] px-5 py-2.5 rounded-full bg-[#2B2B2B] text-white disabled:opacity-40">
                          Find it
                        </button>
                        {ask && (
                          <button type="button" onClick={() => { setAsk(''); void styleNow(picked, { shuffle }) }} className="text-[19px] xl:text-[22px] text-[#6E6B65] underline underline-offset-4">
                            Clear
                          </button>
                        )}
                      </form>
  
                      {loadingWorn && <p className="text-[20px] xl:text-[23px] 2xl:text-[27px] text-[#6E6B65]">Looking for what you wear it with…</p>}
  
                      {worn.length > 0 && (
                        <p className="text-[19px] xl:text-[22px] 2xl:text-[26px] tracking-[0.12em] text-[#6E6B65]">
                          ALREADY STYLED — {worn.length} LOOK{worn.length === 1 ? '' : 'S'}
                        </p>
                      )}
                      {!loadingWorn && !worn.length && !looks.length && !styling && (
                        <p className="text-[20px] xl:text-[23px] 2xl:text-[27px] text-[#4A4E57]">MYRA hasn&rsquo;t styled this one yet. Build an outfit around it.</p>
                      )}
  
                      {styling && (
                        <div className="rounded-[16px] bg-white/70 px-6 py-10 text-center">
                          <img src="/myra-mirror-transparent.png" alt="" className="myra-mirror-wiggle h-24 w-auto mx-auto" />
                          <p className="text-[20px] xl:text-[23px] 2xl:text-[27px] text-[#4A4E57] mt-4">Building outfits around it…</p>
                        </div>
                      )}
  
                      {note && !styling && <p className="text-[20px] xl:text-[23px] 2xl:text-[27px] text-[#4A4E57]">{note}</p>}
  
                      {looks.length > 0 && (
                        <p className="text-[19px] xl:text-[22px] 2xl:text-[26px] tracking-[0.12em] text-[#6E6B65]">NEW — BUILT JUST NOW</p>
                      )}
  
                      <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4">
                      {/* Built just now: every piece can be swapped, with undo. */}
                      {looks.map((l, i) => (
                        <div key={`new-${i}`} className="space-y-2">
                          <BuiltOutfit
                            items={l.items}
                            heroId={picked.item_id}
                            why={l.why}
                            testMemberId={testMemberId}
                            onChange={(next) => setLooks((cur) => cur.map((x, j) => (j === i ? { ...x, items: next } : x)))}
                          />
                          {testMemberId && (
                            <div className="flex items-center gap-3 flex-wrap">
                              <button
                                onClick={() => acceptLook(i, l.items, l.why)}
                                disabled={keptIdx[i] === 'saving' || keptIdx[i] === 'done'}
                                className="text-[19px] xl:text-[22px] px-5 py-2.5 rounded-full bg-[#2B2B2B] text-white disabled:opacity-40"
                              >
                                {keptIdx[i] === 'saving' ? 'Sending…' : keptIdx[i] === 'done' ? 'In her looks' : 'Accept — add to her looks'}
                              </button>
                              {keptIdx[i] && keptIdx[i] !== 'saving' && keptIdx[i] !== 'done' && (
                                <span className="text-[19px] text-[#9B3A3A]">{keptIdx[i]}</span>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                      {worn.map((l, i) => (
                        <div key={l.look_id ?? i} className="bg-white rounded-[16px] overflow-hidden shadow-[0_1px_8px_rgba(43,43,43,0.06)]">
                          <div className="relative aspect-[3/4] bg-[#F3F2F0] overflow-hidden">
                            {l.image_url ? (
                              <FallbackImage src={l.image_url} thumbWidth={800} alt="" className="absolute inset-0 w-full h-full object-cover" />
                            ) : (
                              // No shoot for a look composed just now: show its pieces.
                              <div className="absolute inset-0 grid grid-cols-2 gap-px bg-[#EDEBE7]">
                                {l.items.slice(0, 4).map((it, j) => (
                                  <div key={j} className="relative bg-white overflow-hidden">
                                    {it.image_url && (
                                      <FallbackImage src={it.image_url} thumbWidth={400} alt={it.product_name} className="absolute inset-0 w-full h-full object-contain" />
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          {l.why && <p className="text-[19px] xl:text-[22px] 2xl:text-[26px] text-[#4A4E57] px-4 py-3 leading-snug">{l.why}</p>}
                        </div>
                      ))}
                      </div>
                    </>
                  )}
                </aside>
    ) : null

  const n = view.pieces.length
  const chips: { id: DressingTab; label: string }[] = [
    { id: 'wardrobe', label: `Wardrobe · ${n}` },
    { id: 'styled', label: 'Styled' },
    { id: 'saved', label: savedCount != null ? `Saved · ${savedCount}` : 'Saved' },
    { id: 'email', label: 'Email finds' },
    { id: 'searches', label: 'Searches' },
  ]

  return (
    <div className="relative w-full">
      <div className="w-full pb-16 space-y-6">
        <header className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h1 className="app-h1 !text-[clamp(28px,4.4vw,64px)] whitespace-nowrap">Dressing room</h1>
            {/* Her avatar: the body every piece is tried on. */}
            {!testMemberId && (
              <Link href="/me/avatar" data-tour="my-avatar" className="app-pill-dark shrink-0 !pl-1.5 !pr-4 !py-1.5 !text-[15px] sm:!text-[17px] sm:!pr-5 sm:!py-2">
                <span className="grid h-7 w-7 sm:h-8 sm:w-8 place-items-center rounded-full bg-white/15"><PersonIcon className="w-4 h-4 sm:w-5 sm:h-5" /></span>
                My avatar
              </Link>
            )}
          </div>
          {/* The ways to fill the room: the apps' marks in circles, one line saying where it stands. */}
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={emailSync} data-tour="email-sync" className="app-circle !w-11 !h-11" aria-label={inboxes ? 'Sync email' : 'Connect email'} title={inboxes ? 'Read your inbox again for new orders' : 'Connect your email and MYRA finds what you have bought'}>
              <MailIcon />
            </button>
            {!testMemberId && (
              <>
                <Link href="/me/inspiration#archival-looks" className="app-circle !w-11 !h-11" aria-label="Instagram" title="Add your own outfits from Instagram"><InstagramIcon /></Link>
                <Link href="/me/inspiration#archival-looks" className="app-circle !w-11 !h-11" aria-label="Photos" title="Add your own outfits from your photos"><ImageIcon /></Link>
              </>
            )}
            <p className="app-sub ml-1 min-w-0">{inboxes ? `Email synced · ${n} piece${n === 1 ? '' : 's'}` : (n ? `Sync your apps · ${n} piece${n === 1 ? '' : 's'}` : 'Sync your apps to pull in your pieces')}</p>
          </div>
        </header>

        {view.error && <p className="app-body text-[#B83A3A] text-center">{view.error}</p>}

        {/* The shelves, one open at a time; counts on the chips. */}
        <div role="tablist" aria-label="Your dressing room" data-lenis-prevent className="app-row -mx-6 px-6 scroll-px-6 sm:mx-0 sm:px-0 sm:scroll-px-0 !gap-2">
          {chips.map((t) => {
            const on = tab === t.id
            return (
              <button key={t.id} type="button" role="tab" aria-selected={on} data-tour={`tab-${t.id}`} onClick={() => setTab(t.id)} className={`shrink-0 ${on ? 'app-chip-on' : 'app-chip'}`}>
                {t.label}
              </button>
            )
          })}
        </div>

        {/* The pieces MYRA found in her photos, waiting for her yes. */}
        {!testMemberId && tab === 'wardrobe' && <FoundPieces />}

        {/* Her wardrobe: a shelf per kind, each a row to scroll; SEE ALL opens the kind as a grid. */}
        {tab === 'wardrobe' && n > 0 && !openShelf && (
          <div data-tour="wardrobe" className="space-y-8">
            {shelves.map((sh) => (
              <section key={sh.id}>
                <div className="flex items-baseline justify-between mb-3">
                  <h2 className="app-h2">{sh.label} <span className="text-[#8A8E95] font-semibold text-[0.8em]">{sh.pieces.length}</span></h2>
                  {sh.pieces.length > 3 && <button type="button" onClick={() => setTypeFilter(sh.id)} className="app-link">See all</button>}
                </div>
                <div data-lenis-prevent className="app-row -mx-6 px-6 scroll-px-6 sm:mx-0 sm:px-0 sm:scroll-px-0 pb-2 items-start">
                  {sh.pieces.map((p) => tile(p, 'shrink-0 w-[132px] sm:w-[190px]'))}
                </div>
                {picked && sh.pieces.some((p) => p.item_id === picked.item_id) && pane}
              </section>
            ))}
          </div>
        )}
        {tab === 'wardrobe' && openShelf && (
          <section>
            <div className="flex items-center gap-3 mb-4">
              <button type="button" onClick={() => setTypeFilter('all')} className="app-circle !w-11 !h-11" aria-label="Back to all shelves">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M14.5 5.5 8 12l6.5 6.5" /></svg>
              </button>
              <h2 className="app-h2">{openShelf.label} <span className="text-[#8A8E95] font-semibold text-[0.8em]">{openShelf.pieces.length}</span></h2>
            </div>
            {pane && <div className="mb-5">{pane}</div>}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6 gap-3 items-start">
              {openShelf.pieces.map((p) => tile(p, ''))}
            </div>
          </section>
        )}

        {openLook && <StudioLookSheet look={openLook.look} heroId={openLook.heroId} testMemberId={testMemberId} onClose={() => setOpenLook(null)} />}

        {tab === 'wardrobe' && !view.pieces.length && (
          <section className={`${CARD} px-6 sm:px-8 py-10 text-center`}>
            <p className="app-body text-[#4A4E57]">Nothing in your wardrobe yet.</p>
          </section>
        )}

        {/* What she kept with the mirror while she was out shopping. The
            section keeps loading and watching behind the other tabs, so its
            count is right and a styling she left carries on. */}
        <div className={tab === 'saved' ? 'space-y-6' : 'hidden'}>
          {/* No Mirror needed: a screenshot of a piece lands on this shelf too. */}
          <div className="flex justify-center">
            <SaveScreenshot testMemberId={testMemberId} />
          </div>
          <SavedPieces testMemberId={testMemberId} onCount={setSavedCount} />
          {savedCount === 0 && (
            <section className={`${CARD} px-6 sm:px-8 py-10 text-center`}>
              <p className="app-body text-[#4A4E57]">Nothing saved yet. Tap the heart in the MYRA Mirror while you shop, or save a screenshot of a piece above, and it lands here — styled three ways.</p>
            </section>
          )}
        </div>

        {/* Outfits MYRA built from what she owns; on her avatar when tapped. */}
        <div className={tab === 'styled' ? '' : 'hidden'}>
          <StyledOutfits testMemberId={testMemberId} open={tab === 'styled'} />
        </div>

        {/* Fill the dressing room from her order emails. */}
        <div className={tab === 'email' ? '' : 'hidden'}>
          <EmailFinds testMemberId={testMemberId} />
        </div>

        {/* The searches she kept in Browse, and what MYRA found for each since. */}
        {tab === 'searches' && <SavedSearches testMemberId={testMemberId} />}

        {!testMemberId && tab === 'wardrobe' && (
          <p className="text-center">
            <Link href="/me/wardrobe" className={view.pieces.length ? 'app-pill' : 'app-pill-dark'}>
              {view.pieces.length ? 'Add more pieces' : 'Add your pieces'}
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}

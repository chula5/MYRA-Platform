'use client'

// INSTAGRAM STUDIO — 3 WAYS: the wall. A full screen of pieces; tap the ones you like, press once,
// and MYRA builds and checks the outfits (Chloe, 2026-12-26: "I need to be able to choose items I
// like from the inventory really quickly").

import { useCallback, useEffect, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import { WALL_KINDS, WALL_MOST, type WaysFound } from '@/lib/instagram-studio/ways-themes'

const API = '/api/admin/instagram/ways'
const CHIP = (on: boolean) => `rounded-full border px-4 py-2 text-[12px] tracking-[0.1em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#F2F2F0]'}`

interface Page { pieces: WaysFound[]; more: boolean; note: string | null }
/** What has been read already, so going back to a kind is instant. */
const read = new Map<string, Page>()

export default function WaysWall({ busy, onClose, onStyle }: { busy: string | null; onClose: () => void; onStyle: (pieces: WaysFound[]) => void }) {
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState<Page | null>(null)
  const [pile, setPile] = useState<WaysFound[]>([])
  const [loading, setLoading] = useState(false)
  const turn = useRef(0)
  const end = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const ask = q.trim().length >= 2 ? q.trim() : ''
  const key = ask ? `q:${ask}` : `k:${kind}`

  const load = useCallback(async (from: number, before: WaysFound[]) => {
    const mine = ++turn.current
    setLoading(true)
    let next: Page = { pieces: before, more: false, note: 'The pieces did not load. Try again' }
    try {
      const r = await fetch(ask ? `${API}?wall=&q=${encodeURIComponent(ask)}` : `${API}?wall=${kind}&from=${from}`, { cache: 'no-store' })
      const j = await r.json()
      if (r.ok) {
        const seen = new Set(before.map((p) => p.item_id))
        next = { pieces: [...before, ...((j.found ?? []) as WaysFound[]).filter((p) => !seen.has(p.item_id))], more: !!j.more, note: j.note ?? null }
        read.set(key, next)
      }
    } catch { /* said above */ }
    if (mine === turn.current) { setPage(next); setLoading(false) }
  }, [ask, kind, key])

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
    const known = read.get(key)
    if (known) { turn.current++; setPage(known); setLoading(false); return }
    setPage(null)
    const t = setTimeout(() => void load(0, []), ask ? 250 : 0)
    return () => clearTimeout(t)
  }, [key, ask, load])

  // More as she reaches the end.
  useEffect(() => {
    if (!end.current || !page?.more || loading) return
    const o = new IntersectionObserver((e) => { if (e[0].isIntersecting) void load(page.pieces.length, page.pieces) }, { root: scroller.current, rootMargin: '900px' })
    o.observe(end.current)
    return () => o.disconnect()
  }, [page, loading, load])

  useEffect(() => {
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => { document.body.style.overflow = was; window.removeEventListener('keydown', esc) }
  }, [onClose])

  const on = (p: WaysFound) => pile.some((x) => x.item_id === p.item_id)
  const tap = (p: WaysFound) => setPile((x) => (x.some((y) => y.item_id === p.item_id) ? x.filter((y) => y.item_id !== p.item_id) : x.length < WALL_MOST ? [...x, p] : x))
  const style = () => { read.clear(); onStyle(pile) }

  return (
    <div className="fixed inset-0 z-50 !mt-0 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Choose the pieces">
      <div className="flex flex-wrap items-center gap-3 border-b border-[#E2E0DB] px-6 py-4">
        <h2 className="mr-2 text-[16px] tracking-[0.08em] text-[#0A0A0A]">TAP THE PIECES YOU LIKE</h2>
        <input type="search" autoFocus value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder="Or search: Marni skirt, burgundy, blazer" aria-label="Search the pieces"
          className="w-[320px] max-w-full rounded-full border border-[#0A0A0A] bg-white px-5 py-2.5 text-[14px] text-[#0A0A0A] normal-case placeholder:text-[#0A0A0A]/60 focus:outline-none focus:ring-1 focus:ring-[#0A0A0A]" />
        <div className="flex flex-1 flex-wrap gap-2">
          {WALL_KINDS.map((k) => <button key={k.id} type="button" aria-pressed={!ask && kind === k.id} className={CHIP(!ask && kind === k.id)} onClick={() => { setQ(''); setKind(k.id) }}>{k.title}</button>)}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full border border-[#0A0A0A] text-[22px] leading-none text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white">×</button>
      </div>

      <div ref={scroller} data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
        {!page ? <p className="py-24 text-center text-[14px] text-[#0A0A0A] normal-case">Getting the pieces…</p> : <>
          {page.note && <p className="mb-4 text-[14px] text-[#0A0A0A] normal-case">{page.note}</p>}
          {!page.pieces.length && !page.note && <p className="py-24 text-center text-[14px] text-[#0A0A0A] normal-case">Nothing here that has not had its post</p>}
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8 min-[2200px]:grid-cols-10">
            {page.pieces.map((p) => {
              const at = pile.findIndex((x) => x.item_id === p.item_id)
              return (
                <button key={p.item_id} type="button" aria-pressed={at >= 0} onClick={() => tap(p)} title={p.name} className="min-w-0 text-left">
                  <span className="relative block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(p.image_url, 480)} alt={[p.brand, p.name].filter(Boolean).join(' ')} loading="lazy" className={`aspect-[3/4] w-full rounded-[10px] bg-white object-contain ring-offset-2 ${at >= 0 ? 'ring-[3px] ring-[#0A0A0A]' : 'ring-1 ring-[#E2E0DB] hover:ring-[#0A0A0A]'}`} />
                    {at >= 0 && <span className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[#0A0A0A] text-[13px] text-white">{at + 1}</span>}
                  </span>
                  <span className="mt-2 block truncate text-[13px] text-[#0A0A0A] normal-case">{p.brand}</span>
                  <span className="block truncate text-[13px] text-[#0A0A0A] normal-case">{p.name}</span>
                  <span className="block text-[13px] text-[#0A0A0A] normal-case">{p.price}{p.styled ? ' · styled before' : ''}</span>
                </button>
              )
            })}
          </div>
          <div ref={end} className="h-10" />
          {loading && page.pieces.length > 0 && <p className="pb-8 text-center text-[13px] text-[#0A0A0A] normal-case">More…</p>}
        </>}
      </div>

      {pile.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 border-t border-[#0A0A0A] bg-white px-6 py-3">
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
            {pile.map((p) => (
              <span key={p.item_id} className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(p.image_url, 160)} alt={p.name} className="h-[72px] w-[56px] rounded-[8px] bg-white object-contain ring-1 ring-[#E2E0DB]" />
                <button type="button" aria-label={`Take out ${p.name}`} onClick={() => tap(p)} className="absolute right-0.5 top-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[14px] leading-none text-white">×</button>
              </span>
            ))}
          </div>
          {pile.length >= WALL_MOST && <span className="text-[13px] text-[#0A0A0A] normal-case">That is the most at once</span>}
          <button type="button" disabled={!!busy || !pile.every(on)} onClick={style} className="rounded-full bg-[#0A0A0A] px-7 py-3.5 text-[13px] tracking-[0.12em] text-white hover:opacity-85 disabled:opacity-40">{busy ?? `STYLE ${pile.length === 1 ? 'THIS PIECE' : `THESE ${pile.length} PIECES`}`}</button>
        </div>
      )}
    </div>
  )
}

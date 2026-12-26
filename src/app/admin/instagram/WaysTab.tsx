'use client'

// INSTAGRAM STUDIO — 3 WAYS: choose themes and occasions, MYRA finds the pieces and builds an
// outfit for each occasion; look through them, photograph them, make the posts, give them times.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { StudioPost } from '@/lib/instagram-studio/types'
import type { PhotoPiece } from '@/lib/review-photos'
import { LAYOUTS, layoutExample } from '@/lib/instagram-studio/layouts'
import ItemPickerModal, { type PickerOption } from '@/components/admin/ItemPickerModal'
import { OCCASIONS, WAYS_LAYOUTS, WAYS_MOST, WAYS_THEMES, chosenLook, flick, madeInstead, madeWith, type WaysFound, type WaysLayout, type WaysLook, type WaysPost, type WaysState, type WaysUndo } from '@/lib/instagram-studio/ways-themes'
import SchedulePanel from './SchedulePanel'
import WaysWall from './WaysWall'

const WAYS_API = '/api/admin/instagram/ways'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#0A0A0A]`
const LINK = 'text-[11px] tracking-[0.12em] text-[#0A0A0A] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'normal-case rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#0A0A0A] placeholder:text-[#8A8A86] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[11px] tracking-[0.16em] text-[#0A0A0A]'
const CHIP = (on: boolean) => `rounded-full border px-4 py-2 text-[11px] tracking-[0.12em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] bg-white text-[#0A0A0A] hover:border-[#0A0A0A]'}`

const pieceLine = (l: WaysLook) => l.pieces.slice(1).map((p) => [p.brand, p.name, p.price].filter(Boolean).join(' · ')).join('\n')
const needsPhoto = (l: WaysLook | null) => !!l && !l.photo && !l.shooting

const PIECE_BTN = 'rounded-full bg-white px-3 py-1.5 text-[11px] tracking-[0.1em] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white'

/** The most other outfits shown under one. */
const SPARES = 6

/** One way: the outfit, on a model once photographed, or its pieces to swap, take out and add to; and the others MYRA built. */
function Way({ occasion, looks, look, taken, busy, show, swap, remove, add, again, refuse }: {
  occasion: string; looks: WaysLook[]; look: WaysLook | null; /** The outfits the other two ways are showing. */ taken: string[]; busy: boolean
  show: (id: string) => void; swap: (p: PhotoPiece) => void; remove: (p: PhotoPiece) => void; add: () => void; again: () => void; refuse: () => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const touch = useRef<number | null>(null)
  const free = looks.filter((l) => l === look || !taken.includes(l.lookId))
  const at = look ? free.indexOf(look) : -1
  const step = (by: 1 | -1) => { const id = flick(looks, look?.lookId, by, taken); if (id) show(id) }
  // The next and the last picture are fetched before she asks, so a flick shows at once.
  const beside = Array.from(new Set([1, -1].map((by) => looks.find((l) => l.lookId === flick(looks, look?.lookId, by as 1 | -1, taken))?.photo).filter((u): u is string => !!u && u !== look?.photo)))
  const arrow = (by: 1 | -1, over: boolean) => (
    <button type="button" aria-label={`${by > 0 ? 'Next' : 'Previous'} outfit for ${occasion}`} onClick={() => step(by)}
      className={`flex h-10 w-10 items-center justify-center rounded-full bg-white text-[18px] leading-none text-[#0A0A0A] ring-1 ring-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white ${over ? `absolute top-1/2 -translate-y-1/2 ${by > 0 ? 'right-2' : 'left-2'}` : ''}`}>{by > 0 ? '→' : '←'}</button>
  )
  const pieces = !!look && (!look.photo || open === look.lookId)
  return (
    <div className="min-w-0">
      <p className="mb-2 text-[12px] tracking-[0.1em] text-[#0A0A0A]">{occasion}</p>
      <div className={`relative overflow-hidden rounded-[10px] bg-white ring-1 ring-[#E2E0DB] ${pieces ? 'min-h-[200px]' : 'aspect-[2/3]'}`} title={look && !pieces ? pieceLine(look) : undefined}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX }}
        onTouchEnd={(e) => { const by = touch.current === null ? 0 : e.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(by) > 45 && free.length > 1) step(by < 0 ? 1 : -1) }}>
        {!look ? <span className="flex h-full items-center justify-center px-4 text-center text-[12px] text-[#0A0A0A] normal-case">No outfit left for this. Regenerate for others</span>
          // eslint-disable-next-line @next/next/no-img-element
          : !pieces ? <img src={thumbUrl(look.photo!, 700)} alt={`${occasion}: ${pieceLine(look)}`} className="h-full w-full object-cover" />
          : <div className="grid grid-cols-2 gap-2 p-3">
              {look.pieces.map((p, i) => (
                <div key={`${p.item_id}-${i}`} className="group min-w-0">
                  <div className="relative aspect-square">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(p.image_url, 320)} alt={[p.brand, p.name].filter(Boolean).join(' ')} className="h-full w-full object-contain" />
                    {i > 0 && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-[8px] bg-black/45 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:bg-transparent [@media(hover:none)]:opacity-100">
                        <button type="button" className={PIECE_BTN} disabled={busy} aria-label={`Swap ${p.name}`} onClick={() => swap(p)}>SWAP</button>
                        {look.pieces.length > 2 && <button type="button" className={PIECE_BTN} disabled={busy} aria-label={`Remove ${p.name}`} onClick={() => remove(p)}>REMOVE</button>}
                      </div>
                    )}
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[#0A0A0A] normal-case" title={[p.brand, p.name, p.price].filter(Boolean).join(' · ')}>{[p.brand, p.price].filter(Boolean).join(' · ')}</p>
                </div>
              ))}
              <button type="button" disabled={busy} onClick={add} className="flex aspect-square flex-col items-center justify-center rounded-[8px] border border-dashed border-[#0A0A0A] text-[11px] tracking-[0.1em] text-[#0A0A0A] hover:bg-[#F2F2F0]"><span className="text-[18px] leading-none">+</span>ADD</button>
            </div>}
        {!pieces && free.length > 1 && <>{arrow(-1, true)}{arrow(1, true)}</>}
        {beside.map((u) => <link key={u} rel="prefetch" as="image" href={thumbUrl(u, 700)} />)}
        {look && <button type="button" disabled={busy} onClick={refuse} aria-label={`Not this outfit for ${occasion}`} title="Not this one" className="absolute right-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[20px] leading-none text-[#0A0A0A] ring-1 ring-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:opacity-40">×</button>}
        {look?.shooting && <span className="absolute inset-x-0 bottom-0 bg-white/90 py-1.5 text-center text-[11px] tracking-[0.12em] text-[#0A0A0A]">PHOTOGRAPH ON ITS WAY</span>}
      </div>
      {look?.shootError && !look.photo && !look.shooting && <p className="mt-1.5 text-[12px] text-[#B83A3A] normal-case">The photograph did not come out. Photograph it again, or try another outfit.</p>}
      {free.length > 1 && (
        <div className="mt-3">
          <p className="mb-1.5 text-[11px] tracking-[0.1em] text-[#0A0A0A]">SWAP THE WHOLE OUTFIT</p>
          <div className="grid grid-cols-3 gap-2">
            {free.filter((l) => l !== look).slice(0, SPARES).map((l) => (
              <button key={l.lookId} type="button" title={pieceLine(l)} aria-label={`Use this outfit for ${occasion}: ${pieceLine(l)}`} onClick={() => { setOpen(null); show(l.lookId) }} className="aspect-[3/4] overflow-hidden rounded-[8px] bg-white ring-1 ring-[#E2E0DB] hover:ring-2 hover:ring-[#0A0A0A]">
                {l.photo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={thumbUrl(l.photo, 240)} alt="" className="h-full w-full object-cover" />
                  : <span className="grid h-full grid-cols-2 gap-0.5 p-1">{l.pieces.slice(1, 5).map((p, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={`${p.item_id}-${i}`} src={thumbUrl(p.image_url, 160)} alt="" className="h-full min-h-0 w-full object-contain" />
                    ))}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {free.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-3">
          {pieces && arrow(-1, false)}
          <span className="text-[12px] text-[#0A0A0A]" aria-live="polite">OUTFIT {at + 1} OF {free.length}{look?.checked ? ' · CHECKED' : ''}</span>
          {pieces && arrow(1, false)}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <button type="button" className={`${LINK} py-1 underline underline-offset-4`} disabled={busy} onClick={again}>REGENERATE</button>
        {look?.photo && <button type="button" className={`${LINK} py-1 underline underline-offset-4`} onClick={() => setOpen(pieces ? null : look.lookId)}>{pieces ? 'SEE THE PHOTO' : 'CHANGE PIECES'}</button>}
      </div>
    </div>
  )
}

const KEEP_KEY = 'myra-3-ways'
/** What she was last looking at, on this computer: a reload must not lose the outfit she had settled on. */
const kept = (): { shown?: Record<string, string>; layout?: WaysLayout } => { try { return JSON.parse(localStorage.getItem(KEEP_KEY) ?? '{}') ?? {} } catch { return {} } }

export default function WaysTab({ posts, onPosted, openPosts }: { posts: StudioPost[]; onPosted: () => void; openPosts: () => void }) {
  const [state, setState] = useState<WaysState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [themes, setThemes] = useState<string[]>(['midi-skirt'])
  const [own, setOwn] = useState('')
  /** What the search found, and the pieces she pressed. */
  const [found, setFound] = useState<{ q: string; pieces: WaysFound[]; note: string | null } | null>(null)
  const [pressed, setPressed] = useState<string[]>([])
  const asked = useRef(0)
  useEffect(() => {
    const q = own.trim()
    const mine = ++asked.current
    setPressed([])
    if (q.length < 2) { setFound(null); return }
    const t = setTimeout(async () => {
      let next: { q: string; pieces: WaysFound[]; note: string | null } = { q, pieces: [], note: 'The search did not go through. Try again' }
      try {
        const r = await fetch(`${WAYS_API}?q=${encodeURIComponent(q)}`, { cache: 'no-store' })
        const j = await r.json()
        if (r.ok) next = { q, pieces: j.found ?? [], note: j.note ?? null }
      } catch { /* said above */ }
      if (mine === asked.current) setFound(next)
    }, 250)
    return () => clearTimeout(t)
  }, [own])
  const searching = own.trim().length >= 2 && found?.q !== own.trim()
  const [occasions, setOccasions] = useState<string[]>([...WAYS_THEMES[0].occasions])
  /** Null: a different occasion each. Otherwise what all three are dressed for, '' for anything. */
  const [mood, setMood] = useState<string | null>(null)
  const [count, setCount] = useState(3)
  /** The outfit she is looking at for each way. */
  const [shown, setShown] = useState<Record<string, string>>({})
  const [layout, setLayout] = useState<WaysLayout>('ways-sheet')
  const [ready, setReady] = useState(false)
  useEffect(() => { const k = kept(); if (k.shown) setShown(k.shown); if (k.layout && WAYS_LAYOUTS.includes(k.layout)) setLayout(k.layout); setReady(true) }, [])
  useEffect(() => { if (ready) try { localStorage.setItem(KEEP_KEY, JSON.stringify({ shown, layout })) } catch { /* private window */ } }, [ready, shown, layout])
  /** The piece being swapped (or null for one more), in which outfit. */
  const [picking, setPicking] = useState<{ post: WaysPost; way: string; look: WaysLook; out: PhotoPiece | null } | null>(null)
  /** What each post can take back, latest last. */
  const [undos, setUndos] = useState<Record<string, { undo: WaysUndo; shown: Record<string, string> }[]>>({})

  const take = useCallback((j: any) => { if (Array.isArray(j?.runs)) setState({ runs: j.runs, shootsHere: !!j.shootsHere, spent: j.spent }) }, [])
  const reread = useCallback(async () => { try { const r = await fetch(WAYS_API, { cache: 'no-store' }); if (r.ok) take(await r.json()) } catch { /* the next look tries again */ } }, [take])
  useEffect(() => { void reread() }, [reread])

  const send = async (body: Record<string, unknown>): Promise<any> => {
    try {
      const r = await fetch(WAYS_API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      take(j)
      if (!r.ok || j?.error) { setError(j?.error || 'That did not go through. Try again'); return null }
      return j ?? {}
    } catch { setError('That did not go through. Try again'); return null }
  }
  /** Which outfits of a post are on the page now, to come back to with an undo. */
  const showing = (p: WaysPost) => Object.fromEntries(p.ways.map((w, i) => [`${p.key}:${w.occasion}`, looksOf(p)[i]?.lookId ?? '']))
  const change = async (p: WaysPost, way: string, look: WaysLook, body: { out?: string; in?: PickerOption }) => {
    setError(null); setBusy('CHANGING THE OUTFIT…')
    const was = showing(p)
    const j = await send({ action: 'change', lookId: look.lookId, ...body })
    if (j?.lookId) { setShown((s) => ({ ...s, [`${p.key}:${way}`]: j.lookId })); setUndos((u) => ({ ...u, [p.key]: [...(u[p.key] ?? []), { undo: j.undo, shown: was }] })) }
    setBusy(null)
  }
  const regenerate = async (p: WaysPost, way: string | null) => {
    setError(null); setBusy('FINDING AND CHECKING OTHERS… ABOUT A MINUTE')
    const was = showing(p)
    const j = await send({ action: 'regenerate', projectId: p.projectId, index: p.index, way: way ?? '' })
    if (j?.show) { setShown((s) => ({ ...s, ...Object.fromEntries(Object.entries(j.show as Record<string, string>).map(([w, id]) => [`${p.key}:${w}`, id])) })); setUndos((u) => ({ ...u, [p.key]: [...(u[p.key] ?? []), { undo: j.undo, shown: was }] })) }
    setBusy(null)
  }
  const refuse = async (p: WaysPost, way: string, look: WaysLook) => {
    setError(null); setBusy('TAKING IT OUT…')
    const was = showing(p)
    const j = await send({ action: 'refuse', lookId: look.lookId })
    if (j) { setShown((s) => { const n = { ...s }; delete n[`${p.key}:${way}`]; return n }); if (j.undo) setUndos((u) => ({ ...u, [p.key]: [...(u[p.key] ?? []), { undo: j.undo, shown: was }] })) }
    setBusy(null)
  }
  const [wall, setWall] = useState(false)
  const closeWall = useCallback(() => setWall(false), [])
  /** The pieces she tapped: one press, and MYRA settles the occasions. */
  const styleWall = async (pieces: WaysFound[]) => {
    setError(null); setBusy('STARTING…')
    const names = Array.from(new Set(pieces.map((p) => p.brand).filter(Boolean))).slice(0, 3).join(', ')
    await send({ action: 'start', title: `${pieces.length} pieces: ${names}`, ask: 'pieces she chose', occasions: [], itemIds: pieces.map((p) => p.item_id) })
    setBusy(null); setWall(false)
    setTimeout(() => document.getElementById('ways-outfits')?.scrollIntoView({ behavior: 'smooth' }), 50)
  }
  const undo = async (p: WaysPost) => {
    const last = (undos[p.key] ?? []).slice(-1)[0]
    if (!last) return
    setError(null); setBusy('PUTTING IT BACK…')
    if (await send({ action: 'undo', undo: last.undo })) { setShown((s) => ({ ...s, ...last.shown })); setUndos((u) => ({ ...u, [p.key]: (u[p.key] ?? []).slice(0, -1) })) }
    setBusy(null)
  }

  const looksOf = (p: WaysPost) => p.ways.map((w) => chosenLook(w.looks, shown[`${p.key}:${w.occasion}`]))
  const cards = (state?.runs ?? []).flatMap((r) => r.posts).filter((p) => p.ways.length === 3)
  const inPost = (p: WaysPost, as?: string) => madeWith(p, looksOf(p).map((l) => l?.photo), as)
  /** The post these outfits would change, when the piece already has one. */
  const instead = (p: WaysPost) => madeInstead(p, looksOf(p).map((l) => l?.photo), layout)
  const canMake = (p: WaysPost) => !inPost(p, layout) && looksOf(p).every((l) => !!l?.photo)
  const toShoot = cards.filter((p) => !p.made.length).flatMap((p) => (looksOf(p).every(Boolean) ? looksOf(p).filter(needsPhoto) : [])) as WaysLook[]
  // Making them all makes each once; the same outfits in a second template is asked for on its card.
  const toMake = cards.filter((p) => canMake(p) && !inPost(p) && !instead(p))
  const moving = (state?.runs ?? []).some((r) => r.status === 'queued' || r.status === 'running') || cards.some((p) => p.ways.some((w) => w.looks.some((l) => l.shooting)))
  useEffect(() => {
    if (!moving) return
    const t = setInterval(() => void reread(), 8000)
    return () => clearInterval(t)
  }, [moving, reread])

  /** Every outfit of a piece with no photograph yet, each once. */
  const spare = (p: WaysPost) => p.ways.flatMap((w) => w.looks).filter((l, i, all) => needsPhoto(l) && all.findIndex((x) => x.lookId === l.lookId) === i)

  const picked = WAYS_THEMES.filter((t) => themes.includes(t.id))
  // The pieces she pressed; with none pressed, the first ones not styled yet.
  const chosen = !own.trim() || searching ? [] : pressed.length ? pressed : found?.note ? [] : (found?.pieces ?? []).filter((p) => !p.styled).slice(0, count).map((p) => p.item_id)
  const total = own.trim() ? chosen.length : picked.length * count
  const single = !!own.trim() || picked.length === 1
  const pickTheme = (id: string) => {
    setOwn('')
    const next = themes.includes(id) ? themes.filter((x) => x !== id) : [...themes, id]
    setThemes(next)
    const only = next.length === 1 ? WAYS_THEMES.find((t) => t.id === next[0]) : null
    if (only) { setOccasions([...only.occasions]); setMood(only.mood ?? null) }
  }
  const start = async () => {
    setError(null)
    const list = own.trim() ? [{ title: own.trim(), ask: own.trim(), occasions, mood, itemIds: chosen }] : picked.map((t) => ({ title: t.title, ask: t.ask, occasions: single ? occasions : [...t.occasions], mood: single ? mood : t.mood ?? null }))
    for (const t of list) { setBusy(`FINDING ${t.title.toUpperCase()}…`); if (!(await send({ action: 'start', ...t, count }))) { setBusy(null); return } }
    setBusy(null); setOwn('')
    document.getElementById('ways-outfits')?.scrollIntoView({ behavior: 'smooth' })
  }
  const photograph = async (looks: WaysLook[]) => { setError(null); setBusy('SENDING TO BE PHOTOGRAPHED…'); await send({ action: 'photograph', lookIds: looks.map((l) => l.lookId) }); setBusy(null) }
  const make = async (list: WaysPost[]) => {
    setError(null)
    for (let i = 0; i < list.length; i++) {
      setBusy(list.length > 1 ? `MAKING POST ${i + 1} OF ${list.length}…` : 'MAKING THE POST…')
      if (!(await send({ action: 'post', projectId: list[i].projectId, index: list[i].index, layout, lookIds: looksOf(list[i]).map((l) => l!.lookId), instead: instead(list[i]) ?? '' }))) break
      onPosted()
    }
    setBusy(null)
  }
  const waysPosts = useMemo(() => posts.filter((p) => p.images.some((s) => s.layout?.layout?.startsWith('ways-'))), [posts])

  return (
    <div className="space-y-10">
      {/* What is finished comes first: she opens this tab to schedule. */}
      {waysPosts.length > 0 && <SchedulePanel posts={waysPosts} all={posts} refresh={onPosted} title="READY TO SCHEDULE" large />}

      <section>
        <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">1 · THE PIECE</h2>
        <p className="mt-1 text-[13px] text-[#0A0A0A] normal-case">Tap the pieces you like, type one, or choose a theme. MYRA styles each piece three ways.</p>
        <button type="button" className="mt-4 rounded-full bg-[#0A0A0A] px-8 py-4 text-[14px] tracking-[0.12em] text-white hover:opacity-85 disabled:opacity-40" disabled={!!busy} onClick={() => setWall(true)}>CHOOSE FROM ALL THE PIECES</button>
        <form className="mt-4 max-w-[720px]" onSubmit={(e) => { e.preventDefault(); if (!busy && total) void start() }}>
          <input type="search" className="w-full rounded-full border border-[#0A0A0A] bg-white px-6 py-3.5 text-[15px] text-[#0A0A0A] normal-case placeholder:text-[#0A0A0A]/60 focus:outline-none focus:ring-1 focus:ring-[#0A0A0A]" value={own} maxLength={60} placeholder="Toteme coat, burgundy skirt, silk blouse" aria-label="Search for a piece" onChange={(e) => setOwn(e.target.value)} />
        </form>
        {own.trim().length >= 2 && (
          <div className="mt-4" aria-live="polite">
            {searching ? <p className="py-6 text-[13px] text-[#0A0A0A] normal-case">Looking…</p>
              : !found?.pieces.length ? <p className="py-6 text-[13px] text-[#0A0A0A] normal-case">{found?.note ?? `Nothing in MYRA matches “${own.trim()}”`}</p>
              : <>
                <p className="text-[13px] text-[#0A0A0A] normal-case">{found.note ? `${found.note}. ` : ''}Press the pieces you want, up to {WAYS_MOST}.{found.note ? '' : ` Press none and MYRA takes the first ${count === 1 ? 'one' : count} not styled yet.`}</p>
                <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-12">
                  {found.pieces.map((p) => {
                    const on = pressed.includes(p.item_id)
                    return (
                      <button key={p.item_id} type="button" aria-pressed={on} title={[p.brand, p.name, p.price].filter(Boolean).join(' · ')} onClick={() => setPressed((x) => (on ? x.filter((id) => id !== p.item_id) : x.length < WAYS_MOST ? [...x, p.item_id] : x))} className="min-w-0 text-left">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(p.image_url, 320)} alt="" loading="lazy" className={`aspect-[3/4] w-full rounded-[8px] bg-white object-contain ring-offset-2 ${on ? 'ring-2 ring-[#0A0A0A]' : 'ring-1 ring-[#E2E0DB] hover:ring-[#0A0A0A]'}`} />
                        <span className="mt-1.5 block truncate text-[12px] text-[#0A0A0A] normal-case">{p.brand}</span>
                        <span className="block truncate text-[12px] text-[#0A0A0A] normal-case">{p.name}</span>
                        <span className="block text-[12px] text-[#0A0A0A] normal-case">{p.price}{p.styled ? ' · styled before' : ''}</span>
                      </button>
                    )
                  })}
                </div>
              </>}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {WAYS_THEMES.map((t) => <button key={t.id} type="button" aria-pressed={!own.trim() && themes.includes(t.id)} className={CHIP(!own.trim() && themes.includes(t.id))} onClick={() => pickTheme(t.id)}>{t.title.replace(/^THE /, '')}</button>)}
        </div>
        <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-4">
          <div>
            <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">2 · THE OCCASIONS</h2>
            {single && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" aria-pressed={mood === null} className={CHIP(mood === null)} onClick={() => setMood(null)}>A DIFFERENT ONE EACH</button>
                <button type="button" aria-pressed={mood !== null} className={CHIP(mood !== null)} onClick={() => setMood((m) => m ?? '')}>NO OCCASIONS ON THE POST</button>
              </div>
            )}
            {single && mood !== null ? (
              <label className="mt-3 block"><span className={LABEL}>DRESS ALL THREE FOR</span><br />
                <select className={`${INPUT} mt-1.5 w-[190px]`} value={mood} onChange={(e) => setMood(e.target.value)}>
                  <option value="">Anything</option>
                  {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
            ) : single ? (
              <div className="mt-3 flex flex-wrap gap-3">
                {[0, 1, 2].map((i) => (
                  <label key={i} className="block"><span className={LABEL}>WAY {i + 1}</span><br />
                    <select className={`${INPUT} mt-1.5 w-[190px]`} value={occasions[i]} onChange={(e) => setOccasions((o) => o.map((x, k) => (k === i ? e.target.value : x)))}>
                      {OCCASIONS.map((o) => <option key={o} value={o} disabled={occasions.includes(o) && occasions[i] !== o}>{o}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            ) : <p className="mt-3 max-w-[560px] text-[13px] text-[#0A0A0A] normal-case">{picked.length ? picked.map((t) => `${t.title.replace(/^THE /, '').toLowerCase()}: ${t.mood ? `three ${t.mood.toLowerCase()} looks, no occasions` : t.occasions.join(', ')}`).join(' · ') : 'Choose a theme first'}</p>}
          </div>
          {!pressed.length && <label className="block"><span className={LABEL}>POSTS {picked.length > 1 && !own.trim() ? 'PER THEME' : ''}</span><br />
            <select className={`${INPUT} mt-1.5`} value={count} onChange={(e) => setCount(Number(e.target.value))}>{Array.from({ length: WAYS_MOST }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
          </label>}
          <button type="button" className={BTN_DARK} disabled={!!busy || !total} onClick={() => void start()}>{busy ?? `MAKE THE OUTFITS FOR ${total} POST${total === 1 ? '' : 'S'}`}</button>
        </div>
        {error && <p className="mt-4 text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
      </section>

      <section>
        <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">3 · THE TEMPLATE</h2>
        <p className="mt-1 text-[13px] text-[#0A0A0A] normal-case">Your posts are made in this one. The look sheet is the one that can say the occasions.</p>
        <div className="mt-4 flex flex-wrap gap-4">
          {WAYS_LAYOUTS.map((id) => (
            <button key={id} type="button" aria-pressed={layout === id} onClick={() => setLayout(id)} className="w-[112px] text-left">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={layoutExample(id)} alt="" className={`aspect-[4/5] w-full rounded-[10px] object-cover ring-offset-2 ${layout === id ? 'ring-2 ring-[#0A0A0A]' : 'ring-1 ring-[#E2E0DB] hover:ring-[#0A0A0A]'}`} />
              <span className="mt-2 block text-[12px] text-[#0A0A0A] normal-case">{LAYOUTS.find((l) => l.id === id)?.label.replace(/^3 ways, /, '').replace(/^./, (c) => c.toUpperCase())}</span>
            </button>
          ))}
        </div>
      </section>

      <section id="ways-outfits" className="scroll-mt-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">4 · THE OUTFITS</h2>
            <p className="mt-1 max-w-[820px] text-[13px] text-[#0A0A0A] normal-case">MYRA builds outfits for each piece, looks at the photos, and only shows the ones that hold up. Leave the three you want showing: press another to swap the whole outfit, or the cross for one you do not like, and MYRA learns from it. Then photograph them. Each post needs all three photographs.{state && !state.shootsHere && ' Photographs are taken by MYRA on your Mac: they wait here until it is running.'}</p>
            {state?.spent && <p className="mt-1 text-[13px] text-[#0A0A0A] normal-case">Checking outfits today: £{(state.spent.pence / 100).toFixed(2)} of £{(state.spent.limit / 100).toFixed(2)}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {toShoot.length > 0 && <button type="button" className={toMake.length ? BTN_LINE : BTN_DARK} disabled={!!busy} onClick={() => void photograph(toShoot)}>PHOTOGRAPH ALL · {toShoot.length}</button>}
            {toMake.length > 0 && <button type="button" className={BTN_DARK} disabled={!!busy} onClick={() => void make(toMake)}>MAKE {toMake.length === 1 ? 'THE POST' : `ALL ${toMake.length} POSTS`}</button>}
          </div>
        </div>
        {!state ? <p className="py-16 text-center text-[12px] tracking-[0.1em] text-[#0A0A0A]">READING…</p>
          : !state.runs.length ? <p className="py-16 text-center text-[13px] text-[#0A0A0A] normal-case">Nothing yet. Choose a theme above and MYRA will build the outfits.</p>
          : <div className="grid grid-cols-1 items-start gap-x-6 2xl:grid-cols-2">{state.runs.map((r) => (
            <div key={r.projectId} className={`mt-6 min-w-0 ${r.posts.length > 1 ? '2xl:col-span-2' : ''}`}>
              <div className="flex flex-wrap items-baseline gap-4 border-b border-[#E2E0DB] pb-2">
                <h3 className="text-[13px] tracking-[0.1em] text-[#0A0A0A]">{r.title}</h3>
                <span className="text-[12px] text-[#0A0A0A] normal-case">{r.status === 'queued' || r.status === 'running' ? `Building outfits: ${r.tried} of ${r.planned} pieces done` : r.status === 'paused' && r.error ? `${r.tried} of ${r.planned} pieces done. ${r.error}` : r.error && !r.posts.length ? r.error : `${r.posts.length} piece${r.posts.length === 1 ? '' : 's'}`}</span>
                <a className={`${LINK} ml-auto`} href={`/admin/outfit-review/projects/${r.projectId}`}>OPEN IN OUTFIT REVIEW</a>
                {!r.posts.some((p) => p.ways.some((w) => w.looks.some((l) => l.chosen))) && r.status !== 'running' && <button type="button" className={LINK} disabled={!!busy} onClick={() => void send({ action: 'remove', projectId: r.projectId })}>REMOVE</button>}
              </div>
              {r.notes.length > 0 && <ul className="mt-3 space-y-1">{r.notes.map((n) => <li key={n} className="text-[13px] text-[#0A0A0A] normal-case">{n}.</li>)}</ul>}
              <div className={`mt-4 grid grid-cols-1 gap-6 ${r.posts.length > 1 ? '2xl:grid-cols-2' : ''}`}>
                {r.posts.map((p) => {
                  const looks = looksOf(p), whole = looks.every(Boolean), left = looks.filter(needsPhoto) as WaysLook[]
                  return (
                    <div key={p.key} className="min-w-0 rounded-[14px] border border-[#E2E0DB] bg-[#FAFAF9] p-4">
                      <div className="mb-4 flex flex-wrap items-center gap-4">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(p.piece.image_url, 200)} alt="" className="h-16 w-14 rounded-[8px] bg-white object-contain" />
                        <div className="min-w-[160px] flex-1">
                          <p className="text-[13px] tracking-[0.08em] text-[#0A0A0A]">{p.title}</p>
                          <p className="truncate text-[12px] text-[#0A0A0A] normal-case">{[p.piece.brand, p.piece.name, p.piece.price].filter(Boolean).join(' · ')}</p>
                        </div>
                        {(undos[p.key]?.length ?? 0) > 0 && <button type="button" className={LINK} disabled={!!busy} onClick={() => void undo(p)}>UNDO</button>}
                        <button type="button" className={LINK} disabled={!!busy} onClick={() => void regenerate(p, null)}>REGENERATE ALL THREE</button>
                        {spare(p).length > left.length && <button type="button" className={LINK} disabled={!!busy} onClick={() => void photograph(spare(p))}>PHOTOGRAPH ALL {spare(p).length}</button>}
                        {inPost(p, layout) ? <button type="button" className={BTN_LINE} onClick={openPosts}>POST MADE · OPEN</button>
                          : whole && left.length > 0 ? <button type="button" className={BTN_LINE} disabled={!!busy} onClick={() => void photograph(left)}>PHOTOGRAPH {left.length === 3 ? 'THESE THREE' : left.length === 1 ? 'THIS ONE' : 'THESE TWO'}</button>
                          : canMake(p) ? <button type="button" className={BTN_DARK} disabled={!!busy} onClick={() => void make([p])}>{instead(p) ? 'PUT THESE IN THE POST' : inPost(p) ? 'MAKE IT IN THIS TEMPLATE TOO' : 'MAKE THE POST'}</button> : null}
                      </div>
                      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-3">
                        {p.ways.map((w, i) => <Way key={w.occasion} occasion={w.occasion} looks={w.looks} look={looks[i]} taken={looks.filter((l, n) => l && n !== i).map((l) => l!.lookId)} busy={!!busy} show={(id) => setShown((s) => ({ ...s, [`${p.key}:${w.occasion}`]: id }))}
                          swap={(out) => setPicking({ post: p, way: w.occasion, look: looks[i]!, out })} remove={(out) => void change(p, w.occasion, looks[i]!, { out: out.item_id })}
                          add={() => setPicking({ post: p, way: w.occasion, look: looks[i]!, out: null })} again={() => void regenerate(p, w.occasion)} refuse={() => void refuse(p, w.occasion, looks[i]!)} />)}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}</div>}
      </section>

      {wall && <WaysWall busy={busy} onClose={closeWall} onStyle={(p) => void styleWall(p)} />}
      {picking && (
        <ItemPickerModal
          title={picking.out ? `SWAP ${picking.out.name.toUpperCase().slice(0, 60)}` : 'ADD A PIECE'} mode={picking.out ? 'swap' : 'add'}
          anchorItemId={picking.post.piece.item_id} slot={picking.out?.slot} presentSlots={picking.look.pieces.slice(1).map((x) => x.slot)}
          excludeItemIds={picking.look.pieces.map((x) => x.item_id)} onClose={() => setPicking(null)}
          onPick={(opt) => { const k = picking; setPicking(null); void change(k.post, k.way, k.look, { out: k.out?.item_id, in: opt }) }}
        />
      )}
      {busy && <div role="status" className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#0A0A0A] px-5 py-3 text-[11px] tracking-[0.12em] text-white">{busy}</div>}
    </div>
  )
}

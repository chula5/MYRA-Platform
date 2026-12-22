'use client'

// INSTAGRAM STUDIO — one outfit inside a ready template's slide, changed (look-change.ts).
// She presses the photograph she does not want, then: SWAP it for another of her project
// photographs (drawn again at once), take it AGAIN with the same pieces, or CHANGE THE PIECES
// and have it photographed anew. A new photograph takes about three minutes and is taken on
// her Mac; when it lands it is offered here, and one press puts it on the slide.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { ProjectPhotoGroup } from '@/lib/review-photos'
import type { ReviewItem } from '@/app/admin/outfit-review/actions'
import type { SlideLook } from '@/lib/instagram-studio/look-change'
import type { StudioPost } from '@/lib/instagram-studio/types'

const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
const LINK = 'text-[10px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[10px] tracking-[0.18em] text-[#A8A8A4]'
const CHIP = (on: boolean) => `rounded-full border px-3 py-1.5 text-[10px] tracking-[0.14em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]'}`
const TILE = (on: boolean) => `relative block flex-shrink-0 overflow-hidden rounded-[8px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`

type Act = (body: Record<string, unknown>, opts?: { slow?: boolean; path?: string }) => Promise<boolean>
type Mode = 'swap' | 'retake' | 'adjust'
const SLOT: Record<string, string> = { top: 'TOP', bottom: 'BOTTOM', dress: 'DRESS', outerwear: 'OUTERWEAR', shoes: 'SHOES', bag: 'BAG', accessory: 'ACCESSORY', layer: 'LAYER', knitwear: 'KNITWEAR' }
const slotName = (s: string) => SLOT[s] ?? s.replace(/_/g, ' ').toUpperCase()
/** After its pieces change, a look's old photograph no longer leads back to it: the panel remembers. */
const KEPT = 'myra-look-of:'
const sameIds = (a: ReviewItem[], b: ReviewItem[]) => a.map((i) => i.item_id).sort().join(',') === b.map((i) => i.item_id).sort().join(',')

export default function SlidePhotos({ post, index, groups, act, close, lookApi = '/api/admin/instagram/look', optionsApi = '/api/admin/review-options' }: {
  post: StudioPost; index: number; groups: ProjectPhotoGroup[]; act: Act; close: () => void; lookApi?: string; optionsApi?: string
}) {
  const photos = useMemo(() => post.images[index]?.layout?.photos ?? [], [post.images, index])
  const [at, setAt] = useState<number | null>(photos.length === 1 ? 0 : null)
  const url = at === null ? null : photos[at] ?? null
  const [mode, setMode] = useState<Mode>('swap')
  const [look, setLook] = useState<SlideLook | null>(null)
  const [reading, setReading] = useState(false)
  const [shootsHere, setShootsHere] = useState(true)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The pieces as she is changing them; the look's own until she touches one.
  const [items, setItems] = useState<ReviewItem[]>([])

  const take = useCallback((j: any) => {
    if (typeof j?.shootsHere === 'boolean') setShootsHere(j.shootsHere)
    if (j?.look) { setLook(j.look); return j.look as SlideLook }
    return null
  }, [])

  // The look behind the photograph she pressed.
  useEffect(() => {
    setLook(null); setItems([]); setError(null); setPicker(null)
    if (!url) return
    let live = true
    setReading(true)
    void (async () => {
      try {
        let j = await fetch(`${lookApi}?photo=${encodeURIComponent(url)}`, { cache: 'no-store' }).then((r) => r.json())
        const kept = !j?.look && typeof window !== 'undefined' ? window.localStorage.getItem(KEPT + url) : null
        if (kept) j = await fetch(`${lookApi}?look=${kept}`, { cache: 'no-store' }).then((r) => r.json())
        if (!live) return
        const got = take(j)
        if (got) setItems(got.items)
      } catch { /* the swap still works without the look */ } finally { if (live) setReading(false) }
    })()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, lookApi])

  // While its photograph is being taken, look again every ten seconds.
  useEffect(() => {
    if (!look?.shooting) return
    const t = setInterval(() => { void fetch(`${lookApi}?look=${look.lookId}`, { cache: 'no-store' }).then((r) => r.json()).then(take).catch(() => {}) }, 10_000)
    return () => clearInterval(t)
  }, [look?.shooting, look?.lookId, lookApi, take])

  const put = (lookId: string, photo: string) => { if (at === null) return; void act({ action: 'setLayoutPhoto', postId: post.post_id, index, at, lookId, url: photo }, { slow: true }); close() }

  const ask = async (body: Record<string, unknown>) => {
    if (!look) return
    setAsking(true); setError(null)
    try {
      const r = await fetch(lookApi, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, lookId: look.lookId }) })
      const j = await r.json().catch(() => ({}))
      const got = take(j)
      if (!r.ok || j?.error) setError(j?.error || `That did not go through (${r.status})`)
      else if (got && url && typeof window !== 'undefined') { window.localStorage.setItem(KEPT + url, got.lookId); setItems(got.items) }
    } catch { setError('That did not go through. Try again') } finally { setAsking(false) }
  }

  // ── swapping a piece ──
  const [picker, setPicker] = useState<{ idx: number | null; slot: string } | null>(null)
  const [q, setQ] = useState('')
  const [options, setOptions] = useState<ReviewItem[]>([])
  const [searching, setSearching] = useState(false)
  const asked = useRef(0)
  useEffect(() => {
    if (!picker || !look) return
    const id = ++asked.current
    setSearching(true)
    const t = setTimeout(() => {
      const sp = new URLSearchParams({ mode: picker.idx === null ? 'add' : 'swap', anchor: look.anchor.item_id, q, exclude: [look.anchor.item_id, ...items.map((i) => i.item_id)].join(',') })
      if (picker.idx === null) sp.set('present', items.map((i) => i.slot).join(',')); else sp.set('slot', picker.slot)
      void fetch(`${optionsApi}?${sp.toString()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { options: [] })).then((j) => { if (id === asked.current) { setOptions(Array.isArray(j?.options) ? j.options : []); setSearching(false) } }).catch(() => { if (id === asked.current) { setOptions([]); setSearching(false) } })
    }, q ? 250 : 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picker, q, look?.lookId, optionsApi])
  const choosePiece = (opt: ReviewItem) => {
    if (!picker) return
    setItems(picker.idx === null ? [...items, opt] : items.map((it, i) => (i === picker.idx ? opt : it)))
    setPicker(null); setQ('')
  }

  // ── another photograph for the slide ──
  const [filter, setFilter] = useState('')
  const library = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    const has = (text: string) => words.every((w) => text.includes(w))
    const home = look?.projectId ?? post.project_id
    return groups
      .map((g) => ({ ...g, photos: g.photos.filter((p) => !p.refused && (!words.length || has(`${g.title} ${p.pieces.map((x) => `${x.brand ?? ''} ${x.name}`).join(' ')}`.toLowerCase()))) }))
      .filter((g) => g.photos.length)
      .sort((a, b) => Number(b.projectId === home) - Number(a.projectId === home))
  }, [groups, filter, look?.projectId, post.project_id])

  const fresh = look && !look.shooting && look.latest && look.latest !== url ? look.latest : null
  const changed = !!look && !sameIds(items, look.items)
  const waitingLine = shootsHere
    ? 'TAKING THE PHOTOGRAPH… ABOUT THREE MINUTES. IT APPEARS HERE WHEN IT LANDS'
    : 'IN THE QUEUE. PHOTOGRAPHS ARE TAKEN ON YOUR MAC: THIS ONE STARTS WHEN MYRA IS RUNNING THERE, AND APPEARS HERE WHEN IT LANDS'

  return (
    <div className="mt-4 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-[12px] tracking-[0.12em] text-[#4A4E57]">{photos.length > 1 ? 'CHANGE AN OUTFIT · PRESS THE ONE YOU WANT TO CHANGE' : 'CHANGE THE OUTFIT'}</p>
        <button type="button" className={LINK} onClick={close}>CLOSE</button>
      </div>
      <div data-lenis-prevent className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {photos.map((p, i) => (
          <button key={`${p}-${i}`} type="button" aria-pressed={at === i} title={`Photograph ${i + 1}`} onClick={() => setAt(i)} className={TILE(at === i)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(p, 300)} alt={`Photograph ${i + 1} on the slide`} loading="lazy" className="h-[150px] w-[112px] object-cover" />
            <span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white/90 text-[10px] text-[#0A0A0A]">{i + 1}</span>
          </button>
        ))}
      </div>

      {url && (
        <div className="mt-4">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={CHIP(mode === 'swap')} onClick={() => setMode('swap')}>ANOTHER PHOTOGRAPH</button>
            <button type="button" className={CHIP(mode === 'adjust')} disabled={!look} onClick={() => setMode('adjust')}>CHANGE ITS PIECES</button>
            <button type="button" className={CHIP(mode === 'retake')} disabled={!look} onClick={() => setMode('retake')}>TAKE IT AGAIN</button>
          </div>
          {reading && <p className="mt-3 text-[11px] tracking-[0.12em] text-[#A8A8A4]">FINDING ITS OUTFIT…</p>}
          {!reading && !look && mode !== 'swap' && <p className="mt-3 text-[12px] text-[#6B6B6B] normal-case">This photograph is not one of a project&rsquo;s outfits any more, so it can only be swapped for another.</p>}
          {!reading && !look && mode === 'swap' && <p className="mt-3 text-[11px] text-[#A8A8A4] normal-case">Its outfit could not be found, so its pieces cannot be changed here. It can still be swapped.</p>}

          {/* A photograph on its way, or one that has landed */}
          {look?.shooting && <p className="mt-3 rounded-[8px] bg-white px-3 py-2 text-[11px] leading-relaxed tracking-[0.1em] text-[#4A4E57]" role="status">{waitingLine}</p>}
          {look?.refused && !look.shooting && <p className="mt-3 text-[12px] text-[#B83A3A] normal-case" role="alert">MYRA&rsquo;s check turned the new photograph down: {look.refused}. It is shown for your own eye.</p>}
          {fresh && look && (
            <div className="mt-3 flex flex-wrap items-end gap-4 rounded-[10px] border border-[#0A0A0A] bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <a href={fresh} target="_blank" rel="noreferrer"><img src={thumbUrl(fresh, 500)} alt="The new photograph" className="h-[280px] w-[210px] rounded-[8px] object-cover" /></a>
              <div className="space-y-2">
                <p className={LABEL}>THE NEWEST PHOTOGRAPH OF THIS OUTFIT</p>
                <button type="button" className={BTN_DARK} onClick={() => put(look.lookId, fresh)}>PUT IT ON THE SLIDE</button>
              </div>
            </div>
          )}
          {error && <p className="mt-3 text-[12px] text-[#B83A3A] normal-case" role="alert">{error}</p>}

          {mode === 'retake' && look && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className={BTN_DARK} disabled={asking || look.shooting} onClick={() => void ask({ action: 'reshoot' })}>{look.shooting ? 'ON ITS WAY…' : asking ? 'ASKING…' : 'TAKE IT AGAIN · SAME PIECES'}</button>
              <span className="text-[11px] text-[#A8A8A4] normal-case">A new model, the same clothes. About three minutes; the one on the slide stays until you choose.</span>
            </div>
          )}

          {mode === 'adjust' && look && (
            <div className="mt-4">
              <p className={LABEL}>ITS PIECES · SWAP OR REMOVE, THEN TAKE THE NEW PHOTOGRAPH</p>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
                {[{ fixed: true as const, slot: 'anchor', brand: look.anchor.brand, name: look.anchor.name, image: look.anchor.image, price: look.anchor.price, idx: -1 },
                  ...items.map((it, idx) => ({ fixed: false as const, slot: it.slot, brand: it.brand_name, name: it.product_name, image: it.image_url, price: it.price, idx }))].map((p) => (
                  <div key={`${p.slot}-${p.idx}-${p.name}`} className="min-w-0 rounded-[10px] border border-[#E2E0DB] bg-white p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(p.image, 300)} alt="" loading="lazy" className="aspect-[3/4] w-full rounded-[6px] bg-[#F2F2F0] object-cover" />
                    <p className="mt-1.5 text-[9px] tracking-[0.16em] text-[#A8A8A4]">{p.fixed ? 'BUILT AROUND' : slotName(p.slot)}</p>
                    <p className="truncate text-[11px] tracking-[0.06em] text-[#0A0A0A]">{(p.brand ?? '').toUpperCase()}</p>
                    <p className="truncate text-[11px] text-[#6B6B6B] normal-case">{p.name}{p.price ? ` · ${p.price}` : ''}</p>
                    {!p.fixed && (
                      <div className="mt-1.5 flex gap-3">
                        <button type="button" className={LINK} disabled={look.shooting} onClick={() => { setQ(''); setPicker({ idx: p.idx, slot: p.slot }) }}>SWAP</button>
                        {items.length > 1 && <button type="button" className={LINK} disabled={look.shooting} onClick={() => setItems(items.filter((_, i) => i !== p.idx))}>REMOVE</button>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" className={BTN_DARK} disabled={!changed || asking || look.shooting} onClick={() => void ask({ action: 'restyle', items })}>{look.shooting ? 'ON ITS WAY…' : asking ? 'SAVING…' : 'TAKE THE NEW PHOTOGRAPH'}</button>
                <button type="button" className={BTN_SOFT} disabled={look.shooting} onClick={() => { setQ(''); setPicker({ idx: null, slot: '' }) }}>ADD A PIECE</button>
                {changed && <button type="button" className={LINK} onClick={() => setItems(look.items)}>UNDO THE CHANGES</button>}
                <span className="text-[11px] text-[#A8A8A4] normal-case">{changed ? 'The outfit is saved with these pieces as a new draft, the old draft is archived, and it is photographed again.' : 'Nothing changed yet.'}</span>
              </div>

              {picker && (
                <div className="mt-3 rounded-[10px] border border-[#E2E0DB] bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={LABEL}>{picker.idx === null ? 'ADD A PIECE' : `SWAP THE ${slotName(picker.slot)}`}</span>
                    <input autoFocus className={`${INPUT} max-w-[320px]`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by label or piece" aria-label="Search the pieces" />
                    <button type="button" className={LINK} onClick={() => setPicker(null)}>CANCEL</button>
                  </div>
                  {searching && <p className="mt-3 text-[11px] tracking-[0.12em] text-[#A8A8A4]">LOOKING…</p>}
                  {!searching && !options.length && <p className="mt-3 text-[11px] tracking-[0.12em] text-[#A8A8A4]">NOTHING THAT GOES WITH IT{q ? ` FOR “${q.toUpperCase()}”` : ''}</p>}
                  <div data-lenis-prevent className={`mt-3 grid max-h-[460px] grid-cols-3 gap-3 overflow-y-auto sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 ${searching ? 'opacity-50' : ''}`}>
                    {options.map((o) => (
                      <button key={o.item_id} type="button" onClick={() => choosePiece(o)} className="min-w-0 rounded-[8px] border border-[#E2E0DB] p-1.5 text-left hover:border-[#0A0A0A]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(o.image_url, 300)} alt="" loading="lazy" className="aspect-[3/4] w-full rounded-[6px] bg-[#F2F2F0] object-cover" />
                        <span className="mt-1 block truncate text-[10px] tracking-[0.06em] text-[#0A0A0A]">{(o.brand_name ?? '').toUpperCase()}</span>
                        <span className="block truncate text-[10px] text-[#6B6B6B] normal-case">{o.product_name}{o.price ? ` · ${o.price}` : ''}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {mode === 'swap' && (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className={LABEL}>PRESS A PHOTOGRAPH TO PUT IT IN THIS PLACE · THE PICTURE IS DRAWN AGAIN</p>
                <input className={`${INPUT} max-w-[300px]`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by project, brand or piece" aria-label="Filter the photographs" />
              </div>
              <div data-lenis-prevent className="mt-3 max-h-[560px] space-y-5 overflow-y-auto pr-1">
                {!library.length && <p className="py-8 text-center text-[11px] tracking-[0.12em] text-[#A8A8A4]">NO PHOTOGRAPHS MATCH</p>}
                {library.map((g) => (
                  <div key={g.projectId}>
                    <p className="mb-2 text-[11px] tracking-[0.12em] text-[#6B6B6B]">{g.title.toUpperCase()} <span className="text-[#A8A8A4]">{g.photos.length}</span></p>
                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
                      {g.photos.map((p) => {
                        const there = photos.includes(p.url)
                        return (
                          <button key={p.key} type="button" disabled={there} title={there ? 'Already on the slide' : p.pieces.map((x) => [x.brand, x.name].filter(Boolean).join(' ')).join(' · ')} onClick={() => put(p.lookId, p.url)}
                            className={`relative block aspect-[3/4] w-full overflow-hidden rounded-[8px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${there ? 'opacity-40' : 'hover:ring-2 hover:ring-[#0A0A0A]'}`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={thumbUrl(p.url, 300)} alt="" loading="lazy" className="h-full w-full object-cover" />
                            {there && <span className="absolute inset-x-0 bottom-0 bg-white/85 py-0.5 text-center text-[9px] tracking-[0.12em] text-[#4A4E57]">ON THE SLIDE</span>}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

'use client'

// Brands to choose from, by list: a style, a price, how well known, what they make. The lists
// narrow each other, the brands on them are shown with their own pictures, and one press makes
// a post about one brand or about all the ones ticked.

import { useContext, useEffect, useMemo, useState } from 'react'
import { BRAND_LIST_ROWS, onLists, type ShelfBrand } from '@/lib/instagram-studio/brand-lists'
import { BRACKET_NAMES } from '@/lib/brand-families'
import { Api, DARK, INPUT, LABEL, PILL, SOFT, small } from './brand-ui'

/** `room`: how many more slides the open post takes; null when no post is open. */
export default function BrandPicker({ room, most, inPost, start, add, close }: {
  room: number | null; most: number; inPost: string[]
  start: (names: string[], lists: string[]) => void; add: (names: string[]) => void; close?: () => void
}) {
  const API = useContext(Api)
  const [brands, setBrands] = useState<ShelfBrand[] | null>(null)
  const [error, setError] = useState(false)
  const [lists, setLists] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [ticked, setTicked] = useState<string[]>([])
  const [all, setAll] = useState(false)
  useEffect(() => {
    let live = true
    fetch(`${API}/brands?shelf=1`).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => { if (live) setBrands(j.brands) }).catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [API])
  const found = useMemo(() => onLists(brands ?? [], lists, q), [brands, lists, q])
  const shown = all ? found : found.slice(0, 48)
  const takes = room ?? most
  const has = (n: string) => inPost.some((b) => b.toLowerCase() === n.toLowerCase())
  const tick = (n: string) => setTicked((t) => (t.includes(n) ? t.filter((x) => x !== n) : t.length < takes ? [...t, n] : t))
  const list = (id: string) => { setAll(false); setLists((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])) }

  return (
    <section aria-label="Pick your brands">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-[15px] font-semibold text-[#0A0A0A]">{room === null ? 'PICK YOUR BRANDS' : 'ADD BRANDS TO THIS POST'}</h2>
        <input className={`${INPUT} max-w-[260px]`} value={q} onChange={(e) => { setQ(e.target.value); setAll(false) }} placeholder="Find a brand by name" aria-label="Find a brand by name" />
        {(lists.length > 0 || q) && <button type="button" className={PILL} onClick={() => { setLists([]); setQ('') }}>CLEAR THE LISTS</button>}
        {close && <button type="button" className={`${SOFT} ml-auto`} onClick={close}>CLOSE</button>}
      </div>
      <div className="mt-5 space-y-3">
        {BRAND_LIST_ROWS.map((row) => (
          <div key={row.id} className="gap-2 md:grid md:grid-cols-[190px_minmax(0,1fr)]">
            <span className={`${LABEL} block py-2`}>{row.label}</span>
            <span className="flex flex-wrap gap-2">{row.lists.filter((l) => !brands || brands.some(l.has)).map((l) => {
              const on = lists.includes(l.id)
              // How many it would leave, with the lists of the other rows as they are.
              const n = brands ? onLists(brands, [...lists.filter((x) => !row.lists.some((r) => r.id === x)), l.id], q).length : null
              return <button key={l.id} type="button" aria-pressed={on} disabled={n === 0 && !on} onClick={() => list(l.id)} className={`rounded-full border px-3.5 py-1.5 text-[13px] normal-case transition-colors disabled:opacity-35 ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] bg-white text-[#4A4E57] hover:border-[#0A0A0A]'}`}>{l.label}{n !== null && <span className="ml-1.5 opacity-60">{n}</span>}</button>
            })}</span>
          </div>
        ))}
      </div>

      {error && <p className="mt-6 text-[13px] normal-case text-[#B83A3A]" role="alert">The brands could not be read. Open the tab again</p>}
      {!brands && !error && <p className="mt-6 text-[13px] normal-case text-[#6B6B6B]">Reading the brands…</p>}
      {brands && !found.length && <p className="mt-6 text-[13px] normal-case text-[#6B6B6B]">No brand is on all of these. Take one off</p>}
      <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
        {shown.map((b) => {
          const there = has(b.name), at = ticked.indexOf(b.name)
          return (
            <button key={b.id} type="button" aria-pressed={at >= 0} disabled={there} onClick={() => tick(b.name)} className={`relative overflow-hidden rounded-[12px] border bg-white text-left transition-colors disabled:opacity-45 ${at >= 0 ? 'border-[#0A0A0A] ring-1 ring-[#0A0A0A]' : 'border-[#E2E0DB] hover:border-[#A8A8A4]'}`}>
              <span className="grid aspect-[2/1] grid-cols-3 gap-px bg-[#F2F2F0]">
                {b.pictures.map((u) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={u} src={small(u, 200)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} className="h-full w-full object-cover" />
                ))}
              </span>
              <span className="block px-3 pb-3 pt-2.5">
                <span className="block truncate text-[14px] font-semibold text-[#0A0A0A]">{b.name.toUpperCase()}</span>
                <span className="mt-0.5 block truncate text-[12px] normal-case text-[#6B6B6B]">{there ? 'In the post' : [BRAND_LIST_ROWS[0].lists.find((l) => l.id === `style:${b.style}`)?.label ?? (b.makes === 'clothing' ? '' : b.makes[0].toUpperCase() + b.makes.slice(1)), b.price ? BRACKET_NAMES[b.price][0] + BRACKET_NAMES[b.price].slice(1).toLowerCase() : ''].filter(Boolean).join(' · ')}</span>
              </span>
              {at >= 0 && <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[12px] text-white">{at + 1}</span>}
            </button>
          )
        })}
      </div>
      {found.length > shown.length && <button type="button" className={`${SOFT} mt-5`} onClick={() => setAll(true)}>SHOW ALL {found.length}</button>}

      {ticked.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex flex-wrap items-center gap-4 border-t border-[#E2E0DB] bg-white/95 px-6 py-3 backdrop-blur">
          <span className="min-w-0 flex-1 truncate text-[13px] normal-case text-[#4A4E57]">{ticked.join(', ')}{ticked.length >= takes ? '. That is all the post has room for' : ''}</span>
          <button type="button" className={PILL} onClick={() => setTicked([])}>CLEAR</button>
          <button type="button" className={DARK} onClick={() => { if (room === null) start(ticked, lists); else add(ticked); setTicked([]) }}>
            {room !== null ? `ADD ${ticked.length === 1 ? ticked[0].toUpperCase() : `THESE ${ticked.length}`} TO THE POST` : ticked.length === 1 ? `MAKE A POST ABOUT ${ticked[0].toUpperCase()}` : `MAKE A POST WITH THESE ${ticked.length}`}
          </button>
        </div>
      )}
    </section>
  )
}

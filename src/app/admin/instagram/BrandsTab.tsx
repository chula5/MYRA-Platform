'use client'

// BRANDS — posts that introduce brands ("5 niche brands you need to know"): a cover and a slide
// for each, made from the brands' own pictures. She opens a prepared collection or starts with
// an empty one, and changes anything: the words, a slide's style, its pictures, the order. What
// she sees is the slide itself, drawn by the server from the choices, exactly as it will post.

import { createContext, useContext, useEffect, useState } from 'react'
import { BRAND_COLLECTIONS, type BrandCollection } from '@/lib/instagram-studio/brand-collections'
import { BRAND_LAYOUTS, cleanLayout, layoutDef, layoutQuery, layoutWants, type LayoutId, type PostLayout } from '@/lib/instagram-studio/layouts'
import { CAROUSEL_LIMIT } from '@/lib/instagram-studio/types'

/** Where the tab reads from: the studio's own routes, unless the page says otherwise. */
const Api = createContext('/api/admin/instagram')
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
const LINK = 'text-[11px] tracking-[0.12em] text-[#6B6B6B] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[11px] tracking-[0.16em] text-[#6B6B6B]'

/** `brand` is whose pictures are offered; the words on the slide can differ from it. */
export interface Slide { key: string; brand: string; l: PostLayout }
interface Picture { url: string; name: string }

let made = 0
const slide = (layout: LayoutId, brand: string, rest: Partial<PostLayout> = {}): Slide => ({ key: `s${++made}`, brand, l: cleanLayout({ layout, title: brand, ...rest }) })
const cover = (kicker: string, title: string, photo?: string): Slide => slide('brand-cover', '', { kicker, title, photos: photo ? [photo] : [] })
const opened = (c: BrandCollection): Slide[] => [
  cover(c.kicker, c.title, c.cover),
  ...c.slides.map((s) => slide(s.layout, s.brand, { photos: s.photos, captions: s.names ?? [], pieces: (s.pieces ?? []).map((p) => ({ ...p, brand: s.brand, price: '' })) })),
]
const small = (url: string, width: number) => (url.startsWith('https://cdn.shopify.com/') ? `${url.split('?')[0]}?width=${width}` : url)

/** The slide as it will post; it waits for her to stop typing, and says so when it cannot be drawn. */
function Drawn({ l, alt }: { l: PostLayout; alt: string }) {
  const API = useContext(Api)
  const wants = layoutWants(l)
  const now = wants ? '' : `${API}/layout?${layoutQuery(l)}`
  const [src, setSrc] = useState(now)
  const [failed, setFailed] = useState(false)
  useEffect(() => { const t = setTimeout(() => { setSrc(now); setFailed(false) }, 500); return () => clearTimeout(t) }, [now])
  if (!src || failed) return <div className="flex aspect-[4/5] w-full items-center justify-center rounded-[10px] bg-[#F2F2F0] px-6 text-center text-[13px] normal-case text-[#6B6B6B]">{failed ? 'This slide could not be drawn. Change its pictures' : wants}</div>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} onError={() => setFailed(true)} className="aspect-[4/5] w-full rounded-[10px] bg-[#F2F2F0] object-cover" />
}

/** `names`: the brands whose pictures are offered, when the slide is not about one brand (a cover). */
export function Pictures({ s, names, change, close }: { s: Slide; names?: string[]; change: (l: Partial<PostLayout>) => void; close: () => void }) {
  const API = useContext(Api)
  const def = layoutDef(s.l.layout)!
  const front = def.id === 'brand-cover'
  const offered = names ?? s.l.captions.filter(Boolean)
  const [brand, setBrand] = useState(s.brand || offered[0] || '')
  const [got, setGot] = useState<{ campaign: Picture[]; pieces: Picture[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!brand) return
    let live = true
    setGot(null); setError(null)
    fetch(`${API}/brands?name=${encodeURIComponent(brand)}`).then(async (r) => ({ ok: r.ok, json: await r.json() }))
      .then(({ ok, json }) => { if (live) { if (ok) setGot(json); else setError(json?.error ?? 'Their pictures could not be read') } })
      .catch(() => { if (live) setError('Their pictures could not be read. Try again') })
    return () => { live = false }
  }, [brand, API])

  const photo = (url: string) => {
    const has = s.l.photos.includes(url)
    change({ photos: has ? s.l.photos.filter((u) => u !== url) : def.photos === 1 ? [url] : s.l.photos.length < def.photos ? [...s.l.photos, url] : s.l.photos })
  }
  const cut = (p: Picture) => {
    const has = s.l.pieces.some((x) => x.image === p.url)
    change({ pieces: has ? s.l.pieces.filter((x) => x.image !== p.url) : s.l.pieces.length < def.pieces ? [...s.l.pieces, { image: p.url, name: p.name, brand: s.brand, price: '' }] : s.l.pieces })
  }
  const row = (list: Picture[], at: (p: Picture) => number, pick: (p: Picture) => void) => (
    <div className="mt-2 grid max-h-[320px] grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2 overflow-y-auto p-1">
      {list.map((p) => {
        const n = at(p)
        return (
          <button key={p.url} type="button" aria-pressed={n >= 0} title={p.name || undefined} onClick={() => pick(p)} className={`relative aspect-[4/5] overflow-hidden rounded-[8px] bg-white ring-offset-2 ${n >= 0 ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={small(p.url, 240)} alt={p.name || 'Campaign picture'} loading="lazy" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none' }} className="h-full w-full object-cover" />
            {n >= 0 && <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] text-white">{n + 1}</span>}
          </button>
        )
      })}
    </div>
  )
  // Pictures already on the slide are listed first, wherever they came from, so they can always come off.
  const all = [...s.l.photos.map((url) => ({ url, name: '' })), ...(got ? [...got.campaign, ...got.pieces] : [])].filter((p, i, a) => a.findIndex((x) => x.url === p.url) === i)
  const cuts = [...s.l.pieces.map((p) => ({ url: p.image, name: p.name })), ...(got?.pieces ?? [])].filter((p, i, a) => a.findIndex((x) => x.url === p.url) === i)
  return (
    <div className="col-span-full rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-5">
      <div className="flex flex-wrap items-center gap-4">
        <span className={LABEL}>PICTURES FROM {brand.toUpperCase() || 'A BRAND'}</span>
        {offered.length > 0 && (front || s.l.captions.some(Boolean)) && offered.map((n) => <button key={n} type="button" className={n === brand ? `${LINK} underline underline-offset-4` : LINK} onClick={() => setBrand(n)}>{n.toUpperCase()}</button>)}
        {front && s.l.photos.length > 0 && <button type="button" className={LINK} onClick={() => change({ photos: [] })}>NO PHOTO, ROSE</button>}
        <button type="button" className={`${SOFT} ml-auto`} onClick={close}>DONE</button>
      </div>
      <p className="mt-4 text-[13px] normal-case text-[#4A4E57]">{front ? (brand ? 'Choose the photograph the title sits on. One with a quiet lower half reads best' : 'Add a brand first: the cover takes one of their pictures') : def.photos === 1 ? 'Choose the picture' : `Choose up to ${def.photos} pictures, in order`}</p>
      {row(all, (p) => s.l.photos.indexOf(p.url), (p) => photo(p.url))}
      {def.pieces > 0 && <>
        <p className="mt-5 text-[13px] normal-case text-[#4A4E57]">Choose up to {def.pieces} pieces to lay on top. One photographed alone on a plain ground cuts out cleanly. Any that MYRA does not have yet are added when you make the post</p>
        {row(cuts, (p) => s.l.pieces.findIndex((x) => x.image === p.url), cut)}
      </>}
      {!got && !error && brand && <p className="mt-3 text-[13px] normal-case text-[#6B6B6B]">Reading their shop…</p>}
      {got && !got.campaign.length && !got.pieces.length && <p className="mt-3 text-[13px] normal-case text-[#6B6B6B]">Their shop gives no pictures MYRA can use. Try another brand</p>}
      {error && <p className="mt-3 text-[13px] normal-case text-[#B83A3A]" role="alert">{error}</p>}
    </div>
  )
}

/** What the server says of the brands in the post (lib/instagram-studio/brand-kinds). */
interface Sits { brands: { name: string; makes: string | null; price: number | null }[]; together: boolean | null; line: string; suggestions: string[] }

/**
 * Whether the brands in the post are the same kind of label, and others MYRA carries that
 * would sit with them. It never stops her: it says what it sees and offers what fits.
 */
function SitTogether({ brands, add, full }: { brands: string[]; add: (name: string) => void; full: boolean }) {
  const API = useContext(Api)
  const key = brands.join('|')
  const [got, setGot] = useState<{ key: string; sits: Sits } | null>(null)
  useEffect(() => {
    if (!key) return
    let live = true
    // She may be adding several in a row: wait until she stops.
    const t = setTimeout(() => {
      fetch(`${API}/brands?sit=${encodeURIComponent(key)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live && j && Array.isArray(j.brands)) setGot({ key, sits: j }) }).catch(() => {})
    }, 700)
    return () => { live = false; clearTimeout(t) }
  }, [key, API])
  if (!brands.length) return null
  const sits = got?.key === key ? got.sits : null
  const offered = (sits?.suggestions ?? []).filter((n) => !brands.some((b) => b.toLowerCase() === n.toLowerCase()))
  return (
    <div className="mt-10 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-5">
      <span className={LABEL}>DO THESE BRANDS SIT TOGETHER</span>
      {!sits && <p className="mt-2 text-[13px] normal-case text-[#6B6B6B]">Looking at what each one makes…</p>}
      {sits && <>
        {sits.line && <p className={`mt-2 text-[14px] normal-case ${sits.together === false ? 'text-[#B83A3A]' : 'text-[#0A0A0A]'}`} role={sits.together === false ? 'alert' : undefined}>{sits.together === false ? 'Not quite. ' : ''}{sits.line}.{sits.together === false ? ' A post reads best when every brand is the same kind of label.' : ''}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {sits.brands.map((b) => <span key={b.name} className="rounded-full border border-[#E2E0DB] bg-white px-3 py-1.5 text-[11px] tracking-[0.1em] text-[#4A4E57]">{b.name.toUpperCase()}{b.makes ? ` · ${b.makes.toUpperCase()}` : ''}{b.price ? ` · AROUND £${b.price.toLocaleString('en-GB')}` : ''}</span>)}
        </div>
        {offered.length > 0 && <>
          <p className="mt-5 text-[13px] normal-case text-[#4A4E57]">Others MYRA carries that would sit with them. Press one to add it</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {offered.map((n) => <button key={n} type="button" disabled={full} className={`${SOFT} bg-white`} onClick={() => add(n)}>+ {n.toUpperCase()}</button>)}
          </div>
        </>}
      </>}
    </div>
  )
}

function AddBrand({ add, full }: { add: (name: string) => void; full: boolean }) {
  const API = useContext(Api)
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ brand_id: string; name: string }[]>([])
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return }
    let live = true
    const t = setTimeout(() => { fetch(`${API}/brands?q=${encodeURIComponent(q)}`).then((r) => r.json()).then((j) => { if (live) setFound(j.brands ?? []) }).catch(() => {}) }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [q, API])
  return (
    <div className="relative w-[260px]">
      <input className={INPUT} value={q} disabled={full} onChange={(e) => setQ(e.target.value)} placeholder={full ? 'Instagram takes no more slides' : 'Add a brand'} aria-label="Add a brand" />
      {found.length > 0 && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-[8px] border border-[#E2E0DB] bg-white shadow-lg">
          {found.map((b) => <button key={b.brand_id} type="button" className="block w-full px-3 py-2 text-left text-[13px] normal-case text-[#4A4E57] hover:bg-[#F2F2F0]" onClick={() => { add(b.name); setQ(''); setFound([]) }}>{b.name}</button>)}
        </div>
      )}
    </div>
  )
}

/** `first`: a slide style chosen on MAKE A POST; the tab opens on a post of her own with it. `api`: where it reads from, when not the studio's own routes. */
export default function BrandsTab(props: { first?: LayoutId | null; make: (body: { title: string; slides: PostLayout[]; endWithApp: boolean }) => Promise<void>; api?: string }) {
  const inner = <Tab make={props.make} first={props.first} />
  return props.api ? <Api.Provider value={props.api}>{inner}</Api.Provider> : inner
}

function Tab({ make, first }: { first?: LayoutId | null; make: (body: { title: string; slides: PostLayout[]; endWithApp: boolean }) => Promise<void> }) {
  const [slides, setSlides] = useState<Slide[]>(() => (first ? [cover('YOU NEED TO KNOW', '5 NICHE BRANDS')] : []))
  const [from, setFrom] = useState<string | null>(first ? 'own' : null)
  const [open, setOpen] = useState<string | null>(null)
  const [endWithApp, setEndWithApp] = useState(false)
  // Her slides stay on the page until the post is made: a sold-out piece is changed, not started over.
  const [making, setMaking] = useState(false)
  const most = CAROUSEL_LIMIT - (endWithApp ? 1 : 0)
  const change = (key: string, l: Partial<PostLayout>) => setSlides((all) => all.map((s) => (s.key === key ? { ...s, l: cleanLayout({ ...s.l, ...l }) } : s)))
  const move = (i: number, by: number) => setSlides((all) => { const next = all.slice(); [next[i], next[i + by]] = [next[i + by], next[i]]; return next })
  const start = (id: string, list: Slide[]) => { setSlides(list); setFrom(id); setOpen(null) }
  const wants = slides.map((s) => layoutWants(s.l)).find(Boolean)
  const title = slides.find((s) => s.l.layout === 'brand-cover')?.l.title || slides[0]?.l.title || 'Brands'
  const addBrand = (name: string) => { const s = slide(first && first !== 'brand-cover' ? first : 'brand-name', name); setSlides((all) => [...all, s]); setOpen(s.key) }
  /** The brands in the post, in order: whose pictures the cover may take. */
  const brands = Array.from(new Set(slides.filter((s) => s.l.layout !== 'brand-cover').flatMap((s) => (s.l.captions.some(Boolean) ? s.l.captions.filter(Boolean) : [s.brand || s.l.title])).filter(Boolean)))

  return (
    <div className={slides.length ? 'pb-28' : ''}>
      <h2 className={LABEL}>COLLECTIONS</h2>
      <div className="mt-3 flex flex-wrap gap-3">
        {BRAND_COLLECTIONS.map((c) => (
          <button key={c.id} type="button" aria-pressed={from === c.id} onClick={() => start(c.id, opened(c))} className={`w-[250px] rounded-[12px] border px-4 py-3 text-left transition-colors ${from === c.id ? 'border-[#0A0A0A]' : 'border-[#E2E0DB] hover:border-[#A8A8A4]'}`}>
            <span className="block text-[11px] tracking-[0.12em] text-[#6B6B6B]">{c.kicker}</span>
            <span className="mt-0.5 block text-[15px] font-semibold text-[#0A0A0A]">{c.title}</span>
            <span className="mt-1.5 block text-[12px] normal-case leading-relaxed text-[#6B6B6B]">{Array.from(new Set(c.slides.map((s) => s.brand).filter(Boolean))).join(', ')}</span>
          </button>
        ))}
        <button type="button" aria-pressed={from === 'own'} onClick={() => start('own', [cover('YOU NEED TO KNOW', '5 NICHE BRANDS')])} className={`w-[250px] rounded-[12px] border border-dashed px-4 py-3 text-left ${from === 'own' ? 'border-[#0A0A0A]' : 'border-[#A8A8A4] hover:border-[#0A0A0A]'}`}>
          <span className="block text-[15px] font-semibold text-[#0A0A0A]">YOUR OWN</span>
          <span className="mt-1.5 block text-[12px] normal-case leading-relaxed text-[#6B6B6B]">A cover, then the brands you add</span>
        </button>
      </div>

      {slides.length > 0 && <>
        <div className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-x-6 gap-y-10">
          {slides.map((s, i) => {
            const def = layoutDef(s.l.layout)!
            const front = def.id === 'brand-cover', named = s.l.captions.some(Boolean)
            return [
              <div key={s.key} className="min-w-0">
                <Drawn l={s.l} alt={`Slide ${i + 1}: ${s.l.title || s.l.captions.join(', ')}`} />
                <div className="mt-3 flex items-center gap-4">
                  <span className="text-[12px] text-[#6B6B6B]">{i + 1}</span>
                  <button type="button" className={LINK} aria-expanded={open === s.key} onClick={() => setOpen(open === s.key ? null : s.key)}>{front ? (s.l.photos.length ? 'CHANGE THE COVER PHOTO' : 'ADD A COVER PHOTO') : 'CHANGE PICTURES'}</button>
                  <span className="ml-auto flex gap-3">
                    <button type="button" className={LINK} disabled={i === 0} aria-label="Move earlier" onClick={() => move(i, -1)}>←</button>
                    <button type="button" className={LINK} disabled={i === slides.length - 1} aria-label="Move later" onClick={() => move(i, 1)}>→</button>
                    <button type="button" className={LINK} onClick={() => setSlides((all) => all.filter((x) => x.key !== s.key))}>REMOVE</button>
                  </span>
                </div>
                <div className="mt-2 space-y-2">
                  {!front && (
                    <select className={INPUT} value={def.id} aria-label="Style" onChange={(e) => change(s.key, { layout: e.target.value as LayoutId, captions: [] , ...(named ? { title: s.l.title || s.l.captions[0] } : {}) })}>
                      {BRAND_LAYOUTS.filter((l) => l.id !== 'brand-cover').map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                    </select>
                  )}
                  {named
                    ? [0, 1, 2, 3].map((n) => <input key={n} className={INPUT} value={s.l.captions[n] ?? ''} maxLength={40} aria-label={`Name on picture ${n + 1}`} placeholder={`Name on picture ${n + 1}`} onChange={(e) => change(s.key, { captions: [0, 1, 2, 3].map((k) => (k === n ? e.target.value : s.l.captions[k] ?? '')) })} />)
                    : <input className={INPUT} value={s.l.title} maxLength={44} aria-label={def.titleLabel} placeholder={def.titleLabel} onChange={(e) => change(s.key, { title: e.target.value })} />}
                  {def.kickerLabel && <input className={INPUT} value={s.l.kicker ?? ''} maxLength={40} aria-label={def.kickerLabel} placeholder={front ? 'Small line' : 'Small line under the name (optional)'} onChange={(e) => change(s.key, { kicker: e.target.value })} />}
                </div>
              </div>,
              open === s.key ? <Pictures key={`${s.key}-p`} s={s} names={front ? brands : undefined} change={(l) => change(s.key, l)} close={() => setOpen(null)} /> : null,
            ]
          })}
        </div>
        <SitTogether brands={brands} full={slides.length >= most} add={addBrand} />
        <div className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center gap-4 border-t border-[#E2E0DB] bg-white/95 px-6 py-3 backdrop-blur">
          <AddBrand full={slides.length >= most} add={addBrand} />
          <span className="text-[13px] normal-case text-[#4A4E57]">{slides.length} {slides.length === 1 ? 'slide' : 'slides'}{wants ? <span className="text-[#B83A3A]"> · {wants}</span> : null}</span>
          <label className="ml-auto flex items-center gap-2 text-[13px] normal-case text-[#4A4E57]"><input type="checkbox" checked={endWithApp} onChange={(e) => setEndWithApp(e.target.checked)} />End with the app slide</label>
          <button type="button" className={DARK} disabled={making || !!wants || slides.length < 2 || slides.length > most} onClick={() => { setMaking(true); void make({ title, slides: slides.map((s) => s.l), endWithApp }).finally(() => setMaking(false)) }}>{making ? 'ADDING PIECES TO MYRA…' : 'MAKE THE POST'}</button>
        </div>
      </>}
    </div>
  )
}

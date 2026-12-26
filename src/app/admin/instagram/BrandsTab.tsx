'use client'

// BRANDS — posts that introduce brands ("5 niche brands you need to know"): a cover and a slide
// for each, made from the brands' own pictures. She picks brands from lists (./BrandPicker) or
// opens a prepared collection. The slides come filled with each brand's pictures; one brand on its
// own comes in every style, to keep or leave out. Then she changes anything: the words, a slide's
// style, its pictures, the order. What she sees is the slide itself, drawn by the server from the
// choices, exactly as it will post, as a post of its own or on the end of one already made.

import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { BRAND_COLLECTIONS, type BrandCollection } from '@/lib/instagram-studio/brand-collections'
import { BRAND_LAYOUTS, cleanLayout, layoutDef, layoutQuery, layoutWants, type LayoutId, type PostLayout } from '@/lib/instagram-studio/layouts'
import { CAROUSEL_LIMIT, type StudioPost } from '@/lib/instagram-studio/types'
import { filled, listTitle, oneBrand, type Ranked } from '@/lib/instagram-studio/brand-lists'
import { roomIn } from '@/lib/instagram-studio/post-join'
import BrandPicker from './BrandPicker'
import { joinable } from './JoinPost'
import { rank } from './brand-rank'
import { Api, DARK, INPUT, LABEL, LINE, PILL, SOFT, small } from './brand-ui'


/** `brand` is whose pictures are offered; the words on the slide can differ from it. */
export interface Slide {
  key: string; brand: string; l: PostLayout
  /** Its pictures are being found. */
  filling?: boolean
  /** Shown, but left out of the post. */
  off?: boolean
  /** Which of the brand's pictures it is on: NEW PICTURES moves to the next. */
  turn?: number
}
interface Picture { url: string; name: string }

let made = 0
const slide = (layout: LayoutId, brand: string, rest: Partial<PostLayout> = {}): Slide => ({ key: `s${++made}`, brand, l: cleanLayout({ layout, title: brand, ...rest }) })
const cover = (kicker: string, title: string, photo?: string): Slide => slide('brand-cover', '', { kicker, title, photos: photo ? [photo] : [] })
const opened = (c: BrandCollection): Slide[] => [
  cover(c.kicker, c.title, c.cover),
  ...c.slides.map((s) => slide(s.layout, s.brand, { photos: s.photos, captions: s.names ?? [], pieces: (s.pieces ?? []).map((p) => ({ ...p, brand: s.brand, price: '' })) })),
]

/** The slide as it will post; it waits for her to stop typing, and says so when it cannot be drawn. */
function Drawn({ l, alt, filling }: { l: PostLayout; alt: string; filling?: boolean }) {
  const API = useContext(Api)
  const wants = layoutWants(l)
  const now = wants ? '' : `${API}/layout?${layoutQuery(l)}`
  const [src, setSrc] = useState(now)
  const [failed, setFailed] = useState(false)
  useEffect(() => { const t = setTimeout(() => { setSrc(now); setFailed(false) }, 500); return () => clearTimeout(t) }, [now])
  if (filling || !src || failed) return <div className="flex aspect-[4/5] w-full items-center justify-center rounded-[10px] bg-[#F2F2F0] px-6 text-center text-[13px] normal-case text-[#6B6B6B]">{filling ? 'Finding their pictures…' : failed ? 'This slide could not be drawn. Change its pictures' : wants}</div>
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
        {offered.length > 0 && (front || s.l.captions.some(Boolean)) && offered.map((n) => <button key={n} type="button" className={n === brand ? `${PILL} bg-[#0A0A0A] !text-white` : PILL} onClick={() => setBrand(n)}>{n.toUpperCase()}</button>)}
        {front && s.l.photos.length > 0 && <button type="button" className={PILL} onClick={() => change({ photos: [] })}>NO PHOTO, ROSE</button>}
        <button type="button" className={`${SOFT} ml-auto`} onClick={close}>DONE</button>
      </div>
      <p className="mt-4 text-[13px] normal-case text-[#4A4E57]">{front ? (brand ? 'Choose the photograph the title sits on. One with a quiet lower half reads best' : 'Add a brand first: the cover takes one of their pictures. Without one the title sits on rose') : def.photos === 1 ? 'Choose the picture' : `Choose up to ${def.photos} pictures, in order`}</p>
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

/** One slide in every style, on this brand's pictures: press the one to use. */
function Styles({ s, from, pick, close }: { s: Slide; from: Ranked | null; pick: (l: PostLayout) => void; close: () => void }) {
  const styles = BRAND_LAYOUTS.filter((l) => l.id !== 'brand-cover')
  const brand = s.brand || s.l.title
  return (
    <div className="col-span-full rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-5">
      <div className="flex items-center gap-4"><span className={LABEL}>{brand.toUpperCase()} IN EVERY STYLE</span><button type="button" className={`${SOFT} ml-auto`} onClick={close}>DONE</button></div>
      {!from ? <p className="mt-4 text-[13px] normal-case text-[#6B6B6B]">Finding their pictures…</p> : (
        <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
          {styles.map((d) => {
            const now = s.l.layout === d.id
            const l = now ? s.l : filled(d.id, brand, from, s.turn, { title: s.l.title || brand, kicker: s.l.kicker ?? '' })
            return (
              <button key={d.id} type="button" aria-pressed={now} title={d.about} onClick={() => pick(l)} className="text-left">
                <span className={`block rounded-[10px] ring-offset-2 ${now ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}><Drawn l={l} alt={d.label} /></span>
                <span className="mt-2 block text-[13px] normal-case text-[#4A4E57]">{d.label}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface Body { title: string; slides: PostLayout[]; endWithApp: boolean; addTo?: string }
interface Props { first?: LayoutId | null; posts?: StudioPost[]; make: (body: Body) => Promise<void> }

/** `first`: a slide style chosen on MAKE A POST, used for the brands she picks. `posts`: what a post can be added to. `api`: where it reads from, when not the studio's own routes. */
export default function BrandsTab({ api, ...props }: Props & { api?: string }) {
  return api ? <Api.Provider value={api}><Tab {...props} /></Api.Provider> : <Tab {...props} />
}

const NOTHING: Ranked = { photos: [], alone: [] }

function Tab({ make, first, posts = [] }: Props) {
  const API = useContext(Api)
  const [slides, setSlides] = useState<Slide[]>([])
  const [from, setFrom] = useState<string | null>(null)
  /** What is open under a slide: its pictures, or it in every style. */
  const [open, setOpen] = useState<{ key: string; what: 'pictures' | 'styles' } | null>(null)
  const [picking, setPicking] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [endWithApp, setEndWithApp] = useState(false)
  const [addTo, setAddTo] = useState('')
  // Her slides stay on the page until the post is made: a sold-out piece is changed, not started over.
  const [making, setMaking] = useState(false)
  /** The lists she picked from name the post until she writes a title of her own. */
  const [named, setNamed] = useState<string[] | null>(null)
  const [read, setRead] = useState<Record<string, Ranked>>({})
  const reading = useRef(new Map<string, Promise<Ranked>>())

  /** A brand's pictures, best first, read once. */
  const picturesOf = useCallback((brand: string): Promise<Ranked> => {
    const key = brand.toLowerCase()
    const had = reading.current.get(key)
    if (had) return had
    const got = fetch(`${API}/brands?name=${encodeURIComponent(brand)}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('unread')))).then(rank)
      .then((x) => { setRead((all) => ({ ...all, [key]: x })); return x })
      // Not kept: the next ask tries again.
      .catch(() => { reading.current.delete(key); setRead((all) => ({ ...all, [key]: NOTHING })); return NOTHING })
    reading.current.set(key, got)
    return got
  }, [API])

  const into = joinable(posts).find((p) => p.post_id === addTo) ?? null
  const inPost = slides.filter((s) => !s.off && !(into && s.l.layout === 'brand-cover'))
  const most = into ? roomIn(into.images) : CAROUSEL_LIMIT - (endWithApp ? 1 : 0)
  const change = (key: string, l: Partial<PostLayout>) => setSlides((all) => all.map((s) => (s.key === key ? { ...s, l: cleanLayout({ ...s.l, ...l }) } : s)))
  const move = (i: number, by: number) => setSlides((all) => { const next = all.slice(); [next[i], next[i + by]] = [next[i + by], next[i]]; return next })
  const start = (id: string, list: Slide[]) => { setSlides(list); setFrom(id); setOpen(null); setPicking(false); setClearing(false); setNamed(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const toggle = (key: string, what: 'pictures' | 'styles') => setOpen((o) => (o?.key === key && o.what === what ? null : { key, what }))
  const wants = inPost.map((s) => (s.filling ? 'Finding pictures' : layoutWants(s.l))).find(Boolean)
  const title = slides.find((s) => s.l.layout === 'brand-cover')?.l.title || slides[0]?.l.title || 'Brands'
  /** The brands in the post, in order: whose pictures the cover may take. */
  const brands = Array.from(new Set(slides.filter((s) => s.l.layout !== 'brand-cover').flatMap((s) => (s.l.captions.some(Boolean) ? s.l.captions.filter(Boolean) : [s.brand || s.l.title])).filter(Boolean)))

  // The title counts the brands until she writes her own.
  const count = brands.length
  useEffect(() => {
    if (!named || !count) return
    setSlides((all) => all.map((s) => (s.l.layout === 'brand-cover' ? { ...s, l: cleanLayout({ ...s.l, title: listTitle(count, named) }) } : s)))
  }, [named, count])

  const style: LayoutId = first && first !== 'brand-cover' ? first : 'brand-name'
  /** A slide for each brand, filled as its pictures are found; the first to arrive gives a bare cover its photograph. */
  const addBrands = (names: string[]): Slide[] => {
    const fresh = names.map((n): Slide => ({ ...slide(style, n), filling: true }))
    for (const s of fresh) {
      void picturesOf(s.brand).then((got) => setSlides((all) => all.map((x) => {
        if (x.key === s.key) return { ...x, filling: false, l: filled(x.l.layout, s.brand, got, 0, { title: x.l.title, kicker: x.l.kicker ?? '' }) }
        if (x.l.layout === 'brand-cover' && x.filling && got.photos.length) return { ...x, filling: false, l: cleanLayout({ ...x.l, photos: [(got.photos[1] ?? got.photos[0]).url] }) }
        return x
      })))
    }
    // None of them gave a picture: the title sits on rose.
    void Promise.all(names.map(picturesOf)).then(() => setSlides((all) => all.map((x) => (x.filling && x.l.layout === 'brand-cover' ? { ...x, filling: false } : x))))
    return fresh
  }
  const startWith = (names: string[], lists: string[]) => {
    if (names.length > 1) {
      start('lists', [{ ...cover('YOU NEED TO KNOW', listTitle(names.length, lists)), filling: true }, ...addBrands(names)])
      setNamed(lists)
      return
    }
    const [brand] = names
    start('one', oneBrand(brand, NOTHING).map(({ l, on }): Slide => ({ key: `s${++made}`, brand, l, off: !on, filling: true })))
    void picturesOf(brand).then((got) => {
      const ready = oneBrand(brand, got)
      setSlides((all) => all.map((s) => { const r = s.filling && s.brand === brand ? ready.find((x) => x.l.layout === s.l.layout) : null; return r ? { ...s, l: r.l, filling: false } : s }))
    })
  }
  const newPictures = (s: Slide) => void picturesOf(s.brand || brands[0] || '').then((got) => {
    if (!got.photos.length) return
    const turn = (s.turn ?? 0) + 1
    setSlides((all) => all.map((x) => (x.key === s.key ? { ...x, turn, l: { ...filled(x.l.layout, x.brand || brands[0], got, turn, { title: x.l.title, kicker: x.l.kicker ?? '' }), title: x.l.title } } : x)))
  })
  const restyle = (key: string, layout: LayoutId) => {
    const s = slides.find((x) => x.key === key)
    if (!s) return
    const brand = s.brand || s.l.title || s.l.captions[0]
    void picturesOf(brand).then((got) => setSlides((all) => all.map((x) => (x.key !== key ? x : { ...x, l: got.photos.length ? filled(layout, brand, got, x.turn, { title: x.l.title || brand, kicker: x.l.kicker ?? '' }) : cleanLayout({ ...x.l, layout, captions: [], title: x.l.title || brand }) }))))
  }

  const collections = (
    <div className="mt-14">
      <h2 className={LABEL}>OR OPEN A READY COLLECTION</h2>
      <div className="mt-3 flex flex-wrap gap-3">
        {BRAND_COLLECTIONS.map((c) => (
          <button key={c.id} type="button" onClick={() => start(c.id, opened(c))} className="w-[250px] rounded-[12px] border border-[#E2E0DB] px-4 py-3 text-left transition-colors hover:border-[#A8A8A4]">
            <span className="block text-[15px] font-semibold text-[#0A0A0A]">{c.title}</span>
            <span className="mt-0.5 block text-[11px] tracking-[0.12em] text-[#6B6B6B]">{c.kicker}</span>
            <span className="mt-1.5 block text-[12px] normal-case leading-relaxed text-[#6B6B6B]">{Array.from(new Set(c.slides.map((s) => s.brand).filter(Boolean))).join(', ')}</span>
          </button>
        ))}
      </div>
    </div>
  )
  if (!slides.length) return (
    <div className="pb-28">
      <p className="mb-6 max-w-[620px] text-[14px] normal-case leading-relaxed text-[#4A4E57]">Choose a list, tick the brands. One brand makes a post all about it, several make a post with a slide each. The pictures fill themselves in.</p>
      <BrandPicker room={null} most={CAROUSEL_LIMIT - 1} inPost={[]} start={startWith} add={() => {}} />
      {collections}
    </div>
  )

  const one = from === 'one'
  return (
    <div className="pb-32">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="text-[15px] font-semibold text-[#0A0A0A]">{one && brands.length === 1 ? `${brands[0].toUpperCase()}, IN EVERY STYLE` : 'YOUR POST'}</h2>
        {one && <span className="text-[13px] normal-case text-[#6B6B6B]">Press a slide to put it in or leave it out</span>}
        <span className="ml-auto flex items-center gap-4">
          {clearing
            ? <><span className="text-[13px] normal-case text-[#4A4E57]">These slides will go</span><button type="button" className={SOFT} onClick={() => start('', [])}>YES, START AGAIN</button><button type="button" className={PILL} onClick={() => setClearing(false)}>KEEP THEM</button></>
            : <button type="button" className={PILL} onClick={() => setClearing(true)}>START AGAIN</button>}
        </span>
      </div>
      <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-x-6 gap-y-10">
        {slides.map((s, i) => {
          const def = layoutDef(s.l.layout)!
          const front = def.id === 'brand-cover', many = s.l.captions.some(Boolean)
          const at = inPost.indexOf(s)
          const what = open?.key === s.key ? open.what : null
          return [
            <div key={s.key} className="min-w-0">
              {one
                ? <button type="button" aria-pressed={!s.off} aria-label={`${def.label}: ${s.off ? 'left out' : 'in the post'}`} onClick={() => setSlides((all) => all.map((x) => (x.key === s.key ? { ...x, off: !x.off } : x)))} className={`relative block w-full rounded-[10px] ring-offset-2 ${s.off ? 'opacity-45 hover:opacity-80' : 'ring-2 ring-[#0A0A0A]'}`}>
                    <Drawn l={s.l} filling={s.filling} alt={`${def.label}: ${s.l.title}`} />
                    {at >= 0 && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[12px] text-white">{at + 1}</span>}
                  </button>
                : <div className="relative">
                    <Drawn l={s.l} filling={s.filling} alt={`Slide ${i + 1}: ${s.l.title || s.l.captions.join(', ')}`} />
                    <button type="button" aria-label={`Take slide ${i + 1} out`} title="Take this slide out" onClick={() => setSlides((all) => all.filter((x) => x.key !== s.key))} className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[16px] text-[#0A0A0A] shadow-md hover:bg-[#0A0A0A] hover:text-white">✕</button>
                  </div>}
              <div className="mt-3 flex items-center gap-4">
                <span className="text-[12px] normal-case text-[#6B6B6B]">{one ? def.label : i + 1}</span>
                <span className="ml-auto flex gap-3">
                  <button type="button" className={PILL} disabled={i === 0} aria-label="Move earlier" onClick={() => move(i, -1)}>←</button>
                  <button type="button" className={PILL} disabled={i === slides.length - 1} aria-label="Move later" onClick={() => move(i, 1)}>→</button>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {!many && <button type="button" className={PILL} disabled={s.filling || (front && !brands.length)} onClick={() => newPictures(s)}>NEW PICTURES</button>}
                <button type="button" className={PILL} aria-expanded={what === 'pictures'} onClick={() => toggle(s.key, 'pictures')}>{front && !s.l.photos.length ? 'ADD A COVER PHOTO' : 'CHOOSE PICTURES'}</button>
                {!front && !one && !many && <button type="button" className={PILL} aria-expanded={what === 'styles'} onClick={() => { void picturesOf(s.brand || s.l.title); toggle(s.key, 'styles') }}>SEE EVERY STYLE</button>}
              </div>
              <div className="mt-3 space-y-2">
                {!front && !one && (
                  <select className={INPUT} value={def.id} aria-label="Style" onChange={(e) => restyle(s.key, e.target.value as LayoutId)}>
                    {BRAND_LAYOUTS.filter((l) => l.id !== 'brand-cover').map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </select>
                )}
                {many
                  ? [0, 1, 2, 3].map((n) => <input key={n} className={INPUT} value={s.l.captions[n] ?? ''} maxLength={40} aria-label={`Name on picture ${n + 1}`} placeholder={`Name on picture ${n + 1}`} onChange={(e) => change(s.key, { captions: [0, 1, 2, 3].map((k) => (k === n ? e.target.value : s.l.captions[k] ?? '')) })} />)
                  : <input className={INPUT} value={s.l.title} maxLength={44} aria-label={def.titleLabel} placeholder={def.titleLabel} onChange={(e) => { if (front) setNamed(null); change(s.key, { title: e.target.value }) }} />}
                {def.kickerLabel && <input className={INPUT} value={s.l.kicker ?? ''} maxLength={40} aria-label={def.kickerLabel} placeholder={front ? 'Small line' : 'Small line under the name (optional)'} onChange={(e) => change(s.key, { kicker: e.target.value })} />}
              </div>
            </div>,
            what === 'pictures' ? <Pictures key={`${s.key}-p`} s={front ? { ...s, brand: '' } : s} names={front ? brands : undefined} change={(l) => change(s.key, l)} close={() => setOpen(null)} />
              : what === 'styles' ? <Styles key={`${s.key}-s`} s={s} from={read[(s.brand || s.l.title).toLowerCase()] ?? null} pick={(l) => change(s.key, l)} close={() => setOpen(null)} /> : null,
          ]
        })}
      </div>

      {picking
        ? <div className="mt-12 rounded-[14px] border border-[#E2E0DB] p-6"><BrandPicker room={Math.max(0, most - inPost.length)} most={most} inPost={brands} start={() => {}} add={(names) => { const fresh = addBrands(names); setSlides((all) => [...all, ...fresh]); setPicking(false) }} close={() => setPicking(false)} /></div>
        : <button type="button" className={`${LINE} mt-10`} disabled={inPost.length >= most} onClick={() => setPicking(true)}>+ ADD BRANDS</button>}
      {!one && <SitTogether brands={brands} full={inPost.length >= most} add={(n) => { const fresh = addBrands([n]); setSlides((all) => [...all, ...fresh]) }} />}

      <div className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center gap-4 border-t border-[#E2E0DB] bg-white/95 px-6 py-3 backdrop-blur">
        <span className="text-[13px] normal-case text-[#4A4E57]">{inPost.length} {inPost.length === 1 ? 'slide' : 'slides'}{into ? `, room for ${most}. The cover is left out` : ''}{wants ? <span className="text-[#B83A3A]"> · {wants}</span> : null}</span>
        {joinable(posts).length > 0 && (
          <select className={`${INPUT} ml-auto max-w-[320px]`} value={into ? addTo : ''} aria-label="Where it goes" onChange={(e) => setAddTo(e.target.value)}>
            <option value="">A post of its own</option>
            {joinable(posts).map((p) => <option key={p.post_id} value={p.post_id}>Add to {p.project_title ?? 'Outfit'} ({p.images.length} {p.images.length === 1 ? 'slide' : 'slides'})</option>)}
          </select>
        )}
        {!into && <label className={`flex items-center gap-2 text-[13px] normal-case text-[#4A4E57] ${joinable(posts).length ? '' : 'ml-auto'}`}><input type="checkbox" checked={endWithApp} onChange={(e) => setEndWithApp(e.target.checked)} />End with the app slide</label>}
        <button type="button" className={DARK} disabled={making || !!wants || inPost.length < (into ? 1 : 2) || inPost.length > most} onClick={() => { setMaking(true); void make({ title, slides: inPost.map((s) => s.l), endWithApp: endWithApp && !into, addTo: into?.post_id }).finally(() => setMaking(false)) }}>{making ? 'ADDING PIECES TO MYRA…' : into ? 'ADD TO THAT POST' : 'MAKE THE POST'}</button>
      </div>
    </div>
  )
}

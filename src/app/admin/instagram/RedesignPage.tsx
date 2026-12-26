'use client'

// INSTAGRAM STUDIO — one page of a post, designed again (store.redesignSlide). Chloe, 2026-12-25:
// "edit and redesign a page in a different template or different items or if it's brands a
// different brand". She chooses a template, fills its places (outfit photographs, or a brand's
// own pictures), and writes the words. The preview is the page itself; nothing on the post
// changes until she presses USE THIS PAGE.

import { useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { ProjectPhoto, ProjectPhotoGroup } from '@/lib/review-photos'
import { BRAND_LAYOUTS, LIVE_LAYOUTS, screensFor, isBrandLayout, layoutDef, layoutExample, layoutNeeds, layoutQuery, type LayoutId } from '@/lib/instagram-studio/layouts'
import { openPage, pageLayout, pagePlaces, pageWants, withTemplate, type PageDraft } from '@/lib/instagram-studio/page-redesign'
import type { StudioPost } from '@/lib/instagram-studio/types'

const BTN = 'px-5 py-2.5 text-[12px] tracking-[0.12em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const SOFT = `${BTN} border-[#E2E0DB] bg-white text-[#4A4E57] hover:border-[#0A0A0A]`
const CHIP = (on: boolean) => `${BTN} ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] bg-white text-[#4A4E57] hover:border-[#0A0A0A]'}`
const HEAD = 'text-[13px] tracking-[0.12em] text-[#0A0A0A]'
const HINT = 'mt-1 text-[13px] normal-case text-[#6B6B6B]'
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2.5 text-[14px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
const RING = (on: boolean) => `ring-offset-2 transition-shadow ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`
/** A shop's picture at the size it is shown; ours through the usual thumbnail. */
const small = (url: string, width: number) => (url.startsWith('https://cdn.shopify.com/') ? `${url.split('?')[0]}?width=${width}` : thumbUrl(url, width))

interface Picture { url: string; name: string }
type Act = (body: Record<string, unknown>, opts?: { slow?: boolean; path?: string }) => Promise<boolean>

export default function RedesignPage({ post, index, groups, act, close, api = '/api/admin/instagram' }: { post: StudioPost; index: number; groups: ProjectPhotoGroup[]; act: Act; close: () => void; api?: string }) {
  const byUrl = useMemo(() => new Map(groups.flatMap((g) => g.photos.map((p) => [p.url, p] as const))), [groups])
  const [d, setD] = useState<PageDraft>(() => openPage(post.images[index]))
  const [at, setAt] = useState(0)
  const [saving, setSaving] = useState(false)
  const def = layoutDef(d.layout)!
  const isBrand = isBrandLayout(d.layout)
  const places = pagePlaces(d)
  const set = (patch: Partial<PageDraft>) => setD((x) => ({ ...x, ...patch }))
  const pick = (id: LayoutId) => { setD((x) => withTemplate(x, id)); setAt(0) }
  // The first look's pieces: what a template of pieces prints, and what the foot of a picture names.
  const lookPieces = (!isBrand && places[0] ? byUrl.get(places[0].url)?.pieces : null) ?? []
  const layout = pageLayout(d, lookPieces)
  const wants = pageWants(d, layout)

  /** Into the place she is on, then on to the next empty one. */
  const put = (p: { url: string; lookId?: string; brand?: string }) => {
    const next = places.map((x, i) => (i === at ? { ...p } : x))
    set({ ...(isBrand ? { brandPlaces: next } : { outfitPlaces: next }), ...(!isBrand && at === 0 ? { pieceIds: [] } : {}) })
    const empty = next.findIndex((x) => !x)
    if (empty >= 0) setAt(empty)
  }
  const clear = (i: number) => { const next = places.map((x, n) => (n === i ? null : x)); set(isBrand ? { brandPlaces: next } : { outfitPlaces: next }); setAt(i) }

  // The preview waits for her to stop, then is the page itself.
  const query = wants ? '' : `${api}/layout?${layoutQuery(layout)}`
  const [src, setSrc] = useState(query)
  const [failed, setFailed] = useState(false)
  useEffect(() => { const t = setTimeout(() => { setSrc(query); setFailed(false) }, 450); return () => clearTimeout(t) }, [query])

  // It opens below the pages, so it is brought to her.
  const panel = useRef<HTMLElement>(null)
  useEffect(() => { panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [])

  const save = async () => {
    setSaving(true)
    const ok = await act({ action: 'redesignSlide', postId: post.post_id, index, was: post.images[index]?.url ?? '', layout, pieceIds: d.pieceIds, photos: isBrand ? [] : places.filter((p) => !!p).map((p) => ({ url: p!.url, lookId: p!.lookId ?? byUrl.get(p!.url)?.lookId ?? '' })) }, { slow: true })
    setSaving(false)
    if (ok) close()
  }

  return (
    <section ref={panel} aria-label={`Redesign page ${index + 1}`} className="mt-6 scroll-mt-6 rounded-[14px] border border-[#0A0A0A] bg-[#FAFAF9] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[15px] tracking-[0.1em] text-[#0A0A0A]">REDESIGN PAGE {index + 1}</h3>
        <button type="button" className={SOFT} onClick={close}>CANCEL</button>
      </div>
      <div className="mt-5 grid gap-7 md:grid-cols-[minmax(220px,400px)_minmax(0,1fr)]">
        <div className="md:sticky md:top-6 md:self-start">
          {!src || failed
            ? <div className="flex aspect-[4/5] w-full items-center justify-center rounded-[10px] bg-[#F2F2F0] px-8 text-center text-[14px] normal-case text-[#6B6B6B]">{failed ? 'This page could not be drawn. Try another picture' : wants}</div>
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={src} alt="The page as it will post" onError={() => setFailed(true)} className="aspect-[4/5] w-full rounded-[10px] bg-[#F2F2F0] object-cover" />}
          <button type="button" className={`${DARK} mt-4 w-full`} disabled={!!wants || saving || failed} onClick={() => void save()}>{saving ? 'MAKING THE PAGE…' : 'USE THIS PAGE'}</button>
          <p className="mt-2 text-[13px] normal-case text-[#6B6B6B]" role="status">{wants ?? `It takes the place of page ${index + 1}. The caption is yours to check after.`}</p>
        </div>

        <div className="min-w-0 space-y-8">
          <div>
            <p className={HEAD}>1 · TEMPLATE</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" aria-pressed={!isBrand} className={CHIP(!isBrand)} onClick={() => isBrand && pick(d.lastOutfit)}>OUTFITS</button>
              <button type="button" aria-pressed={isBrand} className={CHIP(isBrand)} onClick={() => !isBrand && pick(d.lastBrand)}>A BRAND</button>
            </div>
            <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] items-start gap-x-3 gap-y-5">
              {(isBrand ? BRAND_LAYOUTS : LIVE_LAYOUTS.filter((l) => !l.ways && !l.brand && !l.wardrobe)).map((l) => (
                <button key={l.id} type="button" aria-pressed={l.id === d.layout} title={l.about} onClick={() => pick(l.id)} className="block min-w-0 text-left">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={layoutExample(l.id)} alt="" loading="lazy" className={`aspect-[4/5] w-full rounded-[8px] bg-[#F2F2F0] object-cover ${RING(l.id === d.layout)}`} />
                  <span className="mt-2 block text-[12px] leading-tight normal-case text-[#0A0A0A]">{l.label}</span>
                  <span className="mt-0.5 block text-[11px] leading-tight normal-case text-[#6B6B6B]">{l.brand ? `${l.photos} picture${l.photos === 1 ? '' : 's'}` : l.each ? '1 photo' : layoutNeeds(l).toLowerCase()}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className={HEAD}>2 · {isBrand ? 'BRAND AND PICTURES' : 'OUTFITS'}</p>
            {def.screen && (
              <div className="mt-3 flex flex-wrap gap-2">{screensFor(def).map((s) => <button key={s.id} type="button" aria-pressed={d.screen === s.id} className={CHIP(d.screen === s.id)} onClick={() => set({ screen: s.id })}>{s.label.toUpperCase()}</button>)}</div>
            )}
            {places.length > 0 && <>
              <p className={HINT}>{places.length > 1 ? 'Press the place you want to change, then choose what goes in it.' : def.pieces === 1 && !isBrand ? 'Choose the outfit the piece is from.' : 'Choose what goes on the page.'}</p>
              <div data-lenis-prevent className="mt-3 flex gap-3 overflow-x-auto p-1 pb-2">
                {places.map((p, i) => (
                  <div key={i} className="relative w-[84px] flex-shrink-0">
                    <button type="button" aria-pressed={at === i} aria-label={`Place ${i + 1}${p ? '' : ', empty'}`} onClick={() => setAt(i)} className={`block aspect-[3/4] w-full overflow-hidden rounded-[8px] ${p ? 'bg-white' : 'border border-dashed border-[#A8A8A4]'} ${RING(at === i)}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p ? <img src={small(p.url, 240)} alt="" className="h-full w-full object-cover" /> : <span className="text-[15px] text-[#6B6B6B]">{i + 1}</span>}
                    </button>
                    {p && <button type="button" aria-label={`Empty place ${i + 1}`} onClick={() => clear(i)} className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[14px] leading-none text-white">×</button>}
                  </div>
                ))}
              </div>
            </>}
            {isBrand
              ? <BrandPictures key={index} api={api} d={d} set={set} post={post} put={put} on={places.map((p) => p?.url ?? '')} many={def.id === 'brand-four' || def.id === 'brand-cover'} cutouts={def.pieces} />
              : places.length > 0 && <Outfits groups={groups} home={post.project_id} on={places.map((p) => p?.url ?? '')} put={(p) => put({ url: p.url, lookId: p.lookId })} />}
            {!isBrand && def.pieces > 0 && lookPieces.length > 0 && (
              <div className="mt-5">
                <p className="text-[13px] normal-case text-[#4A4E57]">{def.pieces === 1 ? 'Choose the piece' : `Choose up to ${def.pieces} of its pieces, or leave it to MYRA`}</p>
                <div className="mt-2 flex flex-wrap gap-2 p-1">
                  {lookPieces.map((p) => {
                    const n = d.pieceIds.indexOf(p.item_id)
                    return (
                      <button key={p.item_id} type="button" aria-pressed={n >= 0} title={[p.brand, p.name].filter(Boolean).join(' ')} onClick={() => set({ pieceIds: n >= 0 ? d.pieceIds.filter((x) => x !== p.item_id) : def.pieces === 1 ? [p.item_id] : [...d.pieceIds, p.item_id].slice(-def.pieces) })} className={`h-[84px] w-[72px] overflow-hidden rounded-[8px] bg-white ${RING(n >= 0)}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={small(p.image_url, 200)} alt={p.name} className="h-full w-full object-contain" />
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {(def.titleLabel || def.kickerLabel || def.captions) && (
            <div>
              <p className={HEAD}>3 · WORDS</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {def.titleLabel && !layout.captions.some((c) => c && def.id === 'brand-four') && <label className="block text-[12px] tracking-[0.1em] text-[#6B6B6B]">{def.titleLabel}<input className={`${INPUT} mt-1`} value={d.title} maxLength={44} onChange={(e) => set({ title: e.target.value })} /></label>}
                {def.kickerLabel && <label className="block text-[12px] tracking-[0.1em] text-[#6B6B6B]">{def.kickerLabel}<input className={`${INPUT} mt-1`} value={d.kicker} maxLength={40} placeholder="None" onChange={(e) => set({ kicker: e.target.value })} /></label>}
                {def.captions && [0, 1].map((i) => <label key={i} className="block text-[12px] tracking-[0.1em] text-[#6B6B6B]">{i ? 'CAPTION, LOWER ROW' : 'CAPTION, UPPER ROW'}<input className={`${INPUT} mt-1`} value={d.captions[i] ?? ''} maxLength={80} placeholder="First line / second line" onChange={(e) => set({ captions: [0, 1].map((n) => (n === i ? e.target.value : d.captions[n] ?? '')) })} /></label>)}
              </div>
              {def.id === 'brand-four' && layout.captions.some(Boolean) && <p className={HINT}>Each picture carries its own brand&rsquo;s name.</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/** Every outfit photograph there is, this post's project first. */
function Outfits({ groups, home, on, put }: { groups: ProjectPhotoGroup[]; home: string | null; on: string[]; put: (p: ProjectPhoto) => void }) {
  const [filter, setFilter] = useState('')
  const shown = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    return groups
      .map((g) => ({ ...g, photos: g.photos.filter((p) => !p.refused && (!words.length || words.every((w) => `${g.title} ${p.pieces.map((x) => `${x.brand ?? ''} ${x.name}`).join(' ')}`.toLowerCase().includes(w)))) }))
      .filter((g) => g.photos.length)
      .sort((a, b) => Number(b.projectId === home) - Number(a.projectId === home))
  }, [groups, filter, home])
  return (
    <div className="mt-4">
      <input className={`${INPUT} max-w-[380px]`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search by project, brand or piece" aria-label="Search the outfits" />
      <div data-lenis-prevent className="mt-3 max-h-[460px] space-y-5 overflow-y-auto p-1">
        {!shown.length && <p className="py-8 text-center text-[14px] normal-case text-[#6B6B6B]">No outfits match</p>}
        {shown.map((g) => (
          <div key={g.projectId}>
            <p className="mb-2 text-[12px] tracking-[0.1em] text-[#6B6B6B]">{g.title.toUpperCase()}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-3">
              {g.photos.map((p) => (
                <button key={p.key} type="button" aria-pressed={on.includes(p.url)} title={p.pieces.map((x) => [x.brand, x.name].filter(Boolean).join(' ')).join(' · ')} onClick={() => put(p)} className={`aspect-[3/4] overflow-hidden rounded-[8px] bg-[#F2F2F0] ${RING(on.includes(p.url))}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(p.url, 300)} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Any brand in the library, and its own pictures. `many`: the page can hold more than one brand. */
function BrandPictures({ api, d, set, post, put, on, many, cutouts }: { api: string; d: PageDraft; set: (p: Partial<PageDraft>) => void; post: StudioPost; put: (p: { url: string; brand: string }) => void; on: string[]; many: boolean; cutouts: number }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ brand_id: string; name: string }[] | null>(null)
  const [got, setGot] = useState<{ campaign: Picture[]; pieces: Picture[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const brand = d.brand
  // The brands already in the post, a press away.
  const inPost = useMemo(() => Array.from(new Set(post.images.flatMap((s) => (s.layout && isBrandLayout(s.layout.layout) && s.layout.layout !== 'brand-cover' ? (s.layout.captions.some(Boolean) ? s.layout.captions.filter(Boolean) : [s.layout.title]) : [])).filter(Boolean))), [post.images])
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return }
    let live = true
    const t = setTimeout(() => { fetch(`${api}/brands?q=${encodeURIComponent(q)}`).then((r) => r.json()).then((j) => { if (live) setFound(j.brands ?? []) }).catch(() => { if (live) setFound([]) }) }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [q, api])
  useEffect(() => {
    setGot(null); setError(null)
    if (!brand) return
    let live = true
    fetch(`${api}/brands?name=${encodeURIComponent(brand)}`).then(async (r) => ({ ok: r.ok, json: await r.json() }))
      .then(({ ok, json }) => { if (live) { if (ok) setGot(json); else setError(json?.error ?? 'Their pictures could not be read') } })
      .catch(() => { if (live) setError('Their pictures could not be read. Try again') })
    return () => { live = false }
  }, [brand, api])
  // A page about one brand starts again with the new one; a page of several only changes whose pictures are shown.
  const choose = (name: string) => {
    setQ(''); setFound(null)
    if (name === brand) return
    set(many ? { brand: name } : { brand: name, title: name, brandPlaces: [], cutouts: [] })
  }
  const grid = (list: Picture[], chosen: (p: Picture) => boolean, press: (p: Picture) => void) => (
    <div data-lenis-prevent className="mt-2 grid max-h-[340px] grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-3 overflow-y-auto p-1">
      {list.map((p) => (
        <button key={p.url} type="button" aria-pressed={chosen(p)} title={p.name || undefined} onClick={() => press(p)} className={`aspect-[4/5] overflow-hidden rounded-[8px] bg-white ${RING(chosen(p))}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={small(p.url, 240)} alt={p.name || 'Campaign picture'} loading="lazy" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none' }} className="h-full w-full object-cover" />
        </button>
      ))}
    </div>
  )
  const has = (p: Picture) => d.cutouts.some((c) => c.image === p.url)
  return (
    <div className="mt-4">
      <div className="relative max-w-[380px]">
        <input className={INPUT} value={q} onChange={(e) => setQ(e.target.value)} placeholder={brand ? `Showing ${brand}. Search for another brand` : 'Search for a brand'} aria-label="Search for a brand" />
        {found && (
          <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-[280px] overflow-y-auto rounded-[8px] border border-[#E2E0DB] bg-white shadow-lg">
            {found.map((b) => <button key={b.brand_id} type="button" className="block w-full px-3 py-2.5 text-left text-[14px] normal-case text-[#4A4E57] hover:bg-[#F2F2F0]" onClick={() => choose(b.name)}>{b.name}</button>)}
            {!found.length && <p className="px-3 py-2.5 text-[14px] normal-case text-[#6B6B6B]">No brand by that name in MYRA</p>}
          </div>
        )}
      </div>
      {many && inPost.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{inPost.map((n) => <button key={n} type="button" aria-pressed={n === brand} className={CHIP(n === brand)} onClick={() => choose(n)}>{n.toUpperCase()}</button>)}</div>}
      {brand && !got && !error && <p className={HINT}>Reading their shop…</p>}
      {error && <p className="mt-2 text-[13px] normal-case text-[#B83A3A]" role="alert">{error}</p>}
      {got && !got.campaign.length && !got.pieces.length && <p className={HINT}>Their shop gives no pictures MYRA can use. Try another brand</p>}
      {got && grid([...got.campaign, ...got.pieces].filter((p, i, a) => a.findIndex((x) => x.url === p.url) === i), (p) => on.includes(p.url), (p) => put({ url: p.url, brand }))}
      {got && cutouts > 0 && got.pieces.length > 0 && <>
        <p className="mt-5 text-[13px] normal-case text-[#4A4E57]">Choose up to {cutouts} pieces to lay on top. One photographed alone on a plain ground cuts out cleanly.</p>
        {grid(got.pieces, has, (p) => set({ cutouts: has(p) ? d.cutouts.filter((c) => c.image !== p.url) : [...d.cutouts, { image: p.url, name: p.name, brand, price: '' }].slice(-cutouts) }))}
      </>}
    </div>
  )
}

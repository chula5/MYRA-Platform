'use client'

// WRITING (Chloe, 2026-12-26): the text carousels she made before the studio, reworked with her
// photographs and the app, "as templates for draft posts… a section in the admin for writing
// style text". Every carousel is here whole; press one to change any words, picture or screen, or
// have MYRA write it again, then one press makes it a draft in POSTS.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { PhotoPiece, ProjectPhotoGroup } from '@/lib/review-photos'
import { APP_GROUNDS, APP_VIEWS, appSlideQuery, type AppGround } from '@/lib/instagram-studio/app-views'
import { cleanLayout, layoutDef, layoutPicked, layoutQuery } from '@/lib/instagram-studio/layouts'
import { SILVER_CSS } from '@/lib/instagram-studio/silver'
import { PHONE_GROUNDS, cleanPhone, phoneQuery, type PhoneAsset, type PhoneGround, type PhoneLibrary } from '@/lib/instagram-studio/phone-slide'
import { WRITING_POSTS, withWords, wordLimits, wordsOf, writingExample, type WritingPost, type WritingSlide } from '@/lib/instagram-studio/writing'

const API = '/api/admin/instagram'
const BTN = 'px-5 py-3 text-[13px] tracking-[0.1em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white`
const PILL = 'rounded-full border border-[#0A0A0A] bg-white px-3.5 py-2 text-[12px] tracking-[0.08em] text-[#0A0A0A] transition-colors hover:bg-[#0A0A0A] hover:text-white'
const FIELD = 'w-full rounded-[8px] border border-[#C9C7C2] bg-white px-3 py-2.5 text-[14px] text-[#0A0A0A] placeholder:text-[#6B6B6B] focus:border-[#0A0A0A] focus:outline-none'
const HEAD = 'text-[13px] tracking-[0.12em] text-[#0A0A0A]'

/** A slide on the page: what it was written as, so an untouched one shows its saved picture. */
interface Working { key: string; slide: WritingSlide; saved: string; was: string }
type Picking = { key: string; what: 'photo' | 'screen' | 'picture'; at: number } | null

const drawnAt = (s: WritingSlide) => ('phone' in s ? `${API}/phones?${phoneQuery(cleanPhone(s.phone))}` : 'layout' in s ? `${API}/layout?${layoutQuery(s.layout)}` : `${API}/app-slide?${appSlideQuery(s.app)}`)
const open = (p: WritingPost): Working[] => p.slides.map((slide, i) => ({ key: `${p.id}-${i}`, slide, saved: writingExample(p.id, i), was: JSON.stringify(slide) }))

function useSettled<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}

/** The slide as it will post. The last good picture stays up while the next is drawn. */
function Shown({ w, n }: { w: Working; n: number }) {
  const now = JSON.stringify(w.slide), settled = useSettled(now, 600)
  const src = settled === w.was ? w.saved : drawnAt(JSON.parse(settled) as WritingSlide)
  const [up, setUp] = useState(w.saved)
  const [failed, setFailed] = useState('')
  const drawing = now !== settled || (src !== up && failed !== src)
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[12px] bg-[#F2F2F0]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={up} alt={`Slide ${n}: ${wordsOf(w.slide).title.toLowerCase() || 'the pieces'}`} className="h-full w-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src !== up && failed !== src && <img key={src} src={src} alt="" className="hidden" onLoad={() => { setUp(src); setFailed('') }} onError={() => setFailed(src)} />}
      {drawing && <p className="absolute inset-x-0 bottom-0 bg-white px-3 py-2 text-center text-[13px] text-[#0A0A0A]">Drawing it…</p>}
      {failed === src && !drawing && <p role="alert" className="absolute inset-x-0 bottom-0 bg-white px-3 py-2 text-center text-[13px] text-[#B83A3A]">That could not be drawn. Change something to try again</p>}
    </div>
  )
}

/** Her project photographs, or the saved screens or pictures, to put on a slide. */
function Picker({ what, groups, library, error, choose, close }: { what: 'photo' | 'screen' | 'picture'; groups: ProjectPhotoGroup[]; library: PhoneLibrary | null; error: string | null; choose: (c: { url: string; lookId?: string; pieces?: PhotoPiece[]; asset?: PhoneAsset }) => void; close: () => void }) {
  const [filter, setFilter] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  const words = filter.trim().toLowerCase()
  const all = useMemo(() => (what === 'photo'
    ? groups.flatMap((g) => g.photos.filter((p) => !p.refused).map((p) => ({ key: p.key, url: p.url, label: g.title, find: `${g.title} ${p.pieces.map((x) => `${x.brand ?? ''} ${x.name}`).join(' ')}`.toLowerCase(), lookId: p.lookId, pieces: p.pieces, asset: undefined as PhoneAsset | undefined })))
    : (what === 'screen' ? library?.screens ?? [] : library?.pictures ?? []).map((a) => ({ key: a.id, url: a.url, label: a.label, find: `${a.group} ${a.label}`.toLowerCase(), lookId: undefined, pieces: undefined, asset: a }))), [what, groups, library])
  const shown = words ? all.filter((x) => words.split(/\s+/).every((t) => x.find.includes(t))) : all
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 sm:p-8" onClick={close}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={what === 'screen' ? 'Choose an app screen' : 'Choose a photograph'} tabIndex={-1} className="flex max-h-full w-full max-w-[1500px] flex-col rounded-[16px] bg-white outline-none" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
        <div className="flex items-center gap-4 border-b border-[#E2E0DB] p-5">
          <p className={HEAD}>{what === 'screen' ? 'CHOOSE AN APP SCREEN' : what === 'picture' ? 'CHOOSE A WARDROBE PICTURE' : 'CHOOSE AN OUTFIT PHOTO'}</p>
          <input className={`${FIELD} normal-case max-w-[320px]`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search" aria-label="Search" />
          <button type="button" className="ml-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#0A0A0A] text-[18px] text-white" aria-label="Close" onClick={close}>×</button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-4 overflow-y-auto p-5" data-lenis-prevent>
          {shown.map((x) => (
            <button key={x.key} type="button" className="text-left" onClick={() => choose(x)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(x.url, 320)} alt="" loading="lazy" className={`w-full rounded-[8px] bg-[#111] object-cover ${what === 'screen' ? 'aspect-[9/19] object-top' : 'aspect-[3/4]'}`} />
              <span className="mt-1.5 block truncate text-[12px] normal-case text-[#0A0A0A]">{x.label}</span>
            </button>
          ))}
          {!shown.length && <p className="col-span-full py-10 text-center text-[14px] normal-case text-[#0A0A0A]">{error ?? (what !== 'photo' && !library ? 'Opening the saved pictures…' : 'Nothing matches that')}</p>}
        </div>
      </div>
    </div>
  )
}

export default function WritingTab({ groups, onState, openPosts }: { groups: ProjectPhotoGroup[]; onState: (json: any) => void; openPosts: () => void }) {
  const [post, setPost] = useState<WritingPost | null>(null)
  const [slides, setSlides] = useState<Working[]>([])
  const [caption, setCaption] = useState('')
  const [steer, setSteer] = useState('')
  const [picking, setPicking] = useState<Picking>(null)
  const [library, setLibrary] = useState<PhoneLibrary | null>(null)
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'' | 'words' | 'create'>('')
  const [error, setError] = useState<string | null>(null)
  // What was there before MYRA wrote it again, so one press brings it back.
  const [before, setBefore] = useState<{ slides: Working[]; caption: string } | null>(null)
  // Which look each photograph she swapped in belongs to.
  const looks = useRef(new Map<string, string>())

  const start = (p: WritingPost) => { setPost(p); setSlides(open(p)); setCaption(p.caption); setSteer(''); setBefore(null); setError(null); window.scrollTo({ top: 0 }) }
  const change = (key: string, to: (s: WritingSlide) => WritingSlide) => setSlides((all) => all.map((w) => (w.key === key ? { ...w, slide: to(w.slide) } : w)))
  const move = (i: number, by: -1 | 1) => setSlides((all) => { const next = [...all]; const [w] = next.splice(i, 1); next.splice(i + by, 0, w); return next })
  const pick = useCallback((to: Picking) => {
    setPicking(to)
    if (to && to.what !== 'photo' && !library) {
      setLibraryError(null)
      fetch(`${API}/phones`, { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(); setLibrary(j) }).catch(() => setLibraryError('The saved pictures could not be opened. Close this and try again'))
    }
  }, [library])

  const send = async (action: 'words' | 'create') => {
    if (!post || busy) return
    setBusy(action); setError(null)
    try {
      const r = await fetch(`${API}/writing`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, name: post.name, slides: slides.map((w) => w.slide), caption, steer, looks: Array.from(looks.current, ([url, lookId]) => ({ url, lookId })) }) })
      const json = await r.json().catch(() => ({}))
      if (!r.ok || json?.error) { setError(json?.error || 'That did not go through. Try again'); return }
      if (action === 'create') { onState(json); setPost(null); openPosts(); return }
      setBefore({ slides, caption })
      setSlides((all) => all.map((w, i) => ({ ...w, slide: withWords(w.slide, json.words.slides[i]) })))
      if (json.words.caption) setCaption(json.words.caption)
    } catch {
      setError(action === 'create' ? 'The connection dropped. Look in POSTS before making it again' : 'That did not go through. Try again')
    } finally {
      setBusy('')
    }
  }

  const chosen = (c: { url: string; lookId?: string; pieces?: PhotoPiece[]; asset?: PhoneAsset }) => {
    if (!picking) return
    const { what, at } = picking
    if (c.lookId) looks.current.set(c.url, c.lookId)
    change(picking.key, (s) => {
      if ('phone' in s) {
        if (what === 'screen') return { phone: { ...s.phone, screen: c.url } }
        const slot = c.asset?.slot ?? null
        // A picture without a phone in it stands alone; one with a phone keeps the screen that was there.
        return { phone: { ...s.phone, picture: c.url, slot, screen: slot ? s.phone.screen ?? library?.screens[0]?.url ?? null : null } }
      }
      if (!('layout' in s)) return s
      const def = layoutDef(s.layout.layout)
      return { layout: cleanLayout({ ...s.layout, photos: s.layout.photos.map((u, i) => (i === at ? c.url : u)), ...(def?.pieces && c.pieces ? { pieces: layoutPicked(def, c.pieces) } : {}) }) }
    })
    setPicking(null)
  }

  if (!post) {
    return (
      <div>
        <p className="mb-8 max-w-[760px] text-[15px] normal-case leading-relaxed text-[#0A0A0A]">Carousels carried by their words, with your photographs and the app behind them. Press one to change anything on it and make it a draft.</p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,520px),1fr))] gap-x-8 gap-y-12">
          {WRITING_POSTS.map((p) => (
            <button key={p.id} type="button" className="group text-left" onClick={() => start(p)}>
              <span className="grid grid-cols-4 gap-1.5 overflow-hidden rounded-[12px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.slides.map((_, i) => <img key={i} src={writingExample(p.id, i)} alt="" loading="lazy" className={i === 0 ? 'col-span-2 row-span-2 aspect-[4/5] h-full w-full object-cover' : i < 5 ? 'aspect-[4/5] w-full object-cover' : 'hidden'} />)}
              </span>
              <span className="mt-3 flex items-center gap-4">
                <span className="min-w-0">
                  <span className="block text-[17px] font-bold normal-case text-[#0A0A0A]">{p.name}</span>
                  <span className="mt-0.5 block text-[14px] normal-case text-[#0A0A0A]">{p.about}</span>
                </span>
                <span className="ml-auto flex-shrink-0 rounded-full border border-[#0A0A0A] px-4 py-2.5 text-[12px] tracking-[0.1em] text-[#0A0A0A] transition-colors group-hover:bg-[#0A0A0A] group-hover:text-white">USE THIS · {p.slides.length} SLIDES</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <button type="button" className={BTN_LINE} disabled={!!busy} onClick={() => setPost(null)}>← ALL CAROUSELS</button>
        <p className="text-[20px] font-bold normal-case text-[#0A0A0A]">{post.name}</p>
        <button type="button" className={`${BTN_DARK} ml-auto`} disabled={!!busy || !slides.length} onClick={() => void send('create')}>{busy === 'create' ? 'MAKING THE DRAFT…' : 'MAKE IT A DRAFT'}</button>
      </div>
      {error && <p role="alert" className="mb-5 rounded-[10px] border border-[#B83A3A] px-4 py-3 text-[14px] normal-case text-[#B83A3A]">{error}</p>}

      <div className="mb-8 grid gap-5 rounded-[14px] border border-[#E2E0DB] p-5 lg:grid-cols-2">
        <div>
          <label className={HEAD} htmlFor="writing-steer">WRITE IT AGAIN</label>
          <textarea id="writing-steer" className={`${FIELD} mt-2 normal-case`} rows={3} maxLength={400} value={steer} onChange={(e) => setSteer(e.target.value)} placeholder="Funnier, about coats, shorter lines… or leave it empty for another version" />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={BTN_LINE} disabled={!!busy || !slides.length} onClick={() => void send('words')}>{busy === 'words' ? 'WRITING…' : 'NEW WORDS'}</button>
            {before && <button type="button" className={BTN_LINE} disabled={!!busy} onClick={() => { setSlides(before.slides); setCaption(before.caption); setBefore(null) }}>PUT THE OLD WORDS BACK</button>}
          </div>
        </div>
        <div>
          <label className={HEAD} htmlFor="writing-caption">CAPTION</label>
          <textarea id="writing-caption" className={`${FIELD} mt-2 normal-case leading-relaxed`} rows={5} maxLength={2200} value={caption} onChange={(e) => setCaption(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-x-6 gap-y-10">
        {slides.map((w, i) => {
          const s = w.slide, on = wordsOf(s), most = wordLimits(s), def = 'layout' in s ? layoutDef(s.layout.layout) : null
          return (
            <div key={w.key}>
              <div className="relative">
                <Shown w={w} n={i + 1} />
                {slides.length > 1 && <button type="button" aria-label={`Take slide ${i + 1} out`} disabled={!!busy} className="absolute -right-2 -top-2 flex h-9 w-9 items-center justify-center rounded-full bg-[#0A0A0A] text-[18px] leading-none text-white hover:opacity-80 disabled:opacity-40" onClick={() => setSlides((all) => all.filter((x) => x.key !== w.key))}>×</button>}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <span className="text-[13px] text-[#0A0A0A]">{i + 1} of {slides.length}</span>
                <button type="button" className={`${PILL} ml-auto disabled:opacity-30`} disabled={i === 0 || !!busy} aria-label={`Move slide ${i + 1} earlier`} onClick={() => move(i, -1)}>←</button>
                <button type="button" className={`${PILL} disabled:opacity-30`} disabled={i === slides.length - 1 || !!busy} aria-label={`Move slide ${i + 1} later`} onClick={() => move(i, 1)}>→</button>
              </div>
              {on.has && <div className="mt-2 space-y-2">
                <textarea rows={2} className={`${FIELD} resize-none font-bold uppercase`} value={on.title} maxLength={most.title} disabled={!!busy} onChange={(e) => change(w.key, (x) => withWords(x, { title: e.target.value }))} placeholder="Title" aria-label={`Slide ${i + 1} title`} />
                <textarea rows={2} className={`${FIELD} resize-none uppercase`} value={on.small} maxLength={most.small} disabled={!!busy} onChange={(e) => change(w.key, (x) => withWords(x, { small: e.target.value }))} placeholder="Small line under it" aria-label={`Slide ${i + 1} small line`} />
              </div>}
              <div className="mt-2 flex flex-wrap gap-2">
                {'phone' in s && s.phone.picture && <button type="button" className={PILL} disabled={!!busy} onClick={() => pick({ key: w.key, what: 'picture', at: 0 })}>CHANGE PICTURE</button>}
                {'phone' in s && s.phone.screen && <button type="button" className={PILL} disabled={!!busy} onClick={() => pick({ key: w.key, what: 'screen', at: 0 })}>CHANGE SCREEN</button>}
                {'layout' in s && !def?.ways && s.layout.photos.map((u, at) => (
                  s.layout.photos.length === 1
                    ? <button key={at} type="button" className={PILL} disabled={!!busy} onClick={() => pick({ key: w.key, what: 'photo', at })}>CHANGE OUTFIT</button>
                    // eslint-disable-next-line @next/next/no-img-element
                    : <button key={at} type="button" disabled={!!busy} aria-label={`Change outfit ${at + 1}`} title="Change this outfit" className="overflow-hidden rounded-[6px] ring-offset-2 hover:ring-2 hover:ring-[#0A0A0A]" onClick={() => pick({ key: w.key, what: 'photo', at })}><img src={thumbUrl(u, 120)} alt="" className="h-14 w-10 object-cover" /></button>
                ))}
              </div>
              {'layout' in s && !def?.ways && s.layout.photos.length > 1 && <p className="mt-1.5 text-[12px] normal-case text-[#0A0A0A]">Press an outfit to change it</p>}
              {'phone' in s && (s.phone.framed || !s.phone.picture) && <div className="mt-3 flex items-center gap-2.5" role="group" aria-label="Colour">
                {(Object.keys(PHONE_GROUNDS) as PhoneGround[]).map((g) => <button key={g} type="button" aria-label={g === 'grey' ? 'silver' : g} aria-pressed={s.phone.ground === g} disabled={!!busy} style={{ background: g === 'grey' ? SILVER_CSS : PHONE_GROUNDS[g] }} className={`h-8 w-8 rounded-full border border-[#C9C7C2] ${s.phone.ground === g ? 'ring-2 ring-[#0A0A0A] ring-offset-2' : ''}`} onClick={() => change(w.key, (x) => ('phone' in x ? { phone: { ...x.phone, ground: g } } : x))} />)}
              </div>}
              {'app' in s && <>
                <select className={`${FIELD} mt-2 normal-case`} value={s.app.view ?? ''} disabled={!!busy} aria-label="What the phone shows" onChange={(e) => change(w.key, (x) => ('app' in x ? { app: { ...x.app, view: e.target.value } } : x))}>
                  {APP_VIEWS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
                <div className="mt-3 flex items-center gap-2.5" role="group" aria-label="Colour">
                  {(Object.keys(APP_GROUNDS) as AppGround[]).map((g) => <button key={g} type="button" aria-label={g === 'grey' ? 'silver' : g} aria-pressed={s.app.ground === g} disabled={!!busy} style={{ background: g === 'grey' ? SILVER_CSS : APP_GROUNDS[g].colour }} className={`h-8 w-8 rounded-full border border-[#C9C7C2] ${s.app.ground === g ? 'ring-2 ring-[#0A0A0A] ring-offset-2' : ''}`} onClick={() => change(w.key, (x) => ('app' in x ? { app: { ...x.app, ground: g } } : x))} />)}
                </div>
              </>}
            </div>
          )
        })}
      </div>
      {picking && <Picker what={picking.what} groups={groups} library={library} error={libraryError} choose={chosen} close={() => setPicking(null)} />}
    </div>
  )
}

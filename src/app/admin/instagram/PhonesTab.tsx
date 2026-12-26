'use client'

// PHONE SCREENS (Chloe, 2026-12-26): "add them to a page on the Instagram admin area… save these
// mobile photo ones as options as well, and they can be used throughout". Her wardrobe pictures
// and her app screens, saved; a page is one of each, with where the phone stands and the words.
// Several pages make a carousel, or go on the end of a draft she already has.
// PhoneEditor is the same choices for a page already on a post.
// PICTURE + WORDS is the same tab with `art` on: her art pictures, a line or the logo, no phone.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import { CAROUSEL_LIMIT, type StudioPost } from '@/lib/instagram-studio/types'
import { ART_START, PHONE_GROUNDS, PHONE_PLACES, PHONE_START, SCREEN_GROUPS, SMALL_MOST, WORD_PLACES, cleanPhone, phoneQuery, phoneWants, type PhoneAsset, type PhoneGround, type PhoneIdea, type PhoneInk, type PhoneLibrary, type PhoneLogo, type PhoneSlide } from '@/lib/instagram-studio/phone-slide'
import { SILVER_CSS } from '@/lib/instagram-studio/silver'

const API = '/api/admin/instagram/phones'
type Shelf = keyof PhoneLibrary
const BTN = 'px-4 py-2.5 text-[12px] tracking-[0.12em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white`
const CHIP = (on: boolean) => `rounded-full border px-4 py-2 text-[12px] tracking-[0.1em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#C9C7C2] bg-white text-[#0A0A0A] hover:border-[#0A0A0A]'}`
const INPUT = 'w-full rounded-[8px] border border-[#C9C7C2] bg-white px-3 py-2.5 text-[14px] uppercase text-[#0A0A0A] placeholder:text-[#8A8A86] focus:border-[#0A0A0A] focus:outline-none'
const HEAD = 'text-[13px] tracking-[0.12em] text-[#0A0A0A]'
const RING = (on: boolean) => (on ? 'ring-[3px] ring-[#0A0A0A] ring-offset-2' : 'hover:ring-2 hover:ring-[#A8A8A4] hover:ring-offset-2')

/** Vercel refuses a request over 4.5MB. Sharp enough still for a page 1080 wide. */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 2868 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9)) ?? file
  } catch { return file } finally { URL.revokeObjectURL(url) }
}

function useSettled<T>(value: T, ms: number): T {
  const [v, set] = useState(value)
  useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}

function useLibrary() {
  const [library, setLibrary] = useState<PhoneLibrary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const read = useCallback(async () => {
    setError(null)
    try {
      const r = await fetch(API, { cache: 'no-store' })
      const json = await r.json()
      if (r.ok) setLibrary(json); else setError(json?.error || 'The saved pictures could not be read')
    } catch { setError('The saved pictures could not be read') }
  }, [])
  useEffect(() => { void read() }, [read])
  return { library, setLibrary, error, setError, read }
}

const nameOf = (l: PhoneLibrary | null, url: string | null) => l?.screens.find((s) => s.url === url)?.label ?? ''

/** Everything about one page. The picture of it is the parent's. */
function Choices({ page, set, lib }: { page: PhoneSlide; set: (over: Partial<PhoneSlide>) => void; lib: ReturnType<typeof useLibrary> }) {
  const { library, setLibrary, error, setError, read } = lib
  const [group, setGroup] = useState('All')
  const [adding, setAdding] = useState<Shelf | null>(null)
  const [tidy, setTidy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const kind = useRef<Shelf>('screens')
  const groups = useMemo(() => SCREEN_GROUPS.filter((g) => library?.screens.some((s) => s.group === g)), [library])
  const behind: Shelf = page.art ? 'art' : 'pictures'
  const shown = library?.screens.filter((s) => group === 'All' || s.group === group) ?? []

  const add = async (files: File[]) => {
    const k = kind.current
    setAdding(k); setError(null)
    try {
      for (const f of files) {
        const form = new FormData()
        form.set('kind', k)
        form.set('file', new File([await shrink(f)], 'picture.jpg', { type: 'image/jpeg' }))
        form.set('group', k === 'screens' ? (group === 'All' ? 'Other' : group) : 'Pictures')
        form.set('label', f.name.replace(/\.[^.]+$/, ''))
        const r = await fetch(API, { method: 'POST', body: form })
        const json = await r.json().catch(() => ({}))
        if (!r.ok || !json.asset) { setError(json?.error || 'That picture could not be saved. Try again'); break }
        setLibrary((l) => (l ? { ...l, [k]: [json.asset, ...l[k]] } : l))
        set(k === 'screens' ? { screen: json.asset.url } : { picture: json.asset.url, slot: null })
      }
    } catch { setError('That picture could not be saved. Try again') } finally { setAdding(null) }
  }
  const hide = async (k: Shelf, a: PhoneAsset) => {
    setLibrary((l) => (l ? { ...l, [k]: l[k].filter((x) => x.id !== a.id) } : l))
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'hide', id: a.id }) }).catch(() => null)
    if (!r?.ok) { setError('That could not be removed. Try again'); void read() }
  }
  const pick = (k: Shelf) => { kind.current = k; file.current?.click() }
  const cross = (k: Shelf, a: PhoneAsset) => tidy && (
    <button type="button" aria-label={`Remove ${a.label}`} onClick={() => void hide(k, a)} className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A0A0A] shadow-md hover:bg-[#0A0A0A] hover:text-white">
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
    </button>
  )

  return (
    <div className="min-w-0 space-y-9">
      <input ref={file} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) void add(f) }} />
      {error && <p role="alert" className="rounded-[10px] border border-[#B83A3A] px-4 py-3 text-[13px] normal-case text-[#B83A3A]">{error} <button type="button" className="ml-2 underline" onClick={() => void read()}>Read them again</button></p>}

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className={HEAD}>{page.art ? 'YOUR PICTURES' : 'THE PICTURE BEHIND'}</h2>
          <button type="button" className={BTN_LINE} disabled={!!adding} onClick={() => pick(behind)}>{adding === behind ? 'SAVING…' : 'ADD PICTURES'}</button>
          <button type="button" aria-pressed={tidy} className={CHIP(tidy)} onClick={() => setTidy((t) => !t)}>{tidy ? 'DONE' : 'REMOVE SOME'}</button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-4">
          {(library?.[behind] ?? []).map((a) => (
            <div key={a.id} className="relative">
              <button type="button" aria-pressed={page.picture === a.url} title={a.label} onClick={() => set({ picture: a.url, slot: a.slot ?? null })} className={`block w-full overflow-hidden rounded-[10px] ${RING(page.picture === a.url)}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(a.url, 320)} alt={a.label} loading="lazy" className="aspect-[4/5] w-full bg-[#F2F2F0] object-cover" />
              </button>
              {cross(behind, a)}
            </div>
          ))}
          {!page.art && (Object.keys(PHONE_GROUNDS) as PhoneGround[]).map((g) => (
            <button key={g} type="button" aria-pressed={!page.picture && page.ground === g} onClick={() => set({ picture: null, slot: null, ground: g })} style={{ background: g === 'grey' ? SILVER_CSS : PHONE_GROUNDS[g] }}
              className={`flex aspect-[4/5] items-end rounded-[10px] border border-[#E2E0DB] p-3 text-[12px] tracking-[0.1em] ${g === 'black' || g === 'rose' ? 'text-white' : 'text-[#0A0A0A]'} ${RING(!page.picture && page.ground === g)}`}>{g === 'grey' ? 'SILVER' : g.toUpperCase()}</button>
          ))}
        </div>
        {!library && !error && <p className="mt-3 text-[13px] normal-case text-[#0A0A0A]">Reading your saved pictures…</p>}
      </section>

      {!page.art && <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className={`${HEAD} mr-1`}>THE SCREEN ON THE PHONE</h2>
          <button type="button" className={BTN_LINE} disabled={!!adding} onClick={() => pick('screens')}>{adding === 'screens' ? 'SAVING…' : 'ADD SCREENS'}</button>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {['All', ...groups].map((g) => <button key={g} type="button" aria-pressed={group === g} className={CHIP(group === g)} onClick={() => setGroup(g)}>{g.toUpperCase()}</button>)}
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-4">
          {!page.slot && <button type="button" aria-pressed={!page.screen} onClick={() => set({ screen: null })} className="block text-left">
            <span className={`flex aspect-[1320/2868] w-full items-center justify-center rounded-[14px] border border-[#C9C7C2] bg-white px-2 text-center text-[12px] tracking-[0.1em] text-[#0A0A0A] ${RING(!page.screen)}`}>NO PHONE</span>
          </button>}
          {shown.map((a) => (
            <div key={a.id} className="relative">
              <button type="button" aria-pressed={page.screen === a.url} onClick={() => set({ screen: a.url })} className="block w-full text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(a.url, 320)} alt="" loading="lazy" className={`aspect-[1320/2868] w-full rounded-[14px] bg-[#F2F2F0] object-cover object-top ${RING(page.screen === a.url)}`} />
                <span className="mt-2 block text-[12px] normal-case leading-snug text-[#0A0A0A]">{a.label}</span>
              </button>
              {cross('screens', a)}
            </div>
          ))}
        </div>
      </section>}
    </div>
  )
}

const SLIDE = (label: string, value: number, min: number, max: number, on: (n: number) => void) => (
  <label className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-3 text-[12px] tracking-[0.08em] text-[#0A0A0A]">{label}
    <input type="range" min={min} max={max} step={0.5} value={value} onChange={(e) => on(Number(e.target.value))} className="w-full accent-[#0A0A0A]" /></label>
)

/** Different words for the page, written from the picture and the screen on it. Pressing one puts it on. */
function Ideas({ page, set, caption, setCaption, screenName }: { page: PhoneSlide; set: (over: Partial<PhoneSlide>) => void; caption: string; setCaption: (c: string) => void; screenName: string }) {
  const [ideas, setIdeas] = useState<PhoneIdea[]>([])
  const [shown, setShown] = useState<string[]>([])
  const [steer, setSteer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const about = `${page.picture}|${page.screen}`
  const now = useRef(about)
  // Ideas belong to the pictures they were written from.
  useEffect(() => { now.current = about; setIdeas([]); setShown([]); setError(null) }, [about])
  const ask = async () => {
    setBusy(true); setError(null)
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'ideas', slide: cleanPhone(page), screen: screenName, shown, steer }) })
      const json = await r.json().catch(() => ({}))
      if (now.current !== about) return
      if (!r.ok || !json.ideas?.length) { setError(json?.error || 'The ideas could not be written. Try again'); return }
      setIdeas(json.ideas)
      setShown((x) => [...x, ...json.ideas.map((i: PhoneIdea) => i.title)])
    } catch { setError('The ideas could not be written. Try again') } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input className="min-w-0 flex-1 rounded-[8px] border border-[#C9C7C2] bg-white px-3 py-2.5 text-[14px] normal-case text-[#0A0A0A] placeholder:text-[#6B6B6B] focus:border-[#0A0A0A] focus:outline-none" value={steer} maxLength={200} onChange={(e) => setSteer(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !busy && !phoneWants(page)) void ask() }} placeholder="Any direction? e.g. funnier" aria-label="Direction for the caption ideas" />
        <button type="button" className={BTN_DARK} disabled={busy || !!phoneWants(page)} onClick={() => void ask()}>{busy ? 'WRITING…' : ideas.length ? 'SIX MORE' : page.art ? 'LINE IDEAS' : 'CAPTION IDEAS'}</button>
      </div>
      {error && <p role="alert" className="text-[13px] normal-case text-[#B83A3A]">{error}</p>}
      {ideas.map((i) => {
        const on = page.title === i.title && caption === i.caption
        return (
          <button key={i.title} type="button" aria-pressed={on} onClick={() => { set({ title: i.title, small: i.small }); setCaption(i.caption) }} className={`block w-full rounded-[12px] border bg-white px-4 py-3 text-left text-[#0A0A0A] transition-colors ${on ? 'border-[#0A0A0A] ring-1 ring-[#0A0A0A]' : 'border-[#C9C7C2] hover:border-[#0A0A0A]'}`}>
            <span className="block text-[14px] font-bold tracking-[0.04em]">{i.title}</span>
            {i.small && <span className="block text-[13px] tracking-[0.04em]">{i.small}</span>}
            <span className="mt-1.5 block text-[13px] normal-case leading-snug">{i.caption}</span>
          </button>
        )
      })}
      <label className="block text-[12px] tracking-[0.08em] text-[#0A0A0A]">CAPTION UNDER THE POST
        <textarea className="mt-1.5 w-full rounded-[8px] border border-[#C9C7C2] bg-white px-3 py-2.5 text-[14px] normal-case leading-relaxed text-[#0A0A0A] placeholder:text-[#6B6B6B] focus:border-[#0A0A0A] focus:outline-none" rows={3} maxLength={2200} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Leave empty and MYRA writes it" />
      </label>
    </div>
  )
}

/** The words and the places: small enough to stand beside the picture of the page. */
function Setting({ page, set, ...words }: { page: PhoneSlide; set: (over: Partial<PhoneSlide>) => void; caption: string; setCaption: (c: string) => void; screenName: string }) {
  const [fine, setFine] = useState(false)
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <input className={`${INPUT} font-bold`} value={page.title} maxLength={60} onChange={(e) => set({ title: e.target.value })} placeholder={page.art ? 'The line on the picture' : 'Title'} aria-label={page.art ? 'The line on the picture' : 'Title'} />
        <input className={INPUT} value={page.small} maxLength={SMALL_MOST} onChange={(e) => set({ small: e.target.value })} placeholder={page.art ? 'Small line under it, if you want one' : 'Small line under it ( / starts a new line)'} aria-label="Small line under it" />
      </div>
      <Ideas page={page} set={set} {...words} />
      {page.screen && !page.slot && <div className="flex flex-wrap items-center gap-2"><span className="w-[60px] text-[12px] tracking-[0.08em] text-[#0A0A0A]">PHONE</span>
        {(Object.keys(PHONE_PLACES) as (keyof typeof PHONE_PLACES)[]).map((k) => <button key={k} type="button" aria-pressed={Math.abs(page.x - PHONE_PLACES[k]) < 6} className={CHIP(Math.abs(page.x - PHONE_PLACES[k]) < 6)} onClick={() => set({ x: PHONE_PLACES[k] })}>{k.toUpperCase()}</button>)}
      </div>}
      <div className="flex flex-wrap items-center gap-2"><span className="w-[60px] text-[12px] tracking-[0.08em] text-[#0A0A0A]">LOGO</span>
        {((page.art ? ['none', 'small', 'big'] : ['none', 'small']) as PhoneLogo[]).map((k) => <button key={k} type="button" aria-pressed={page.logo === k} className={CHIP(page.logo === k)} onClick={() => set({ logo: k })}>{k === 'none' ? 'NO LOGO' : page.art ? k.toUpperCase() : 'MYRA LOGO'}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2"><span className="w-[60px] text-[12px] tracking-[0.08em] text-[#0A0A0A]">WORDS</span>
        <button type="button" aria-pressed={page.best} className={CHIP(page.best)} onClick={() => set({ best: true, centre: false })}>BEST SPOT</button>
        {page.art && <button type="button" aria-pressed={page.centre} className={CHIP(page.centre)} onClick={() => set({ centre: true, best: false, wordsY: 50 })}>MIDDLE</button>}
        {(Object.keys(WORD_PLACES) as (keyof typeof WORD_PLACES)[]).map((k) => { const on = !page.best && !page.centre && page.wordsX === WORD_PLACES[k].wordsX && page.wordsY === WORD_PLACES[k].wordsY; return <button key={k} type="button" aria-pressed={on} className={CHIP(on)} onClick={() => set({ ...WORD_PLACES[k], best: false, centre: false })}>{k.toUpperCase()}</button> })}
      </div>
      {page.picture && !page.art && <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={page.framed} className={CHIP(page.framed)} onClick={() => set({ framed: !page.framed, ...(page.framed ? {} : { big: true }) })}>WORDS ABOVE THE PICTURE</button>
        {page.framed && (Object.keys(PHONE_GROUNDS) as PhoneGround[]).map((g) => <button key={g} type="button" aria-pressed={page.ground === g} className={CHIP(page.ground === g)} onClick={() => set({ ground: g })}>{g.toUpperCase()}</button>)}
      </div>}
      <button type="button" aria-expanded={fine} className={CHIP(fine)} onClick={() => setFine((f) => !f)}>MOVE THINGS EXACTLY</button>
      {fine && (
        <div className="space-y-3 rounded-[12px] border border-[#E2E0DB] p-4">
          {page.screen && !page.slot && <>{SLIDE('PHONE ACROSS', page.x, 10, 90, (x) => set({ x }))}{SLIDE('PHONE DOWN', page.y, -10, 80, (y) => set({ y }))}{SLIDE('PHONE SIZE', page.size, 20, 60, (size) => set({ size }))}</>}
          {page.logo === 'big' && SLIDE('LOGO DOWN', page.logoY, 5, 95, (logoY) => set({ logoY }))}
          {!page.centre && SLIDE('WORDS ACROSS', page.wordsX, 4, 80, (wordsX) => set({ wordsX, best: false }))}{SLIDE('WORDS DOWN', page.wordsY, 3, 94, (wordsY) => set({ wordsY, best: false }))}
          {page.picture && (page.framed || !page.slot) && SLIDE('PICTURE CROP', page.crop, 0, 100, (crop) => set({ crop }))}
          <div className="flex flex-wrap gap-2 pt-1">
            {(['auto', 'black', 'white'] as PhoneInk[]).map((k) => <button key={k} type="button" aria-pressed={page.ink === k} className={CHIP(page.ink === k)} onClick={() => set({ ink: k })}>{k === 'auto' ? 'MYRA PICKS' : `${k.toUpperCase()} WORDS`}</button>)}
            <button type="button" aria-pressed={page.big} className={CHIP(page.big)} onClick={() => set({ big: !page.big })}>BIG TITLE</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** The page as it will post, drawn by the server. The last good one stays up while the next is drawn. */
function Shown({ page }: { page: PhoneSlide }) {
  const settled = useSettled(page, 450)
  const wants = phoneWants(settled)
  const src = wants ? '' : `${API}?${phoneQuery(cleanPhone(settled))}`
  const [up, setUp] = useState('')
  const [failed, setFailed] = useState('')
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[12px] bg-[#F2F2F0]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {up && !wants && <img src={up} alt="The page as it will post" className="absolute inset-0 h-full w-full object-cover" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && src !== up && <img key={src} src={src} alt="" className="hidden" onLoad={() => { setUp(src); setFailed('') }} onError={() => setFailed(src)} />}
      {(wants || (!up && !failed)) && <p className="absolute inset-0 flex items-center justify-center px-8 text-center text-[14px] normal-case text-[#0A0A0A]">{wants ?? 'Drawing the page…'}</p>}
      {failed && failed === src && <p role="alert" className="absolute inset-x-0 bottom-0 bg-white px-4 py-3 text-center text-[13px] normal-case text-[#B83A3A]">That page could not be drawn. Change something to try again</p>}
    </div>
  )
}

/** The posts already made from her art pictures, each a press away from its place in POSTS. */
function Made({ posts, open }: { posts: StudioPost[]; open: (postId: string) => void }) {
  if (!posts.length) return null
  return (
    <section className="mb-12">
      <h2 className={`${HEAD} mb-3`}>YOUR POSTS · {posts.length}</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-6">
        {posts.map((p) => (
          <button key={p.post_id} type="button" onClick={() => open(p.post_id)} className="block self-start text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(p.images[0].url, 480)} alt={p.images[0].text || 'Picture with the MYRA logo'} loading="lazy" className="aspect-[4/5] w-full rounded-[10px] bg-[#F2F2F0] object-cover hover:ring-2 hover:ring-[#0A0A0A] hover:ring-offset-2" />
            <span className="mt-2.5 block text-[13px] normal-case leading-snug text-[#0A0A0A]">{p.caption}</span>
            <span className="mt-1 block text-[12px] tracking-[0.08em] text-[#0A0A0A]">{p.status === 'posted' ? 'POSTED' : 'OPEN TO CHANGE OR POST'}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

export default function PhonesTab({ posts, onState, openPosts, art = false }: { posts: StudioPost[]; onState: (json: any) => void; openPosts: (postId?: string) => void; art?: boolean }) {
  const lib = useLibrary()
  const [page, setPage] = useState<PhoneSlide>(art ? ART_START : PHONE_START)
  const [pages, setPages] = useState<PhoneSlide[]>([])
  const [endWithApp, setEndWithApp] = useState(!art)
  const [caption, setCaption] = useState('')
  const [into, setInto] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Something to look at straight away: the newest screen on the newest picture.
  const begun = useRef(false)
  useEffect(() => {
    if (begun.current || !lib.library) return
    begun.current = true
    setPage((p) => art ? { ...p, picture: lib.library!.art[0]?.url ?? null } : ({ ...p, picture: lib.library!.pictures[0]?.url ?? null, slot: lib.library!.pictures[0]?.slot ?? null, screen: lib.library!.screens[0]?.url ?? null }))
  }, [lib.library, art])
  const set = useCallback((over: Partial<PhoneSlide>) => setPage((p) => ({ ...p, ...over })), [])
  const most = CAROUSEL_LIMIT - (endWithApp ? 1 : 0)
  const drafts = posts.filter((p) => (p.status === 'ready' || p.status === 'failed') && !p.images.some((s) => s.video_url) && p.images.length < CAROUSEL_LIMIT)
  const wants = phoneWants(page)

  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null)
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const json = await r.json().catch(() => ({}))
      onState(json)
      if (!r.ok || json?.error) { setError(json?.error || 'Something went wrong. Try again'); return }
      setPages([]); setCaption('')
      openPosts()
    } catch { setError('That did not go through. Look under POSTS before trying again') } finally { setBusy(false) }
  }

  return (
    <>
    {art && <Made posts={posts.filter((p) => p.images[0]?.phone?.art && p.images[0].url)} open={openPosts} />}
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(380px,460px)]">
      <div className="order-2 min-w-0 lg:order-1"><Choices page={page} set={set} lib={lib} /></div>
      <aside className="order-1 lg:order-2">
        <div className="space-y-5 lg:sticky lg:top-6 lg:max-h-[calc(100vh-48px)] lg:overflow-y-auto lg:pb-4" data-lenis-prevent>
          <Shown page={page} />
          <Setting page={page} set={set} caption={caption} setCaption={setCaption} screenName={nameOf(lib.library, page.screen)} />
          {pages.length > 0 && (
            <div>
              <p className={`${HEAD} mb-2`}>THIS POST · {pages.length} PAGE{pages.length === 1 ? '' : 'S'}</p>
              <div className="flex flex-wrap gap-3">
                {pages.map((p, i) => (
                  <div key={i} className="relative w-[84px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${API}?${phoneQuery(cleanPhone(p))}`} alt={`Page ${i + 1}: ${p.title}`} className="aspect-[4/5] w-full rounded-[8px] bg-[#F2F2F0] object-cover" />
                    <button type="button" aria-label={`Take out page ${i + 1}`} onClick={() => setPages((x) => x.filter((_, n) => n !== i))} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#0A0A0A] shadow hover:bg-[#0A0A0A] hover:text-white">
                      <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {error && <p role="alert" className="text-[13px] normal-case text-[#B83A3A]">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={BTN_LINE} disabled={busy || !!wants || pages.length >= most} onClick={() => setPages((x) => [...x, cleanPhone(page)])}>{pages.length ? 'ADD THIS PAGE TOO' : 'ADD AS A PAGE'}</button>
            <button type="button" className={BTN_DARK} disabled={busy || (!pages.length && !!wants)} onClick={() => void send({ action: 'create', slides: pages.length ? pages : [cleanPhone(page)], endWithApp, caption })}>{busy ? 'MAKING…' : pages.length ? `MAKE THE POST · ${pages.length}` : 'MAKE THE POST'}</button>
            <button type="button" aria-pressed={endWithApp} className={CHIP(endWithApp)} onClick={() => setEndWithApp((e) => !e)}>END WITH THE APP SLIDE</button>
          </div>
          {drafts.length > 0 && (
            <div className="flex items-center gap-2">
              <select className="min-w-0 flex-1 rounded-[8px] border border-[#C9C7C2] bg-white px-3 py-2.5 text-[13px] normal-case text-[#0A0A0A]" value={into} onChange={(e) => setInto(e.target.value)} aria-label="A draft to put this page on">
                <option value="">Or put this page on a draft…</option>
                {drafts.map((p) => <option key={p.post_id} value={p.post_id}>{p.project_title || p.caption.slice(0, 50) || 'Draft'} · {p.images.length}</option>)}
              </select>
              <button type="button" className={BTN_LINE} disabled={busy || !into || !!wants} onClick={() => void send({ action: 'add', postId: into, slide: cleanPhone(page) })}>PUT IT ON</button>
            </div>
          )}
        </div>
      </aside>
    </div>
    </>
  )
}

/** The same choices for a page already on a post. */
export function PhoneEditor({ initial, caption: was, onSave, close }: { initial: PhoneSlide; caption: string; onSave: (p: PhoneSlide, caption: string) => void; close: () => void }) {
  const lib = useLibrary()
  const [page, setPage] = useState<PhoneSlide>(initial)
  const [caption, setCaption] = useState(was)
  const set = useCallback((over: Partial<PhoneSlide>) => setPage((p) => ({ ...p, ...over })), [])
  return (
    <div className="mt-4 grid gap-8 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="order-2 min-w-0 lg:order-1 lg:max-h-[900px] lg:overflow-y-auto lg:p-1" data-lenis-prevent><Choices page={page} set={set} lib={lib} /></div>
      <div className="order-1 space-y-5 lg:order-2">
        <Shown page={page} />
        <Setting page={page} set={set} caption={caption} setCaption={setCaption} screenName={nameOf(lib.library, page.screen)} />
        <div className="flex gap-2">
          <button type="button" className={BTN_DARK} disabled={!!phoneWants(page)} onClick={() => onSave(cleanPhone(page), caption)}>SAVE THE PAGE</button>
          <button type="button" className={BTN_LINE} onClick={close}>CANCEL</button>
        </div>
      </div>
    </div>
  )
}

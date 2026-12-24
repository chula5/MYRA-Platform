'use client'

// INSTAGRAM STUDIO — THEMES: ideas for posts, pulled every morning from the magazines' and
// fashion newsletters' feeds, the calendar and MYRA's own library (lib/instagram-studio/themes),
// plus her own. As well as plain themes: labels to know (YOU NEED TO KNOW), an icon's outfit to
// recreate (GET THE LOOK: from its description, or from a picture of it she drops on the card)
// and a new piece styled three ways (shown with the piece itself).
// Each idea is shown as its cover would read. MAKE OUTFITS hands it to Outfit Review as a
// project; once that project has photographs, MAKE THE POST drafts the carousel (the looks as
// slides, a caption on the theme) and the cover is chosen from five on the POSTS tab.
// PLAN 5 POSTS opens the theme as a run of five posts across a row of the grid (./SeriesRun).
// SERIES (./SeriesArc) is the other way round: one idea with a name across several themes and projects.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { StudioTheme, ThemesState } from '@/lib/instagram-studio/theme-types'
import SeriesRun, { type RunOf } from './SeriesRun'
import SeriesIdeas from './SeriesArc'

const THEMES_API = '/api/admin/instagram/themes'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white`
const BTN_SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
const LINK = 'text-[10px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[10px] tracking-[0.18em] text-[#A8A8A4]'
const CHIP = (on: boolean) => `rounded-full border px-3 py-1.5 text-[10px] tracking-[0.14em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]'}`

/** The cover's own lettering, so an idea reads here as it will on its cover. */
const FONT_FACES = '@font-face{font-family:Archivo;font-weight:800;src:url(/fonts/Archivo-ExtraBold.woff) format("woff");font-display:swap}@font-face{font-family:Archivo;font-weight:500;src:url(/fonts/Archivo-Medium.woff) format("woff");font-display:swap}'
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()
/** The grid's two rooms and black, in turn, so the wall of ideas reads like the feed. */
const GROUNDS = [{ bg: '#111111', ink: '#FFFFFF' }, { bg: '#D2D2D6', ink: '#111111' }, { bg: '#B46E69', ink: '#FFFFFF' }, { bg: '#3B2A22', ink: '#FFFFFF' }]
const groundOf = (id: string) => GROUNDS[Array.from(id).reduce((n, c) => n + c.charCodeAt(0), 0) % GROUNDS.length]

const sourceLine = (t: StudioTheme) => (t.source === 'own' ? 'YOUR IDEA' : t.source === 'calendar' ? 'THE CALENDAR' : (t.source_name ?? 'A MAGAZINE').toUpperCase())

function progressLine(t: StudioTheme): string {
  const p = t.progress
  if (!p) return 'THE PROJECT WAS DELETED'
  if (p.photos) return `${p.photos} PHOTO${p.photos === 1 ? '' : 'S'} READY${p.picked > p.photos ? ` · ${p.picked - p.photos} BEING TAKEN` : ''}`
  if (p.picked) return `${p.picked} LOOK${p.picked === 1 ? '' : 'S'} PICKED · PHOTOS ON THE WAY`
  if (p.looks) return `${p.looks} LOOKS TO CHOOSE FROM IN OUTFIT REVIEW`
  return p.status === 'failed' ? 'NOTHING IN THE LIBRARY FITTED THIS' : 'COMPOSING OUTFITS…'
}

/** What the theme looks like. MYRA chooses the pieces and judges the outfits by these words, so they are hers to change. */
function StyleWords({ theme, busy, send }: { theme: StudioTheme; busy: boolean; send: (body: Record<string, unknown>) => Promise<any> }) {
  const note = theme.meta?.style?.note ?? ''
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(note)
  useEffect(() => { if (!open) setText(note) }, [note, open])
  if (!open) return (
    <div>
      {note && <p className="text-[13px] leading-snug text-[#4A4E57] normal-case"><span className={LABEL}>THE STYLE </span>{note}</p>}
      <button type="button" className={`${LINK} mt-1 py-1`} disabled={busy} onClick={() => setOpen(true)}>{note ? 'CHANGE THE STYLE' : 'SAY WHAT THE STYLE IS'}</button>
    </div>
  )
  return (
    <div className="space-y-2">
      <textarea className={`${INPUT} min-h-[120px]`} value={text} maxLength={600} onChange={(e) => setText(e.target.value)} aria-label={`The style of ${theme.title}`} placeholder="Greens, jeans, boots and big coats. Nothing that belongs in the city" />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={BTN_DARK} disabled={busy || text.trim().length < 3 || text.trim() === note} onClick={async () => { if (await send({ action: 'style', themeId: theme.theme_id, text })) setOpen(false) }}>{busy ? 'SAVING…' : 'SAVE THE STYLE'}</button>
        <button type="button" className={LINK} disabled={busy} onClick={() => setOpen(false)}>CANCEL</button>
      </div>
      {theme.status === 'made' && <p className="text-[11px] normal-case text-[#6B6B6B]">Then press COMPOSE AGAIN for outfits in this style.</p>}
    </div>
  )
}

/** Where she can look for a picture of an icon's outfit: an image search on her name and the look. */
const pictureSearch = (icon: string, look: string) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${icon} ${look}`.slice(0, 120))}`
/** The small picture of a new piece, sized down where its host can (Cloudinary, Shopify). */
const thumb = (url: string) => {
  if (url.includes('/image/upload/')) return url.replace('/image/upload/', '/image/upload/f_auto,q_auto,w_240/')
  if (url.includes('cdn.shopify.com') && !/[?&]width=/.test(url)) return `${url}${url.includes('?') ? '&' : '?'}width=240`
  return url
}

function ThemeCard({ theme, busy, send, sendPicture, onPosted, onRun }: { theme: StudioTheme; busy: boolean; send: (body: Record<string, unknown>) => Promise<any>; sendPicture: (themeId: string, file: File) => Promise<any>; onPosted: () => void; onRun: () => void }) {
  const ground = groundOf(theme.theme_id)
  const meta = theme.meta ?? null
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [over, setOver] = useState(false)
  const takesPicture = meta?.format === 'icon' && !(theme.status === 'made' && theme.progress)
  const dropped = (e: React.DragEvent) => {
    if (!takesPicture) return
    e.preventDefault()
    setOver(false)
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'))
    if (file && !busy) void sendPicture(theme.theme_id, file)
  }
  const made = theme.status === 'made' && theme.progress !== null && theme.progress !== undefined
  const photos = theme.progress?.photos ?? 0
  return (
    <div className={`flex min-w-0 flex-col overflow-hidden rounded-[12px] border bg-white ${over ? 'border-[#0A0A0A]' : 'border-[#E2E0DB]'}`}
      onDragOver={takesPicture ? (e) => { e.preventDefault(); setOver(true) } : undefined} onDragLeave={takesPicture ? () => setOver(false) : undefined} onDrop={takesPicture ? dropped : undefined}>
      {/* The idea as its cover would read */}
      <div className="flex aspect-[4/3] flex-col items-center justify-center px-5 text-center" style={{ background: ground.bg, color: ground.ink }}>
        {theme.kicker && <p className="text-[10px] tracking-[0.22em] opacity-80" style={{ fontFamily: 'Archivo, sans-serif', fontWeight: 500 }}>{theme.kicker}</p>}
        <p className={`mt-2 leading-[0.95] ${theme.title.length > 22 ? 'text-[22px] 2xl:text-[26px]' : 'text-[26px] 2xl:text-[30px]'}`} style={{ fontFamily: 'Archivo, sans-serif', fontWeight: 800, letterSpacing: '-0.01em', textWrap: 'balance' }}>{theme.title}</p>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        {theme.angle && <p className="text-[13px] leading-snug text-[#4A4E57] normal-case">{theme.angle}</p>}
        {meta?.format !== 'brand' && meta?.format !== 'piece' && <StyleWords theme={theme} busy={busy} send={send} />}
        {meta?.format === 'piece' && meta.item ? (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumb(meta.item.image_url)} alt="" loading="lazy" className="h-[84px] w-[63px] flex-none rounded-[6px] bg-[#F2F1EE] object-cover" />
            <p className="min-w-0 text-[11px] leading-snug text-[#6B6B6B] normal-case"><span className={LABEL}>THE PIECE · NEW IN</span><br />{meta.item.brand}: {meta.item.name}<br />{meta.item.price} · styled three ways</p>
          </div>
        ) : meta?.format === 'brand' && meta.brands?.length ? (
          <p className="text-[11px] leading-snug text-[#6B6B6B] normal-case"><span className={LABEL}>{meta.brands.length === 1 ? 'THE LABEL ' : 'THE LABELS '}</span>{meta.brands.join(' · ')}<br />Looks led by {meta.brands.length === 1 ? 'its' : 'their'} own pieces</p>
        ) : meta?.format === 'icon' && meta.icon ? (
          <p className="text-[11px] leading-snug text-[#6B6B6B] normal-case"><span className={LABEL}>HER LOOK </span>{meta.icon}: {meta.look ?? theme.brief}<br /><span className={LABEL}>OUTFITS </span>{theme.brief}</p>
        ) : (
          <p className="text-[11px] leading-snug text-[#6B6B6B] normal-case"><span className={LABEL}>OUTFITS </span>{theme.brief}{theme.kind === 'three_ways' ? ' · three ways' : ''}</p>
        )}
        <p className="text-[10px] tracking-[0.14em] text-[#A8A8A4]">
          {theme.link ? <a href={theme.link} target="_blank" rel="noreferrer" className="underline hover:text-[#0A0A0A]">{sourceLine(theme)} ↗</a> : sourceLine(theme)} · {day(theme.created_at)}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          {made ? (
            <>
              <span className="basis-full text-[11px] tracking-[0.1em] text-[#4A4E57]">{progressLine(theme)}</span>
              {photos > 0 && (
                <button type="button" className={BTN_DARK} disabled={busy}
                  onClick={async () => { const j = await send({ action: 'post', projectId: theme.project_id, title: theme.title, brief: theme.brief }); if (j?.postId) onPosted() }}>
                  {busy ? 'MAKING THE POST…' : 'MAKE THE POST'}
                </button>
              )}
              {!photos && !theme.progress?.picked && (theme.progress?.status === 'failed' || theme.progress?.status === 'done') && (
                <button type="button" className={theme.progress.looks ? LINK : BTN_DARK} disabled={busy} onClick={() => void send({ action: 'make', themeId: theme.theme_id, again: true })}>{busy ? 'STARTING…' : 'COMPOSE AGAIN'}</button>
              )}
              <button type="button" className={BTN_LINE} onClick={onRun}>PLAN 5 POSTS</button>
              <a className={photos > 0 ? BTN_SOFT : BTN_LINE} href={`/admin/outfit-review/projects/${theme.project_id}`}>{photos > 0 ? 'OPEN THE PROJECT' : 'CHOOSE THE LOOKS'}</a>
            </>
          ) : (
            <>
              <button type="button" className={BTN_DARK} disabled={busy} onClick={() => void send({ action: 'make', themeId: theme.theme_id })}>{busy ? (meta?.format === 'icon' ? 'READING…' : 'STARTING…') : 'MAKE OUTFITS'}</button>
              <button type="button" className={BTN_LINE} onClick={onRun}>PLAN 5 POSTS</button>
              <button type="button" className={LINK} disabled={busy} onClick={() => void send({ action: 'dismiss', themeId: theme.theme_id })}>NOT FOR ME</button>
              {meta?.format === 'icon' && meta.icon && (
                <p className="basis-full text-[11px] leading-snug text-[#6B6B6B] normal-case">
                  Better from a picture of the look: <a href={pictureSearch(meta.icon, meta.look ?? theme.brief)} target="_blank" rel="noreferrer" className="underline hover:text-[#0A0A0A]">find one ↗</a>, then drop it on this card or{' '}
                  <button type="button" className="underline hover:text-[#0A0A0A] disabled:opacity-40" disabled={busy} onClick={() => fileRef.current?.click()}>choose it</button>. MYRA styles from it; the picture is never posted.
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void sendPicture(theme.theme_id, f) }} />
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ThemesTab({ initial, onPosted, api: API = THEMES_API, layoutApi }: { initial: ThemesState | null; onPosted: () => void; api?: string; layoutApi?: string }) {
  const [state, setState] = useState<ThemesState | null>(initial)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [pulling, setPulling] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [idea, setIdea] = useState('')
  const [filter, setFilter] = useState<string>('ALL')
  const [showSources, setShowSources] = useState(false)
  const [address, setAddress] = useState('')
  /** The theme opened as a run of five posts. */
  const [runFor, setRunFor] = useState<RunOf | null>(null)

  const take = useCallback((j: any) => { if (Array.isArray(j?.themes) && Array.isArray(j?.sources)) setState({ themes: j.themes, sources: j.sources, pulled_at: j.pulled_at ?? null, setup: j.setup, projects: Array.isArray(j.projects) ? j.projects : [] }) }, [])
  const reread = useCallback(async () => { try { const r = await fetch(API, { cache: 'no-store' }); if (r.ok) take(await r.json()) } catch { /* the next tick tries again */ } }, [API, take])
  useEffect(() => { if (!initial) void reread() }, [initial, reread])

  const send = useCallback(async (body: Record<string, unknown>): Promise<any> => {
    setError(null)
    setNote(null)
    setBusy(String(body.themeId ?? body.projectId ?? body.action))
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      take(j)
      if (!r.ok || j?.error) { setError(j?.error || `Something went wrong (${r.status})`); return null }
      return j
    } catch {
      setError('That did not go through. Try again')
      return null
    } finally {
      setBusy(null)
    }
  }, [API, take])

  /** A picture of an icon's look: read, and composed in its style. */
  const sendPicture = useCallback(async (themeId: string, file: File): Promise<any> => {
    setError(null)
    setNote(null)
    setBusy(themeId)
    try {
      const fd = new FormData()
      fd.set('themeId', themeId)
      fd.set('file', file)
      const r = await fetch(API, { method: 'POST', body: fd })
      const j = await r.json().catch(() => ({}))
      take(j)
      if (!r.ok || j?.error) { setError(j?.error || `Something went wrong (${r.status})`); return null }
      return j
    } catch {
      setError('That did not go through. Try again')
      return null
    } finally {
      setBusy(null)
    }
  }, [API, take])

  // Projects composing or photographing move on by themselves: look again while any is under way.
  const under = (state?.themes ?? []).some((t) => t.status === 'made' && t.progress && (!t.progress.looks || t.progress.picked > t.progress.photos) && t.progress.status !== 'failed')
  useEffect(() => {
    if (!under) return
    const t = setInterval(() => void reread(), 15_000)
    return () => clearInterval(t)
  }, [under, reread])

  const themes = state?.themes ?? []
  const made = themes.filter((t) => t.status === 'made' && t.progress)
  const ideas = themes.filter((t) => !(t.status === 'made' && t.progress))
  const kickers = useMemo(() => {
    const count = new Map<string, number>()
    for (const t of ideas) if (t.kicker) count.set(t.kicker, (count.get(t.kicker) ?? 0) + 1)
    return Array.from(count.entries()).sort((a, b) => b[1] - a[1])
  }, [ideas])
  const shown = filter === 'ALL' ? ideas : ideas.filter((t) => t.kicker === filter)
  const reading = (state?.sources ?? []).filter((s) => !s.off)

  if (!state) return <p className="py-20 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">READING THE THEMES…</p>
  if (state.setup) return <p className="rounded-[12px] border border-[#E2E0DB] bg-white px-4 py-6 text-[12px] tracking-[0.08em] text-[#B83A3A]">{state.setup.toUpperCase()}</p>

  return (
    <div>
      <style dangerouslySetInnerHTML={{ __html: FONT_FACES }} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">WHAT TO POST</h2>
          <p className="mt-1 max-w-[760px] text-[12px] text-[#6B6B6B] normal-case">
            About forty ideas every morning, from {reading.length} magazines and fashion newsletters, the calendar and MYRA&rsquo;s own library: trends and occasions, labels to know, an icon&rsquo;s outfit to recreate, and new pieces styled three ways. Press MAKE OUTFITS on one and MYRA composes looks around it in Outfit Review. PLAN 5 POSTS lays a theme out as a run of five different posts across a row of the grid.
            {state.pulled_at && <> New ideas last came in on {day(state.pulled_at).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())}.</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BTN_SOFT} onClick={() => setShowSources((s) => !s)}>{showSources ? 'HIDE SOURCES' : `SOURCES · ${reading.length}`}</button>
          <button type="button" className={BTN_DARK} disabled={pulling}
            onClick={async () => { setPulling(true); const j = await send({ action: 'pull' }); setPulling(false); if (j) setNote(j.added ? `${j.added} NEW IDEA${j.added === 1 ? '' : 'S'}` : 'NOTHING NEW SINCE THE LAST READ') }}>
            {pulling ? 'READING THE MAGAZINES… A MINUTE OR TWO' : 'PULL 40 MORE IDEAS'}
          </button>
        </div>
      </div>

      {showSources && (
        <div className="mt-4 rounded-[12px] border border-[#E2E0DB] bg-white p-4">
          <span className={LABEL}>READ EVERY MORNING · PRESS ONE TO STOP OR START READING IT</span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.sources.map((s) => (
              <button key={s.feed_url} type="button" title={s.builtIn ? (s.off ? 'Start reading it again' : 'Stop reading it') : 'Remove it'} className={CHIP(!s.off)} onClick={() => void send({ action: 'setSource', feedUrl: s.feed_url, on: s.off })}>
                {s.name.toUpperCase()}{!s.builtIn ? ' ×' : ''}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input className={`${INPUT} max-w-[420px]`} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Add a magazine or Substack: paste its address" aria-label="Add a source" />
            <button type="button" className={BTN_LINE} disabled={!address.trim() || busy === 'addSource'} onClick={async () => { if (await send({ action: 'addSource', address })) setAddress('') }}>{busy === 'addSource' ? 'LOOKING FOR ITS FEED…' : 'ADD'}</button>
            <span className="text-[11px] text-[#A8A8A4] normal-case">Instagram accounts cannot be read: Instagram gives no feed of another account&rsquo;s posts.</span>
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <input className={`${INPUT} max-w-[520px]`} value={idea} maxLength={160} onChange={(e) => setIdea(e.target.value)} placeholder="Your own idea: e.g. how to style leopard, Kate Moss at Glastonbury, gold for Christmas" aria-label="Your own idea"
          onKeyDown={async (e) => { if (e.key === 'Enter' && idea.trim().length > 2) { if (await send({ action: 'own', idea })) setIdea('') } }} />
        <button type="button" className={BTN_LINE} disabled={idea.trim().length < 3 || busy === 'own'} onClick={async () => { if (await send({ action: 'own', idea })) setIdea('') }}>{busy === 'own' ? 'ADDING…' : 'ADD MY IDEA'}</button>
        {note && <span className="text-[11px] tracking-[0.12em] text-[#4A4E57]">{note}</span>}
      </div>
      {error && <p className="mt-3 text-[12px] text-[#B83A3A] normal-case" role="alert">{error}</p>}

      <SeriesIdeas api={API} layoutApi={layoutApi} onMade={onPosted} onThemes={take} />

      {runFor && <SeriesRun key={runFor.themeId ?? runFor.projectId} of={runFor} api={API} layoutApi={layoutApi} close={() => setRunFor(null)} onMade={onPosted} onThemes={take} />}

      {made.length > 0 && (
        <section className="mt-10">
          <h3 className="mb-3 text-[12px] tracking-[0.12em] text-[#6B6B6B]">IN THE MAKING <span className="text-[#A8A8A4]">{made.length}</span></h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
            {made.map((t) => <ThemeCard key={t.theme_id} theme={t} busy={busy === t.theme_id || busy === t.project_id} send={send} sendPicture={sendPicture} onPosted={onPosted} onRun={() => setRunFor({ themeId: t.theme_id, title: t.title })} />)}
          </div>
        </section>
      )}

      {(state.projects ?? []).length > 0 && (
        <section className="mt-10">
          <h3 className="text-[12px] tracking-[0.12em] text-[#6B6B6B]">ALREADY PHOTOGRAPHED <span className="text-[#A8A8A4]">{state.projects!.length}</span></h3>
          <p className="mb-3 mt-1 text-[12px] text-[#6B6B6B] normal-case">Outfit Review projects with photographs. Any of them can be laid out as a run of five posts.</p>
          <div className="flex flex-wrap gap-3">
            {state.projects!.map((p) => (
              <div key={p.projectId} className="flex w-[280px] flex-col gap-2 rounded-[12px] border border-[#E2E0DB] bg-white p-4">
                <span className="text-[14px] leading-snug text-[#0A0A0A] normal-case">{p.title.length > 70 ? `${p.title.slice(0, 68)}…` : p.title}</span>
                <span className="text-[11px] tracking-[0.1em] text-[#6B6B6B]">{p.photos} LOOKS PHOTOGRAPHED</span>
                <button type="button" className={`${BTN_LINE} mt-auto self-start`} onClick={() => setRunFor({ projectId: p.projectId, title: p.title })}>PLAN 5 POSTS</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h3 className="text-[12px] tracking-[0.12em] text-[#6B6B6B]">IDEAS <span className="text-[#A8A8A4]">{ideas.length}</span></h3>
          {kickers.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={CHIP(filter === 'ALL')} onClick={() => setFilter('ALL')}>ALL</button>
              {kickers.map(([k, n]) => <button key={k} type="button" className={CHIP(filter === k)} onClick={() => setFilter(k)}>{k} <span className="opacity-60">{n}</span></button>)}
            </div>
          )}
        </div>
        {!ideas.length && <p className="py-14 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">NO IDEAS WAITING. PRESS PULL NEW IDEAS NOW, OR TYPE ONE OF YOUR OWN.</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
          {shown.map((t) => <ThemeCard key={t.theme_id} theme={t} busy={busy === t.theme_id} send={send} sendPicture={sendPicture} onPosted={onPosted} onRun={() => setRunFor({ themeId: t.theme_id, title: t.title })} />)}
        </div>
      </section>
    </div>
  )
}

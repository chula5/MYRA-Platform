'use client'

// INSTAGRAM STUDIO — A RUN OF FIVE: one theme carried across five posts (lib/instagram-studio/
// series-plan says what the five are). Opened from a theme on the THEMES tab. Each part is
// shown as the picture itself, drawn from the theme's photographs; before there are any, as
// the template's example with the words it will carry. She can change a part's template or
// words, leave a part out, ask for other words, and make the lot as drafts in posting order.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { layoutDef, layoutExample, layoutQuery, type LayoutId, type PostLayout } from '@/lib/instagram-studio/layouts'
import { SERIES_KICKER_MAX, SERIES_TITLE_MAX, buildSeriesPost, seriesLines, seriesNeeds, seriesPart, seriesWaits, type SeriesPlan, type SeriesPost } from '@/lib/instagram-studio/series-plan'

const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
export const DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
export const LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white`
export const SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
export const LINK = 'text-[11px] tracking-[0.12em] text-[#6B6B6B] hover:text-[#0A0A0A] disabled:opacity-40'
export const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
export const LABEL = 'text-[11px] tracking-[0.16em] text-[#6B6B6B]'

const keep = (themeId: string) => `myra-run:${themeId}`
function kept(themeId: string): SeriesPost[] | null {
  try { const v = JSON.parse(window.localStorage.getItem(keep(themeId)) ?? 'null'); return Array.isArray(v) && v.length ? v : null } catch { return null }
}

/** The part as it will post; it waits for her to stop typing. */
export function Drawn({ api, l, alt }: { api: string; l: PostLayout; alt: string }) {
  const now = `${api}?${layoutQuery(l)}`
  const [src, setSrc] = useState(now)
  const [failed, setFailed] = useState(false)
  useEffect(() => { const t = setTimeout(() => { setSrc(now); setFailed(false) }, 600); return () => clearTimeout(t) }, [now])
  if (failed) return <div className="flex aspect-[4/5] w-full items-center justify-center rounded-[10px] bg-[#F2F2F0] px-6 text-center text-[13px] normal-case text-[#6B6B6B]">This one could not be drawn. Try another template</div>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} onError={() => setFailed(true)} className="aspect-[4/5] w-full rounded-[10px] bg-[#F2F2F0] object-cover" />
}

/** What the run is about: a theme, or an Outfit Review project that already has photographs. */
export interface RunOf { themeId?: string; projectId?: string; title: string }

export default function SeriesRun({ of, api, layoutApi = '/api/admin/instagram/layout', close, onMade, onThemes }: {
  of: RunOf
  api: string
  layoutApi?: string
  close: () => void
  /** Drafts were made: the page shows them. */
  onMade: () => void
  /** The server's fresh list of themes came back with an answer. */
  onThemes: (json: unknown) => void
}) {
  const id = of.themeId ?? of.projectId ?? ''
  const [plan, setPlan] = useState<SeriesPlan | null>(null)
  const [posts, setPosts] = useState<SeriesPost[]>([])
  const [busy, setBusy] = useState<'plan' | 'words' | 'make' | 'outfits' | null>('plan')
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const shown = useRef<string[]>([])
  const top = useRef<HTMLDivElement>(null)

  const ask = useCallback(async (body: Record<string, unknown>): Promise<any> => {
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ themeId: of.themeId, projectId: of.themeId ? undefined : of.projectId, ...body }) })
      const j = await r.json().catch(() => ({}))
      onThemes(j)
      if (!r.ok) { setError(j?.error || `Something went wrong (${r.status})`); return null }
      return j
    } catch {
      setError('That did not go through. Try again')
      return null
    }
  }, [api, of.themeId, of.projectId, onThemes])

  const take = useCallback((j: any, words: boolean) => {
    if (!j?.plan) return
    setPlan(j.plan)
    // Her templates and words stay when only the photographs were read again.
    if (words) setPosts(j.plan.posts)
    else setPosts((mine) => (mine.length ? mine : j.plan.posts))
    if (j.error) setError(j.error)
  }, [])

  // Opening: the plan she left, with its photographs read again; or a new one, written now.
  useEffect(() => {
    let live = true
    const mine = kept(id)
    setBusy('plan')
    void ask({ action: 'plan', kept: mine ?? undefined }).then((j) => { if (!live) return; take(j, true); setBusy(null) })
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return () => { live = false }
  }, [id, ask, take])

  useEffect(() => { if (posts.length) { try { window.localStorage.setItem(keep(id), JSON.stringify(posts)) } catch { /* private window */ } } }, [posts, id])

  // Photographs still being taken arrive by themselves: read again while any is under way.
  const waiting = plan?.waiting ?? 0
  const composing = !!plan?.projectId && !plan.looks.length
  useEffect(() => {
    if (!waiting && !composing) return
    const t = setInterval(() => { void ask({ action: 'plan', kept: posts }).then((j) => take(j, false)) }, 20_000)
    return () => clearInterval(t)
  }, [waiting, composing, ask, take, posts])

  const change = (role: SeriesPost['role'], to: Partial<SeriesPost>) => setPosts((all) => all.map((p) => (p.role === role ? { ...p, ...to } : p)))
  const looks = useMemo(() => plan?.looks ?? [], [plan])
  const built = useMemo(() => posts.map((p) => (p.off ? null : buildSeriesPost(p, looks))), [posts, looks])
  const ready = built.filter(Boolean).length
  const on = posts.filter((p) => !p.off)

  const otherWords = async () => {
    setError(null); setNote(null); setBusy('words')
    shown.current = [...shown.current, ...posts.map((p) => p.title ?? '').filter(Boolean)].slice(-40)
    take(await ask({ action: 'plan', kept: posts, fresh: true, shown: shown.current }), true)
    setBusy(null)
  }
  const make = async () => {
    setError(null); setNote(null); setBusy('make')
    const j = await ask({ action: 'series', posts })
    setBusy(null)
    if (!j) return
    if (j.error) setError(j.error)
    if (j.made) { setNote(`${j.made} DRAFT${j.made === 1 ? '' : 'S'} MADE`); onMade() }
  }
  const outfits = async () => {
    setError(null); setBusy('outfits')
    const j = await ask({ action: 'make' })
    if (j) take(await ask({ action: 'plan', kept: posts }), false)
    setBusy(null)
  }

  return (
    <div ref={top} className="mt-6 scroll-mt-6 rounded-[14px] border border-[#0A0A0A] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <span className={LABEL}>A RUN OF FIVE POSTS</span>
          <h3 className="mt-1 text-[22px] leading-tight text-[#0A0A0A]" style={{ fontFamily: 'Archivo, sans-serif', fontWeight: 800 }}>{plan?.themeId || !plan ? of.title : (posts.find((p) => p.role === 'opener')?.title || of.title)}</h3>
          <p className="mt-1.5 max-w-[820px] text-[13px] leading-relaxed text-[#4A4E57] normal-case">
            {plan?.thread ?? 'One theme across a row of the grid: five different kinds of post, made from the same photographs, their words written together.'}
          </p>
        </div>
        <button type="button" className={SOFT} onClick={close}>CLOSE</button>
      </div>

      {busy === 'plan' && !plan && <p className="py-16 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">PLANNING THE FIVE…</p>}

      {plan && <>
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[10px] bg-[#FAFAF9] px-4 py-3">
          <span className="text-[12px] tracking-[0.1em] text-[#4A4E57]">
            {looks.length
              ? `${looks.length} LOOK${looks.length === 1 ? '' : 'S'} PHOTOGRAPHED${waiting ? ` · ${waiting} BEING TAKEN` : ''}`
              : plan.projectId ? (waiting ? `${waiting} PHOTOGRAPH${waiting === 1 ? '' : 'S'} BEING TAKEN` : 'NO PHOTOGRAPHS YET: PICK ITS LOOKS IN OUTFIT REVIEW') : 'NO OUTFITS YET: THIS IS THE PLAN, SHOWN ON EACH TEMPLATE\u2019S EXAMPLE'}
          </span>
          {!plan.projectId && of.themeId && <button type="button" className={DARK} disabled={busy !== null} onClick={() => void outfits()}>{busy === 'outfits' ? 'STARTING…' : 'MAKE OUTFITS FOR THE RUN'}</button>}
          {plan.projectId && !looks.length && <a className={LINE} href={`/admin/outfit-review/projects/${plan.projectId}`}>CHOOSE THE LOOKS</a>}
          {looks.length > 0 && looks.length < 6 && <span className="text-[12px] text-[#6B6B6B] normal-case">Six looks fills every template; with fewer, the run takes the ones that fit.</span>}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {posts.map((post, i) => {
            const part = seriesPart(post.role), def = layoutDef(post.layout)
            const b = built[i], waits = post.off ? null : seriesWaits(post, looks)
            const lines = seriesLines(post.layout)
            const choices = part.layouts.filter((id) => layoutDef(id)?.live)
            return (
              <div key={post.role} className={`min-w-0 ${post.off ? 'opacity-45' : ''}`}>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="text-[12px] tracking-[0.14em] text-[#0A0A0A]">{i + 1} · {part.label}</span>
                  <button type="button" className={LINK} onClick={() => change(post.role, { off: !post.off })}>{post.off ? 'PUT IT BACK' : 'LEAVE IT OUT'}</button>
                </div>
                {b ? <Drawn api={layoutApi} l={b.layout} alt={`${part.label}: ${post.title ?? def?.label ?? ''}`} /> : (
                  <div className="relative overflow-hidden rounded-[10px] bg-[#F2F2F0]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={layoutExample(post.layout)} alt={`${def?.label ?? 'Template'}, an example`} className="aspect-[4/5] w-full object-cover opacity-60" />
                    <span className="absolute inset-x-0 bottom-0 bg-white/90 px-3 py-2 text-center text-[11px] tracking-[0.12em] text-[#4A4E57]">{post.off ? 'LEFT OUT' : waits ?? 'AN EXAMPLE OF THE TEMPLATE'}</span>
                  </div>
                )}
                <p className="mt-2 text-[12px] leading-snug text-[#6B6B6B] normal-case">{part.about}{b && b.slides > 1 ? `: ${b.slides} slides` : ''}</p>
                {!post.off && (
                  <div className="mt-2 space-y-2">
                    {choices.length > 1 && (
                      <select className={INPUT} value={post.layout} aria-label={`Template for ${part.label.toLowerCase()}`} onChange={(e) => change(post.role, { layout: e.target.value as LayoutId })}>
                        {choices.map((id) => <option key={id} value={id}>{layoutDef(id)?.label}{looks.length && seriesNeeds(id) > looks.length ? ` (needs ${seriesNeeds(id)} looks)` : ''}</option>)}
                      </select>
                    )}
                    {choices.length === 1 && <p className="text-[11px] tracking-[0.12em] text-[#A8A8A4]">{(def?.label ?? '').toUpperCase()}</p>}
                    {lines.kicker && <input className={INPUT} value={post.kicker ?? ''} maxLength={SERIES_KICKER_MAX} aria-label={`Small line for ${part.label.toLowerCase()}`} placeholder="Small line" onChange={(e) => change(post.role, { kicker: e.target.value.toUpperCase() || null })} />}
                    {lines.title && <input className={INPUT} value={post.title ?? ''} maxLength={SERIES_TITLE_MAX} aria-label={`Title for ${part.label.toLowerCase()}`} placeholder="Title" onChange={(e) => change(post.role, { title: e.target.value.toUpperCase() })} />}
                    {!lines.kicker && !lines.title && <p className="text-[12px] text-[#A8A8A4] normal-case">{post.layout === 'shop-look' ? 'Its words are the pieces themselves: brand, name and price.' : 'This template carries the logo, not a line.'}</p>}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {ready > 0 && (
          <div className="mt-8">
            <span className={LABEL}>ON THE GRID, NEWEST FIRST</span>
            <div className="mt-2 grid w-[330px] max-w-full grid-cols-3 gap-[3px]">
              {posts.map((p, i) => ({ p, b: built[i] })).filter((x) => x.b).reverse().map(({ p, b }) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.role} src={`${layoutApi}?${layoutQuery(b!.layout)}`} alt={seriesPart(p.role).label} className="aspect-[4/5] w-full bg-[#F2F2F0] object-cover" />
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-[#E2E0DB] pt-4">
          <button type="button" className={DARK} disabled={busy !== null || !ready} onClick={() => void make()}>
            {busy === 'make' ? 'MAKING THE DRAFTS… A MINUTE OR TWO' : ready ? `MAKE ${ready === on.length ? (ready === 1 ? 'THIS DRAFT' : `THESE ${ready} DRAFTS`) : `THE ${ready} THAT ARE READY`}` : 'WAITS FOR PHOTOGRAPHS'}
          </button>
          <button type="button" className={LINE} disabled={busy !== null} onClick={() => void otherWords()}>{busy === 'words' ? 'WRITING…' : 'OTHER WORDS'}</button>
          {note && <span className="text-[12px] tracking-[0.12em] text-[#4A4E57]">{note}</span>}
          <span className="text-[12px] text-[#6B6B6B] normal-case">Each becomes an ordinary draft in POSTS, in this order, where its cover, words and photographs can still be changed.</span>
        </div>
      </>}
      {error && <p className="mt-3 text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
    </div>
  )
}

'use client'

// INSTAGRAM STUDIO — SERIES: one idea with a name, carried across three to five posts that go
// out close together (lib/instagram-studio/series-plan says how a series is put together and
// why). Unlike a run of five (./SeriesRun), each post has its own subject: its outfits come
// from a different theme or Outfit Review project, and what ties them is the series itself,
// its name and number printed on every cover. It is an option: the section stays closed
// behind one button until she wants it, and no theme or post is asked to be part of one.
//
// MYRA suggests series from the calendar and from what there is to post, or plans one from a
// sentence of hers. An open series shows every post as it will be drawn; she can change a
// post's kind, template and words, reorder them, leave one out, and make the lot as drafts.
// Series are kept in this browser: nothing is saved to MYRA until drafts are made.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { layoutDef, layoutExample, layoutQuery, type LayoutId } from '@/lib/instagram-studio/layouts'
import { ARC_LABEL, SERIES_KICKER_MAX, SERIES_NAME_MAX, SERIES_PARTS, SERIES_TITLE_MAX, arcLayouts, arcLines, buildSeries, seriesNeeds, type SeriesEpisode, type SeriesIdea, type SeriesLook, type SeriesRole } from '@/lib/instagram-studio/series-plan'
import { DARK, Drawn, INPUT, LABEL, LINE, LINK, SOFT } from './SeriesRun'

/** A series as this browser keeps it: the plan, and which of its posts are already drafts. */
type Kept = SeriesIdea & { made?: string[] }

const STORE = 'myra-series'
function stored(): Kept[] {
  try { const v = JSON.parse(window.localStorage.getItem(STORE) ?? '[]'); return Array.isArray(v) ? v.filter((s) => s?.id && s?.name && Array.isArray(s?.episodes)) : [] } catch { return [] }
}
const ROLES = SERIES_PARTS.map((p) => p.role)
/** Fewest looks a post of this kind can be made from. */
const least = (role: SeriesRole) => Math.min(...arcLayouts(role).map(seriesNeeds))
const readyNow = (e: SeriesEpisode) => e.subject.photos >= least(e.role)
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

export default function SeriesIdeas({ api, layoutApi = '/api/admin/instagram/layout', onMade, onThemes }: {
  api: string
  layoutApi?: string
  /** Drafts were made: the page shows them. */
  onMade: () => void
  /** The server's fresh list of themes came back with an answer. */
  onThemes: (json: unknown) => void
}) {
  const [all, setAll] = useState<Kept[]>([])
  const [loaded, setLoaded] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<'suggest' | 'ask' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [passed, setPassed] = useState<string[]>([])
  /** Closed until she asks for it: a series is an option, not the way every post is planned. */
  const [shown0, setShown0] = useState(false)

  useEffect(() => { setAll(stored()); setLoaded(true) }, [])
  useEffect(() => { if (loaded) { try { window.localStorage.setItem(STORE, JSON.stringify(all)) } catch { /* private window */ } } }, [all, loaded])

  const ask = useCallback(async (body: Record<string, unknown>): Promise<any> => {
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      onThemes(j)
      if (!r.ok) { setError(j?.error || `Something went wrong (${r.status})`); return null }
      return j
    } catch {
      setError('That did not go through. Try again')
      return null
    }
  }, [api, onThemes])

  const plan = async (mine: boolean) => {
    setError(null); setBusy(mine ? 'ask' : 'suggest')
    const j = await ask({ action: 'seriesIdeas', ask: mine ? text : undefined, shown: [...passed, ...all.map((s) => s.name)] })
    setBusy(null)
    if (!j) return
    if (j.error) setError(j.error)
    if (Array.isArray(j.series) && j.series.length) {
      // Her own leads; fresh suggestions replace the ones she never opened or made anything from.
      setAll((was) => (mine ? [...j.series, ...was] : [...was.filter((s) => s.made?.length), ...j.series]))
      if (mine) { setText(''); setOpen(j.series[0].id) }
    }
  }
  const change = useCallback((id: string, to: (s: Kept) => Kept) => setAll((was) => was.map((s) => (s.id === id ? to(s) : s))), [])
  const drop = (s: Kept) => { setPassed((p) => [...p, s.name].slice(-30)); setAll((was) => was.filter((x) => x.id !== s.id)); if (open === s.id) setOpen(null) }
  const shown = all.find((s) => s.id === open) ?? null

  if (!shown0) return (
    <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
      <button type="button" className={LINE} onClick={() => setShown0(true)}>{all.length ? `YOUR SERIES · ${all.length}` : 'PLAN A SERIES'}</button>
      <span className="text-[12px] text-[#6B6B6B] normal-case">Optional: three to five posts around one idea, such as the lead up to New Year&rsquo;s Eve. Everything else here is posted one by one.</span>
    </div>
  )

  return (
    <section className="mt-8 rounded-[14px] border border-[#E2E0DB] bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">SERIES</h3>
          <p className="mt-1 max-w-[820px] text-[13px] leading-relaxed text-[#6B6B6B] normal-case">
            One idea with a name, carried across three to five posts that go out close together: a countdown to a date, a week, a point of view. Each post takes its outfits from a different theme or project and is a different kind of post; the series&rsquo; name and number on every cover is what ties them together in the grid.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={all.length ? LINE : DARK} disabled={busy !== null} onClick={() => void plan(false)}>{busy === 'suggest' ? 'PLANNING… ABOUT A MINUTE' : all.length ? 'OTHER SERIES' : 'SUGGEST SERIES'}</button>
          <button type="button" className={SOFT} onClick={() => setShown0(false)}>HIDE</button>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input className={`${INPUT} max-w-[560px]`} value={text} maxLength={240} onChange={(e) => setText(e.target.value)} aria-label="A series of your own" placeholder="A series of your own: e.g. the lead up to New Year's Eve, what the minimalist labels do best"
          onKeyDown={(e) => { if (e.key === 'Enter' && text.trim().length > 3 && !busy) void plan(true) }} />
        <button type="button" className={LINE} disabled={busy !== null || text.trim().length < 4} onClick={() => void plan(true)}>{busy === 'ask' ? 'PLANNING… ABOUT A MINUTE' : 'PLAN MY SERIES'}</button>
      </div>
      {error && <p className="mt-3 text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</p>}

      {all.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4">
          {all.map((s) => {
            const on = s.episodes.filter((e) => !e.off)
            const ready = on.filter(readyNow).length
            return (
              <div key={s.id} className={`flex flex-col rounded-[12px] border p-4 ${open === s.id ? 'border-[#0A0A0A]' : 'border-[#E2E0DB]'}`}>
                <span className={LABEL}>{on.length} POSTS{s.made?.length ? ` · ${s.made.length} MADE` : ''}</span>
                <span className="mt-1 text-[22px] leading-tight text-[#0A0A0A]" style={{ fontFamily: 'Archivo, sans-serif', fontWeight: 800 }}>{s.name}</span>
                {s.when && <span className="mt-1 text-[12px] text-[#4A4E57] normal-case">{s.when}</span>}
                <p className="mt-2 text-[13px] leading-snug text-[#4A4E57] normal-case">{s.premise}</p>
                <ol className="mt-3 space-y-1.5">
                  {on.map((e, i) => (
                    <li key={e.key} className="flex gap-2 text-[12px] leading-snug normal-case">
                      <span className="w-4 shrink-0 text-[#A8A8A4]">{i + 1}</span>
                      <span className="min-w-0 text-[#4A4E57]">
                        <span className="uppercase tracking-[0.08em] text-[#0A0A0A]">{e.title ?? ARC_LABEL[e.role]}</span>
                        <span className="text-[#6B6B6B]">{e.title ? ` · ${ARC_LABEL[e.role].toLowerCase()}` : ''} · from {short(e.subject.title, 44)}</span>
                        {!readyNow(e) && <span className="text-[#B46E69]"> · {e.subject.photos ? `has ${e.subject.photos} of ${least(e.role)} photographs` : e.subject.projectId ? 'no photographs yet' : 'outfits not made yet'}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
                <span className="mt-3 text-[11px] tracking-[0.1em] text-[#6B6B6B]">{ready === on.length ? 'ALL OF IT CAN BE MADE NOW' : `${ready} OF ${on.length} CAN BE MADE NOW`}</span>
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-3">
                  <button type="button" className={open === s.id ? SOFT : DARK} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? 'CLOSE' : 'OPEN THE SERIES'}</button>
                  <button type="button" className={LINK} onClick={() => drop(s)}>NOT THIS ONE</button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {shown && <Arc key={shown.id} idea={shown} api={api} layoutApi={layoutApi} ask={ask} change={(to) => change(shown.id, to)} close={() => setOpen(null)} onMade={onMade} />}
    </section>
  )
}

function Arc({ idea, layoutApi, ask, change, close, onMade }: {
  idea: Kept
  api: string
  layoutApi: string
  ask: (body: Record<string, unknown>) => Promise<any>
  change: (to: (s: Kept) => Kept) => void
  close: () => void
  onMade: () => void
}) {
  const [looks, setLooks] = useState<Record<string, SeriesLook[]> | null>(null)
  const [busy, setBusy] = useState<'read' | 'make' | string | null>('read')
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  // The photographs of its subjects as they stand now: outfits may have been made since it was planned.
  const read = useCallback(async (of: SeriesIdea) => {
    const j = await ask({ action: 'seriesRead', idea: of })
    if (!j?.idea) { if (j?.error) setError(j.error); return }
    setLooks(j.looks ?? {})
    const fresh = new Map<string, SeriesEpisode>((j.idea.episodes as SeriesEpisode[]).map((e) => [e.key, e]))
    change((s) => ({ ...s, episodes: s.episodes.map((e) => (fresh.has(e.key) ? { ...e, subject: fresh.get(e.key)!.subject } : e)) }))
  }, [ask, change])
  // Once, on opening.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { let live = true; void read(idea).then(() => { if (live) setBusy(null) }); return () => { live = false } }, [idea.id])

  const rows = useMemo(() => buildSeries(idea, (s) => (s.projectId ? looks?.[s.projectId] ?? [] : [])), [idea, looks])
  const done = new Set(idea.made ?? [])
  const toMake = rows.filter((r) => r.built && !done.has(r.episode.key))
  const on = idea.episodes.filter((e) => !e.off)
  const edit = (key: string, to: Partial<SeriesEpisode>) => change((s) => ({ ...s, episodes: s.episodes.map((e) => (e.key === key ? { ...e, ...to } : e)) }))
  const move = (key: string, by: number) => change((s) => {
    const at = s.episodes.findIndex((e) => e.key === key), to = at + by
    if (at < 0 || to < 0 || to >= s.episodes.length) return s
    const episodes = [...s.episodes]
    ;[episodes[at], episodes[to]] = [episodes[to], episodes[at]]
    return { ...s, episodes }
  })

  const make = async () => {
    setError(null); setNote(null); setBusy('make')
    const j = await ask({ action: 'seriesMake', idea, skip: idea.made ?? [] })
    setBusy(null)
    if (!j) return
    if (j.error) setError(j.error)
    if (Array.isArray(j.madeKeys) && j.madeKeys.length) {
      change((s) => ({ ...s, made: Array.from(new Set([...(s.made ?? []), ...j.madeKeys])) }))
      setNote(`${j.madeKeys.length} DRAFT${j.madeKeys.length === 1 ? '' : 'S'} MADE · THEY ARE ON THE POSTS TAB`)
      onMade()
    }
  }
  const outfits = async (e: SeriesEpisode) => {
    setError(null); setBusy(e.key)
    const j = await ask({ action: 'make', themeId: e.subject.themeId })
    if (j?.error) setError(j.error)
    if (j) await read(idea)
    setBusy(null)
  }

  return (
    <div className="mt-6 rounded-[14px] border border-[#0A0A0A] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <span className={LABEL}>A SERIES OF {on.length}{idea.when ? ` · ${idea.when.toUpperCase()}` : ''}</span>
          <input className="mt-1 block w-full max-w-[520px] border-0 border-b border-transparent bg-transparent p-0 text-[26px] leading-tight text-[#0A0A0A] hover:border-[#E2E0DB] focus:border-[#0A0A0A] focus:outline-none" style={{ fontFamily: 'Archivo, sans-serif', fontWeight: 800 }}
            value={idea.name} maxLength={SERIES_NAME_MAX} aria-label="The series' name" onChange={(e) => change((s) => ({ ...s, name: e.target.value.toUpperCase() }))} />
          <p className="mt-2 max-w-[860px] text-[13px] leading-relaxed text-[#4A4E57] normal-case">{idea.premise}</p>
          {(idea.same || idea.changes) && (
            <p className="mt-1.5 max-w-[860px] text-[12px] leading-relaxed text-[#6B6B6B] normal-case">
              {idea.same && <><span className="uppercase tracking-[0.12em] text-[#4A4E57]">The same every time </span>{idea.same} </>}
              {idea.changes && <><span className="uppercase tracking-[0.12em] text-[#4A4E57]">What changes </span>{idea.changes}</>}
            </p>
          )}
        </div>
        <button type="button" className={SOFT} onClick={close}>CLOSE</button>
      </div>

      {busy === 'read' && !looks && <p className="py-16 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">READING ITS PHOTOGRAPHS…</p>}

      {looks && <>
        <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {rows.map(({ episode: e, line, built, waits }, i) => {
            const def = layoutDef(e.layout), lines = arcLines(e.layout)
            const mine = e.subject.projectId ? looks[e.subject.projectId]?.length ?? 0 : 0
            return (
              <div key={e.key} className={`min-w-0 ${e.off ? 'opacity-45' : ''}`}>
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="text-[12px] tracking-[0.14em] text-[#0A0A0A]">{e.off ? 'LEFT OUT' : `${on.indexOf(e) + 1} OF ${on.length}`} <span className="text-[#A8A8A4]">· {ARC_LABEL[e.role]}</span></span>
                  <span className="flex shrink-0 items-baseline gap-3">
                    {i > 0 && <button type="button" className={LINK} aria-label="Move it earlier" onClick={() => move(e.key, -1)}>←</button>}
                    {i < rows.length - 1 && <button type="button" className={LINK} aria-label="Move it later" onClick={() => move(e.key, 1)}>→</button>}
                    <button type="button" className={LINK} onClick={() => edit(e.key, { off: !e.off })}>{e.off ? 'PUT IT BACK' : 'LEAVE IT OUT'}</button>
                  </span>
                </div>
                <p className="mb-2 truncate text-[12px] text-[#6B6B6B] normal-case" title={e.subject.title}>From {e.subject.title}{mine ? ` · ${mine} look${mine === 1 ? '' : 's'}` : ''}</p>
                {built ? <Drawn api={layoutApi} l={built.layout} alt={`${line}: ${e.title ?? def?.label ?? ''}`} /> : (
                  <div className="relative overflow-hidden rounded-[10px] bg-[#F2F2F0]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={layoutExample(e.layout)} alt={`${def?.label ?? 'Template'}, an example`} className="aspect-[4/5] w-full object-cover opacity-60" />
                    <span className="absolute inset-x-0 bottom-0 bg-white/90 px-3 py-2 text-center text-[11px] tracking-[0.12em] text-[#4A4E57]">{e.off ? 'LEFT OUT' : waits ?? 'AN EXAMPLE OF THE TEMPLATE'}</span>
                  </div>
                )}
                {done.has(e.key) && <p className="mt-2 text-[11px] tracking-[0.12em] text-[#4A4E57]">DRAFT MADE</p>}
                {!e.off && !built && e.subject.themeId && !e.subject.projectId && <button type="button" className={`${LINE} mt-2`} disabled={busy !== null} onClick={() => void outfits(e)}>{busy === e.key ? 'STARTING…' : 'MAKE ITS OUTFITS'}</button>}
                {!e.off && !built && e.subject.projectId && <a className={`${LINE} mt-2 inline-block`} href={`/admin/outfit-review/projects/${e.subject.projectId}`}>{mine ? 'PICK MORE LOOKS' : 'CHOOSE THE LOOKS'}</a>}
                {!e.off && (
                  <div className="mt-2 space-y-2">
                    <select className={INPUT} value={`${e.role}:${e.layout}`} aria-label={`Kind of post for ${line}`}
                      onChange={(ev) => { const [role, layout] = ev.target.value.split(':') as [SeriesRole, LayoutId]; edit(e.key, { role, layout }) }}>
                      {ROLES.map((role) => (
                        <optgroup key={role} label={ARC_LABEL[role]}>
                          {arcLayouts(role).map((id) => <option key={`${role}:${id}`} value={`${role}:${id}`}>{layoutDef(id)?.label}{seriesNeeds(id) > mine ? ` (needs ${seriesNeeds(id)} looks)` : ''}</option>)}
                        </optgroup>
                      ))}
                    </select>
                    {lines.kicker && <input className={INPUT} value={e.kicker ?? ''} maxLength={SERIES_KICKER_MAX} aria-label={`Small line for ${line}`} placeholder={line} onChange={(ev) => edit(e.key, { kicker: ev.target.value.toUpperCase() || null })} />}
                    {lines.title && <input className={INPUT} value={e.title ?? ''} maxLength={e.layout === 'across' ? 16 : SERIES_TITLE_MAX} aria-label={`Title for ${line}`} placeholder="Title" onChange={(ev) => edit(e.key, { title: ev.target.value.toUpperCase() })} />}
                    {!lines.kicker && <p className="text-[12px] text-[#A8A8A4] normal-case">This template has no small line: the series is named in its caption.</p>}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {rows.some((r) => r.built) && (
          <div className="mt-8">
            <span className={LABEL}>ON THE GRID, NEWEST FIRST</span>
            <div className="mt-2 grid w-[330px] max-w-full grid-cols-3 gap-[3px]">
              {rows.filter((r) => r.built).reverse().map((r) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={r.episode.key} src={`${layoutApi}?${layoutQuery(r.built!.layout)}`} alt={r.line} className="aspect-[4/5] w-full bg-[#F2F2F0] object-cover" />
              ))}
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-[#E2E0DB] pt-4">
          <button type="button" className={DARK} disabled={busy !== null || !toMake.length} onClick={() => void make()}>
            {busy === 'make' ? 'MAKING THE DRAFTS… A MINUTE OR TWO' : toMake.length ? `MAKE ${toMake.length === on.length ? `THESE ${toMake.length} DRAFTS` : `THE ${toMake.length} THAT ${toMake.length === 1 ? 'IS' : 'ARE'} READY`}` : done.size ? 'ALL THAT IS READY IS MADE' : 'WAITS FOR PHOTOGRAPHS'}
          </button>
          <button type="button" className={LINK} disabled={busy !== null} onClick={async () => { setBusy('read'); await read(idea); setBusy(null) }}>READ THE PHOTOGRAPHS AGAIN</button>
          {note && <span className="text-[12px] tracking-[0.12em] text-[#4A4E57]">{note}</span>}
          <span className="text-[12px] text-[#6B6B6B] normal-case">Each becomes an ordinary draft in POSTS, in this order, its caption opening with the series&rsquo; name and number. A post made later keeps its number.</span>
        </div>
      </>}
      {error && <p className="mt-3 text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
    </div>
  )
}

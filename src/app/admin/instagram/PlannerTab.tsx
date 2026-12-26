'use client'

// INSTAGRAM STUDIO — PLANNER: thirty days, a few times each, with the grid beside them. FILL THE
// GAPS lays the finished posts out (day-plan.ts); she swaps or takes out what she likes, and
// nothing is saved, or goes to Instagram, until she presses SCHEDULE. What she has not saved is
// kept in this browser.

import { useEffect, useMemo, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import { gridOf } from '@/lib/instagram-studio/grid'
import { PLAN_DAYS, PLAN_TIMES, canPlan, changesFrom, fillGaps, firstPicture, freeSlots, planSlots, postName, putAt, seasonOf, suitsDay, timesWith, type Moves } from '@/lib/instagram-studio/day-plan'
import { dayValue, nextTime, whenWords } from '@/lib/instagram-studio/schedule-plan'
import type { StudioPost } from '@/lib/instagram-studio/types'
import GridPanel from './GridPanel'
import { Inside } from './SchedulePanel'
import { useSchedule } from './useSchedule'

const KEEP = 'myra-instagram-plan'
const BTN = 'px-5 py-2.5 text-[12px] tracking-[0.14em] rounded-full border border-[#0A0A0A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const DARK = `${BTN} bg-[#0A0A0A] text-white hover:opacity-85`
const LINE = `${BTN} text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#0A0A0A]`
const INPUT = 'rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
const Cross = () => <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>

const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const posts1 = (n: number) => `${n} POST${n === 1 ? '' : 'S'}`
interface Kept { moves: Moves; out: string[]; daily: string[] }
interface Slot { at: string; post: StudioPost | null }

export default function PlannerTab({ posts, refresh, onTimes, make, edit }: {
  posts: StudioPost[]
  refresh: () => Promise<void> | void
  onTimes: (times: Record<string, string>) => void
  /** Off to make more posts. */
  make: () => void
  /** Open a post's own card. */
  edit: (postId: string) => void
}) {
  const { times: saved, latest, account, blocked, setup, error, busy, send } = useSchedule({ postedCount: posts.filter((p) => p.status === 'posted').length, refresh, onTimes })
  const [moves, setMoves] = useState<Moves>({})
  /** Taken out by her: MYRA does not put these back. */
  const [out, setOut] = useState<string[]>([])
  const [daily, setDaily] = useState<string[]>(PLAN_TIMES)
  const [open, setOpen] = useState<{ at: string; postId: string | null } | null>(null)
  const [left, setLeft] = useState<{ postId: string; why: string }[]>([])
  const [done, setDone] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t) }, [])
  useEffect(() => {
    try {
      const k = JSON.parse(localStorage.getItem(KEEP) ?? 'null') as Kept | null
      if (k) { setMoves(k.moves ?? {}); setOut(k.out ?? []); if (k.daily?.length) setDaily(k.daily) }
    } catch { /* starts fresh */ }
    setLoaded(true)
  }, [])
  useEffect(() => { if (loaded) try { localStorage.setItem(KEEP, JSON.stringify({ moves, out, daily } satisfies Kept)) } catch { /* only forgets on leaving */ } }, [loaded, moves, out, daily])

  const openKey = open ? `${open.at} ${open.postId}` : ''
  useEffect(() => {
    const el = openKey ? document.getElementById('plan-open') : null
    // Taller than a phone's screen: start at its top, where the choices are.
    el?.scrollIntoView({ block: el.offsetHeight > window.innerHeight - 160 ? 'start' : 'nearest', behavior: 'smooth' })
  }, [openKey])

  const byId = useMemo(() => new Map(posts.map((p) => [p.post_id, p])), [posts])
  const times = useMemo(() => timesWith(saved ?? {}, moves, posts, now.getTime()), [saved, moves, posts, now])
  const changes = changesFrom(saved ?? {}, times, posts)
  const changed = changes.set.length + changes.clear.length
  const unsaved = changes.set.map((s) => s.postId)
  const free = useMemo(() => planSlots(daily, now), [daily, now])
  const gapsLeft = useMemo(() => freeSlots(free, times), [free, times])
  const waiting = posts.filter((p) => canPlan(p) && !times[p.post_id])
  const could = waiting.filter((p) => !out.includes(p.post_id) && gapsLeft.some((d) => suitsDay(p, d)))

  // Each day's times, with any post she timed at another hour among them.
  const days = useMemo(() => {
    const list = Array.from({ length: PLAN_DAYS }, (_, i) => ({ day: new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), slots: [] as Slot[] }))
    const at = new Map(list.map((d) => [dayValue(d.day), d]))
    for (const [id, t] of Object.entries(times)) at.get(dayValue(new Date(t)))?.slots.push({ at: t, post: byId.get(id) ?? null })
    for (const d of gapsLeft) at.get(dayValue(d))?.slots.push({ at: d.toISOString(), post: null })
    for (const d of list) d.slots.sort((a, b) => a.at.localeCompare(b.at))
    return list.filter((d) => d.slots.length)
  }, [times, gapsLeft, byId, now])
  const all = days.flatMap((d) => d.slots)
  const filled = all.filter((s) => s.post).length, gaps = all.length - filled
  const firstGap = all.find((s) => !s.post)
  const later = Object.keys(times).length - filled

  const change = (m: Moves) => { setMoves((x) => ({ ...x, ...m })); setDone(null) }
  const fill = () => {
    const r = fillGaps(free, posts.filter((p) => !out.includes(p.post_id)), times, new Date())
    change(r.moves); setLeft(r.left); setOpen(null)
  }
  const takeOut = (id: string) => { change({ [id]: null }); setOut((o) => (o.includes(id) ? o : [...o, id])); setOpen(null) }
  const put = (id: string) => {
    if (!open) return
    change(putAt(times, id, open.at, open.postId))
    setOut((o) => o.filter((x) => x !== id)); setLeft((l) => l.filter((x) => x.postId !== id)); setOpen({ at: open.at, postId: id })
  }
  const save = async () => {
    const n = changes.set.length
    const ok = (!changes.clear.length || await send({ action: 'clear', postIds: changes.clear })) && (!n || await send({ action: 'set', items: changes.set }))
    // What is saved is no longer a change; what did not save stays on the plan.
    setMoves((m) => Object.fromEntries(Object.entries(m).filter(([id, t]) => (t ? new Date(latest.current[id] ?? 0).getTime() !== new Date(t).getTime() : !!latest.current[id]))))
    if (ok) setDone(n ? `${posts1(n)} SCHEDULED` : 'SAVED')
  }

  const tiles = gridOf(posts, times, account)
  const openFromGrid = (id: string) => { if (times[id]) { setOpen({ at: times[id], postId: id }); } else edit(id) }

  const picker = () => {
    if (!open) return null
    const at = new Date(open.at), here = open.postId ? byId.get(open.postId) : null
    const inPlan = Object.keys(times).filter((id) => id !== open.postId).sort((a, b) => times[a].localeCompare(times[b])).flatMap((id) => byId.get(id) ?? [])
    const fits = (p: StudioPost) => suitsDay(p, at)
    const choices = [...waiting.filter(fits), ...inPlan, ...waiting.filter((p) => !fits(p))]
    return (
      <div id="plan-open" className="col-span-full scroll-mb-6 scroll-mt-4 xl:scroll-mt-32 min-w-0 rounded-[14px] border border-[#0A0A0A] bg-white p-4 sm:p-5" role="region" aria-label={`The post for ${whenWords(at)}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-[15px] tracking-[0.08em] text-[#0A0A0A]">{whenWords(at).toUpperCase()}</h3>
          <button type="button" aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full border border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white" onClick={() => setOpen(null)}><Cross /></button>
        </div>
        <p className="mb-2 text-[13px] tracking-[0.1em] text-[#0A0A0A]">{here ? 'SWAP IT FOR' : 'CHOOSE A POST'}</p>
        {choices.length ? (
          <div data-lenis-prevent className="flex gap-3 overflow-x-auto pb-2">
            {choices.map((p) => (
              <button key={p.post_id} type="button" className="w-[130px] flex-shrink-0 text-left 2xl:w-[160px]" onClick={() => put(p.post_id)} aria-label={`Put ${postName(p)} here`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(firstPicture(p), 400)} alt="" loading="lazy" className="aspect-[4/5] w-full rounded-[10px] bg-[#F2F2F0] object-cover ring-offset-2 hover:ring-2 hover:ring-[#0A0A0A]" />
                <span className="mt-1.5 block truncate text-[12px] text-[#0A0A0A]">{postName(p)}</span>
                <span className="block text-[12px] text-[#0A0A0A] normal-case">{times[p.post_id] ? `Swaps with ${whenWords(new Date(times[p.post_id]))}` : fits(p) ? 'No time yet' : `About ${seasonOf(p)}`}</span>
              </button>
            ))}
          </div>
        ) : <p className="text-[14px] text-[#0A0A0A] normal-case">Every finished post is used. Make some more and they show here.</p>}
        {here && <div className="mt-4"><Inside key={here.post_id} post={here} chosen toggle={() => takeOut(here.post_id)} edit={() => edit(here.post_id)} /></div>}
      </div>
    )
  }

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-8 2xl:grid-cols-[minmax(0,1fr)_440px]">
      <section className="min-w-0" aria-label="Planner">
        <div className="z-10 rounded-[14px] border border-[#E2E0DB] bg-white p-4 sm:p-5 xl:sticky xl:top-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[18px] tracking-[0.06em] text-[#0A0A0A]">{saved === null ? 'READING YOUR PLAN…' : `${filled} OF ${all.length} FILLED`}</h2>
              {saved !== null && <p className="mt-1 text-[14px] text-[#0A0A0A] normal-case">
                {firstGap ? `${gaps} gap${gaps === 1 ? '' : 's'}, the first on ${whenWords(new Date(firstGap.at))}.` : `Full for the next ${PLAN_DAYS} days.`} {waiting.length} finished post{waiting.length === 1 ? '' : 's'} with no time yet.{later > 0 ? ` ${later} more go${later === 1 ? 'es' : ''} up after these days.` : ''}
              </p>}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {done && !changed && <span className="text-[13px] tracking-[0.1em] text-[#0A0A0A]" role="status">{done}</span>}
              {changed > 0 && <button type="button" className={LINE} disabled={busy} onClick={() => { setMoves({}); setLeft([]); setOpen(null) }}>UNDO WHAT IS NOT SAVED</button>}
              <button type="button" className={changed ? LINE : DARK} disabled={busy || saved === null || !gaps || !could.length} onClick={fill}>FILL THE GAPS</button>
              {changed > 0 && <button type="button" className={DARK} disabled={busy || !!setup || saved === null} onClick={() => void save()}>{busy ? 'SAVING…' : changes.set.length ? `SCHEDULE ${posts1(changes.set.length)}` : 'SAVE THE CHANGES'}</button>}
            </div>
          </div>
          {changed > 0 && <p className="mt-2 text-[14px] text-[#0A0A0A] normal-case">Not saved yet: the ones with a black time. Press SCHEDULE and each goes to Instagram by itself at its time.</p>}
          {(setup || blocked) && <p className="mt-2 text-[14px] text-[#B83A3A] normal-case">{setup ?? `${blocked}. You can set times now, but nothing will go up until it is connected.`}</p>}
          {error && <p className="mt-2 text-[14px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[12px] tracking-[0.14em] text-[#0A0A0A]">TIMES EACH DAY</span>
          {daily.map((t, i) => (
            <span key={i} className="flex items-center">
              <input type="time" step={900} className={INPUT} value={t} aria-label={`Time ${i + 1}`} onChange={(e) => { if (e.target.value) setDaily((d) => d.map((x, k) => (k === i ? e.target.value : x))) }} />
              {daily.length > 1 && <button type="button" aria-label={`Remove ${t}`} className="flex h-9 w-8 items-center justify-center text-[#0A0A0A]" onClick={() => setDaily((d) => d.filter((_, k) => k !== i))}><Cross /></button>}
            </span>
          ))}
          {nextTime(daily) && <button type="button" className={LINE} onClick={() => setDaily((d) => { const t = nextTime(d); return t ? [...d, t].sort() : d })}>+ ANOTHER TIME</button>}
        </div>

        {left.some((l) => byId.has(l.postId) && !times[l.postId]) && (
          <div className="mt-4 rounded-[12px] bg-[#F5F5F3] p-4">
            <p className="text-[13px] tracking-[0.1em] text-[#0A0A0A]">LEFT OUT BY MYRA</p>
            <ul className="mt-2 space-y-1">{left.filter((l) => byId.has(l.postId) && !times[l.postId]).map((l) => <li key={l.postId} className="text-[14px] text-[#0A0A0A] normal-case"><b>{postName(byId.get(l.postId)!)}</b>. {l.why}.</li>)}</ul>
          </div>
        )}
        {out.some((id) => waiting.some((p) => p.post_id === id)) && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[12px] bg-[#F5F5F3] p-4">
            <p className="mr-auto text-[14px] text-[#0A0A0A] normal-case">You took out {waiting.filter((p) => out.includes(p.post_id)).map(postName).join(', ')}. MYRA will not put {waiting.filter((p) => out.includes(p.post_id)).length === 1 ? 'it' : 'them'} back.</p>
            <button type="button" className={LINE} onClick={() => setOut([])}>LET MYRA USE {waiting.filter((p) => out.includes(p.post_id)).length === 1 ? 'IT' : 'THEM'} AGAIN</button>
          </div>
        )}

        {saved !== null && (
          <div className="mt-6 grid grid-flow-row-dense grid-cols-[repeat(auto-fill,minmax(min(100%,600px),1fr))] gap-x-8 gap-y-7">
            {days.map(({ day, slots }) => {
              const n = slots.filter((s) => s.post).length
              const isOpen = !!open && dayValue(new Date(open.at)) === dayValue(day)
              return [
                <div key={dayValue(day)} className="min-w-0 border-t border-[#0A0A0A] pt-3">
                  <div className="mb-2.5 flex items-baseline justify-between">
                    <h3 className="text-[15px] tracking-[0.06em] text-[#0A0A0A]">{day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}</h3>
                    <span className="text-[13px] text-[#0A0A0A] normal-case">{n === slots.length ? 'Full' : `${n} of ${slots.length}`}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {slots.map((s) => {
                      const id = s.post?.post_id ?? null, on = !!open && open.at === s.at && open.postId === id
                      const toggle = () => setOpen(on ? null : { at: s.at, postId: id })
                      const ring = on ? 'ring-2 ring-[#0A0A0A] ring-offset-2' : 'ring-offset-2 hover:ring-1 hover:ring-[#0A0A0A]'
                      if (!s.post) return (
                        <button key={s.at} type="button" aria-expanded={on} aria-label={`Choose a post for ${whenWords(new Date(s.at))}`} onClick={toggle} className={`flex aspect-[4/5] w-full flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-[#0A0A0A] text-[#0A0A0A] ${ring}`}>
                          <span className="text-[22px] leading-none" aria-hidden="true">+</span><span className="text-[13px]">{clock(new Date(s.at))}</span>
                        </button>
                      )
                      return (
                        <div key={`${s.at}-${id}`} className="relative min-w-0">
                          <button type="button" aria-expanded={on} aria-label={`${postName(s.post)}, ${whenWords(new Date(s.at))}`} title={postName(s.post)} onClick={toggle} className={`block w-full overflow-hidden rounded-[10px] bg-[#F2F2F0] ${ring}`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={thumbUrl(firstPicture(s.post), 400)} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" />
                          </button>
                          <span className={`pointer-events-none absolute bottom-1.5 left-1.5 rounded-full px-2 py-0.5 text-[12px] ${unsaved.includes(id!) ? 'bg-[#0A0A0A] text-white' : 'bg-white text-[#0A0A0A]'}`}>{clock(new Date(s.at))}</span>
                          <button type="button" aria-label={`Take ${postName(s.post)} out`} onClick={() => takeOut(id!)} className="absolute right-0 top-0 p-1.5"><span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"><Cross /></span></button>
                        </div>
                      )
                    })}
                  </div>
                </div>,
                isOpen && <div key="open" className="contents">{picker()}</div>,
              ]
            })}
          </div>
        )}
        {saved !== null && gaps > 0 && !could.length && (
          <div className="mt-8 flex flex-wrap items-center gap-4 rounded-[14px] border border-[#E2E0DB] bg-white p-5">
            <p className="mr-auto text-[14px] text-[#0A0A0A] normal-case">{gaps} more post{gaps === 1 ? '' : 's'} would fill the {PLAN_DAYS} days.</p>
            <button type="button" className={DARK} onClick={make}>MAKE MORE IN 3 WAYS</button>
          </div>
        )}
      </section>
      <div className="mt-10 xl:mt-0">
        <GridPanel tiles={tiles} chosen={unsaved} opened={open?.postId ?? null} open={openFromGrid} connected={!!account} loading={saved === null} />
      </div>
    </div>
  )
}

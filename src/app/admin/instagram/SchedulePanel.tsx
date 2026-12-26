'use client'

// INSTAGRAM STUDIO — SCHEDULE: choose drafts in the order they should go up, say which days and
// what times, and each gets its slot. Shown over all the drafts on POSTS, and over the 3 ways
// ones on their own tab. The times are hers (this computer's clock).

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { AccountMedia, StudioPost } from '@/lib/instagram-studio/types'
import { gridOf } from '@/lib/instagram-studio/grid'
import { dayValue, spreadTimes, whenWords as when } from '@/lib/instagram-studio/schedule-plan'
import GridPanel from './GridPanel'

const API = '/api/admin/instagram/schedule'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const LINK = 'text-[11px] tracking-[0.12em] text-[#0A0A0A] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[11px] tracking-[0.16em] text-[#0A0A0A]'
const CHIP = (on: boolean) => `rounded-full border px-3 py-1.5 text-[11px] tracking-[0.12em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] text-[#0A0A0A] hover:border-[#0A0A0A]'}`
const WEEK: [number, string][] = [[1, 'MON'], [2, 'TUE'], [3, 'WED'], [4, 'THU'], [5, 'FRI'], [6, 'SAT'], [0, 'SUN']]

const nameOf = (p: StudioPost) => p.images.map((s) => s.layout?.title || s.cover?.title || s.phone?.title || '').find(Boolean) || p.project_title || 'Post'

/** What is inside a post: every slide in order, then its caption. */
function Inside({ post, chosen, toggle, close, edit }: { post: StudioPost; chosen: boolean; toggle: () => void; close: () => void; edit?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [post.post_id])
  const film = post.images.find((s) => s.video_url)
  return (
    <div ref={box} className="col-span-full min-w-0 scroll-my-6 rounded-[12px] bg-[#F5F5F3] p-4" role="region" aria-label={`Inside ${nameOf(post)}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] tracking-[0.08em] text-[#0A0A0A]">{nameOf(post)} · {film ? 'VIDEO' : `${post.images.length} SLIDE${post.images.length === 1 ? '' : 'S'}`}</p>
        <div className="flex items-center gap-4">
          {edit && <button type="button" className={LINK} onClick={edit}>EDIT THIS POST</button>}
          <button type="button" className={LINK} onClick={close}>CLOSE</button>
          <button type="button" className={BTN_DARK} onClick={toggle}>{chosen ? 'TAKE OUT' : 'CHOOSE THIS POST'}</button>
        </div>
      </div>
      <div data-lenis-prevent className="mt-3 flex gap-3 overflow-x-auto pb-2">
        {post.images.map((s, i) => (
          <div key={`${i}-${s.url}`} className="w-[240px] flex-shrink-0 2xl:w-[300px]">
            <div className={`overflow-hidden rounded-[10px] bg-white ${s.video_url ? 'aspect-[9/16]' : 'aspect-[4/5]'}`}>
              {s.video_url ? <video src={s.video_url} poster={s.url || undefined} controls loop muted playsInline preload="metadata" className="h-full w-full object-contain" />
                // eslint-disable-next-line @next/next/no-img-element
                : s.url ? <img src={thumbUrl(s.url, 800)} alt={`Slide ${i + 1}`} className="h-full w-full object-contain" />
                : <span className="flex h-full items-center justify-center text-[11px] tracking-[0.12em] text-[#0A0A0A]">NOT MADE YET</span>}
            </div>
            <p className="mt-1.5 text-[11px] text-[#0A0A0A]">{i + 1} OF {post.images.length}</p>
          </div>
        ))}
      </div>
      {post.caption && <p className="mt-2 max-w-[760px] whitespace-pre-line text-[13px] leading-relaxed text-[#0A0A0A] normal-case">{post.caption}</p>}
    </div>
  )
}

export default function SchedulePanel({ posts, all, refresh, canEdit, title = 'SCHEDULE', large = false, incoming, onTimes }: {
  posts: StudioPost[]
  /** Every post in the studio, for the grid, when `posts` is only some of them. */
  all?: StudioPost[]
  /** Read the studio's posts again: one has gone up by itself. */
  refresh?: () => Promise<void> | void
  /** The posts' own cards are on this page, to edit them. */
  canEdit?: boolean
  title?: string
  /** Big enough to judge a post by, for posts that are one slide. */
  large?: boolean
  /** The schedule as it came back when a post's own card changed it. */
  incoming?: unknown
  /** Told the times whenever they are read, for the cards. */
  onTimes?: (times: Record<string, string>) => void
}) {
  const [account, setAccount] = useState<AccountMedia[] | null>(null)
  const [opened, setOpened] = useState<string | null>(null)
  const [times, setTimes] = useState<Record<string, string> | null>(null)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [setup, setSetup] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const [from, setFrom] = useState(() => dayValue(new Date(Date.now() + 86_400_000)))
  const [at, setAt] = useState<string[]>(['18:00'])
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6])

  const latest = useRef<Record<string, string>>({})
  const again = useRef(refresh)
  again.current = refresh
  const tell = useRef(onTimes)
  tell.current = onTimes
  const take = useCallback((j: any) => {
    if (!j?.times) { setTimes((t) => t ?? {}); return }
    latest.current = j.times
    tell.current?.(j.times)
    setTimes(j.times); setBlocked(j.blocked ?? null); setSetup(j.setup ?? null)
    // One failed read of the profile does not empty the grid.
    setAccount((a) => j.account ?? (j.blocked ? null : a))
  }, [])
  const load = useCallback(async () => {
    const due = Object.values(latest.current).some((t) => new Date(t).getTime() <= Date.now())
    try { take(await (await fetch(API, { cache: 'no-store' })).json()) } catch { setTimes((t) => t ?? {}) }
    if (due) await again.current?.()
  }, [take])
  useEffect(() => { if (incoming) take(incoming) }, [incoming, take])
  // Read again when a post goes up from here, every minute, and on coming back to the page.
  const postedCount = (all ?? posts).filter((p) => p.status === 'posted').length
  useEffect(() => { void load() }, [load, postedCount])
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') void load() }
    const t = setInterval(look, 60_000)
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', look) }
  }, [load])
  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null)
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      take(j)
      if (!r.ok || j?.error) { setError(j?.error || 'That did not go through. Try again'); return false }
      return true
    } catch { setError('That did not go through. Try again'); return false } finally { setBusy(false) }
  }

  const ready = useMemo(() => posts.filter((p) => p.status === 'ready' && p.images.some((s) => s.url)), [posts])
  // What she chose and is still there, in her order.
  const going = chosen.filter((id) => ready.some((p) => p.post_id === id))
  const taken = Object.entries(times ?? {}).filter(([id]) => !going.includes(id)).map(([, t]) => t)
  const slots = spreadTimes(going.length, { from, times: at, days }, taken)
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  const waiting = ready.filter((p) => !times?.[p.post_id])
  const set = ready.filter((p) => times?.[p.post_id]).sort((a, b) => times![a.post_id].localeCompare(times![b.post_id]))

  // The grid as it would be with the times she is choosing now, before they are saved.
  const planned: Record<string, string> = { ...times }
  going.forEach((id, i) => { if (slots[i]) planned[id] = slots[i].toISOString() })
  const tiles = gridOf(all ?? posts, planned, account)

  if (!ready.length) return null
  return (
    <section className="rounded-[14px] border border-[#E2E0DB] bg-white p-5 xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-8 2xl:grid-cols-[minmax(0,1fr)_440px]" aria-label="Schedule">
      <div className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">{title}</h2>
          <p className="mt-1 max-w-[760px] text-[13px] text-[#0A0A0A] normal-case">Click a post to see inside it. Press its circle to choose it, in the order they should go up, then set the days and times. Each one goes to Instagram by itself, within {15} minutes of its time.</p>
        </div>
        <div className="flex gap-4">
          {waiting.length > 0 && <button type="button" className={LINK} onClick={() => setChosen(waiting.map((p) => p.post_id))}>CHOOSE ALL {waiting.length}</button>}
          {going.length > 0 && <button type="button" className={LINK} onClick={() => setChosen([])}>CLEAR</button>}
        </div>
      </div>
      {(setup || blocked) && <p className="mt-3 text-[13px] text-[#B83A3A] normal-case">{setup ?? `${blocked}. You can set times now, but nothing will go up until it is connected.`}</p>}
      {error && <p className="mt-3 text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</p>}

      <div className={`mt-4 grid grid-flow-row-dense ${large ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4' : 'grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3'}`}>
        {[...set, ...waiting].map((p) => {
          const n = going.indexOf(p.post_id), slot = n >= 0 ? slots[n] : null, has = times?.[p.post_id]
          return (
            <Fragment key={p.post_id}>
            <div className="relative min-w-0">
              <button type="button" aria-expanded={opened === p.post_id} aria-label={`See inside ${nameOf(p)}`} onClick={() => setOpened(opened === p.post_id ? null : p.post_id)} title={nameOf(p)}
                className={`relative block w-full overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 ${n >= 0 ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(p.images.find((s) => s.url)!.url, large ? 900 : 400)} alt={nameOf(p)} className="aspect-[4/5] w-full object-cover" />
              </button>
              <button type="button" aria-pressed={n >= 0} aria-label={`${n >= 0 ? 'Take out' : 'Choose'} ${nameOf(p)}`} onClick={() => toggle(p.post_id)} className="absolute right-0 top-0 p-2">
                <span className={`flex h-7 w-7 items-center justify-center rounded-full border text-[12px] ${n >= 0 ? 'border-white bg-[#0A0A0A] text-white' : 'border-[#0A0A0A] bg-white/90 text-[#0A0A0A] hover:bg-white'}`}>{n >= 0 ? n + 1 : '+'}</span>
              </button>
              <p className="mt-1.5 truncate text-[11px] tracking-[0.06em] text-[#0A0A0A]">{nameOf(p)}</p>
              <p className={`text-[11px] ${slot || has ? 'text-[#0A0A0A]' : 'text-[#0A0A0A]'}`}>{slot ? when(slot) : has ? when(new Date(has)) : 'NO TIME YET'}</p>
              {has && <button type="button" className={LINK} disabled={busy} onClick={() => void send({ action: 'clear', postIds: [p.post_id] })}>TAKE OFF</button>}
            </div>
            {opened === p.post_id && <Inside post={p} chosen={n >= 0} toggle={() => toggle(p.post_id)} close={() => setOpened(null)}
              edit={canEdit ? () => document.getElementById(`post-${p.post_id}`)?.scrollIntoView({ behavior: 'smooth' }) : undefined} />}
            </Fragment>
          )
        })}
      </div>

      {going.length > 0 && (
        <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-4 border-t border-[#E2E0DB] pt-4">
          <label className="block"><span className={LABEL}>FROM</span><br /><input type="date" className={`${INPUT} mt-1.5`} value={from} min={dayValue(new Date())} onChange={(e) => setFrom(e.target.value)} /></label>
          <div>
            <span className={LABEL}>TIMES EACH DAY</span>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {at.map((t, i) => (
                <span key={i} className="flex items-center gap-1">
                  <input type="time" step={900} className={INPUT} value={t} aria-label={`Time ${i + 1}`} onChange={(e) => setAt((a) => a.map((x, k) => (k === i ? e.target.value : x)))} />
                  {at.length > 1 && <button type="button" className={LINK} aria-label={`Remove time ${i + 1}`} onClick={() => setAt((a) => a.filter((_, k) => k !== i))}>×</button>}
                </span>
              ))}
              {at.length < 4 && <button type="button" className={LINK} onClick={() => setAt((a) => [...a, ['09:00', '12:30', '18:00', '20:00'].find((t) => !a.includes(t)) ?? '21:00'])}>+ ANOTHER TIME</button>}
            </div>
          </div>
          <div>
            <span className={LABEL}>DAYS</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{WEEK.map(([d, label]) => <button key={d} type="button" aria-pressed={days.includes(d)} className={CHIP(days.includes(d))} onClick={() => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))}>{label}</button>)}</div>
          </div>
          <div className="ml-auto text-right">
            <p className="mb-2 text-[13px] text-[#0A0A0A] normal-case">{slots.length === going.length ? (slots.length > 1 ? `${when(slots[0])} to ${when(slots[slots.length - 1])}` : when(slots[0])) : 'Choose a day and a time'}</p>
            <button type="button" className={BTN_DARK} disabled={busy || !!setup || slots.length !== going.length}
              onClick={async () => { if (await send({ action: 'set', items: going.map((postId, i) => ({ postId, at: slots[i].toISOString() })) })) setChosen([]) }}>
              {busy ? 'SAVING…' : `SCHEDULE ${going.length} POST${going.length === 1 ? '' : 'S'}`}
            </button>
          </div>
        </div>
      )}
      </div>
      <div className="mt-8 xl:mt-0">
        <GridPanel tiles={tiles} chosen={going} opened={opened} open={setOpened} connected={!!account} loading={times === null} />
      </div>
    </section>
  )
}

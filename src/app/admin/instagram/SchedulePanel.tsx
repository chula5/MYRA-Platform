'use client'

// INSTAGRAM STUDIO — SCHEDULE: choose drafts in the order they should go up, say which days and
// what times, and each gets its slot. Shown over all the drafts on POSTS, and over the 3 ways
// ones on their own tab. The times are hers (this computer's clock).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { StudioPost } from '@/lib/instagram-studio/types'
import { dayValue, spreadTimes } from '@/lib/instagram-studio/schedule-plan'

const API = '/api/admin/instagram/schedule'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const LINK = 'text-[11px] tracking-[0.12em] text-[#0A0A0A] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[11px] tracking-[0.16em] text-[#0A0A0A]'
const CHIP = (on: boolean) => `rounded-full border px-3 py-1.5 text-[11px] tracking-[0.12em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] text-[#0A0A0A] hover:border-[#0A0A0A]'}`
const WEEK: [number, string][] = [[1, 'MON'], [2, 'TUE'], [3, 'WED'], [4, 'THU'], [5, 'FRI'], [6, 'SAT'], [0, 'SUN']]

const when = (d: Date) => `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
const nameOf = (p: StudioPost) => p.images.map((s) => s.layout?.title || s.cover?.title || '').find(Boolean) || p.project_title || 'Post'

export default function SchedulePanel({ posts, title = 'SCHEDULE', large = false }: { posts: StudioPost[]; title?: string; /** Big enough to judge a post by. */ large?: boolean }) {
  const [times, setTimes] = useState<Record<string, string> | null>(null)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [setup, setSetup] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const [from, setFrom] = useState(() => dayValue(new Date(Date.now() + 86_400_000)))
  const [at, setAt] = useState<string[]>(['18:00'])
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6])

  const take = useCallback((j: any) => { if (j?.times) { setTimes(j.times); setBlocked(j.blocked ?? null); setSetup(j.setup ?? null) } }, [])
  useEffect(() => { void fetch(API, { cache: 'no-store' }).then((r) => r.json()).then(take).catch(() => setTimes({})) }, [take])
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

  if (!ready.length) return null
  return (
    <section className="rounded-[14px] border border-[#E2E0DB] bg-white p-5" aria-label="Schedule">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">{title}</h2>
          <p className="mt-1 max-w-[760px] text-[13px] text-[#0A0A0A] normal-case">Click the posts in the order they should go up, then choose the days and times. Each one goes to Instagram by itself, within {15} minutes of its time.</p>
        </div>
        <div className="flex gap-4">
          {waiting.length > 0 && <button type="button" className={LINK} onClick={() => setChosen(waiting.map((p) => p.post_id))}>CHOOSE ALL {waiting.length}</button>}
          {going.length > 0 && <button type="button" className={LINK} onClick={() => setChosen([])}>CLEAR</button>}
        </div>
      </div>
      {(setup || blocked) && <p className="mt-3 text-[13px] text-[#B83A3A] normal-case">{setup ?? `${blocked}. You can set times now, but nothing will go up until it is connected.`}</p>}
      {error && <p className="mt-3 text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</p>}

      <div className={`mt-4 grid gap-4 ${large ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(130px,1fr))]'}`}>
        {[...set, ...waiting].map((p) => {
          const n = going.indexOf(p.post_id), slot = n >= 0 ? slots[n] : null, has = times?.[p.post_id]
          return (
            <div key={p.post_id} className="min-w-0">
              <button type="button" aria-pressed={n >= 0} onClick={() => toggle(p.post_id)} title={nameOf(p)}
                className={`relative block w-full overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 ${n >= 0 ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(p.images.find((s) => s.url)!.url, large ? 900 : 400)} alt={nameOf(p)} className="aspect-[4/5] w-full object-cover" />
                {n >= 0 && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] text-white">{n + 1}</span>}
              </button>
              <p className="mt-1.5 truncate text-[11px] tracking-[0.06em] text-[#0A0A0A]">{nameOf(p)}</p>
              <p className={`text-[11px] ${slot || has ? 'text-[#0A0A0A]' : 'text-[#0A0A0A]'}`}>{slot ? when(slot) : has ? when(new Date(has)) : 'NO TIME YET'}</p>
              {has && <button type="button" className={LINK} disabled={busy} onClick={() => void send({ action: 'clear', postIds: [p.post_id] })}>TAKE OFF</button>}
            </div>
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
    </section>
  )
}

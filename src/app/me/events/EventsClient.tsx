'use client'

// EVENTS — what she is dressing for, and what she is looking for.
//
// Her calendar says which days are worth dressing for; this room answers the
// next question. For any of those days she can set MYRA a task — "find a black
// dress" — and say, every single time, where the outfit may come from: the
// wardrobe she already has, new pieces, or both. She can also add an occasion
// by hand when it never made it into her calendar.
//
// The calendar plumbing (connect, read, disconnect) is the calendar panel's,
// reused rather than rebuilt.

import { useEffect, useState } from 'react'
import {
  disconnectMyCalendar, importAppleCalendar, loadCalendarPanel, setMyEventStatus, syncMyCalendar, type CalendarPanelView,
} from '../dressing-room/calendar-actions'
import { appleCalendarAvailable, readAppleCalendar } from '@/lib/native/apple-calendar'
import {
  dismissMyEventPick, keepLookingForMyEvent, loadMyEvents, removeMyStylingTask, scheduleMyStylingTask, setMyEventBrief, setMyStylingTaskStatus, type EventsAreaView,
} from './actions'
import WaysToWear from '@/components/me/WaysToWear'
import FallbackImage from '@/components/FallbackImage'
import { ArrowIcon, CalendarIcon, PlusIcon } from '@/components/me/AppIcons'

type Task = EventsAreaView['tasks'][number]
type TaskSource = Task['source']
type EventPicks = EventsAreaView['picks'][number]
type Pick = EventPicks['picks'][number]

const T = 'text-[17px] sm:text-[19px]'
const SMALL = 'text-[15px] sm:text-[17px]'
const FIELD = `${T} w-full bg-white/90 border border-white rounded-full px-5 py-3 text-[#0B0C0E] placeholder:text-[#7A7E85] shadow-[0_6px_18px_-12px_rgba(20,22,26,0.3)] focus:outline-none focus:border-[#0B0C0E]`
const CARD = 'w-full app-card px-5 md:px-7 py-6'
const ROW = 'app-card px-4 sm:px-6 py-4'

const OCCASION: Record<string, string> = { event: 'An occasion', dinner_drinks: 'Dinner or drinks', travel: 'A trip', work_elevated: 'Work, visible', casual_day: 'A day out' }
const SOURCES: { id: TaskSource; label: string }[] = [
  { id: 'wardrobe', label: 'My wardrobe' },
  { id: 'new', label: 'New pieces' },
  { id: 'both', label: 'Both' },
]
const SOURCE_LABEL: Record<string, string> = { wardrobe: 'From my wardrobe', new: 'New pieces', both: 'Wardrobe and new' }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
function ClockIcon() { return <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden><circle cx="12" cy="12" r="8.5" {...ICON} /><path d="M12 7v5l3.5 2.5" {...ICON} /></svg> }
function PinIcon() { return <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden><path d="M20 10c0 5.4-8 11-8 11S4 15.4 4 10a8 8 0 1116 0Z" {...ICON} /><circle cx="12" cy="10" r="2.5" {...ICON} /></svg> }
function MealIcon() { return <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden><path d="M6 3v7M3.5 3v4a2.5 2.5 0 005 0V3M6 10v11M16 3v18M16 3c3 1 4.5 4 4.5 7.5H16" {...ICON} /></svg> }
function AppleIcon() { return <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden><path fill="currentColor" d="M16.4 12.7c0-2.5 2-3.6 2.1-3.7-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.7.9-.8 0-2-.9-3.2-.9-1.7 0-3.2 1-4.1 2.5-1.7 3-.4 7.5 1.3 10 .8 1.2 1.8 2.5 3.1 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.6-1-2.6-4.1zM14 5.4c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.2-.6 2.8-1.4z" /></svg> }
function TaskIcon() { return <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden><rect x="3" y="3" width="14" height="16" rx="2" {...ICON} /><path d="m11 16 8.5-8.5 2 2L13 18l-3 1 1-3Z" {...ICON} /></svg> }

type CalendarEvent = CalendarPanelView['events'][number]
type KnownEvent = EventsAreaView['knownEvents'][number]
interface Day { date: Date; time: number; weekday: string; dayNum: number; month: string; full: string }
/** One day, read from either a calendar timestamp or a plain YYYY-MM-DD (local, so it cannot drift a day). */
function dayOf(v: string): Day {
  const plain = /^\d{4}-\d{2}-\d{2}$/.test(v ?? '')
  const date = plain ? new Date(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10))) : new Date(v)
  const day0 = new Date(date); day0.setHours(0, 0, 0, 0)
  return {
    date,
    time: day0.getTime(),
    weekday: date.toLocaleDateString('en-GB', { weekday: 'short' }),
    dayNum: date.getDate(),
    month: date.toLocaleDateString('en-GB', { month: 'short' }).replace('.', '').slice(0, 3),
    full: date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
  }
}

/** A day written as YYYY-MM-DD, read as plain text so it cannot drift a day. */
function readDay(iso: string): { month: string; day: string; full: string } {
  const [y, m, d] = (iso ?? '').split('-')
  const name = MONTHS[Number(m) - 1] ?? ''
  return {
    month: name.slice(0, 3),
    day: d ? String(Number(d)) : '',
    full: [d ? Number(d) : null, name, y].filter(Boolean).join(' '),
  }
}

/**
 * A flight in her calendar is not an occasion in itself, but it is something
 * to dress for: MYRA shows it as a suggestion — an airport outfit — with the
 * flight, short, underneath (Chloe, 2026-12-02).
 */
function readFlight(title: string): { route: string } | null {
  if (!/^\s*(flight|fly|flying)\b/i.test(title)) return null
  const code = title.match(/\b([A-Z0-9]{2}\s?\d{2,4})\b/)?.[1]
  const legs = title.match(/\bfrom\s+(.+?)\s+to\s+(.+?)\s*$/i)
  const route = legs ? `${legs[1].trim()} → ${legs[2].trim()}` : title.replace(/^\s*(flight|fly|flying)\s*:?\s*/i, '')
  return { route: [code, route].filter(Boolean).join(' · ') }
}

/** A place, short: the first part of an address ("Gatwick Airport London Road, Gatwick, RH6…" → "Gatwick Airport"). */
function shortPlace(loc: string | null | undefined): string {
  const first = String(loc ?? '').split(/[,\n]/)[0].trim()
  const airport = first.match(/^(.*?\bAirport)\b/i)?.[1]
  return (airport ?? first).slice(0, 40)
}

/**
 * The date field. An empty iPhone date input draws nothing and sizes itself
 * past its card; this one stays inside it and says "Set a date" until set.
 */
function DateField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className={`${FIELD} relative block min-w-0 overflow-hidden cursor-pointer`}>
      <span className={value ? 'text-[#0B0C0E]' : 'text-[#7A7E85]'}>{value ? readDay(value).full : 'Set a date'}</span>
      <input
        aria-label="Date"
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full min-w-0 opacity-0 appearance-none cursor-pointer"
      />
    </label>
  )
}

/** Where the outfit may come from. One answer per task; nothing assumed. */
function SourcePicker({ value, onChange }: { value: TaskSource; onChange: (v: TaskSource) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {SOURCES.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={value === s.id}
          onClick={() => onChange(s.id)}
          className={value === s.id ? 'app-chip-on' : 'app-chip'}
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The options MYRA picked for one event: each piece, why it, and the outfits
 * kept around it — opened in the same WAYS sheet a tap on any piece opens.
 */
function PicksRow({ picks, onOpen, onDismiss, busy }: {
  picks: Pick[]
  onOpen: (p: Pick) => void
  onDismiss: (p: Pick) => void
  busy: (k: string) => boolean
}) {
  if (!picks.length) return null
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 pt-1">
      {picks.map((p) => (
        <div key={p.event_pick_id} className="flex gap-4 rounded-[20px] bg-white/80 p-3">
          <button type="button" onClick={() => onOpen(p)} className="shrink-0 w-[96px] md:w-[120px] aspect-[3/4] overflow-hidden rounded-[14px] bg-[#DADBDE]" aria-label={`Outfits around ${p.product_name}`}>
            <FallbackImage src={p.image_url} alt="" className="w-full h-full object-cover" loading="lazy" />
          </button>
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            {p.brand && <p className={`${SMALL} text-[#5B5F66]`}>{p.brand}</p>}
            <p className={`${T} text-[#3A3D42] leading-tight`}>{p.product_name}{p.price_gbp != null ? <span className="text-[#5B5F66]"> · £{Math.round(p.price_gbp)}</span> : null}</p>
            <p className={`${SMALL} text-[#5B5F66] leading-snug`}>{p.why}</p>
            <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
              <button type="button" onClick={() => onOpen(p)} className="app-chip-on">
                {p.ways.length ? `${p.ways.length} ${p.ways.length === 1 ? 'outfit' : 'outfits'}` : 'See outfits'}
              </button>
              <button type="button" disabled={busy(p.event_pick_id)} onClick={() => onDismiss(p)} className={`${SMALL} underline underline-offset-4 text-[#5B5F66] disabled:opacity-40`}>Not this one</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/** What she is looking for, on the event itself; MYRA's next options follow it. */
function BriefLine({ eventId, brief, reading, onSave, busy }: {
  eventId: string
  brief: string | null
  reading?: string
  onSave: (eventId: string, brief: string) => Promise<void>
  busy: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(brief ?? '')
  useEffect(() => { setText(brief ?? '') }, [brief])
  if (editing) {
    return (
      // A box with room in it: a brief is a few sentences, and the one-line
      // field used to show a sliver of it (a member changing her wedding brief, 2026-11-17).
      <div className="flex flex-col gap-3 w-full">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          autoFocus
          placeholder="A cocktail dress, probably long"
          aria-label="What are you looking for?"
          className={`${SMALL} w-full sm:max-w-[32em] min-h-[6em] resize-y bg-white border border-white rounded-[18px] px-5 py-[0.6em] text-[#3A3D42] leading-snug placeholder:text-[#8C8A85] focus:outline-none focus:border-[#3A3D42]`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy} onClick={async () => { await onSave(eventId, text); setEditing(false) }} className="app-chip-on disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={() => { setText(brief ?? ''); setEditing(false) }} className={`${SMALL} underline underline-offset-4 text-[#5B5F66]`}>Cancel</button>
        </div>
      </div>
    )
  }
  return (
    <p className={`${SMALL} text-[#5B5F66]`}>
      {brief ? <>Looking for: <span className="text-[#3A3D42]">“{brief}”</span></> : <>What are you looking for?{reading ? <span> MYRA is going on: {reading}.</span> : null}</>}
      {' '}<button type="button" onClick={() => setEditing(true)} className="underline underline-offset-4 text-[#3A3D42]">{brief ? 'Change' : 'Tell MYRA'}</button>
    </p>
  )
}

export default function EventsClient({ testMemberId }: { testMemberId?: string }) {
  const [calendar, setCalendar] = useState<CalendarPanelView | null>(null)
  const [area, setArea] = useState<EventsAreaView | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState<string[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [brief, setBrief] = useState('')
  const [source, setSource] = useState<TaskSource>('both')
  const [adding, setAdding] = useState(false)
  const [mine, setMine] = useState({ label: '', date: '', brief: '', source: 'both' as TaskSource })
  // The WAYS sheet over the room: the pick she tapped.
  const [ways, setWays] = useState<Pick | null>(null)
  // Which event cards are open.
  const [expanded, setExpanded] = useState<string[]>([])
  // What KEEP LOOKING came back with, said beside the button she tapped.
  const [moreNote, setMoreNote] = useState<Record<string, string>>({})

  const working = (k: string) => busy.includes(k)
  const run = async (k: string, fn: () => Promise<void>) => {
    setBusy((b) => [...b, k])
    try { await fn() } finally { setBusy((b) => b.filter((x) => x !== k)) }
  }

  const refresh = async () => {
    const [c, a] = await Promise.all([loadCalendarPanel(testMemberId), loadMyEvents(testMemberId)])
    setCalendar(c)
    setArea(a)
    if (a.error) setMsg(a.error)
  }

  /** The iPhone's calendar: ask the phone, hand the events to MYRA, say what it found. */
  const readPhone = async (): Promise<{ found?: number; error?: string }> => {
    const r = await readAppleCalendar(90)
    if (r.denied) return { error: 'Calendar access is off for MYRA. Settings → MYRA → Calendars turns it on.' }
    if (r.error || !r.events) return { error: r.error ?? 'Could not read the calendar' }
    return importAppleCalendar(r.events, testMemberId)
  }

  const sync = () => run('sync', async () => {
    setMsg('Reading your calendar…')
    const hasPhone = calendar?.connections.some((c) => c.provider === 'apple' && c.status !== 'disconnected')
    const [phone, google] = await Promise.all([
      hasPhone && appleCalendarAvailable() ? readPhone() : Promise.resolve<{ found?: number; error?: string }>({}),
      syncMyCalendar(testMemberId),
    ])
    const err = phone.error ?? google.error
    const found = (phone.found ?? 0) + (google.found ?? 0)
    setMsg(err ?? (found ? `${found} thing${found === 1 ? '' : 's'} coming up worth dressing for.` : 'Nothing to dress for in the next three months.'))
    await refresh()
  })

  const connectApple = () => run('apple', async () => {
    if (!appleCalendarAvailable()) { setMsg('Open the MYRA iPhone app to connect Apple Calendar.'); return }
    setMsg('Reading your calendar…')
    const r = await readPhone()
    setMsg(r.error ?? (r.found ? `Connected. ${r.found} thing${r.found === 1 ? '' : 's'} coming up worth dressing for.` : 'Connected. Nothing to dress for in the next three months.'))
    await refresh()
  })

  useEffect(() => {
    void (async () => {
      const [c, a] = await Promise.all([loadCalendarPanel(testMemberId), loadMyEvents(testMemberId)])
      setCalendar(c)
      setArea(a)
      if (a.error) { setMsg(a.error); return }
      const q = new URLSearchParams(window.location.search)
      const err = q.get('calendar_error')
      if (err) setMsg(err)
      // Just connected, or not looked at today: read it. The phone's own
      // calendar can only be read from the app, so a browser leaves it be.
      const live = c.connections.filter((x) => x.status !== 'disconnected' && (x.provider !== 'apple' || appleCalendarAvailable()))
      const stale = live.some((x) => !x.last_synced_at || Date.now() - new Date(x.last_synced_at).getTime() > 12 * 3_600_000)
      if (q.get('calendar_connected') || (live.length && stale)) void sync()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testMemberId])

  const schedule = (calendarEventId: string | null) => run(`new:${calendarEventId ?? 'own'}`, async () => {
    const input = calendarEventId
      ? { calendarEventId, brief: brief.trim(), source }
      : { eventLabel: mine.label.trim(), eventDate: mine.date, brief: mine.brief.trim(), source: mine.source }
    const r = await scheduleMyStylingTask(input, testMemberId)
    if (r.error) { setMsg(r.error); return }
    const where = calendarEventId ? '' : ` for ${mine.label.trim()}`
    setMsg(r.found
      ? `MYRA found ${r.found} ${r.found === 1 ? 'piece' : 'pieces'}${where}. Tap one to see it styled.`
      : 'Set. MYRA is looking and will tell you when pieces land.')
    if (r.task) {
      const id = calendarEventId ?? r.task.known_event_id
      if (id) setExpanded((x) => (x.includes(id) ? x : [...x, id]))
    }
    setBrief(''); setSource('both'); setOpen(null)
    setMine({ label: '', date: '', brief: '', source: 'both' }); setAdding(false)
    await refresh()
  })

  const saveBrief = async (eventId: string, brief: string) => run(`brief:${eventId}`, async () => {
    const r = await setMyEventBrief(eventId, brief, testMemberId)
    setMsg(r.error ?? (!brief.trim() ? 'Cleared.' : r.found ? `Noted. MYRA found ${r.found} ${r.found === 1 ? 'piece' : 'pieces'} for it.` : 'Noted. The next options follow this.'))
    await refresh()
  })
  /** More options for an event: never one she has seen or turned down. */
  const keepLooking = (eventId: string) => run(`more:${eventId}`, async () => {
    const r = await keepLookingForMyEvent(eventId, testMemberId)
    const note = r.error ?? (r.found
      ? `${r.found} more ${r.found === 1 ? 'piece' : 'pieces'}, at the top.`
      : 'That is everything in your shops for this today. Try saying it another way, or MYRA will tell you when more comes in.')
    await refresh()
    setMoreNote((n) => ({ ...n, [eventId]: note }))
  })
  const moreButton = (eventId: string, has: boolean) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <button type="button" disabled={working(`more:${eventId}`)} onClick={() => keepLooking(eventId)} className="app-chip-on disabled:opacity-40">
        {working(`more:${eventId}`) ? 'Looking…' : has ? 'Keep looking' : 'Look now'}
      </button>
      {moreNote[eventId] && !working(`more:${eventId}`) && <p className={`${SMALL} text-[#5B5F66]`} role="status">{moreNote[eventId]}</p>}
    </div>
  )
  const dismissPick = (p: Pick) => run(p.event_pick_id, async () => {
    const r = await dismissMyEventPick(p.event_pick_id, testMemberId)
    if (r.error) setMsg(r.error)
    await refresh()
  })

  if (!calendar || !area || !area.memberId) return null
  const connected = calendar.connections.filter((c) => c.status !== 'disconnected')
  const picksByEvent = new Map(area.picks.map((e) => [e.event_id, e]))

  // Everything coming up, one list, soonest first: her calendar's days and
  // the occasions she told MYRA about.
  type Upcoming =
    | { kind: 'calendar'; id: string; day: Day; title: string; e: CalendarEvent; task?: Task }
    | { kind: 'known'; id: string; day: Day; title: string; e: KnownEvent; ep?: EventPicks; task?: Task }
  const upcoming: Upcoming[] = [
    ...calendar.events.map((e): Upcoming => ({ kind: 'calendar', id: e.event_id, day: dayOf(e.starts_at), title: e.title, e, task: area.tasks.find((t) => t.calendar_event_id === e.event_id) })),
    ...area.knownEvents.map((e): Upcoming => ({ kind: 'known', id: e.event_id, day: dayOf(e.event_date), title: e.label, e, ep: picksByEvent.get(e.event_id), task: area.tasks.find((t) => t.known_event_id === e.event_id) })),
  ].sort((a, b) => a.day.time - b.day.time)
  const needs = upcoming.filter((u) => !u.task && !(u.kind === 'known' && u.ep?.picks.length)).length
  const firstMonth = upcoming[0] ? MONTHS[upcoming[0].day.date.getMonth()] : null

  // The one to act on: the soonest occasion with options waiting, while there
  // is still time to order. Ordering a week ahead leaves room for delivery.
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const spot = upcoming.find((u) => u.kind === 'known' && (u.ep?.picks.length ?? 0) > 0 && u.day.time >= today.getTime()) as Extract<Upcoming, { kind: 'known' }> | undefined
  const spotDays = spot ? Math.round((spot.day.time - today.getTime()) / 86_400_000) : 0
  const orderBy = spot && spotDays > 7 ? new Date(spot.day.time - 7 * 86_400_000) : null
  const toggle = (id: string) => setExpanded((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))

  return (
    <div className="space-y-6">
      {/* The room's heading, with its own two buttons: the calendar, and add one. */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 data-tour="events" className="app-h1">Coming up</h1>
          {upcoming.length > 0 && (
            <p className="app-sub mt-2">
              {firstMonth}{needs ? ` · ${needs} ${needs === 1 ? 'event needs' : 'events need'} outfits` : ' · every event has a plan'}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 pt-1">
          <button
            type="button"
            aria-label={connected.length ? 'Read my calendar again' : 'Connect my calendar'}
            disabled={working('sync') || working('apple')}
            onClick={connected.length ? sync : connectApple}
            className="app-circle disabled:opacity-50"
          >
            <CalendarIcon />
          </button>
          <button type="button" aria-label="Add an occasion" onClick={() => setAdding(true)} className="app-circle">
            <PlusIcon />
          </button>
        </div>
      </div>

      {connected.map((c) => (
        <p key={c.connection_id} className={`${SMALL} text-[#5B5F66]`}>
          {c.email}{c.status === 'error' && c.error ? <span className="text-[#B83A3A]"> · {c.error}</span> : null}
          {' · '}<button disabled={working('sync')} onClick={sync} className="underline underline-offset-4 text-[#0B0C0E] disabled:opacity-40">{working('sync') ? 'Reading…' : 'Refresh'}</button>
          {' · '}<button onClick={() => run('dc', async () => { await disconnectMyCalendar(c.connection_id, testMemberId); await refresh() })} className="underline underline-offset-4">Disconnect</button>
        </p>
      ))}
      {calendar.error && <p className={`${T} text-[#B83A3A]`}>{calendar.error}</p>}
      {msg && <p className={`${T} text-[#0B0C0E]`}>{msg}</p>}

      {!connected.length && (
        <div className={`${CARD} space-y-4`}>
          <p className={`${T} text-[#1C1D20]`}>Connect Apple Calendar to fill your events.</p>
          <button type="button" disabled={working('apple')} onClick={connectApple} className="app-pill-dark disabled:opacity-40">
            <AppleIcon />{working('apple') ? 'Reading…' : 'Connect Apple Calendar'}
          </button>
        </div>
      )}

      {/* The adding form, right under the heading when the + is pressed. */}
      {adding && (
        <div className={`${CARD} space-y-4`}>
          <h2 className="app-h2">Add an occasion</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <input aria-label="What you are dressing for" value={mine.label} onChange={(e) => setMine((m) => ({ ...m, label: e.target.value }))} placeholder="A wedding, a trip, dinner…" className={FIELD} />
            <DateField value={mine.date} onChange={(date) => setMine((m) => ({ ...m, date }))} />
          </div>
          <input aria-label="What you are looking for" value={mine.brief} onChange={(e) => setMine((m) => ({ ...m, brief: e.target.value }))} placeholder="A black dress" className={FIELD} />
          <div className="space-y-2">
            <p className={`${SMALL} text-[#5B5F66]`}>Where may MYRA look?</p>
            <SourcePicker value={mine.source} onChange={(v) => setMine((m) => ({ ...m, source: v }))} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button disabled={working('new:own') || !mine.label.trim() || !mine.date || !mine.brief.trim()} onClick={() => schedule(null)} className="app-pill-dark disabled:opacity-40">
              {working('new:own') ? 'Saving…' : 'Schedule it'}
            </button>
            <button onClick={() => setAdding(false)} className={`${SMALL} underline underline-offset-4 text-[#5B5F66]`}>Cancel</button>
          </div>
        </div>
      )}

      {connected.length > 0 && !upcoming.length && <p className={`${T} text-[#1C1D20]`}>Nothing to dress for in the next three months.</p>}

      {/* One card per day worth dressing for. Tap to open what MYRA has for it. */}
      {upcoming.length > 0 && (
        <div data-tour="coming-up" className="space-y-3">
          {upcoming.map((u) => {
            const isOpen = expanded.includes(u.id)
            const pics = u.kind === 'known' ? (u.ep?.picks ?? []) : (u.task?.known_event_id ? picksByEvent.get(u.task.known_event_id)?.picks ?? [] : [])
            const flight = u.kind === 'calendar' ? readFlight(u.title) : null
            const time = u.kind === 'calendar' && !u.e.all_day ? u.day.date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null
            const place = u.kind === 'calendar' && !flight ? shortPlace(u.e.location) : ''
            const asked = u.task ? `“${u.task.brief}”` : u.kind === 'known' && u.e.brief ? `“${u.e.brief}”` : ''
            const status = pics.length
              ? [`${pics.length} ${pics.length === 1 ? 'piece' : 'pieces'} found`, asked].filter(Boolean).join(' · ')
              : u.task
                ? (u.task.status === 'styled' ? 'Styled · ' : 'MYRA is looking · ') + asked
                : flight
                  ? [flight.route, time].filter(Boolean).join(' · ')
                  : [time, place, 'Not started'].filter(Boolean).join(' · ')
            return (
              <div key={`${u.kind}:${u.id}`} id={`event-${u.id}`} className="app-card overflow-hidden">
                <button type="button" onClick={() => toggle(u.id)} aria-expanded={isOpen} className="w-full flex items-center gap-4 px-4 sm:px-6 py-4 text-left">
                  <div className="text-center shrink-0 w-[52px]">
                    <p className="text-[15px] text-[#5B5F66]">{u.day.weekday}</p>
                    <p className="text-[32px] sm:text-[38px] leading-none font-extrabold tracking-[-0.03em] text-[#0B0C0E]">{u.day.dayNum}</p>
                    <p className="text-[15px] text-[#5B5F66] mt-0.5">{u.day.month}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    {flight && <span className="inline-block mb-1 rounded-full bg-[#0B0C0E] px-2.5 py-0.5 text-[13px] font-semibold text-white">Suggestion</span>}
                    <p className="text-[18px] sm:text-[20px] font-semibold text-[#0B0C0E] leading-tight line-clamp-2 break-words">{flight ? 'Airport outfit' : u.title}</p>
                    <p className="text-[15px] sm:text-[17px] text-[#5B5F66] mt-0.5 line-clamp-2">{status}</p>
                  </div>
                  {pics.length > 0 && (
                    <div className="flex gap-1.5 shrink-0">
                      {pics.slice(0, 3).map((p, i) => (
                        <span key={p.event_pick_id} className={`${i === 2 ? 'hidden sm:block' : 'block'} w-[44px] h-[58px] sm:w-[54px] sm:h-[70px] rounded-[12px] overflow-hidden bg-[#DADBDE]`}>
                          <FallbackImage src={p.image_url} alt="" className="w-full h-full object-cover" loading="lazy" />
                        </span>
                      ))}
                    </div>
                  )}
                </button>

                {isOpen && (
                  <div className="space-y-4 border-t border-[rgba(11,12,14,0.08)] px-4 sm:px-6 py-4">
                    {u.kind === 'calendar' && (
                      <>
                        <div className={`${SMALL} flex flex-wrap items-center gap-x-3 gap-y-1 text-[#5B5F66]`}>
                          <span>{u.day.full}</span>
                          {u.e.occasion === 'dinner_drinks' && <span className="inline-flex items-center gap-1"><MealIcon />Dinner or drinks</span>}
                          {!u.e.all_day && <span className="inline-flex items-center gap-1"><ClockIcon />{u.day.date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>}
                          {u.e.location && <span className="inline-flex items-center gap-1"><PinIcon />{shortPlace(u.e.location)}</span>}
                        </div>
                        {flight && <p className={`${SMALL} text-[#5B5F66]`}>{u.title}. Something easy to travel in, warm enough for the plane, smart enough to arrive in.</p>}
                        {pics.length > 0 && <PicksRow picks={pics} onOpen={setWays} onDismiss={dismissPick} busy={working} />}
                        {u.task?.known_event_id && u.task.source !== 'wardrobe' && <div>{moreButton(u.task.known_event_id, pics.length > 0)}</div>}
                        {u.task ? (
                          <p className={`${SMALL} text-[#0B0C0E]`}>Asked for: “{u.task.brief}”<span className="text-[#5B5F66]"> · {SOURCE_LABEL[u.task.source]}</span></p>
                        ) : open === u.id ? (
                          <div className="space-y-4">
                            <div className="space-y-2">
                              <label className={`${SMALL} block text-[#5B5F66]`} htmlFor={`brief-${u.id}`}>What are you looking for?</label>
                              <input id={`brief-${u.id}`} value={brief} onChange={(ev) => setBrief(ev.target.value)} placeholder="A black dress" className={FIELD} />
                            </div>
                            <div className="space-y-2">
                              <p className={`${SMALL} text-[#5B5F66]`}>Where may MYRA look?</p>
                              <SourcePicker value={source} onChange={setSource} />
                            </div>
                            <div className="flex flex-wrap items-center gap-4">
                              <button disabled={working(`new:${u.id}`) || !brief.trim()} onClick={() => schedule(u.id)} className="app-pill-dark disabled:opacity-40">
                                {working(`new:${u.id}`) ? 'Saving…' : 'Schedule it'}
                              </button>
                              <button onClick={() => setOpen(null)} className={`${SMALL} underline underline-offset-4 text-[#5B5F66]`}>Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-4">
                            <button disabled={working(`new:${u.id}`)} onClick={() => { setOpen(u.id); setBrief(flight ? 'An airport outfit' : ''); setSource('both') }} className="app-pill-dark disabled:opacity-40">Style it</button>
                            <button disabled={working(u.id)} onClick={() => run(u.id, async () => { await setMyEventStatus(u.id, 'ignored', testMemberId); await refresh() })} className={`${SMALL} underline underline-offset-4 text-[#5B5F66] disabled:opacity-40`}>
                              Not this one
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    {u.kind === 'known' && (
                      <>
                        <p className={`${SMALL} text-[#5B5F66]`}>{u.day.full}</p>
                        <BriefLine eventId={u.id} brief={u.e.brief ?? u.task?.brief ?? null} reading={u.ep?.reading} onSave={saveBrief} busy={working(`brief:${u.id}`)} />
                        {u.ep?.picks.length
                          ? <PicksRow picks={u.ep.picks} onOpen={setWays} onDismiss={dismissPick} busy={working} />
                          : <p className={`${SMALL} text-[#5B5F66]`}>MYRA looks for options every Monday and tells you when they land.</p>}
                        <div>{moreButton(u.id, !!u.ep?.picks.length)}</div>
                        {!u.task && (
                          <button type="button" onClick={() => { setAdding(true); setMine((m) => ({ ...m, label: u.e.label, date: u.e.event_date, brief: u.e.brief ?? '' })) }} className={`${SMALL} underline underline-offset-4`}>Set a task</button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* The one to act on now. */}
      {spot && (
        <div className="app-card-dark px-6 py-6 sm:px-8 sm:py-7">
          <p className="text-[15px] font-semibold text-white/80">{spot.title} · {spotDays === 0 ? 'today' : spotDays === 1 ? 'tomorrow' : `${spotDays} days`}</p>
          <p className="text-[24px] sm:text-[30px] leading-[1.12] font-extrabold tracking-[-0.025em] text-white mt-2">
            {orderBy ? `Order by ${orderBy.toLocaleDateString('en-GB', { weekday: 'long' })}${spotDays > 13 ? ` ${orderBy.getDate()} ${MONTHS[orderBy.getMonth()]}` : ''} to have it in time.` : 'Order this week to have it in time.'}
          </p>
          <button
            type="button"
            onClick={() => { setExpanded((x) => (x.includes(spot.id) ? x : [...x, spot.id])); document.getElementById(`event-${spot.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
            className="mt-5 inline-flex items-center gap-2 text-[16px] font-semibold text-white"
          >
            See {spot.ep!.picks.length} {spot.ep!.picks.length === 1 ? 'idea' : 'ideas'} <ArrowIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Everything she has set, calendar or not. */}
      <section className="space-y-3 pt-4">
        <h2 className="app-h2">Your tasks</h2>
        {!area.tasks.length && <p className={`${SMALL} text-[#5B5F66]`}>Ask MYRA to find something specific, and it lands here.</p>}
        {area.tasks.map((t) => {
          const day = readDay(t.event_date)
          return (
            <div key={t.task_id} className={`${ROW} flex flex-wrap items-center gap-x-5 gap-y-3`}>
              <div className="text-center shrink-0 w-[52px]">
                <p className="text-[15px] text-[#5B5F66]">{day.month}</p>
                <p className="text-[30px] leading-none font-extrabold tracking-[-0.03em] text-[#0B0C0E]">{day.day}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className={`${T} font-semibold text-[#0B0C0E] leading-tight`}>{t.brief}</p>
                <p className={`${SMALL} text-[#5B5F66]`}>{[t.event_label, day.full, SOURCE_LABEL[t.source]].filter(Boolean).join(' · ')}</p>
                {t.known_event_id && !area.knownEvents.some((e) => e.event_id === t.known_event_id) && picksByEvent.get(t.known_event_id)?.picks.length
                  ? <div className="pt-3"><PicksRow picks={picksByEvent.get(t.known_event_id)!.picks} onOpen={setWays} onDismiss={dismissPick} busy={working} /></div>
                  : null}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                {t.status === 'styled' && <span className={`${SMALL} font-semibold text-[#0B0C0E]`}>✓ Styled</span>}
                <button disabled={working(t.task_id)} onClick={() => run(t.task_id, async () => { await setMyStylingTaskStatus(t.task_id, t.status === 'styled' ? 'planned' : 'styled', testMemberId); await refresh() })} className={`${SMALL} underline underline-offset-4 text-[#0B0C0E] disabled:opacity-40`}>
                  {t.status === 'styled' ? 'Reopen' : 'Mark styled'}
                </button>
                <button disabled={working(t.task_id)} onClick={() => run(t.task_id, async () => { await removeMyStylingTask(t.task_id, testMemberId); await refresh() })} className={`${SMALL} underline underline-offset-4 text-[#5B5F66] disabled:opacity-40`}>
                  Remove
                </button>
              </div>
            </div>
          )
        })}
        {!adding && (
          <button onClick={() => setAdding(true)} className="app-pill mt-2">
            <TaskIcon /> Search for a specific item
          </button>
        )}
      </section>

      {ways && (
        <WaysToWear
          itemId={ways.item_id}
          piece={{ item_id: ways.item_id, product_name: ways.product_name, brand: ways.brand, image_url: ways.image_url }}
          testMemberId={testMemberId}
          onClose={() => setWays(null)}
        />
      )}
    </div>
  )
}

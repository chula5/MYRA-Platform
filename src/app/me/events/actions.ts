'use server'

// EVENTS — the browser-callable surface for what she is dressing for.
//
// Same rule as every client action here: the member is resolved on the server
// (her session, or the member Chloe names from HER VIEW, admin only). An id
// from the browser selects a row; it never grants access to one.

import { resolveClientMember } from '@/lib/client-member'
import { createAdminClient } from '@/lib/supabase-server'
import {
  EVENTS_MIGRATION_HINT, createStylingTask, listKnownEvents, listStylingTasks, removeStylingTask, setStylingTaskStatus,
  type KnownEventView, type StylingTaskView, type TaskSource, type TaskStatus,
} from '@/lib/events/store'
import { briefFor, dismissPick, eventsWithPicks, setKnownEventBrief, type EventWithPicks, type KnownEventRow } from '@/lib/events/picks'
import { findForEvent } from '@/lib/events/finder'

export interface EventsAreaView {
  memberId: string | null
  tasks: StylingTaskView[]
  knownEvents: KnownEventView[]
  /** The options MYRA has picked for each upcoming event (shown ones only), with their outfits. */
  picks: EventWithPicks[]
  error?: string
}

export async function loadMyEvents(asMemberId?: string): Promise<EventsAreaView> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { memberId: null, tasks: [], knownEvents: [], picks: [] }
  try {
    const [tasks, knownEvents, picks] = await Promise.all([
      listStylingTasks(me.memberId),
      listKnownEvents(me.memberId),
      // Picks are additive: a missing table (migration not run) costs the picks, never the room.
      eventsWithPicks(me.memberId).catch((err) => { console.error('[events] picks', err); return [] as EventWithPicks[] }),
    ])
    return { memberId: me.memberId, tasks, knownEvents, picks }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { memberId: me.memberId, tasks: [], knownEvents: [], picks: [], error: /member_styling_task/.test(msg) ? EVENTS_MIGRATION_HINT : msg }
  }
}

/** What she is looking for, on one of her events, in her words. MYRA looks at once. */
export async function setMyEventBrief(eventId: string, brief: string, asMemberId?: string): Promise<{ found?: number; error?: string }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { error: 'Not signed in' }
  const saved = await setKnownEventBrief(createAdminClient() as any, me.memberId, eventId, brief)
  if (saved.error || !brief.trim()) return saved
  const more = await keepLookingForMyEvent(eventId, asMemberId)
  return { found: more.found ?? 0 }
}

/**
 * KEEP LOOKING: more options for one of her events. Every ask leaves out what
 * she has already been shown or turned down, so the answers are always new;
 * `found: 0` means her shops have nothing more for it today.
 */
export async function keepLookingForMyEvent(eventId: string, asMemberId?: string): Promise<{ found?: number; error?: string }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { error: 'Not signed in' }
  const admin = createAdminClient() as any
  // Her own event, read on the server: the id only selects a row of hers.
  const { data: e } = await admin.from('pilot_known_event').select('event_id, member_id, label, event_date, brief, done')
    .eq('event_id', eventId).eq('member_id', me.memberId).maybeSingle()
  if (!e) return { error: 'That event is no longer here' }
  const brief = (await briefFor(admin, e as KnownEventRow)) ?? ''
  const r = await findForEvent(admin, me.memberId, { event_id: e.event_id, label: e.label ?? '', event_date: e.event_date }, brief)
    .catch((err) => { console.error('[events] keep looking', err); return null })
  if (!r || r.error) return { error: 'MYRA could not look just now. Try again in a moment.' }
  return { found: r.added.length }
}

/** Not this one: the option goes and is not picked again for that event. */
export async function dismissMyEventPick(pickId: string, asMemberId?: string): Promise<{ error?: string }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { error: 'Not signed in' }
  return dismissPick(createAdminClient() as any, me.memberId, pickId)
}

export async function scheduleMyStylingTask(
  input: { calendarEventId?: string | null; eventLabel?: string; eventDate?: string; brief: string; source: TaskSource },
  asMemberId?: string,
): Promise<{ task?: StylingTaskView; found?: number; error?: string }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { error: 'Not signed in' }
  const made = await createStylingTask(me.memberId, input)
  if (made.error || !made.task) return made
  // New pieces asked for: MYRA looks now, so the event has something to tap
  // the moment it is set (Chloe, 2026-12-02: "Tartan dress" sat at Not started).
  let found = 0
  const admin = createAdminClient() as any
  const { data: t } = await admin.from('member_styling_task').select('known_event_id, event_label')
    .eq('task_id', made.task.task_id).eq('member_id', me.memberId).maybeSingle()
  const task = { ...made.task, known_event_id: t?.known_event_id ?? made.task.known_event_id }
  if (made.task.source !== 'wardrobe') {
    if (t?.known_event_id) {
      const r = await findForEvent(admin, me.memberId, { event_id: t.known_event_id, label: t.event_label ?? '' }, made.task.brief)
        .catch((err) => { console.error('[events] finder', err); return null })
      found = r?.added.length ?? 0
    }
  }
  return { task, found }
}

export async function setMyStylingTaskStatus(
  taskId: string,
  status: TaskStatus,
  asMemberId?: string,
): Promise<{ error?: string }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { error: 'Not signed in' }
  return setStylingTaskStatus(me.memberId, taskId, status)
}

export async function removeMyStylingTask(taskId: string, asMemberId?: string): Promise<{ error?: string }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { error: 'Not signed in' }
  return removeStylingTask(me.memberId, taskId)
}

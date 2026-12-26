// INSTAGRAM STUDIO — posts that go up by themselves at the time she gave them.
//
// Only a time she set posts anything. The time is cleared in the same step that takes the post,
// before Instagram is asked, so two sweeps, a crash or a refusal can never send it twice: what
// did not go up is back as a draft with the reason on it. One found hours late (Instagram was
// disconnected, the site was down) is not sent, so connecting the account never lets off a pile.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { getConnection, recentAccountMedia } from './publish'
import type { AccountMedia } from './types'
import { publishPost } from './store'
import { LATE_MS, SCHEDULE_MOST } from './schedule-plan'

const db = () => createAdminClient() as any
export const SCHEDULE_SETUP = 'Scheduling needs its one database change first (0136_instagram_schedule.sql)'
const said = (m: string) => (/scheduled_for/i.test(m) ? SCHEDULE_SETUP : m)

/** `account`: what is on the profile now, for the grid; null when it cannot be read. */
export interface ScheduleState { times: Record<string, string>; blocked: string | null; account: AccountMedia[] | null; setup?: string; error?: string }

export async function loadSchedule(): Promise<ScheduleState> {
  const [{ data, error }, connection, account] = await Promise.all([
    db().from('instagram_post').select('post_id, scheduled_for').not('scheduled_for', 'is', null).neq('status', 'posted'),
    getConnection().catch(() => null),
    recentAccountMedia(),
  ])
  const blocked = connection?.blocked ?? null
  if (error) return { times: {}, blocked, account, setup: said(error.message) }
  return { times: Object.fromEntries(((data ?? []) as any[]).map((p) => [String(p.post_id), String(p.scheduled_for)])), blocked, account }
}

/** Posts saved side by side; a month of them all at once is too much for the database. */
const AT_ONCE = 20

export async function schedulePosts(items: { postId: string; at: string }[]): Promise<{ error?: string; set: number }> {
  // Never a silent cut: a post left without a time would simply not go up.
  if (items.length > SCHEDULE_MOST) return { error: `Choose up to ${SCHEDULE_MOST} posts at a time`, set: 0 }
  const good = items.map((i) => ({ postId: i.postId, at: new Date(i.at) })).filter((i) => i.postId && !Number.isNaN(i.at.getTime()))
  if (!good.length) return { error: 'Choose the posts and a time first', set: 0 }
  if (good.some((i) => i.at.getTime() <= Date.now())) return { error: 'One of those times has already passed', set: 0 }
  const results: any[] = []
  for (let n = 0; n < good.length; n += AT_ONCE) results.push(...(await Promise.all(good.slice(n, n + AT_ONCE).map((i) => db().from('instagram_post').update({ scheduled_for: i.at.toISOString(), error: null }).eq('post_id', i.postId).eq('status', 'ready').select('post_id')))))
  const bad = results.find((r) => r.error)?.error
  const set = results.reduce((n, r) => n + (r.data?.length ?? 0), 0)
  if (bad) return { error: said(bad.message), set }
  return set < good.length ? { error: `${good.length - set} of them ${good.length - set === 1 ? 'is' : 'are'} not ready to post, so no time was set`, set } : { set }
}

export async function unschedulePosts(postIds: string[]): Promise<{ error?: string }> {
  for (let n = 0; n < postIds.length; n += 60) {
    const { error } = await db().from('instagram_post').update({ scheduled_for: null }).in('post_id', postIds.slice(n, n + 60)).neq('status', 'posted')
    if (error) return { error: said(error.message) }
  }
  return {}
}

/** Post what is due. Called by the cron only. */
export async function publishDue(most = 4): Promise<{ posted: number; missed: number; failed: number; error?: string }> {
  const out = { posted: 0, missed: 0, failed: 0 }
  const now = Date.now()
  const { data, error } = await db().from('instagram_post').select('post_id, scheduled_for').eq('status', 'ready').not('scheduled_for', 'is', null)
    .lte('scheduled_for', new Date(now).toISOString()).order('scheduled_for').limit(40)
  if (error) return { ...out, error: said(error.message) }
  const due = (data ?? []) as { post_id: string; scheduled_for: string }[]
  if (!due.length) return out
  const { blocked } = await getConnection().catch(() => ({ blocked: 'Instagram could not be reached' }))
  for (const p of due) {
    const late = now - new Date(p.scheduled_for).getTime() > LATE_MS
    // Not connected yet, but still in time: leave it for the next sweep.
    if (!late && (blocked || out.posted + out.failed >= most)) continue
    // Taking it and clearing its time are one step; whoever loses the race does nothing.
    const { data: took } = await db().from('instagram_post')
      .update({ scheduled_for: null, ...(late ? { error: `It missed its time${blocked ? ` (${blocked})` : ''}. Give it a new one` } : {}) })
      .eq('post_id', p.post_id).eq('scheduled_for', p.scheduled_for).eq('status', 'ready').select('post_id').maybeSingle()
    if (!took) continue
    if (late) { out.missed++; continue }
    const r = await publishPost(p.post_id)
    if (r.error) out.failed++
    else out.posted++
  }
  return out
}

'use client'

// INSTAGRAM STUDIO — the saved times, for the SCHEDULE panel and the PLANNER: read on opening,
// every minute and on coming back to the page, and changed through `send`.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { AccountMedia } from '@/lib/instagram-studio/types'

const API = '/api/admin/instagram/schedule'

export function useSchedule({ postedCount, refresh, incoming, onTimes }: {
  /** How many posts have gone up; a change reads the times again. */
  postedCount: number
  /** Read the studio's posts again: one has gone up by itself. */
  refresh?: () => Promise<void> | void
  /** The schedule as it came back when a post's own card changed it. */
  incoming?: unknown
  /** Told the times whenever they are read, for the cards. */
  onTimes?: (times: Record<string, string>) => void
}) {
  const [account, setAccount] = useState<AccountMedia[] | null>(null)
  const [times, setTimes] = useState<Record<string, string> | null>(null)
  const [blocked, setBlocked] = useState<string | null>(null)
  const [setup, setSetup] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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
  return { times, latest, account, blocked, setup, error, busy, send }
}

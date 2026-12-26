// INSTAGRAM STUDIO — spreading posts over days: which day and time each one gets. Pure, and in
// the clock of wherever it runs (her browser), so 18:00 is 18:00 to her, summer and winter.

export interface Spread {
  /** The first day, "2026-12-27". */
  from: string
  /** Times of day, "09:00". */
  times: string[]
  /** Days of the week it may use, 0 Sunday … 6 Saturday. */
  days: number[]
}

/** How late a post may still go up; after that it is put back for her to give a new time. */
export const LATE_MS = 3 * 60 * 60_000
/** The cron looks this often, so a time is met to within it. */
export const EVERY_MINUTES = 15

/** The most times a day the panel offers. MYRA's own limit: she plans five a day (2026-12-26). */
export const TIMES_MOST = 10
const USUAL = ['18:00', '09:00', '12:30', '20:00', '15:00', '07:30', '10:30', '16:30', '19:00', '21:30']
/** The next time of day to offer beside these. */
export const nextTime = (at: string[]): string | null => (at.length >= TIMES_MOST ? null : USUAL.find((t) => !at.includes(t)) ?? null)

/** The most posts one press can give times to: a month at ten a day. */
export const SCHEDULE_MOST = 300

/** A time for each of `count` posts, in order, skipping what is past or already taken. */
export function spreadTimes(count: number, s: Spread, taken: string[] = [], now = new Date()): Date[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.from)
  const times = Array.from(new Set(s.times.filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))).sort()
  const days = new Set(s.days)
  if (!m || !times.length || !days.size) return []
  const busy = new Set(taken.map((t) => new Date(t).getTime()))
  const out: Date[] = []
  for (let d = 0; out.length < count && d < 400; d++) {
    const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + d)
    if (!days.has(at.getDay())) continue
    for (const t of times) {
      if (out.length >= count) break
      const [h, min] = t.split(':').map(Number)
      const slot = new Date(at.getFullYear(), at.getMonth(), at.getDate(), h, min)
      if (slot.getTime() <= now.getTime() || busy.has(slot.getTime())) continue
      out.push(slot)
    }
  }
  return out
}

export const dayValue = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** One day and time as a moment; null until both are there. */
export function slotAt(day: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day), t = /^([01]\d|2[0-3]):([0-5]\d)/.exec(time)
  return d && t ? new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2])) : null
}

/** "Sun 27 Dec · 18:00". */
export const whenWords = (d: Date) => `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`

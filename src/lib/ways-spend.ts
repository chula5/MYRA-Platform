// 3 WAYS — what checking outfits has cost today, held to a daily limit (Chloe, 2026-12-26: £2).
// Kept on each run's pick_log, so it needs no table of its own. Pure.

/** Pence a day MYRA may spend checking 3 WAYS outfits. */
export const DAY_LIMIT_PENCE = 200
/** Claude Sonnet's price for looking, dollars per million tokens in and out (scripts/look-check-model-ab.ts), and dollars to pounds, rounded up. */
const PER_M = { in: 2, out: 10 }, GBP = 0.8

export const penceOf = (u: { input_tokens?: number | null; output_tokens?: number | null }): number =>
  (((u.input_tokens ?? 0) * PER_M.in + (u.output_tokens ?? 0) * PER_M.out) / 1_000_000) * GBP * 100

const dayIn = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d)

/** Pence spent today, London time, over these runs' logs. */
export function penceToday(logs: (Record<string, { at?: string; pence?: number } | null> | null | undefined)[], now = new Date()): number {
  const today = dayIn(now)
  return logs.flatMap((l) => Object.values(l ?? {})).reduce((n, e) => (e?.pence && e.at && dayIn(new Date(e.at)) === today ? n + e.pence : n), 0)
}

/** Why a run is waiting; both start again by themselves. */
export const WAIT_LIMIT = 'Today’s £2 for checking outfits is used. MYRA carries on tomorrow'
export const WAIT_EYE = 'MYRA could not look at the photos just now. It will try again by itself'

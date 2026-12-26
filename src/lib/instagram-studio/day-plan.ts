// INSTAGRAM STUDIO — THE DAY PLAN: the next thirty days, a few times each, and which finished post
// goes in each one. Chloe, 2026-12-26: five posts a day, thirty days ahead, without having to edit
// all the time. MYRA proposes; nothing here saves or posts anything. Pure, and in the clock of
// wherever it runs (her browser).

import { spreadTimes } from './schedule-plan'
import type { StudioPost } from './types'

export const PLAN_DAYS = 30
export const PLAN_TIMES = ['09:00', '12:30', '15:00', '18:00', '20:00']

/** post_id to the moment it goes up; in her unsaved changes, null takes a time off. */
export type Times = Record<string, string>
export type Moves = Record<string, string | null>

const ms = (iso: string) => new Date(iso).getTime()
export const firstPicture = (p: StudioPost) => p.images.find((s) => s.url)?.url ?? ''
const titleOf = (p: StudioPost) => p.images.map((s) => s.layout?.title || s.cover?.title || s.phone?.title || '').find(Boolean)
export const postName = (p: StudioPost) => titleOf(p)?.replace(/\s*\/\s*/g, ' ') || p.project_title || 'Post'
export const canPlan = (p: StudioPost) => p.status === 'ready' && !!firstPicture(p)

export type PostKind = 'ways' | 'brands' | 'phone' | 'words' | 'video' | 'look'
/** What sort of post it is, so a day is not five of the same. */
export function kindOf(p: StudioPost): PostKind {
  if (p.images.some((s) => s.video_url)) return 'video'
  const s = p.images[0]
  const layout = s?.layout?.layout ?? ''
  if (layout.startsWith('ways')) return 'ways'
  if (layout.startsWith('brand')) return 'brands'
  if (s?.phone?.art) return 'words'
  if (s?.phone || s?.app || /^(phone|glass|wardrobe)/.test(layout)) return 'phone'
  return 'look'
}

interface Season { label: string; test: RegExp; from: [number, number]; to: [number, number] }
/** Posts that are only right on some days of the year (month, day). */
const SEASONS: Season[] = [
  { label: 'Christmas', test: /christmas|x-?mas|vintagemas|boxing day|secret santa/i, from: [11, 1], to: [12, 25] },
  { label: "New Year's Eve", test: /new year'?s eve|\bnye\b/i, from: [12, 5], to: [12, 31] },
  { label: "Valentine's Day", test: /valentine/i, from: [1, 20], to: [2, 14] },
  { label: 'Halloween', test: /halloween/i, from: [10, 1], to: [10, 31] },
  { label: 'Black Friday', test: /black friday|cyber monday/i, from: [11, 1], to: [11, 30] },
]
/** A price cut may end, so a post about one goes up within the week. */
const SALE = /half price|\bon sale\b|\bnow £\s?\d|\d+% off/i
const SALE_DAYS = 7

/** The words followers read: what is set on the slides, and the caption. The project's
 *  own name counts only for a post with no title to read, such as a film with its words inside it. */
const wordsOn = (p: StudioPost) => [p.caption, titleOf(p) ? '' : p.project_title, ...p.images.flatMap((s) => [s.text, s.layout?.title, s.layout?.kicker, ...(s.layout?.captions ?? []), s.cover?.title, s.phone?.title, s.phone?.small])].filter(Boolean).join(' ').replace(/’/g, "'")

export const seasonOf = (p: StudioPost): string | null => SEASONS.find((s) => s.test.test(wordsOn(p)))?.label ?? null

/** Whether this post still makes sense on that day. */
export function suitsDay(p: StudioPost, day: Date): boolean {
  const words = wordsOn(p), at = (day.getMonth() + 1) * 100 + day.getDate()
  return SEASONS.every((s) => !s.test.test(words) || (at >= s.from[0] * 100 + s.from[1] && at <= s.to[0] * 100 + s.to[1]))
}
const dated = (p: StudioPost) => !!seasonOf(p) || SALE.test(wordsOn(p))

/** Every time in the plan that has not passed. */
export function planSlots(times: string[], now = new Date(), days = PLAN_DAYS): Date[] {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).getTime()
  const from = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return spreadTimes(days * times.length, { from, times, days: [0, 1, 2, 3, 4, 5, 6] }, [], now).filter((d) => d.getTime() < end)
}

/** The slots still to fill. A post she timed at another hour stands in for that day's nearest slot,
 *  so five a day stays five. */
export function freeSlots(slots: Date[], times: Times): Date[] {
  const at = Object.values(times).map(ms), left = slots.filter((d) => !at.includes(d.getTime()))
  const usual = new Set(slots.map((d) => d.getTime()))
  for (const t of at) {
    if (usual.has(t)) continue
    const day = new Date(t).toDateString()
    const near = left.filter((d) => d.toDateString() === day).sort((a, b) => Math.abs(a.getTime() - t) - Math.abs(b.getTime() - t))[0]
    if (near) left.splice(left.indexOf(near), 1)
  }
  return left
}

/** The saved times with her unsaved changes over them. A change to a time now past no longer counts. */
export function timesWith(saved: Times, moves: Moves, posts: StudioPost[], now = Date.now()): Times {
  const out: Times = {}
  for (const p of posts) {
    if (!canPlan(p)) continue
    const move = moves[p.post_id]
    const at = move === null ? null : move && ms(move) > now ? move : saved[p.post_id]
    if (at) out[p.post_id] = at
  }
  return out
}

/** What has to be saved to make the saved times these ones. */
export function changesFrom(saved: Times, next: Times, posts: StudioPost[]): { set: { postId: string; at: string }[]; clear: string[] } {
  const ids = posts.filter(canPlan).map((p) => p.post_id)
  return {
    set: ids.filter((id) => next[id] && (!saved[id] || ms(saved[id]) !== ms(next[id]))).map((id) => ({ postId: id, at: next[id] })),
    clear: ids.filter((id) => saved[id] && !next[id]),
  }
}

/** Put a post at a time. Whatever was there takes the post's old time, or comes off the plan. */
export function putAt(times: Times, postId: string, at: string, there: string | null): Moves {
  if (there === postId) return {}
  return { [postId]: at, ...(there ? { [there]: times[postId] ?? null } : {}) }
}

/** How far apart two posts with the same picture or the same title are kept. */
const APART = 10
const NEIGHBOURS: [number, number][] = [[1, 12], [2, 1], [3, 2]] // beside it, and above or below it on the grid

/** Fill the free times from the first onwards. The dated posts go in first, inside their dates;
 *  the rest are chosen one at a time so that neighbours, and a day, are different sorts of post. */
export function fillGaps(free: Date[], posts: StudioPost[], times: Times, now = new Date()): { moves: Times; left: { postId: string; why: string }[] } {
  const byId = new Map(posts.map((p) => [p.post_id, p]))
  const open = freeSlots(free, times).map((d) => d.getTime()).sort((a, b) => a - b)
  const line: { at: number; post: StudioPost | null }[] = [
    ...open.map((at) => ({ at, post: null as StudioPost | null })),
    ...Object.entries(times).map(([id, at]) => ({ at: ms(at), post: byId.get(id) ?? null })),
  ].sort((a, b) => a.at - b.at)
  const isOpen = new Set(open)
  const moves: Times = {}, left: { postId: string; why: string }[] = []
  const place = (i: number, p: StudioPost) => { line[i].post = p; isOpen.delete(line[i].at); moves[p.post_id] = new Date(line[i].at).toISOString() }

  const waiting = posts.filter((p) => canPlan(p) && !times[p.post_id]).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const soon = now.getTime() + SALE_DAYS * 86_400_000
  const early = waiting.filter(dated)
  early.forEach((p, n) => {
    const sale = SALE.test(wordsOn(p))
    const fits = line.flatMap((s, i) => (isOpen.has(s.at) && suitsDay(p, new Date(s.at)) && (!sale || s.at <= soon) ? [i] : []))
    if (!fits.length) {
      const season = seasonOf(p)
      left.push({ postId: p.post_id, why: season && !free.some((d) => suitsDay(p, d)) ? `It is about ${season}, which is not in these days` : 'There is no free time while it is still right' })
      return
    }
    // Spread through the dates it has, not all on the first morning.
    place(fits[Math.min(fits.length - 1, Math.floor(((n + 1) * fits.length) / (early.length + 1)))], p)
  })

  const pool = waiting.filter((p) => !dated(p))
  const facts = new Map(posts.map((p) => [p.post_id, { kind: kindOf(p), name: postName(p).toLowerCase().replace(/[^a-z0-9]+/g, ''), picture: p.images[0]?.phone?.picture || p.photo_url || firstPicture(p) }]))
  const day = (t: number) => new Date(t).toDateString()
  for (let i = 0; i < line.length && pool.length; i++) {
    if (!isOpen.has(line[i].at)) continue
    const count: Partial<Record<PostKind, number>> = {}
    for (const p of pool) { const k = facts.get(p.post_id)!.kind; count[k] = (count[k] ?? 0) + 1 }
    const around = line.flatMap((s, j) => (s.post && j !== i && Math.abs(j - i) <= APART ? [{ away: Math.abs(j - i), sameDay: day(s.at) === day(line[i].at), project: s.post.project_id, ...facts.get(s.post.post_id)! }] : []))
    let best = 0, low = Infinity
    pool.forEach((p, n) => {
      const f = facts.get(p.post_id)!
      // The sort there is most of goes first, or it is all that is left at the end.
      let score = -10 * ((count[f.kind] ?? 0) / pool.length)
      for (const a of around) {
        if (a.kind === f.kind) score += (NEIGHBOURS.find(([d]) => d === a.away)?.[1] ?? 0) + (a.sameDay ? 1 : 0)
        if (a.name === f.name) score += 15
        if (a.picture && a.picture === f.picture) score += 15
        if (a.sameDay && a.project && a.project === p.project_id) score += 1
      }
      if (score < low - 1e-9) { low = score; best = n }
    })
    place(i, pool.splice(best, 1)[0])
  }
  for (const p of pool) left.push({ postId: p.post_id, why: 'Every time is taken' })
  return { moves, left }
}

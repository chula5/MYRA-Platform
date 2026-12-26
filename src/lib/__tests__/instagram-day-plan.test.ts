import { describe, expect, it } from 'vitest'
import { changesFrom, fillGaps, freeSlots, kindOf, planSlots, postName, putAt, seasonOf, suitsDay, timesWith } from '../instagram-studio/day-plan'
import type { StudioPost } from '../instagram-studio/types'

const now = new Date(2026, 11, 26, 17, 0)
let n = 0
const post = (title: string, layout = 'four', extra: Partial<StudioPost> = {}): StudioPost => ({
  post_id: `p${++n}`, look_id: null, project_id: null, project_title: null, photo_url: `https://x/${n}.jpg`, pieces: [], caption: '', status: 'ready', error: null, ig_permalink: null, posted_at: null,
  created_at: new Date(2026, 11, 1, 0, n).toISOString(), images: [{ url: `https://x/${n}.png`, template_id: null, template_name: null, text: null, layout: { layout, title } as any }], ...extra,
})
const all = ['09:00', '12:30', '15:00', '18:00', '20:00']
const day = (iso: string) => new Date(iso).getDate()

describe('the thirty days', () => {
  it('has five times a day and drops the ones gone today', () => {
    const s = planSlots(all, now)
    expect(s).toHaveLength(29 * 5 + 2)
    expect(s[0].getHours()).toBe(18)
    expect(s[s.length - 1].toDateString()).toBe(new Date(2027, 0, 24).toDateString())
  })
})

describe('a post timed at another hour', () => {
  it("stands in for that day's nearest slot, so five a day stays five", () => {
    const free = freeSlots(planSlots(all, now), { x: new Date(2026, 11, 27, 16).toISOString() }).filter((d) => d.getDate() === 27 && d.getMonth() === 11)
    expect(free.map((d) => d.getHours())).toEqual([9, 12, 18, 20])
  })
})

describe('what a post is', () => {
  it('knows the sorts apart and tidies a title over lines', () => {
    expect(kindOf(post('A', 'ways-sheet'))).toBe('ways')
    expect(kindOf(post('A', 'brand-cover'))).toBe('brands')
    expect(kindOf(post('A', 'halves'))).toBe('look')
    expect(postName(post('START / WITH THE / SHOES'))).toBe('START WITH THE SHOES')
  })
  it('knows a dated post by the words on it, never by its project', () => {
    expect(seasonOf(post('MERRY CHRISTMAS'))).toBe('Christmas')
    expect(seasonOf(post('THE NEW YEAR’S EVE DRESS'))).toBe("New Year's Eve")
    expect(seasonOf(post('THE SEQUIN SKIRT', 'four', { project_title: 'Christmas party looks' }))).toBeNull()
    expect(seasonOf(post('', 'four', { project_title: 'Christmas party looks' }))).toBe('Christmas')
    expect(suitsDay(post('MERRY CHRISTMAS'), new Date(2026, 11, 25))).toBe(true)
    expect(suitsDay(post('MERRY CHRISTMAS'), new Date(2026, 11, 26))).toBe(false)
  })
})

describe('filling the gaps', () => {
  it('fills from the first free time, one post each, and leaves what is planned alone', () => {
    const posts = Array.from({ length: 12 }, (_, i) => post(`T${i}`)), slots = planSlots(all, now)
    const times = { [posts[0].post_id]: slots[3].toISOString() }
    const { moves, left } = fillGaps(slots, posts, times, now)
    expect(left).toEqual([])
    expect(moves[posts[0].post_id]).toBeUndefined()
    const used = [...Object.values(moves), ...Object.values(times)].sort()
    expect(used).toEqual(slots.slice(0, 12).map((d) => d.toISOString()))
  })
  it('keeps New Year inside the year, leaves Christmas out with the reason, and uses a price cut within the week', () => {
    const xmas = post('MERRY CHRISTMAS'), eve = post("NEW YEAR'S EVE"), half = post('THE JACKET, HALF PRICE')
    const { moves, left } = fillGaps(planSlots(all, now), [xmas, eve, half, ...Array.from({ length: 40 }, (_, i) => post(`T${i}`))], {}, now)
    expect(left).toEqual([{ postId: xmas.post_id, why: 'It is about Christmas, which is not in these days' }])
    expect(new Date(moves[eve.post_id]).getFullYear()).toBe(2026)
    expect(new Date(moves[half.post_id]).getTime() - now.getTime()).toBeLessThanOrEqual(7 * 86_400_000)
  })
  it('never puts the same sort side by side while there is another to use', () => {
    const posts = [...Array.from({ length: 10 }, (_, i) => post(`W${i}`, 'ways-sheet')), ...Array.from({ length: 10 }, (_, i) => post(`L${i}`)), ...Array.from({ length: 6 }, (_, i) => post(`B${i}`, 'brand-cover'))]
    const { moves } = fillGaps(planSlots(all, now), posts, {}, now)
    const kinds = Object.entries(moves).sort((a, b) => a[1].localeCompare(b[1])).map(([id]) => kindOf(posts.find((p) => p.post_id === id)!))
    expect(kinds).toHaveLength(26)
    expect(kinds.filter((k, i) => i && k === kinds[i - 1])).toEqual([])
  })
  it('keeps two posts with the same title apart', () => {
    const a = post('SHOES'), b = post('Shoes'), posts = [a, b, ...Array.from({ length: 12 }, (_, i) => post(`T${i}`))], slots = planSlots(all, now)
    const { moves } = fillGaps(slots, posts, {}, now)
    const at = (p: StudioPost) => slots.findIndex((s) => s.toISOString() === moves[p.post_id])
    expect(Math.abs(at(a) - at(b))).toBeGreaterThan(10)
  })
  it('says which are left when the times run out', () => {
    expect(fillGaps(planSlots(['18:00'], now, 2), [post('A'), post('B'), post('C')], {}, now).left).toHaveLength(1)
  })
})

describe('her changes', () => {
  const a = post('A'), b = post('B'), c = post('C'), slots = planSlots(all, now).map((d) => d.toISOString())
  const saved = { [a.post_id]: slots[0], [b.post_id]: slots[1] }
  const after = (m: Record<string, string | null>) => timesWith(saved, m, [a, b, c], now.getTime())
  it('swaps two planned posts', () => {
    const t = after(putAt(saved, b.post_id, slots[0], a.post_id))
    expect(t).toEqual({ [a.post_id]: slots[1], [b.post_id]: slots[0] })
    expect(changesFrom(saved, t, [a, b, c])).toEqual({ set: [{ postId: a.post_id, at: slots[1] }, { postId: b.post_id, at: slots[0] }], clear: [] })
  })
  it('takes the old one off when one with no time goes in its place', () => {
    const t = after(putAt(saved, c.post_id, slots[0], a.post_id))
    expect(changesFrom(saved, t, [a, b, c])).toEqual({ set: [{ postId: c.post_id, at: slots[0] }], clear: [a.post_id] })
  })
  it('forgets a change to a time now past, and a post that has gone up', () => {
    expect(after({ [c.post_id]: new Date(2026, 11, 26, 9).toISOString() })).toEqual(saved)
    expect(timesWith(saved, {}, [{ ...a, status: 'posted' }, b], now.getTime())).toEqual({ [b.post_id]: slots[1] })
  })
  it('has nothing to save when the saved time is only written another way', () => {
    expect(changesFrom({ [a.post_id]: slots[0].replace('.000Z', '+00:00') }, { [a.post_id]: slots[0] }, [a])).toEqual({ set: [], clear: [] })
    expect(day(slots[0])).toBe(26)
  })
})

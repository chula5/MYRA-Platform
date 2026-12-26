import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
type Row = { post_id: string; status: string; scheduled_for: string | null; error?: string | null }
const at = vi.hoisted(() => ({ rows: [] as any[], blocked: null as string | null, sent: [] as string[], fail: false, stolen: '' }))

// Just enough of the database: filters gather, and the update is applied to what still matches.
vi.mock('@/lib/supabase-server', () => ({
  createAdminClient: () => ({
    from: () => {
      const tests: ((r: Row) => boolean)[] = []
      let patch: any = null
      const run = () => { const hit = at.rows.filter((r) => tests.every((t) => t(r))); const out = hit.map((r) => ({ ...r })); if (patch) hit.forEach((r) => Object.assign(r, patch)); return out }
      const q: any = {
        select: () => q, update: (p: any) => { patch = p; return q }, order: () => q, limit: () => q,
        eq: (k: keyof Row, v: any) => { tests.push((r) => r[k] === v); return q },
        neq: (k: keyof Row, v: any) => { tests.push((r) => r[k] !== v); return q },
        in: (k: keyof Row, v: any[]) => { tests.push((r) => v.includes(r[k])); return q },
        not: (k: keyof Row) => { tests.push((r) => r[k] !== null); return q },
        lte: (k: keyof Row, v: string) => { tests.push((r) => String(r[k]) <= v); return q },
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (ok: any) => { const data = run(); if (at.stolen) { const r = at.rows.find((x) => x.post_id === at.stolen); if (r) r.scheduled_for = null } return Promise.resolve({ data, error: null }).then(ok) },
      }
      return q
    },
  }),
}))
vi.mock('../instagram-studio/publish', () => ({ getConnection: async () => ({ blocked: at.blocked }) }))
vi.mock('../instagram-studio/store', () => ({ publishPost: async (id: string) => { at.sent.push(id); if (at.fail) return { error: 'refused' }; at.rows.find((r) => r.post_id === id).status = 'posted'; return {} } }))

import { publishDue, schedulePosts } from '../instagram-studio/schedule'
const mins = (n: number) => new Date(Date.now() + n * 60_000).toISOString()
const row = (post_id: string, scheduled_for: string | null, status = 'ready'): Row => ({ post_id, scheduled_for, status })

describe('giving a month of posts their times', () => {
  beforeEach(() => Object.assign(at, { rows: [], blocked: null, sent: [], fail: false, stolen: '' }))
  it('sets every one of 150', async () => {
    at.rows = Array.from({ length: 150 }, (_, i) => row(`p${i}`, null))
    expect(await schedulePosts(at.rows.map((r, i) => ({ postId: r.post_id, at: mins(60 + i) })))).toEqual({ set: 150 })
    expect(at.rows.every((r) => r.scheduled_for)).toBe(true)
  })
  it('says so, and sets none, when there are too many', async () => {
    const r = await schedulePosts(Array.from({ length: 301 }, (_, i) => ({ postId: `p${i}`, at: mins(60 + i) })))
    expect(r.set).toBe(0)
    expect(r.error).toContain('300')
  })
})

describe('posting what is due', () => {
  beforeEach(() => Object.assign(at, { rows: [], blocked: null, sent: [], fail: false, stolen: '' }))
  it('sends only what is ready and due, once', async () => {
    at.rows = [row('due', mins(-5)), row('later', mins(30)), row('none', null), row('busy', mins(-5), 'generating')]
    expect(await publishDue()).toMatchObject({ posted: 1, missed: 0, failed: 0 })
    await publishDue()
    expect(at.sent).toEqual(['due'])
  })
  it('never tries a refused one again by itself', async () => {
    at.rows = [row('a', mins(-5))]; at.fail = true
    expect(await publishDue()).toMatchObject({ failed: 1 })
    await publishDue()
    expect(at.sent).toEqual(['a'])
  })
  it('does not send one another sweep has taken, or she has just taken off', async () => {
    at.rows = [row('a', mins(-5))]; at.stolen = 'a'
    await publishDue()
    expect(at.sent).toEqual([])
  })
  it('waits while Instagram is not connected, and never lets off a pile afterwards', async () => {
    at.rows = [row('a', mins(-5)), row('old', mins(-60 * 5))]; at.blocked = 'not connected'
    expect(await publishDue()).toMatchObject({ posted: 0, missed: 1 })
    expect(at.rows[0].scheduled_for).not.toBeNull()
    expect(at.rows[1]).toMatchObject({ scheduled_for: null, status: 'ready' })
    at.blocked = null
    await publishDue()
    expect(at.sent).toEqual(['a'])
  })
  it('sends a few at a time and refuses a time that has passed', async () => {
    at.rows = Array.from({ length: 6 }, (_, i) => row(`p${i}`, mins(-10 + i)))
    await publishDue(4)
    expect(at.sent).toHaveLength(4)
    expect((await schedulePosts([{ postId: 'p5', at: mins(-1) }])).error).toBeTruthy()
  })
})

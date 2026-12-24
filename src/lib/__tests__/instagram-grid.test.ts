import { describe, expect, it } from 'vitest'
import { gridOf } from '@/lib/instagram-studio/grid'
import type { AccountMedia, StudioPost } from '@/lib/instagram-studio/types'

const post = (id: string, over: Partial<StudioPost> = {}): StudioPost => ({
  post_id: id, look_id: null, project_id: null, project_title: id, photo_url: '', pieces: [],
  images: [{ url: `https://x/${id}.jpg`, template_id: null, template_name: null, text: null }],
  caption: '', status: 'ready', error: null, ig_permalink: null, posted_at: null, created_at: '2026-12-20T10:00:00Z', ...over,
})
const media = (id: string, timestamp: string): AccountMedia => ({ id, url: `https://ig/${id}.jpg`, permalink: `https://ig/p/${id}`, timestamp, carousel: false, video: false })
const now = Date.parse('2026-12-24T12:00:00Z')
const keys = (t: { key: string }[]) => t.map((x) => x.key)

describe('the Instagram grid', () => {
  it('puts the last to go up first, then the profile, newest first', () => {
    const t = gridOf([post('a'), post('b'), post('c')], { a: '2026-12-25T18:00:00Z', b: '2026-12-26T18:00:00Z' }, [media('1', '2026-12-10T09:00:00Z'), media('2', '2026-12-20T09:00:00Z')], now)
    expect(keys(t)).toEqual(['c', 'b', 'a', 'ig-2', 'ig-1'])
    expect(t.map((x) => x.state)).toEqual(['untimed', 'timed', 'timed', 'posted', 'posted'])
  })
  it('shows a post once when Instagram lists it too', () => {
    const t = gridOf([post('a', { status: 'posted', ig_permalink: 'https://ig/p/1', posted_at: '2026-12-24T11:59:00Z' })], {}, [media('1', '2026-12-24T11:59:00Z')], now)
    expect(keys(t)).toEqual(['ig-1'])
    expect(t[0].postId).toBe('a')
  })
  it('stands in for a post just sent, but not one since taken off Instagram', () => {
    const up = (id: string, at: string) => post(id, { status: 'posted', ig_permalink: `https://ig/p/${id}`, posted_at: at })
    expect(keys(gridOf([up('new', '2026-12-24T11:55:00Z'), up('gone', '2026-12-20T11:55:00Z')], {}, [], now))).toEqual(['new'])
  })
  it('uses the posts marked posted when the profile cannot be read, and leaves out what has no picture', () => {
    const none = [{ url: '', template_id: null, template_name: null, text: null }]
    expect(keys(gridOf([post('x', { images: none }), post('up', { status: 'posted', posted_at: '2026-12-01T09:00:00Z' })], {}, null, now))).toEqual(['up'])
  })
})

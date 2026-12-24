// INSTAGRAM STUDIO — the profile as it will look: what is on it now, with the drafts above in the
// order they go up. Instagram puts the newest post top left, so the last to go up comes first.
// A draft's place comes from its time; drafts with no time yet follow the timed ones.
// No server code here, so the page can import it.

import type { AccountMedia, StudioPost } from './types'

export interface GridTile {
  key: string
  url: string
  /** More than one picture draws the carousel mark. */
  many: boolean
  video: boolean
  state: 'posted' | 'timed' | 'untimed'
  /** When it goes up, or went up. */
  at: string | null
  /** The studio's own row; null for a post made by hand on Instagram. */
  postId: string | null
  permalink: string | null
}

/** Instagram can take a few minutes to list a new post; until then the studio's own row stands in. */
const LISTED_WITHIN_MS = 15 * 60_000
const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() || 0 : 0)
const cover = (p: StudioPost) => p.images.find((s) => s.url)?.url ?? ''

export function gridOf(posts: StudioPost[], times: Record<string, string>, account: AccountMedia[] | null, now = Date.now()): GridTile[] {
  const own = (p: StudioPost, state: GridTile['state'], at: string | null): GridTile => ({
    key: p.post_id, url: cover(p), many: p.images.length > 1, video: p.images.some((s) => !!s.video_url), state, at, postId: p.post_id, permalink: p.ig_permalink,
  })
  const shown = posts.filter((p) => !!cover(p))
  const drafts = shown.filter((p) => p.status !== 'posted')
  const timed = drafts.filter((p) => times[p.post_id]).sort((a, b) => ms(times[b.post_id]) - ms(times[a.post_id]))
  const untimed = drafts.filter((p) => !times[p.post_id]).reverse()

  const posted = shown.filter((p) => p.status === 'posted')
  const live = (account ?? []).map((m): GridTile => ({
    key: `ig-${m.id}`, url: m.url, many: m.carousel, video: m.video, state: 'posted', at: m.timestamp,
    postId: posted.find((p) => !!p.ig_permalink && p.ig_permalink === m.permalink)?.post_id ?? null, permalink: m.permalink,
  }))
  const listed = new Set(live.map((t) => t.postId))
  const mine = posted.filter((p) => !listed.has(p.post_id) && (!account || now - ms(p.posted_at) < LISTED_WITHIN_MS)).map((p) => own(p, 'posted', p.posted_at))

  return [
    ...untimed.map((p) => own(p, 'untimed', null)),
    ...timed.map((p) => own(p, 'timed', times[p.post_id])),
    ...[...mine, ...live].sort((a, b) => ms(b.at) - ms(a.at)),
  ]
}

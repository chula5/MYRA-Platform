// EVENT FINDER — pieces for an occasion the moment she asks (Chloe, 2026-12-02).
//
// "Tartan dress" for Edinburgh used to sit at "Not started" until the Monday
// picks. Now scheduling an occasion that names a piece searches her retail
// library at once — the same search Browse runs (her taste graph, her budget,
// her size) — and the answers land on the event as picks she can tap. When the
// exact piece is not in her shops, the nearest kind is tried (a tartan skirt
// for a tartan dress, then just "tartan").
//
// The daily run (/api/cron/event-picks?mode=find) asks again for pieces that
// came in since, and tells her when it finds some: "We found 3 pieces for
// Edinburgh".
//
// The weekly composer (picks.ts) still styles its own picks; finder picks carry
// no outfits until she opens one, when the WAYS sheet styles it as any tap does.

import 'server-only'
import { searchForMember, type BrowsePiece } from '@/lib/member-search'
import { notifyMember } from '@/lib/push/notify'
import { weekKey } from './picks'

/** Finder picks per run, per event. */
const MAX_PER_RUN = 6

const TYPE_WORDS = /\b(dress(es)?|skirts?|tops?|blouses?|shirts?|knits?|jumpers?|cardigans?|coats?|jackets?|trousers?|jeans|shoes?|boots?|heels?|bags?|jumpsuits?|playsuits?|scarf|scarves)\b/gi
/** Words that carry the ask, not the piece. */
const FILLER = new Set(['for', 'the', 'and', 'with', 'something', 'some', 'nice', 'new', 'outfit', 'look', 'wear', 'smart', 'casual', 'warm', 'long', 'short', 'midi', 'maxi', 'mini',
  // Colours live on the piece (colour_family), not always in its name: Browse already held them.
  'black', 'white', 'ivory', 'cream', 'navy', 'blue', 'red', 'green', 'pink', 'brown', 'camel', 'grey', 'gray', 'beige', 'burgundy', 'olive', 'gold', 'silver', 'yellow', 'orange', 'purple', 'lilac', 'khaki', 'tan', 'chocolate'])

/** The searches to try for a brief, closest first. */
export function finderQueries(brief: string): string[] {
  const b = brief.trim().replace(/\s+/g, ' ')
  if (!b) return []
  const out = [b]
  // A dress with nothing that answers: the same cloth or print as a skirt, then as anything.
  const SWAPS: [RegExp, string][] = [
    [/\bdress(es)?\b/i, 'skirt'],
    [/\bskirts?\b/i, 'dress'],
    [/\bjumpsuits?\b|\bplaysuits?\b/i, 'dress'],
    [/\bcoats?\b/i, 'jacket'],
    [/\bjackets?\b/i, 'coat'],
  ]
  for (const [re, to] of SWAPS) if (re.test(b)) { out.push(b.replace(re, to)); break }
  const bare = b.replace(TYPE_WORDS, ' ').replace(/\s+/g, ' ').trim()
  if (bare.length >= 3 && bare.toLowerCase() !== b.toLowerCase()) out.push(bare)
  return Array.from(new Set(out))
}

/** Up to `max` pieces for a brief: the first search that answers, topped up from the next. */
export async function searchForBrief(
  admin: any,
  memberId: string,
  brief: string,
  opts: { since?: string; exclude?: Set<string>; max?: number } = {},
): Promise<{ piece: BrowsePiece; query: string; exact: boolean }[]> {
  const max = opts.max ?? MAX_PER_RUN
  const exclude = opts.exclude ?? new Set<string>()
  const out: { piece: BrowsePiece; query: string; exact: boolean }[] = []
  const queries = finderQueries(brief)
  // The words that make it HER piece — "tartan" in "tartan dress" — must be in
  // the name: a plain burgundy dress is not an answer to a tartan one.
  const named = (q: string) => q.toLowerCase().replace(TYPE_WORDS, ' ').split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !FILLER.has(w))
  const says = (p: BrowsePiece, words: string[]) => {
    const name = p.product_name.toLowerCase()
    return words.every((w) => name.includes(w.replace(/s$/, '')))
  }
  // The same piece listed twice (a size or colour row each) is one option.
  const seen = new Set<string>()
  for (let i = 0; i < queries.length && out.length < max; i++) {
    const words = named(queries[i])
    const view = await searchForMember(admin, memberId, queries[i], {}, { since: opts.since }).catch(() => null)
    if (!view) continue
    // The answers first; what only comes close counts when nothing better was found.
    const pool = [...view.pieces, ...(out.length || view.pieces.length ? [] : view.similar)]
    for (const p of pool) {
      if (out.length >= max) break
      const same = `${p.brand ?? ''}|${p.product_name}`.toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim()
      if (!p.image_url || exclude.has(p.item_id) || seen.has(same) || !says(p, words)) continue
      exclude.add(p.item_id)
      seen.add(same)
      out.push({ piece: p, query: queries[i], exact: i === 0 && view.pieces.includes(p) })
    }
  }
  return out
}

export interface FindReport { event_id: string; label: string; brief: string; added: { item_id: string; name: string; brand: string | null; why: string }[]; error?: string }

/**
 * Find pieces for one of her events and keep them as picks. `since` (the daily
 * run) asks only for pieces new to MYRA since then.
 */
export async function findForEvent(
  admin: any,
  memberId: string,
  event: { event_id: string; label: string },
  brief: string,
  opts: { since?: string; max?: number } = {},
): Promise<FindReport> {
  const report: FindReport = { event_id: event.event_id, label: event.label, brief, added: [] }
  if (!brief.trim()) return report
  // Never a piece she already has as an option, for this event or another, nor one she turned down.
  const { data: prior, error } = await admin.from('event_pick').select('item_id').eq('member_id', memberId)
  if (error) { report.error = error.message; return report }
  const exclude = new Set<string>(((prior ?? []) as { item_id: string }[]).map((p) => p.item_id))
  const found = await searchForBrief(admin, memberId, brief, { since: opts.since, exclude, max: opts.max })
  const week = weekKey()
  for (const f of found) {
    const why = f.exact ? `Answers “${brief.trim()}”` : `The closest to “${brief.trim()}” in your shops`
    const { error: e } = await admin.from('event_pick').upsert({
      member_id: memberId, known_event_id: event.event_id, item_id: f.piece.item_id, why, week_key: week,
      // Told as it lands — on screen, or by the daily note — so the Monday email does not repeat it.
      shown: true, picked_at: new Date().toISOString(), told_at: new Date().toISOString(),
    }, { onConflict: 'known_event_id,item_id' })
    if (e) { report.error = e.message; break }
    report.added.push({ item_id: f.piece.item_id, name: f.piece.product_name, brand: f.piece.brand, why })
  }
  return report
}

/** Her open tasks that ask for new pieces, on events still ahead. */
async function openTasks(admin: any, memberId: string): Promise<{ known_event_id: string; event_label: string; brief: string }[]> {
  const today = new Date().toISOString().slice(0, 10)
  const { data } = await admin.from('member_styling_task')
    .select('known_event_id, event_label, brief, source, status, event_date')
    .eq('member_id', memberId).neq('status', 'styled').neq('source', 'wardrobe')
    .not('known_event_id', 'is', null).gte('event_date', today)
  return ((data ?? []) as any[]).filter((t) => t.brief?.trim())
}

/**
 * The daily ask: pieces new since `since` for each of her open tasks. When
 * some land, one note on her phone names the occasion.
 */
export async function findNewForMember(admin: any, memberId: string, since: string, opts: { notify?: boolean } = {}): Promise<FindReport[]> {
  const tasks = await openTasks(admin, memberId)
  const reports: FindReport[] = []
  for (const t of tasks) reports.push(await findForEvent(admin, memberId, { event_id: t.known_event_id, label: t.event_label }, t.brief, { since, max: 4 }))
  const landed = reports.filter((r) => r.added.length)
  if (landed.length && opts.notify !== false) {
    const n = landed.reduce((s, r) => s + r.added.length, 0)
    const where = landed.length === 1 ? landed[0].label.trim() : 'your events'
    await notifyMember(admin, { memberId, kind: 'event_picks', body: `We found ${n} ${n === 1 ? 'piece' : 'pieces'} for ${where}.` }, { title: 'For your events', url: '/me/events', collapseId: 'event-find' })
  }
  return reports
}

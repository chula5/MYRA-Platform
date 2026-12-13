// EVENT FINDER — pieces for an occasion the moment she asks (Chloe, 2026-12-02).
//
// "Tartan dress" for Edinburgh used to sit at "Not started" until the Monday
// picks. Now scheduling an occasion that names a piece searches her retail
// library at once — the same search Browse runs (her taste graph, her budget,
// her size) — and the answers land on the event as picks she can tap. When the
// exact piece is not in her shops, the nearest kind is tried (a tartan skirt
// for a tartan dress, then just "tartan").
//
// Her words are read WITH the event (Chloe, 2026-12-13: "cocktail dress" for a
// friend's birthday party searched the word "cocktail" and came back with
// cocktail rings, a cocktail bag and a cocktail belt). "Cocktail", "party",
// "evening" say the occasion, not the name on the label: the search is for
// dresses a January party is dressed in (lib/occasion-recipes — the date gives
// the season, her taste graph and budget give whose). An event with no piece
// named ("party") is answered from the occasion's own roles, clothes only.
// A piece is never swapped for an accessory.
//
// KEEP LOOKING asks again: every call leaves out what she has been shown or
// turned down, so the next answers are always different.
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
import { NOT_A_HERO, readEventBrief } from './brief'
import { readOccasion, type OccasionReading } from '@/lib/occasion-recipes'
import { sizeCategoryFor } from '@/lib/size-canonical'

/** Finder picks per run, per event. */
const MAX_PER_RUN = 6

const TYPE_WORDS = /\b(dress(es)?|skirts?|tops?|blouses?|shirts?|knits?|jumpers?|cardigans?|coats?|jackets?|trousers?|jeans|shoes?|boots?|heels?|bags?|jumpsuits?|playsuits?|scarf|scarves)\b/gi
/** Words that carry the ask, not the piece. */
const FILLER = new Set(['for', 'the', 'and', 'with', 'something', 'some', 'nice', 'new', 'outfit', 'look', 'wear', 'smart', 'casual', 'warm', 'long', 'short', 'midi', 'maxi', 'mini',
  // Colours live on the piece (colour_family), not always in its name: Browse already held them.
  // The occasion is not the name on the label: a cocktail dress is rarely called one.
  'cocktail', 'cocktails', 'party', 'parties', 'evening', 'occasion', 'event', 'wedding', 'guest', 'birthday', 'dinner', 'drinks', 'date', 'night', 'christmas', 'xmas', 'festive', 'nye', 'year', 'years', 'eve', 'formal', 'dressy', 'elegant', 'chic', 'holiday', 'work', 'office', 'lunch', 'brunch', 'winter', 'summer', 'spring', 'autumn',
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
  // The cloth or print on its own ("tartan") — never the occasion on its own:
  // "cocktail" alone is rings and bags.
  const bare = b.replace(TYPE_WORDS, ' ').replace(/\s+/g, ' ').trim()
  if (bare.length >= 3 && bare.toLowerCase() !== b.toLowerCase() && namedWords(bare).length) out.push(bare)
  return Array.from(new Set(out))
}

/** The words that make it HER piece — "tartan" in "tartan dress" — not its kind, colour or occasion. */
export function namedWords(q: string): string[] {
  return q.toLowerCase().replace(TYPE_WORDS, ' ').split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !FILLER.has(w))
}

/** Does the ask name a piece ("a dress", "a velvet jacket"), or only the occasion? */
export const namesAPiece = (brief: string) => new RegExp(TYPE_WORDS.source, 'i').test(brief)

/** The occasion an event and her words add up to, with its season from the date and place. */
export function occasionFor(label: string, brief: string, eventDate?: string | null): OccasionReading | null {
  const read = readEventBrief(label, brief, eventDate)
  if (read.occasion) return read.occasion
  // "Cocktail dress" for an event MYRA has no recipe for is still a party dress.
  // So is anything for a birthday or a celebration that is not already a lunch or a dinner.
  return /\bcocktails?\b/i.test(brief) || /\b(birthday|celebration|leaving do|engagement|hen do|hen party|anniversary)\b/i.test(`${label} ${brief}`)
    ? readOccasion('cocktail party', { month: read.month, climate: read.climate }) : null
}

/** Words that ask for a shoe, a bag or a scarf: only then is one an answer. */
const ACCESSORY_ASK = /\b(shoes?|boots?|heels?|bags?|scarf|scarves)\b/i
const isClothing = (p: BrowsePiece) => ['tops', 'bottoms', 'outerwear'].includes(sizeCategoryFor(p.item_type) ?? '')

/** Up to `max` pieces for a brief: the first search that answers, topped up from the next. */
export async function searchForBrief(
  admin: any,
  memberId: string,
  brief: string,
  opts: { since?: string; exclude?: Set<string>; max?: number; label?: string; eventDate?: string | null } = {},
): Promise<{ piece: BrowsePiece; query: string; exact: boolean; line?: string }[]> {
  const max = opts.max ?? MAX_PER_RUN
  const exclude = opts.exclude ?? new Set<string>()
  const out: { piece: BrowsePiece; query: string; exact: boolean; line?: string }[] = []
  const label = (opts.label ?? '').trim()
  const occasion = occasionFor(label, brief, opts.eventDate)
  // The same piece listed twice (a size or colour row each) is one option.
  const seen = new Set<string>()
  const sameOf = (p: BrowsePiece) => `${p.brand ?? ''}|${p.product_name}`.toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim()

  // No piece named — "party", or nothing at all: the occasion's own clothes,
  // the piece that leads first. Shoes and bags finish a look; they are not
  // what she is looking for.
  if (!namesAPiece(brief) && !namedWords(brief).length) {
    if (!occasion) return out
    const view = await searchForMember(admin, memberId, occasion.phrase, {}, { since: opts.since, occasion, exclude }).catch(() => null)
    const byId = new Map((view?.pieces ?? []).map((p) => [p.item_id, p]))
    const roles = (view?.edit ?? []).filter((s) => occasion.sections.find((x) => x.key === s.key)?.types.some((t) => !NOT_A_HERO.has(t)))
    for (const role of roles) {
      for (const id of role.ids) {
        const p = byId.get(id)
        if (out.length >= max) break
        if (!p || !p.image_url || exclude.has(p.item_id) || seen.has(sameOf(p))) continue
        exclude.add(p.item_id)
        seen.add(sameOf(p))
        out.push({ piece: p, query: occasion.phrase, exact: true, line: role.line })
      }
    }
    return out
  }

  const queries = finderQueries(brief)
  // She asked for something to wear: a ring, a bag or a belt with the same
  // word in its name is not it.
  const clothesOnly = namesAPiece(brief) && !ACCESSORY_ASK.test(brief)
  // A piece that says her own word for it ("cocktail") leads the ones that only fit it.
  const said = brief.toLowerCase().replace(TYPE_WORDS, ' ').split(/[^a-z]+/).filter((w) => w.length >= 5 && !['something', 'outfit'].includes(w))
  const saysHers = (p: BrowsePiece) => said.some((w) => p.product_name.toLowerCase().includes(w))
  // The words that make it HER piece — "tartan" in "tartan dress" — must be in
  // the name: a plain burgundy dress is not an answer to a tartan one.
  const named = namedWords
  const says = (p: BrowsePiece, words: string[]) => {
    const name = p.product_name.toLowerCase()
    return words.every((w) => name.includes(w.replace(/s$/, '')))
  }
  for (let i = 0; i < queries.length && out.length < max; i++) {
    const words = named(queries[i])
    // A long list, so KEEP LOOKING has somewhere to go once the first answers are seen.
    const view = await searchForMember(admin, memberId, queries[i], {}, { since: opts.since, occasion, most: 240 }).catch(() => null)
    if (!view) continue
    // The answers first; what only comes close counts when nothing better was found.
    const answers = said.length ? [...view.pieces.filter(saysHers), ...view.pieces.filter((p) => !saysHers(p))] : view.pieces
    const pool = [...answers, ...(out.length || view.pieces.length ? [] : view.similar)]
    for (const p of pool) {
      if (out.length >= max) break
      const same = sameOf(p)
      if (!p.image_url || exclude.has(p.item_id) || seen.has(same) || !says(p, words) || (clothesOnly && !isClothing(p))) continue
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
  event: { event_id: string; label: string; event_date?: string | null },
  brief: string,
  opts: { since?: string; max?: number } = {},
): Promise<FindReport> {
  const report: FindReport = { event_id: event.event_id, label: event.label, brief, added: [] }
  // The date gives the season; the daily run and older callers only know the id.
  let eventDate = event.event_date ?? null
  if (!eventDate && event.event_id) {
    const { data: ev } = await admin.from('pilot_known_event').select('event_date').eq('event_id', event.event_id).maybeSingle()
    eventDate = ev?.event_date ?? null
  }
  // Never a piece she already has as an option, for this event or another, nor one she turned down.
  const { data: prior, error } = await admin.from('event_pick').select('item_id').eq('member_id', memberId)
  if (error) { report.error = error.message; return report }
  const exclude = new Set<string>(((prior ?? []) as { item_id: string }[]).map((p) => p.item_id))
  const found = await searchForBrief(admin, memberId, brief, { since: opts.since, exclude, max: opts.max, label: event.label, eventDate })
  const week = weekKey()
  for (const f of found) {
    // Her own words are already on the event: a card only says something
    // when MYRA has something to add (the role's line, or that it is a near miss).
    const why = f.line ?? (f.exact ? '' : 'The closest in your shops')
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

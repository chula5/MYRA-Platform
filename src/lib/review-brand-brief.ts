// A BRIEF THAT NAMES A WORLD OF BRANDS — "do some outfits for minimalists
// like Tove, Kallmeyer, Toteme, Khaite etc", or a world tapped in the
// PROJECTS strip.
//
// The sentence reader (lib/outfit-ask) reads every brand it finds as a PIECE
// of one outfit, so four labels became four pieces to wear at once and the
// project failed with "those pieces can't be worn together" (2026-12-09).
// A list of labels is not an outfit: it is where the anchors come from. This
// file reads such a brief and picks the anchors — her named labels first,
// shared evenly, then labels like them from the same world at the same price
// level — and the project composes each anchor with the Review recipe
// (composeForReview), which already keeps a look inside its anchor's family.
//
// Pure: the library is handed in. No 'server-only', so it can be tested.

import { parseOutfitAsk, matchesPiece, type PieceSpec } from '@/lib/outfit-ask'
import { isTypoOf } from '@/lib/search-taxonomy'
import { brandFamily, brandBracket, familyKey, type Bracket } from '@/lib/brand-families'
import { reviewAnchorKind } from '@/lib/review-compose'
import { sellable } from '@/lib/stock-sellable'
import { BRAND_GROUPS, type BrandGroup } from '@/app/onboarding/brand-groups'
import { PROJECT_WORLDS, projectWorld, worldOfBrief, worldsNamedIn } from '@/lib/review-worlds'

export interface BrandBrief {
  /** The labels she named, in her order: `key` is the accent- and case-blind name. */
  named: { key: string; label: string }[]
  /** Worlds to draw from: the one tapped or named, or the one her labels share when she said "like … etc". */
  worlds: BrandGroup[]
  /** A garment, colour or cloth said alongside the labels ("Toteme and Khaite coats"), else null. */
  facet: PieceSpec | null
}

export interface BrandBriefItem {
  item_id: string
  product_name?: string | null
  item_type?: string | null
  image_url?: string | null
  stock_status?: string | null
  created_at?: string | null
  price_gbp?: number | string | null
  was_price_gbp?: number | string | null
  brand?: { name?: string | null; aliases?: string[] | null } | null
}

// She means "and labels like these": like, etc, similar, such as, type, vibe, world…
const AND_THE_LIKE = /\b(like|etc|etcetera|similar|such as|sort of|kind of|types?|style of|vibes?|world|worlds|e\.?g|and more|and co|and friends|or so)\b/i

const hasFacet = (p: PieceSpec) => p.itemTypes.length > 0 || p.colours.length > 0 || p.materials.length > 0

/**
 * Read a brief as a world of brands, or null when it is not one (it names
 * pieces, an occasion, or nothing MYRA knows).
 *
 * Labels are found among the library's own brand names and their aliases AND
 * every label in the onboarding groups, so "Tove" is read though the library
 * calls it "TOVE Studio", and a label MYRA has no pieces from yet is still
 * recognised (and reported) rather than silently dropped. One typo a word.
 */
export function readBrandBrief(brief: string, library: BrandBriefItem[]): BrandBrief | null {
  const text = brief.trim()
  if (!text) return null
  const tapped = worldOfBrief(text)
  if (tapped) return { named: [], worlds: [tapped], facet: null }

  const labels = new Set<string>()
  for (const it of library) {
    if (it.brand?.name) labels.add(it.brand.name)
    for (const a of it.brand?.aliases ?? []) if (a) labels.add(a)
  }
  for (const g of BRAND_GROUPS) for (const b of [...g.brands, ...(g.more ?? [])]) labels.add(b)

  const { pieces } = parseOutfitAsk(text, Array.from(labels))
  const named: BrandBrief['named'] = []
  for (const p of pieces) {
    if (!p.brand) continue
    const key = familyKey(p.brand)
    if (!named.some((n) => n.key === key)) named.push({ key, label: p.brand })
  }
  const typed = pieces.filter(hasFacet)
  const saidWorlds = worldsNamedIn(text, isTypoOf)

  // Labels with no pieces named, or several labels around one garment
  // ("Toteme and Khaite coats"). One label with its own piece ("Khaite
  // jeans and a shirt") is an outfit ask, read the usual way.
  const isBrandList = named.length > 0 && (typed.length === 0 || (named.length > 1 && typed.length === 1))
  if (!isBrandList) {
    // No label, no piece: a world said in words ("something for the minimalists").
    if (named.length === 0 && typed.length === 0 && saidWorlds.length > 0) return { named: [], worlds: saidWorlds, facet: null }
    return null
  }
  const facet = typed.length === 1 ? { ...typed[0], brand: null } : null

  const worlds = [...saidWorlds]
  if (AND_THE_LIKE.test(text) || saidWorlds.length > 0) {
    // The world most of her labels sit in.
    const tally = new Map<string, number>()
    for (const n of named) {
      const fam = brandFamily(n.label)
      if (fam && projectWorld(fam)) tally.set(fam, (tally.get(fam) ?? 0) + 1)
    }
    const top = Array.from(tally.entries()).sort((a, b) => b[1] - a[1])[0]
    const shared = top ? projectWorld(top[0]) : null
    if (shared && !worlds.includes(shared)) worlds.push(shared)
  }
  return { named, worlds, facet }
}

export interface BrandBriefPlan {
  anchorIds: string[]
  notes: string[]
  error?: string
}

function shuffled<T>(xs: T[], random: () => number): T[] {
  const out = xs.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
/** A marked-down or archive piece is last season's: it counts as this many weeks older than its arrival says. */
const PAST_SEASON_WEEKS = 26
const PAST_SEASON_NAME = /\b(archive|archives|archival|past season|last season|final sale|outlet|sample sale)\b/i

/**
 * How old a piece is to MYRA, in whole weeks since it arrived (0 = this
 * week). A piece with no arrival date is as old as they come.
 */
export function weeksOld(it: BrandBriefItem, now: number = Date.now()): number {
  const at = it.created_at ? Date.parse(it.created_at) : NaN
  const weeks = Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / WEEK_MS)) : 520
  const was = Number(it.was_price_gbp); const is = Number(it.price_gbp)
  const markedDown = Number.isFinite(was) && Number.isFinite(is) && was > 0 && is > 0 && is < was * 0.95
  return weeks + (markedDown || PAST_SEASON_NAME.test(String(it.product_name ?? '')) ? PAST_SEASON_WEEKS : 0)
}

/**
 * NEWEST FIRST (Chloe, 2026-12-20: "some really old dresses are coming up, it
 * should prioritise new first"). Anchors were dealt at random, so a gown that
 * arrived in June and is now marked down led a project while the label's
 * December arrivals waited. Pieces that arrived in the same week keep a
 * shuffled order, so two projects on one label are not the same twenty.
 */
export function newestFirst<T extends BrandBriefItem>(items: T[], random: () => number = Math.random, now: number = Date.now()): T[] {
  return shuffled(items, random)
    .map((it) => ({ it, age: weeksOld(it, now) }))
    .sort((a, b) => a.age - b.age)
    .map((x) => x.it)
}

/** One label's pieces in the order they are offered: newest first, a different kind of garment each turn, no piece twice by name. */
function queueFor<T extends BrandBriefItem>(items: T[], random: () => number): T[] {
  const byKind = new Map<string, T[]>()
  const seenNames = new Set<string>()
  for (const it of newestFirst(items, random)) {
    const name = String(it.product_name ?? '').toLowerCase().trim()
    if (name && seenNames.has(name)) continue
    seenNames.add(name)
    const kind = String(reviewAnchorKind(it.item_type))
    byKind.set(kind, [...(byKind.get(kind) ?? []), it])
  }
  // The kind whose newest piece is newest leads.
  const lanes = Array.from(byKind.values()).sort((a, b) => weeksOld(a[0]) - weeksOld(b[0]))
  const out: T[] = []
  for (let i = 0; lanes.some((l) => i < l.length); i++) for (const l of lanes) if (i < l.length) out.push(l[i])
  return out
}

/** Take from each queue in turn until `want` are taken or every queue is empty. */
function dealRound<T>(queues: T[][], want: number, taken: T[]): void {
  for (let i = 0; taken.length < want && queues.some((q) => i < q.length); i++) {
    for (const q of queues) {
      if (taken.length >= want) return
      if (i < q.length) taken.push(q[i])
    }
  }
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/**
 * The anchors for a brand brief. Her named labels share the anchors evenly
 * (most of them when a world rides along, all of them otherwise); the rest
 * come one label at a time from the world, at her labels' price level. Only
 * pieces that can be bought and can lead a look (a garment or a coat).
 */
export function planBrandBrief<T extends BrandBriefItem>(
  bb: BrandBrief,
  library: T[],
  target: number,
  random: () => number = Math.random,
): BrandBriefPlan {
  const notes: string[] = []
  const keysOf = (it: BrandBriefItem) => [it.brand?.name, ...(it.brand?.aliases ?? [])].filter(Boolean).map((n) => familyKey(String(n)))
  const fitsFacet = (it: T) => !bb.facet || matchesPiece(it as any, bb.facet, 'no-cloth')
  const canLead = (it: T) => !!it.image_url && sellable(it) && reviewAnchorKind(it.item_type) != null && fitsFacet(it)
  const what = bb.facet?.label ? `${bb.facet.label} ` : ''

  // Her labels.
  const namedKeys = new Set(bb.named.map((n) => n.key))
  const namedQueues: T[][] = []
  const namedShown: string[] = []
  const counts = new Map<string, number>()
  const missing: string[] = []
  const notStocked: string[] = []
  for (const n of bb.named) {
    const all = library.filter((it) => keysOf(it).includes(n.key))
    const leads = all.filter(canLead)
    const shown = all[0]?.brand?.name ?? n.label
    if (leads.length === 0) { (all.length === 0 ? notStocked : missing).push(shown); continue }
    namedShown.push(shown)
    namedQueues.push(queueFor(leads, random))
  }

  // Labels like them: the world's other labels, within her labels' price range.
  const brackets = bb.named.map((n) => brandBracket(n.label)).filter((b): b is Bracket => b != null)
  const lo = brackets.length ? Math.min(...brackets) : null
  const hi = brackets.length ? Math.max(...brackets) : null
  const worldKeys = new Set(bb.worlds.map((w) => w.key))
  const byWorldBrand = new Map<string, T[]>()
  if (worldKeys.size > 0) {
    for (const it of library) {
      if (!canLead(it)) continue
      const fam = brandFamily(it.brand)
      if (!fam || !worldKeys.has(fam)) continue
      if (keysOf(it).some((k) => namedKeys.has(k))) continue
      const b = brandBracket(it.brand)
      if (b != null && lo != null && hi != null && (b < lo || b > hi)) continue
      const name = String(it.brand?.name ?? '')
      byWorldBrand.set(name, [...(byWorldBrand.get(name) ?? []), it])
    }
  }
  const worldBrands = shuffled(Array.from(byWorldBrand.keys()), random)
  const worldQueues = worldBrands.map((b) => queueFor(byWorldBrand.get(b)!, random))

  // Deal: her labels first (seven in ten when the world rides along), then the world, then whatever is left.
  const taken: T[] = []
  const namedShare = namedQueues.length === 0 ? 0 : worldQueues.length === 0 ? target : Math.ceil(target * 0.7)
  dealRound(namedQueues, namedShare, taken)
  const fromNamed = new Set(taken)
  dealRound(worldQueues, target, taken)
  if (taken.length < target) dealRound(namedQueues.map((q) => q.filter((it) => !fromNamed.has(it))), target, taken)

  for (const it of taken) {
    const name = String(it.brand?.name ?? '')
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const worldNames = bb.worlds.map((w) => w.name)
  const usedWorldBrands = worldBrands.filter((b) => counts.has(b))

  if (bb.named.length > 0) {
    notes.push(`Read as a set of labels to draw from, not pieces to wear together: ${list(bb.named.map((n) => n.label))}${bb.facet ? ` — ${bb.facet.label}` : ''}`)
  } else if (worldNames.length) {
    notes.push(`Composing from the labels in ${list(worldNames)}`)
  }
  if (missing.length) notes.push(`${list(missing)}: no ${what}pieces in stock to build a look around right now, so ${missing.length === 1 ? 'it was' : 'they were'} left out`)
  if (notStocked.length) notes.push(`${list(notStocked)}: not in the library yet, so left out`)
  if (namedShown.length) notes.push(namedShown.map((b) => `${b} ${counts.get(b) ?? 0}`).join(' · '))
  if (usedWorldBrands.length) {
    const n = usedWorldBrands.reduce((s, b) => s + (counts.get(b) ?? 0), 0)
    notes.push(`${bb.named.length ? 'Labels like them' : 'Labels'} from ${list(worldNames)}: ${n} anchor${n === 1 ? '' : 's'} — ${usedWorldBrands.slice(0, 12).join(', ')}${usedWorldBrands.length > 12 ? '…' : ''}`)
  }

  if (taken.length > 0) notes.push('Newest arrivals first; marked-down and archive pieces last')
  if (taken.length === 0) {
    const whose = bb.named.length ? 'those labels' : list(worldNames) || 'that world'
    return { anchorIds: [], notes, error: `No ${what}pieces from ${whose} are in stock to build looks around right now` }
  }
  return { anchorIds: taken.map((it) => it.item_id), notes }
}

/** Every world a project can start from, for callers that only have this file. */
export { PROJECT_WORLDS }

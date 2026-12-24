// INSTAGRAM STUDIO — 3 WAYS: finding a piece by what she types: a brand, a piece's name, a type,
// or any of them together ("Toteme coat", "burgundy skirt"). Read as MYRA's other searches read a
// sentence (lib/outfit-ask); a label that is named is the only label shown.

import { descriptorScore, fold, parseOutfitAsk, rankForPiece, type AskItem } from '@/lib/outfit-ask'
import { COLOUR, MATERIAL, TYPE } from '@/lib/search-taxonomy'

const wordsIn = (q: string) => fold(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !/^(the|a|an|by|from|in|for|and)$/.test(w))

/** Words that say what a piece is, never whose it is: "mint" is a colour before it is Mint Velvet. */
const SAYS_WHAT = (w: string) => Object.hasOwn(TYPE, w) || Object.hasOwn(COLOUR, w) || Object.hasOwn(MATERIAL, w)

/** The label named in what she typed, in full or by its first word ("dissh leather" is DISSH Boutiques). */
function labelIn(q: string, brands: string[]): { brands: string[]; rest: string } | null {
  const full = parseOutfitAsk(q, brands).pieces.find((p) => p.brand)?.brand
  const words = wordsIn(q)
  if (full) { const own = new Set(wordsIn(full)); return { brands: brands.filter((b) => fold(b) === fold(full)), rest: words.filter((w) => !own.has(w)).join(' ') } }
  for (const w of words) {
    if (w.length < 4 || SAYS_WHAT(w)) continue
    const hit = brands.filter((b) => wordsIn(b)[0] === w)
    if (hit.length) return { brands: hit, rest: words.filter((x) => x !== w).join(' ') }
  }
  return null
}

/** One from each label in turn, so a type is not twenty-four pieces of the first label. */
function inTurn<T extends AskItem>(items: T[]): T[] {
  const by = new Map<string, T[]>()
  for (const i of items) { const k = i.brand?.name ?? i.item_id; by.set(k, [...(by.get(k) ?? []), i]) }
  const rows = Array.from(by.values()), out: T[] = []
  for (let n = 0; out.length < items.length; n++) for (const r of rows) if (r[n]) out.push(r[n])
  return out
}

/** The pieces, best first. `label` is set when she named one that has pieces, but none of what she asked for: these are its others. */
export function findPieces<T extends AskItem>(pool: T[], q: string, limit: number): { items: T[]; label: string | null } {
  if (!wordsIn(q).length) return { items: [], label: null }
  const named = labelIn(q, Array.from(new Set(pool.map((i) => i.brand?.name).filter(Boolean) as string[])))
  if (named) {
    const theirs = pool.filter((i) => named.brands.includes(i.brand?.name ?? ''))
    const right = named.rest ? matching(theirs, named.rest) : theirs.slice().sort(newest)
    // A word that only happens to open a label's name ("front slit skirt") is not her naming it.
    const all = right.length ? [] : matching(pool, q, true)
    if (right.length || !all.length) return { items: (right.length ? right : theirs.slice().sort(newest)).slice(0, limit), label: right.length ? null : named.brands[0] }
  }
  return { items: matching(pool, q).slice(0, limit), label: null }
}

const newest = (a: AskItem, b: AskItem) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))

/** Every word in the piece's own name or its label leads; then what the words mean (a type, a colour, a cloth), closest first. */
function matching<T extends AskItem>(pool: T[], q: string, namesOnly = false): T[] {
  const words = wordsIn(q)
  const inName = pool.filter((i) => { const t = new Set(wordsIn(`${i.brand?.name ?? ''} ${i.product_name ?? ''}`)); return words.every((w) => t.has(w) || t.has(`${w}s`) || (w.endsWith('s') && t.has(w.slice(0, -1)))) }).sort(newest)
  if (namesOnly) return inTurn(inName)
  const spec = parseOutfitAsk(q).pieces[0]
  const meant = spec && (spec.itemTypes.length || spec.colours.length || spec.materials.length) ? rankForPiece(pool, spec, { limit: pool.length }).items : []
  // "leather" is in the name of a leather bag's strap too: when she said a type, the name must agree.
  const led = spec?.itemTypes.length ? inName.filter((i) => spec.itemTypes.includes(String(i.item_type))) : inName
  const seen = new Set(led.map((i) => i.item_id))
  const groups = new Map<number, T[]>()
  for (const i of meant) if (!seen.has(i.item_id)) { const s = descriptorScore(i, spec); groups.set(s, [...(groups.get(s) ?? []), i]) }
  return [...inTurn(led), ...Array.from(groups.entries()).sort((a, b) => b[0] - a[0]).flatMap(([, g]) => inTurn(g))]
}

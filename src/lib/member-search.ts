// MEMBER SEARCH — what Browse does when she types, as a plain module.
//
// Lifted out of app/me/browse/actions.ts (2026-11-01) so a SAVED SEARCH can be
// re-run by the cron with no one signed in: Browse calls it for the signed-in
// member, the saved-searches cron calls it for each member's saved words, and
// both read the words, gate to her taste graph and budget, and rank the same.
//
// `since` asks only for pieces that came into MYRA after a moment, and holds
// them to the stricter bar of a note on her phone: sellable (never unknown
// stock) and through the strict size gate, as NEW IN is (lib/new-in.ts).

import 'server-only'
import { parseQuery, piecesWord, STOPWORDS, MATERIAL_TERMS, TYPE_FORMALITY, COLOUR, TYPE, MATERIAL, CUT_WORDS, isTypoOf, type ParsedQuery } from '@/lib/search-taxonomy'
import { rankPieces, facetCount, mixByType, cutFits, type RankContext, type Scored } from '@/lib/browse-rank'
import { brandKey, SEED } from '@/lib/brand-affinity'
import { isOwnedItem } from '@/lib/wardrobe/owned-items'
import { loadMemberSizeProfile, loadSizeRowsFor, filterItemsForShopper } from '@/lib/size-availability'
import { CLOTHING_LADDER, SHOE_LADDER, sizeCategoryFor, acceptedValues } from '@/lib/size-canonical'
import { loadTasteGraph, overHerBudget } from '@/lib/taste-graph'
import { sellable } from '@/lib/stock-sellable'
import { readOccasion, fitsSection, neverReason, sectionScore, sayOccasion, labelHas, type OccasionReading } from '@/lib/occasion-recipes'
import { seasonSignal } from '@/lib/browse-rank'

export interface BrowsePiece {
  item_id: string
  product_name: string
  brand: string | null
  image_url: string | null
  price_gbp: number | null
  url: string | null
  /** The kind of piece, for askers that must tell a dress from a bag (the events finder). */
  item_type?: string | null
}

/** The ways she can narrow a search once MYRA has answered it. */
export interface BrowseFilters {
  brands?: string[]
  colours?: string[]
  types?: string[]
  /** Canonical UK clothing sizes (4..22). */
  clothingSizes?: number[]
  /** Canonical UK shoe sizes (2..9). */
  shoeSizes?: number[]
  /** She asked to see past her price bands for this search (the ABOVE MY BUDGET switch). */
  aboveBudget?: boolean
}

/** The options a filter panel can offer, drawn from what the search answered. */
export interface BrowseFacets {
  brands: string[]
  colours: string[]
  types: string[]
}

/** Size options, pre-filled with HER sizes so she can mix one in for a search. */
export interface BrowseSizes {
  clothing: number[]
  shoes: number[]
  mineClothing: number[]
  mineShoes: number[]
  hasClothing: boolean
  hasShoes: boolean
}

export interface BrowseView {
  query: string
  /** The answers: every facet she named holds on each of these. */
  pieces: BrowsePiece[]
  /** What comes close without answering everything — shown only when she asks. */
  similar: BrowsePiece[]
  /** Why the similar pieces are there: labels like the one she named, or
   *  pieces that answer most of her words. */
  similarKind: 'brands' | 'close' | null
  /** What comes close, in the order it was given, each kind under what it still
   *  is: "CAMI TOPS IN OTHER COLOURS", then "NAVY BLUE TOPS". */
  similarGroups?: Array<{ title: string; ids: string[] }>
  /** An occasion answered as an edit (lib/occasion-recipes): each role of the
   *  look under its title, with MYRA's one line on why, hero first. */
  edit?: Array<{ key: string; title: string; line: string; ids: string[] }>
  /** The label she named, as MYRA knows it. */
  brand: string | null
  /** What MYRA read out of her words: the label, the colours, the pieces, the cloth, the occasion. */
  read: string[]
  facets: BrowseFacets
  sizes: BrowseSizes
  /** Answers held back by her budget this search — the switch says how many wait above it. */
  overBudget?: number
  error?: string
}

const CARD = 'item_id, product_name, image_url, price_gbp, retailer_url, colour_family, item_type, material_primary, material_formality, material_weight, sleeve, pattern, status, stock_status, stock_class, available, ownership, owner_kind, created_at, brand_id, brand:brand_id(name, source_type, size_offset)'
/** Anything a member may be shown: published, or ingested and shoppable. */
export const SHOWABLE = ['ready', 'live', 'draft']
const MOST = 24
const POOL = 80
const STRICT_POOL = 160

const CLOTHING_CATS = new Set(['tops', 'bottoms', 'outerwear'])
export const EMPTY_FACETS: BrowseFacets = { brands: [], colours: [], types: [] }

/** The piece chip a row answers to in Browse's filter. A skirt carries its
 *  length when the name or description says it — "mini skirt", "midi skirt",
 *  "maxi skirt" — so "checked skirt" offers lengths, not just "Skirt"
 *  (Chloe, 2026-12-04). Everything else is its item_type. */
export function pieceKind(it: { item_type?: string | null; product_name?: string | null; description?: string | null }): string {
  const type = String(it.item_type ?? '')
  if (type !== 'skirt') return type
  const t = `${it.product_name ?? ''} ${it.description ?? ''}`.toLowerCase()
  if (/\bmini\b|\bshort\b/.test(t)) return 'mini skirt'
  if (/\bmidi\b|knee|mid-?length|mid-?calf/.test(t)) return 'midi skirt'
  if (/\bmaxi\b|\blong\b|ankle|floor/.test(t)) return 'maxi skirt'
  return type
}
export const EMPTY_SIZES: BrowseSizes = {
  clothing: [...CLOTHING_LADDER], shoes: [...SHOE_LADDER],
  mineClothing: [], mineShoes: [], hasClothing: true, hasShoes: true,
}

export const pieceOf = (it: any): BrowsePiece => ({
  item_id: it.item_id,
  product_name: it.product_name ?? 'Piece',
  brand: it.brand?.name ?? null,
  image_url: it.image_url ?? null,
  price_gbp: it.price_gbp != null ? Number(it.price_gbp) : null,
  url: it.retailer_url ?? null,
  item_type: it.item_type ?? null,
})

const showable = (it: any) =>
  !!it?.item_id && !!it.image_url && it.available !== false && it.stock_status !== 'out_of_stock' && !isOwnedItem(it)

export const dedupe = (xs: any[]): any[] => Array.from(new Set(xs.map((x) => String(x))))

// ── The labels MYRA knows ─────────────────────────────────────────────────────

interface KnownBrand { brand_id: string; name: string; keys: string[] }
/** A label's name keyed every way she might type it: "ME+EM" is "me em",
 *  "me and em" and so "meandem"; "Ba&sh" is "ba and sh" and "ba sh". */
function keysOf(name: string): string[] {
  const plain = brandKey(name)
  const joined = brandKey(name.replace(/[+&]/g, ' & '))
  const bare = brandKey(name.replace(/[+&]/g, ' '))
  return [plain, joined, bare]
}

/** Her words without accents: "agnès b" and "sessùn" read as typed plainly. */
const unaccent = (q: string) => q.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Letters apart, a swapped pair counting once ("isbael" is one from "isabel"). */
function lettersApart(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

/** How many slips a word may carry and still be the label's word: one for a
 *  word of six letters or more, two for a word of eight or more ("isabelle"
 *  is isabel). A word keeps its first letter. */
function slipsAllowed(t: string, w: string): number {
  if (t[0] !== w[0]) return 0
  const n = Math.min(t.length, w.length)
  return n >= 8 || (n >= 6 && Math.max(t.length, w.length) >= 8) ? 2 : n >= 6 ? 1 : 0
}

let brandCache: { at: number; rows: KnownBrand[] } | null = null
const BRAND_TTL = 5 * 60_000

/** Every label in the catalogue with its aliases, keyed the way brand-affinity
 *  keys them, so "j.crew", "j crew" and "jcrew" all reach J.Crew. Cached for a
 *  few minutes — the list barely changes and every search needs it. */
async function loadKnownBrands(admin: any): Promise<KnownBrand[]> {
  if (brandCache && Date.now() - brandCache.at < BRAND_TTL) return brandCache.rows
  const { data } = await admin.from('brand').select('brand_id, name, aliases').limit(3000)
  const rows: KnownBrand[] = ((data ?? []) as any[]).filter((b) => b?.name).map((b) => ({
    brand_id: b.brand_id,
    name: String(b.name),
    keys: dedupe([String(b.name), ...((Array.isArray(b.aliases) ? b.aliases : []) as string[]).map(String)].flatMap(keysOf)).filter(Boolean),
  }))
  brandCache = { at: Date.now(), rows }
  return rows
}

/** A label whose name is itself a colour, a piece or a cloth ("Black",
 *  "Dress", "Silk") is never read as a brand from a bare word — the word
 *  means the thing. */
const isPlainWord = (key: string) => key in COLOUR || key in TYPE || key in MATERIAL || STOPWORDS.has(key)

/** The labels whose name or alias appears in her words, longest first. */
function brandsInQuery(q: string, known: KnownBrand[]): { names: string[]; byKey: Map<string, KnownBrand[]> } {
  // Her words, keyed the same way: "j.crew" and "J Crew" both become "j crew";
  // "jcrew" stays one word and meets the label's compact key instead.
  const text = ` ${brandKey(q)} `
  const byKey = new Map<string, KnownBrand[]>()
  const names: string[] = []
  for (const b of known) {
    for (const k of b.keys) {
      if (k.length < 3 || isPlainWord(k)) continue
      const compact = k.replace(/\s+/g, '')
      const hit = text.includes(` ${k} `) || (compact !== k && compact.length >= 4 && text.includes(` ${compact} `))
      if (!hit) continue
      const list = byKey.get(k) ?? []
      list.push(b)
      byKey.set(k, list)
      if (!names.includes(k)) names.push(k)
    }
  }
  names.sort((a, b) => b.length - a.length)
  return { names, byKey }
}

/**
 * The label she named, with its own lines: "Max Mara" is also Weekend Max Mara
 * and 'S Max Mara — a line is filed as its own label, and most of a house's
 * pieces can sit under the line (Chloe, 2026-11-22: "maxmara" found the two
 * sold-out pieces filed under Max Mara and none of Weekend's 394). A line is a
 * label whose name or alias holds the named one as whole words ("weekend max
 * mara", "ami paris"). Only whole words: run together, "boden" would reach
 * BODE New York and "carel" Carelli. A long name a letter or two out is the
 * same house filed twice. The label she named stays first.
 */
const NOT_A_HOUSE = new Set(['brand', 'the brand', 'store', 'shop', 'official'])
function withLines(rows: KnownBrand[], key: string, known: KnownBrand[]): KnownBrand[] {
  if (!rows.length || key.length < 3 || isPlainWord(key) || NOT_A_HOUSE.has(key)) return rows
  const out = [...rows]
  const seen = new Set(rows.map((b) => b.brand_id))
  for (const b of known) {
    if (seen.has(b.brand_id)) continue
    if (b.keys.some((k) => k !== key && ` ${k} `.includes(` ${key} `))) { seen.add(b.brand_id); out.push(b); continue }
    // The same house filed twice under a slip ("Isbael Marrant" beside Isabel
    // Marant): a long name a letter or two out is the same label.
    const ck = key.replace(/\s+/g, '')
    if (ck.length >= 8 && b.keys.some((k) => {
      const c = k.replace(/\s+/g, '')
      return c[0] === ck[0] && c.length >= 8 && lettersApart(c, ck, 2) <= (Math.min(c.length, ck.length) >= 10 ? 2 : 1)
    })) { seen.add(b.brand_id); out.push(b) }
  }
  return out
}

/**
 * Her words with a misspelled label put right: "isabel marrant", "isabelle
 * marant" and "antick batik" all read as the label. Each word may be one typo
 * out, and at most two words of a label may be. A label spelled right is left
 * alone, and a plain word ("black", "silk") is never bent into a label.
 */
function fixBrandTypos(q: string, known: KnownBrand[]): string {
  const toks = brandKey(q).split(' ').filter(Boolean)
  if (!toks.length) return q
  let best: { at: number; len: number; key: string; slips: number } | null = null
  for (const b of known) {
    for (const k of b.keys) {
      if (k.length < 5 || isPlainWord(k)) continue
      const kt = k.split(' ')
      for (let at = 0; at + kt.length <= toks.length; at++) {
        let slips = 0
        let exact = 0
        let shortSlip = false
        let ok = true
        for (let i = 0; i < kt.length && ok; i++) {
          const t = toks[at + i]
          if (t === kt[i]) { exact += 1; continue }
          // A short word one letter out ("ula johnson") counts only beside a
          // word of the label spelled right.
          if (kt.length > 1 && t.length >= 3 && t.length < 6 && !STOPWORDS.has(t) && !isPlainWord(t) && t[0] === kt[i][0] && lettersApart(t, kt[i], 1) <= 1) {
            shortSlip = true; slips += 1; continue
          }
          // A one-word label needs a long word to bend: "sando" (a vest's
          // name) must not turn into Sandro.
          if (STOPWORDS.has(t) || isPlainWord(t) || (kt.length === 1 && t.length < 6)) { ok = false; continue }
          // One slip in any word ("marrant"); a long word may carry two
          // ("isabelle" for isabel), but only in a label of two words or more.
          const n = isTypoOf(t, kt[i]) ? 1 : kt.length > 1 && slipsAllowed(t, kt[i]) >= 2 && lettersApart(t, kt[i], 2) <= 2 ? 2 : 0
          if (!n) ok = false
          else slips += n
        }
        if (!ok || (shortSlip && !exact)) continue
        if (slips === 0) return q // spelled right: nothing to fix
        if (slips <= 2 && (!best || kt.length > best.len || (kt.length === best.len && slips < best.slips))) {
          best = { at, len: kt.length, key: k, slips }
        }
      }
    }
  }
  if (best) return [...toks.slice(0, best.at), best.key, ...toks.slice(best.at + best.len)].join(' ')
  // A label run together and misspelled ("maxmarra", "isabelmarrant"): one
  // word against the label's letters with the spaces taken out.
  for (let at = 0; at < toks.length; at++) {
    const t = toks[at]
    if (t.length < 7 || STOPWORDS.has(t) || isPlainWord(t)) continue
    for (const b of known) {
      for (const k of b.keys) {
        if (!k.includes(' ')) continue
        const c = k.replace(/\s+/g, '')
        const allowed = slipsAllowed(t, c)
        if (allowed && c !== t && lettersApart(t, c, allowed) <= allowed) {
          return [...toks.slice(0, at), k, ...toks.slice(at + 1)].join(' ')
        }
      }
    }
  }
  return q
}

/**
 * A short label one letter out ("kaite" for Khaite, "ganny" for Ganni). Short
 * words bend too easily to do this blind — "sando" is a vest, not Sandro — so
 * the word becomes the label only when no piece MYRA carries is called by it.
 */
async function bendShortLabel(admin: any, q: string, known: KnownBrand[]): Promise<string> {
  const toks = brandKey(q).split(' ').filter(Boolean)
  for (let at = 0; at < toks.length; at++) {
    const t = toks[at]
    if (t.length < 4 || t.length > 6 || STOPWORDS.has(t) || isPlainWord(t)) continue
    const hit = known.flatMap((b) => b.keys).find((k) => !k.includes(' ') && k.length >= 4 && k !== t && isPlainWord(k) === false
      && t[0] === k[0] && lettersApart(t, k, 1) <= 1)
    if (!hit) continue
    const { data } = await admin.from('item').select('item_id').in('status', SHOWABLE).ilike('product_name', `%${t}%`).limit(1)
    if (data?.length) continue
    return [...toks.slice(0, at), hit, ...toks.slice(at + 1)].join(' ')
  }
  return q
}

/** Her words with the label she meant put right, every way it can be typed. */
async function readLabel(admin: any, raw: string, known: KnownBrand[]): Promise<string> {
  const q = unaccent(raw)
  const fixed = fixBrandTypos(q, known)
  let read = fixed
  if (!brandsInQuery(read, known).names.length) {
    // "ba&sh" for Ba-sh: the and dropped ("me and em" for ME+EM is a key already).
    const bare = fixed.replace(/\s*(?:&|\+|\band\b)\s*/gi, ' ').replace(/\s+/g, ' ').trim()
    read = bare !== fixed && brandsInQuery(bare, known).names.length ? bare : await bendShortLabel(admin, fixed, known)
  }
  // The label written the way the reader finds it: "MAX&CO" and
  // "self-portrait" carry punctuation the piece words keep ("t-shirt").
  const name = brandsInQuery(read, known).names[0]
  return name && !parseQuery(read, [name]).brand ? spellOut(read, name) : read
}

/** The label in her words replaced by its key, however it was punctuated. */
function spellOut(q: string, key: string): string {
  const gap = '[^a-z0-9]*'
  const pattern = key.split(' ').map((w) => (w === 'and' ? `(?:and|&|\\+)` : w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join(gap)
  const re = new RegExp(`(^|[^a-z0-9])${pattern}(?=$|[^a-z0-9])`, 'i')
  return q.replace(re, (_m, lead) => `${lead}${key}`)
}

// ── Reading the question back to her ─────────────────────────────────────────

function formalityLabel(range: [number, number]): string {
  const [lo, hi] = range
  if (lo >= 4 && hi >= 5) return 'BLACK TIE'
  if (lo >= 4) return 'FORMAL'
  if (lo >= 3) return 'DRESSED UP'
  if (hi <= 2) return 'CASUAL'
  return 'SMART CASUAL'
}

/**
 * What comes close, grouped by what it gave up and named by what it still is.
 * The groups keep the ranker's order, so the kind that keeps the most of her
 * ask — the piece itself — comes first.
 */
function closeGroups(list: Scored<any>[], p: ParsedQuery, brandName: string | null): { ordered: Scored<any>[]; groups: Array<{ title: string; ids: string[] }> } {
  const byKey = new Map<string, Scored<any>[]>()
  for (const s of list) {
    const k = (s.missed ?? []).join('|')
    const g = byKey.get(k) ?? []
    g.push(s)
    byKey.set(k, g)
  }
  const groups: Array<{ title: string; ids: string[] }> = []
  const ordered: Scored<any>[] = []
  // The three nearest kinds only: further off than that is no longer her ask.
  for (const [k, members] of Array.from(byKey.entries()).slice(0, 3)) {
    const missed = new Set(k ? k.split('|') : [])
    const cut = !missed.has('cut') ? p.cuts.map((c) => c.toUpperCase()) : []
    const piece = missed.has('type') ? 'PIECES' : p.itemTypes.length ? piecesWord(p.itemTypes) : 'PIECES'
    const words = [
      ...(p.brand && !missed.has('brand') && brandName ? [brandName.toUpperCase()] : []),
      ...(!missed.has('colour') ? p.colourFamilies.map((c) => c.toUpperCase()) : []),
      ...(!missed.has('material') ? p.materials.map((m) => m.toUpperCase()) : []),
      ...cut,
      // A cami is a top: "CAMI TOPS", never "CAMI PIECES" for a cami dress.
      ...(missed.has('type') && cut.length ? ['IN OTHER PIECES'] : [piece]),
    ]
    const other = [missed.has('colour') ? 'COLOURS' : '', missed.has('material') ? 'CLOTHS' : ''].filter(Boolean)
    const also = [
      other.length ? `IN OTHER ${other.join(' AND ')}` : '',
      missed.has('brand') ? 'FROM OTHER LABELS' : '',
    ].filter(Boolean).join(' ')
    groups.push({ title: [words.join(' '), also].filter(Boolean).join(' '), ids: members.map((s) => s.it.item_id) })
    ordered.push(...members)
  }
  return { ordered, groups }
}

function readOf(parsed: ParsedQuery, brandName: string | null): string[] {
  return [
    ...(brandName ? [brandName.toUpperCase()] : []),
    ...parsed.colourFamilies.map((c) => c.toUpperCase()),
    ...parsed.cuts.map((c) => c.toUpperCase()),
    // A cut that is itself the piece ("cami") already says it — not six kinds of top after it.
    ...(parsed.cuts.some((c) => TYPE[c] && TYPE[c].join() === parsed.itemTypes.join()) ? [] : parsed.itemTypes.map((t) => t.replace(/_/g, ' ').toUpperCase())),
    ...parsed.materials.map((m) => m.toUpperCase()),
    ...parsed.occasionGroups.map((g) => g[0].toUpperCase()),
    ...(parsed.formalityRange ? [formalityLabel(parsed.formalityRange)] : []),
  ].filter((v, i, a) => a.indexOf(v) === i).slice(0, 6)
}

// ── Pulling candidates ────────────────────────────────────────────────────────

/** A PostgREST or() filter value — quoted when it carries a space. */
const orVal = (v: string) => (/[\s,()]/.test(v) ? `"%${v}%"` : `%${v}%`)

/** Pieces whose label or name carries any word for the cloths she named. */
function materialOr(materials: string[]): string {
  const terms = dedupe(materials.flatMap((m) => MATERIAL_TERMS[m] ?? [m]))
  return terms.flatMap((t) => [`material_primary.ilike.${orVal(t)}`, `product_name.ilike.${orVal(t)}`]).join(',')
}

/** Pieces whose name carries the cut she named — "pencil", "wide-leg". */
function cutOr(cut: string): string {
  return (CUT_WORDS[cut] ?? [cut]).map((w) => `product_name.ilike.${orVal(w)}`).join(',')
}

/** Piece types that could sit in a formality range once cloth and name are counted. */
function typesInRange(range: [number, number]): string[] {
  const top = range[1] >= 4 ? 5 : range[1]
  return Object.entries(TYPE_FORMALITY).filter(([, v]) => v >= range[0] - 1.5 && v <= top + 1.5).map(([t]) => t)
}

/**
 * What she asked for, answered with pieces. Every facet MYRA heard — label,
 * piece, colour, cloth, how dressed-up — must hold for a piece to be an
 * answer. Pieces that answer most of it are returned separately as similar.
 * Once answered she can narrow by brand, colour, piece and size; her own
 * sizes come pre-filled and she can add another to mix it up for one search.
 */
/** Her words read the way Browse reads them: the label, piece, colour, cloth and cuts — for the saved-search shop sweep. */
export interface ReadQuery {
  parsed: ParsedQuery
  brandIds: string[]
  brandName: string | null
  /** Words MYRA has no dictionary for, held by name ("sequin", "embellished"). */
  unread: string[]
}

export async function readQuery(admin: any, query: string): Promise<ReadQuery> {
  const q = query.trim().slice(0, 120)
  const known = await loadKnownBrands(admin)
  const fixed = await readLabel(admin, q, known)
  const inQuery = brandsInQuery(fixed, known)
  const heard = parseQuery(fixed, inQuery.names)
  const parsed: ParsedQuery = !heard.itemTypes.length && heard.occasionTypes.length ? { ...heard, itemTypes: heard.occasionTypes } : heard
  const rows = parsed.brand ? withLines(inQuery.byKey.get(brandKey(parsed.brand)) ?? [], brandKey(parsed.brand), known) : []
  return {
    parsed,
    brandIds: rows.map((b) => b.brand_id),
    brandName: rows[0]?.name ?? null,
    unread: (parsed.unread ?? []).filter((w) => w.length >= 3).slice(0, 3),
  }
}

/** PostgREST or() filters for the cloths and cuts she named, for another table with a product_name. */
export function nameFilters(p: ParsedQuery): string[] {
  return [
    ...(p.materials.length ? [dedupe(p.materials.flatMap((m) => MATERIAL_TERMS[m] ?? [m])).map((t) => `product_name.ilike.${orVal(t)}`).join(',')] : []),
    ...p.cuts.map((c) => (CUT_WORDS[c] ?? [c]).map((w) => `product_name.ilike.${orVal(w)}`).join(',')),
  ]
}

export interface SearchOptions {
  /** Only pieces that came into MYRA after this moment (ISO), held to the note bar. */
  since?: string
  /**
   * How many answers to hand back. Browse asks for the whole shelf (Chloe,
   * 2026-12-13: Vanessa Bruno has 841 pieces and showed 24); saved searches
   * and the events finder keep the short list they were built on.
   */
  most?: number
  /**
   * The occasion as the asker already read it — the events finder knows the
   * event's name, date and place, so "cocktail dress" for a January birthday
   * party is held to a winter party without her typing either word.
   */
  occasion?: OccasionReading | null
  /** Pieces never to answer with (an event's earlier options, the ones she turned down). */
  exclude?: Set<string>
}

export function blankView(q: string, error?: string): BrowseView {
  return { query: q, pieces: [], similar: [], similarKind: null, brand: null, read: [], facets: EMPTY_FACETS, sizes: EMPTY_SIZES, error }
}

export async function searchForMember(
  admin: any,
  memberId: string,
  query: string,
  filters: BrowseFilters = {},
  opts: SearchOptions = {},
): Promise<BrowseView> {
  const blank = blankView
  const me = { memberId }

  const q = unaccent(query.trim()).slice(0, 120)
  if (q.length < 2) return blank(q)

  const needle = q.toLowerCase()
  const safe = needle.replace(/[^a-z0-9]+/g, ' ').trim()
  if (!safe) return blank(q)
  // The words she typed, minus the ones that only carry the question.
  const words = Array.from(new Set(safe.split(' ').filter((w) => w.length >= 2 && !STOPWORDS.has(w)))).slice(0, 8)
  const nameWords = words.filter((w) => w.length >= 3)

  // 1. Read her words: which label, piece, colour, cloth and occasion she named.
  const known = await loadKnownBrands(admin)
  const read = await readLabel(admin, q, known)
  const inQuery = brandsInQuery(read, known)
  const heard = parseQuery(read, inQuery.names)
  // An occasion with no piece named ("something for the office") is held to
  // the pieces that occasion is dressed in.
  const parsed: ParsedQuery = !heard.itemTypes.length && heard.occasionTypes.length
    ? { ...heard, itemTypes: heard.occasionTypes }
    : heard
  const brandRows = parsed.brand ? withLines(inQuery.byKey.get(brandKey(parsed.brand)) ?? [], brandKey(parsed.brand), known) : []
  const brandIds = brandRows.map((b) => b.brand_id)
  const brandName = brandRows[0]?.name ?? null
  const facets = facetCount(parsed)
  // Where she shops and what she spends. Unless she names a label herself,
  // Browse searches her taste graph only — an Oscar de la Renta skirt is not
  // an answer for a woman who shops ME+EM — and never shows a piece over her
  // ceiling for that kind of piece (Fiona: £250 tops and knits, £399 dresses
  // and coats). A piece with no price is not judged.
  const graph = await loadTasteGraph(admin, me.memberId, known)
  const herBrands = brandIds.length ? new Map<string, number>() : graph.weights
  const universe = brandIds.length ? [] : Array.from(graph.weights.keys())
  // ABOVE MY BUDGET: she can lift her bands for one search, so a label with
  // little under her ceiling is never a dead end (Chloe, 2026-11-03: one scarf
  // for 16Arlington while the skirt she wanted sat at £790).
  const lifted = !!filters.aboveBudget
  const affordable = (it: any) => lifted || !overHerBudget(graph, it)
  let overBudget = 0
  const ceiling = lifted ? 0 : Math.max(0, ...Object.values(graph.bands).map((b) => b?.max ?? 0))
  const ctx: RankContext = { brandIds: new Set(brandIds), words, needle, herBrands }

  // 2. Pull candidates. One strict query carries every facet at once (so the
  //    answers are not lost behind a page of near-misses), and looser pools —
  //    one per facet — supply what comes close.
  const base = () => {
    let qb = admin.from('item').select(CARD).in('status', SHOWABLE).not('image_url', 'is', null)
    if (universe.length) qb = qb.in('brand_id', universe)
    // Her highest ceiling in the database; each kind of piece is held to its own below.
    if (ceiling > 0) qb = qb.or(`price_gbp.is.null,price_gbp.lte.${ceiling}`)
    if (opts.since) qb = qb.gte('created_at', opts.since)
    return qb
  }
  const withFacets = (qb: any, skipBrand = false) => {
    if (brandIds.length && !skipBrand) qb = qb.in('brand_id', brandIds)
    if (parsed.itemTypes.length) qb = qb.in('item_type', parsed.itemTypes)
    else if (parsed.formalityRange) qb = qb.in('item_type', typesInRange(parsed.formalityRange))
    if (parsed.colourFamilies.length) qb = qb.in('colour_family', parsed.colourFamilies)
    if (parsed.materials.length) qb = qb.or(materialOr(parsed.materials))
    for (const cut of parsed.cuts) qb = qb.or(cutOr(cut))
    return qb
  }

  // An occasion with no piece and no label named ("something for the office
  // party", "dinner with the girls") is answered from its recipe, as an edit
  // (lib/occasion-recipes). One she named a piece for keeps the plain search,
  // held to the occasion's nevers.
  // A wider ask reads a wider pool: a label she named is read whole (PostgREST hands back 1,000 rows at most).
  const most = Math.max(1, Math.min(opts.most ?? MOST, 1000))
  const occasion = opts.occasion ?? readOccasion(q)
  const namedOccasion = occasion && (heard.itemTypes.length || brandIds.length) ? occasion : null
  if (occasion && !namedOccasion) return answerOccasion(occasion)

  {
  const pools: Promise<any>[] = []
  // Which pools answer everything she asked: the budget count reads those alone.
  const strict: number[] = []
  const strictCap = most > MOST ? (brandIds.length ? 1000 : 400) : STRICT_POOL
  if (facets > 0) { strict.push(pools.length); pools.push(withFacets(base()).limit(strictCap)) }
  // The strict pool is any 160 answers; her named labels' answers are pulled on their own so they are there to lead.
  const named = Array.from(herBrands.entries()).filter(([, w]) => w > SEED.coreFamily).map(([id]) => id)
  if (facets > 0 && named.length) { strict.push(pools.length); pools.push(withFacets(base().in('brand_id', named)).limit(strictCap)) }
  if (nameWords.length) pools.push(base().or(nameWords.map((w) => `product_name.ilike.${orVal(w)}`).join(',')).limit(POOL))
  if (facets >= 2) {
    if (brandIds.length) pools.push(base().in('brand_id', brandIds).limit(POOL))
    if (parsed.itemTypes.length) pools.push(base().in('item_type', parsed.itemTypes).limit(POOL))
    if (parsed.colourFamilies.length) pools.push(base().in('colour_family', parsed.colourFamilies).limit(POOL))
    if (parsed.materials.length) pools.push(base().or(materialOr(parsed.materials)).limit(POOL))
    for (const cut of parsed.cuts) pools.push(base().or(cutOr(cut)).limit(POOL))
  }
  // A word MYRA has no dictionary for ("ruffle", "strappy") is pulled by name
  // within everything else she asked for, and held below if her shops sell it.
  const unread = facets > 0 ? (parsed.unread ?? []).filter((w) => w.length >= 3).slice(0, 3) : []
  for (const w of unread) pools.push(withFacets(base()).ilike('product_name', `%${w}%`).limit(POOL))
  if (parsed.formalityRange && !parsed.itemTypes.length) {
    pools.push(withFacets(base()).gte('material_formality', Math.max(1, parsed.formalityRange[0] - 1)).limit(POOL))
  }
  // A season is read off the piece, not filtered in the database, so the pool
  // for "winter dress" leans towards the pieces most likely to be winter:
  // the dark colours and the heavier cloths. The scorer still decides.
  if (parsed.seasons.length && !parsed.colourFamilies.length) {
    const cold = parsed.seasons.some((x) => x === 'winter' || x === 'autumn')
    const colours = cold ? ['black', 'navy', 'burgundy', 'brown', 'grey', 'green', 'purple', 'red', 'camel'] : ['white', 'cream', 'yellow', 'pink', 'orange', 'blue', 'multicolour']
    pools.push(withFacets(base()).in('colour_family', colours).limit(STRICT_POOL))
    if (cold) pools.push(withFacets(base()).gte('material_weight', 3).limit(POOL))
    else pools.push(withFacets(base()).lte('material_weight', 2).limit(POOL))
  }
  // A label she named is the whole answer (Chloe, 2026-11-22: "Dries Van
  // Noten trainers" was filled with Bellerose trainers). Nothing from another
  // label is shown for it — not as an answer, not as SEE SIMILAR, not as a
  // CLOSE kept by her saved search. When MYRA has none of that label's piece,
  // she sees none, and her saved search says MYRA has asked for its shop.
  const ofHerLabel = (row: any) => !brandIds.length || ctx.brandIds.has(String(row?.brand_id ?? ''))

  const results = await Promise.all(pools)
  const candidates: any[] = []
  const seenOver = new Set<string>()
  results.forEach((r, i) => {
    for (const row of ((r?.data ?? []) as any[])) {
      if (!showable(row) || !ofHerLabel(row)) continue
      if (affordable(row)) candidates.push(row)
      // Held back by her budget — counted only where it would have been a real answer.
      else if ((!strict.length || strict.includes(i)) && !seenOver.has(row.item_id)) { seenOver.add(row.item_id); overBudget++ }
    }
  })

  // Her words are never dropped: one the shops name pieces with is held like a
  // cut — "navy ruffle blouse" is ruffle blouses, not every navy blouse. One
  // nothing is named with ("pretty") only orders the answers.
  const held = unread.filter((w) => candidates.some((it) => cutFits(it, w)))
  const asked: ParsedQuery = held.length ? { ...parsed, cuts: [...parsed.cuts, ...held] } : parsed

  // 3. Rank: exact answers, then what comes close.
  const ranked = rankPieces(candidates, asked, ctx)
  // An occasion, or a label on its own, is a shelf of many kinds of piece: dealt out by kind, not forty blouses first.
  if (parsed !== heard || (brandIds.length > 0 && facets === 1)) ranked.exact = mixByType(ranked.exact)
  // She named a piece for an occasion ("a black dress for a winter wedding"):
  // the piece is hers to choose, but nothing plainly wrong for the occasion
  // stands — no cream at a wedding, no linen in December.
  if (namedOccasion) {
    // A kind she asked for by name stands ("a mini dress for the wedding");
    // "a dress" is not a mini, so the wedding still rules the mini out.
    const namedOnly = parsed.itemTypes.every((t) => namedOccasion.never.types.includes(t))
    const never = { ...namedOccasion.never, types: namedOnly ? [] : namedOccasion.never.types, colours: namedOccasion.never.colours.filter((c) => !parsed.colourFamilies.includes(c)) }
    const ok = (s: Scored<any>) => !neverReason(s.it, never)
    // Within her answers, the occasion's own sense leads: velvet and crepe
    // for a winter wedding before a cotton day dress.
    const fit = (s: Scored<any>) => Math.max(0, ...namedOccasion.sections.filter((x) => fitsSection(s.it, { ...x, onlyColours: undefined })).map((x) => 0.2 + sectionScore(s.it, x, namedOccasion.modifiers)))
    // Right for the occasion first (satin for the party), then the kinds the
    // recipe has no view on, and last the ones it does and that miss it (a
    // cable-knit dress is a dress, but not a cocktail one).
    const tier = (s: Scored<any>) => fit(s) > 0 ? 2 : namedOccasion.sections.some((x) => x.types.includes(String(s.it.item_type ?? ''))) ? 0 : 1
    const lead = (list: Scored<any>[]) => list.filter(ok).map((s) => ({ s, t: tier(s), k: s.score + fit(s) })).sort((a, b) => b.t - a.t || b.k - a.k).map((x) => x.s)
    ranked.exact = lead(ranked.exact)
    ranked.similar = ranked.similar.filter(ok)
  }
  return finish(ranked.exact, ranked.similar, asked, held)
  }

  /**
   * The occasion's edit: each role of its recipe filled from her graph and
   * budget, hero first. A piece stands in a role only if it fits it (type,
   * cloth, colour, plainness), passes every never, and is not plainly the
   * wrong season. Within a role her labels lead, then the piece most right for
   * the role, and no label takes two places before every label has had one.
   */
  async function answerOccasion(r: OccasionReading): Promise<BrowseView> {
    const season = r.warmth === 'cold' ? 'winter' : 'summer'
    const colours = heard.colourFamilies
    const materials = heard.materials
    const pulls = r.sections.map((s) => {
      const qs = [base().in('item_type', s.types).limit(STRICT_POOL)]
      // Each kind of piece pulled on its own, so the skirts are not lost
      // behind a page of trousers.
      const terms = dedupe(s.words ?? []).slice(0, 24)
      const clothOr = terms.flatMap((t) => [`product_name.ilike.${orVal(t)}`, `material_primary.ilike.${orVal(t)}`]).join(',')
      for (const t of s.types) qs.push((terms.length ? base().eq('item_type', t).or(clothOr) : base().eq('item_type', t)).limit(POOL))
      if (colours.length) qs.push(base().in('item_type', s.types).in('colour_family', colours).limit(STRICT_POOL))
      return Promise.all(qs)
    })
    const results = await Promise.all(pulls)

    const used = new Set<string>(opts.exclude ?? [])
    const perBrand = new Map<string, number>()
    const exact: Scored<any>[] = []
    const edit: NonNullable<BrowseView['edit']> = []
    r.sections.forEach((s, i) => {
      const seen = new Set<string>()
      const fits: Array<{ it: any; score: number }> = []
      for (const res of results[i]) {
        for (const it of ((res?.data ?? []) as any[])) {
          if (seen.has(it.item_id) || used.has(it.item_id)) continue
          seen.add(it.item_id)
          if (!showable(it)) continue
          if (!affordable(it)) { overBudget++; continue }
          if (!fitsSection(it, s) || neverReason(it, r.never)) continue
          // What she said on top of the occasion holds where the role can carry it.
          const isClothing = CLOTHING_CATS.has(sizeCategoryFor(it.item_type) ?? '')
          if (colours.length && isClothing && !colours.includes(String(it.colour_family ?? ''))) continue
          if (materials.length && isClothing && s.key === r.sections[0].key && !materials.some((m) => (MATERIAL_TERMS[m] ?? [m]).some((t) => labelHas(it, t)))) continue
          const signal = seasonSignal(it, season)
          if (signal <= -2) continue
          const mine = ctx.herBrands?.get(String(it.brand_id ?? '')) ?? 0
          const score = sectionScore(it, s, r.modifiers) + 0.6 * mine + 0.04 * Math.max(-2, Math.min(4, signal)) + (String(it.status) === 'live' ? 0.05 : 0)
          fits.push({ it, score })
        }
      }
      fits.sort((a, b) => b.score - a.score || String(a.it.product_name ?? '').localeCompare(String(b.it.product_name ?? '')))
      const max = s.max ?? 4
      const picked: Array<{ it: any; score: number }> = []
      const inRole = new Set<string>()
      const perType = new Map<string, number>()
      // A role with several kinds of piece shows them all: "a skirt or a
      // trouser" is never five trousers.
      const typeCap = Math.ceil(max / Math.min(3, new Set(fits.map((f) => String(f.it.item_type))).size || 1))
      // First pass: one piece a label, and each kind its share; then a label
      // may come back once more, and never more than three times across the edit.
      for (const pass of [0, 1]) {
        for (const f of fits) {
          if (picked.length >= max) break
          if (picked.includes(f)) continue
          const b = String(f.it.brand_id ?? f.it.brand?.name ?? '')
          const t = String(f.it.item_type ?? '')
          if (pass === 0 && (inRole.has(b) || (perType.get(t) ?? 0) >= typeCap)) continue
          perType.set(t, (perType.get(t) ?? 0) + 1)
          if ((perBrand.get(b) ?? 0) >= 3) continue
          picked.push(f)
          inRole.add(b)
          perBrand.set(b, (perBrand.get(b) ?? 0) + 1)
        }
      }
      if (!picked.length) return
      for (const f of picked) {
        used.add(f.it.item_id)
        exact.push({ it: f.it, score: f.score, hits: 1, facets: 1, bonus: 0 })
      }
      edit.push({ key: s.key, title: s.title, line: s.line, ids: picked.map((f) => f.it.item_id) })
    })
    return finish(exact, [], heard, [], edit, sayOccasion(r))
  }

  /** Steps 4–5, shared by every way a search is answered: filter options, her sizes, her filters. */
  async function finish(exact: Scored<any>[], similarIn: Scored<any>[], asked: ParsedQuery, held: string[], edit?: BrowseView['edit'], readOver?: string[]): Promise<BrowseView> {
  const ranked = { exact, similar: similarIn }
  let similar: Scored<any>[] = ranked.similar
  const similarKind: BrowseView['similarKind'] = similar.length ? 'close' : null

  const exactIds = new Set(ranked.exact.map((s) => s.it.item_id))
  similar = similar.filter((s) => !exactIds.has(s.it.item_id))

  // 4. Filter options come from everything that genuinely matched, so
  //    narrowing never hides a choice the results contain. When nothing
  //    matched at all they come from the catalogue, so the panel is never bare.
  let facetSource: any[] = [...ranked.exact.map((s) => s.it), ...similar.map((s) => s.it)]
  if (!facetSource.length) {
    const { data } = await (brandIds.length ? base().in('brand_id', brandIds) : base()).limit(240)
    facetSource = ((data ?? []) as any[]).filter((it) => showable(it) && affordable(it))
  }
  const brandCount = new Map<string, number>()
  for (const it of facetSource) { const n = it.brand?.name; if (n) brandCount.set(n, (brandCount.get(n) ?? 0) + 1) }
  const facetsOut: BrowseFacets = {
    brands: Array.from(brandCount.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n).slice(0, 24),
    colours: dedupe(facetSource.map((it) => it.colour_family).filter(Boolean)),
    types: dedupe(facetSource.map((it) => pieceKind(it)).filter(Boolean)),
  }
  const hasClothing = !facetSource.length || facetSource.some((it) => CLOTHING_CATS.has(sizeCategoryFor(it.item_type) ?? ''))
  const hasShoes = !facetSource.length || facetSource.some((it) => sizeCategoryFor(it.item_type) === 'shoes')

  // Her sizes, pre-filled so the panel opens already set to what fits her.
  const sizeCtx = await loadMemberSizeProfile(me.memberId)
  const mineClothing = dedupe([
    ...acceptedValues(sizeCtx.profile, 'tops'),
    ...acceptedValues(sizeCtx.profile, 'bottoms'),
    ...acceptedValues(sizeCtx.profile, 'outerwear'),
  ]).map(Number).sort((a, b) => a - b)
  const mineShoes = acceptedValues(sizeCtx.profile, 'shoes').slice().sort((a, b) => a - b)
  const sizes: BrowseSizes = {
    clothing: [...CLOTHING_LADDER], shoes: [...SHOE_LADDER],
    mineClothing, mineShoes, hasClothing, hasShoes,
  }

  // 5. Apply her chosen filters as hard constraints over both lists.
  const brandSel = new Set((filters.brands ?? []).map((b) => b.toLowerCase()))
  const colourSel = new Set(filters.colours ?? [])
  const typeSel = new Set(filters.types ?? [])
  const clothingSel = filters.clothingSizes ?? []
  const shoeSel = filters.shoeSizes ?? []
  const wantsSize = clothingSel.length > 0 || shoeSel.length > 0

  const narrow = (list: Scored<any>[]) => list.filter((k) => {
    if (brandSel.size && !brandSel.has(String(k.it.brand?.name ?? '').toLowerCase())) return false
    if (colourSel.size && !colourSel.has(String(k.it.colour_family ?? ''))) return false
    if (typeSel.size && !typeSel.has(pieceKind(k.it))) return false
    return true
  })
  let exactN = narrow(ranked.exact)
  let similarN = narrow(similar)

  if (wantsSize && (exactN.length || similarN.length)) {
    const rows = await loadSizeRowsFor([...exactN, ...similarN].map((k) => k.it.item_id))
    const fits = (k: Scored<any>) => {
      const cat = sizeCategoryFor(k.it.item_type)
      if (!cat) return true // bags, jewellery — no size to narrow on
      const want = cat === 'shoes' ? shoeSel : clothingSel
      if (!want.length) return true
      const list = rows.get(k.it.item_id) ?? []
      if (!list.length) return true // size unknown never hides a piece
      const inStock = new Set<number>()
      for (const r of list) if (r.in_stock) for (const v of (r.canonical_values ?? [])) inStock.add(Number(v))
      if (!inStock.size) return true // confirmed but unparsed → unknown
      return want.some((w) => inStock.has(w))
    }
    exactN = exactN.filter(fits)
    similarN = similarN.filter(fits)
  }

  // A note on her phone only ever points at what she could buy today in her size.
  if (opts.since && (exactN.length || similarN.length)) {
    const fit = new Set((await filterItemsForShopper([...exactN, ...similarN].map((k) => k.it).filter(sellable), sizeCtx, { strict: true })).map((it: any) => it.item_id))
    exactN = exactN.filter((k) => fit.has(k.it.item_id))
    similarN = similarN.filter((k) => fit.has(k.it.item_id))
  }

  // What comes close stays a short row, however long the answers run.
  const mostClose = Math.min(most, 96)
  const close = closeGroups(similarN.slice(0, mostClose), asked, brandName)
  // An occasion is answered as an edit: each role under its own title and
  // line, holding only the pieces her filters and sizes left standing.
  const kept = new Set(exactN.map((k) => k.it.item_id))
  const editOut = edit?.map((s) => ({ ...s, ids: s.ids.filter((id) => kept.has(id)) })).filter((s) => s.ids.length)
  return {
    query: q,
    ...(editOut ? { edit: editOut } : {}),
    pieces: exactN.slice(0, edit ? exactN.length : most).map((k) => pieceOf(k.it)),
    similar: (close ? close.ordered : similarN.slice(0, mostClose)).map((k) => pieceOf(k.it)),
    similarKind: similarN.length ? similarKind ?? 'close' : null,
    similarGroups: close?.groups ?? [],
    brand: brandName,
    read: readOver ?? readOf(held.length ? { ...heard, cuts: [...heard.cuts, ...held] } : heard, brandName),
    facets: facetsOut,
    sizes,
    overBudget,
  }
  }
}

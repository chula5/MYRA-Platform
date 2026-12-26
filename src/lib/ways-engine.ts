// 3 WAYS — THE ENGINE: only outfits that hold up are shown.
//
// Chloe, 2026-12-26: "the key issue is just not all the outfits are great every time but I do not
// want to have to edit all the time". Nothing checked a 3 WAYS outfit until then: of 48 looked at,
// MYRA's eye passed 16, and the recipe's own score could not tell which. Most failed on the shoes
// or the bag, and choosing those two from their PHOTOS put half of the failures right.
//
// So, for each way: the Review recipe builds the clothes (one recipe, every house rule); MYRA looks
// at the shoes and bags that could go with them and chooses; the finished outfit is held to the
// written checks and to MYRA's eye (lib/review-eye). What fails is never shown. Too few and it
// builds again without what it has tried; still too few and it says so.

import 'server-only'
import { getItem, getReadyAndLiveItems } from '@/lib/admin-queries'
import { composeForReview, type ReviewCandidate, type ReviewItem } from '@/app/admin/outfit-review/actions'
import { pairCompat, slotForItemType } from '@/lib/composer'
import { askEye, lookSheet } from '@/lib/look-check'
import { occasionPull, misfiled, stylingFor, suitsOccasion, type OccasionStyling } from '@/lib/occasion-styling'
import { itemNeedsScoring } from '@/lib/pipeline'
import { lookFits, partnerFits, reviewComboScore } from '@/lib/review-compose'
import { checksPass, failedChecks, isNeutralPiece, stylingChecks, type LookCheckResult, type LookPiece } from '@/lib/review-checks'
import { eyeChecks } from '@/lib/review-eye'
import { isSecondHand } from '@/lib/second-hand'
import { sellable } from '@/lib/stock-sellable'
import { penceOf } from '@/lib/ways-spend'

/** Good outfits wanted for each way: the one showing and a spare. */
export const GOOD_EACH = 2
/** Outfits built for a way on each go, and how many goes. */
const BUILT_EACH = 3, GOES = 3
/** Shoes, and bags, MYRA looks at for one outfit. */
const CHOICES = 6, SHORT = 18
/** Outfits the recipe lays out for a way, and how many of their clothes MYRA looks at. */
const PLAIN = 5
const RECIPES = 16, RAIL = 16
/** The most one piece may cost, so one that nothing suits does not use up the day. */
const PIECE_PENCE = 30
/** One go takes about this long; not started with less left. */
export const GO_MS = 60_000

export interface GoodLook { way: string; candidate: ReviewCandidate; checks: LookCheckResult[] }
export interface EngineResult {
  looks: GoodLook[]
  /** Outfits looked at. */
  tried: number
  pence: number
  /** The eye could not be asked: nothing was judged, so nothing is shown. */
  blind: boolean
  /** What went wrong most often, in words. */
  why: string | null
  /** Every outfit turned down, and why. */
  faults: { way: string; items: string[]; why: string[] }[]
}
export interface EngineInput {
  anchorId: string
  occasions: string[]
  /** All three dressed for this one thing; '' is anything; undefined, each for its own occasion. */
  mood?: string
  /** Only this way. */
  way?: string | null
  exclude?: Set<string>
  /** What the other ways wear already. */
  beside?: ReviewItem[]
  /** How far to lean from a label worn a lot lately. */
  lean?: (it: any) => number
  penceLeft: number
  deadline?: number
}

const pounds = (it: any) => `£${Math.round(Number(it.price_gbp)).toLocaleString('en-GB')}`
const lower = (s?: string | null) => String(s ?? '').toLowerCase()
/** The same shoe in another colour is the same shoe. */
const styleKey = (brand?: string | null, name?: string | null) => `${lower(brand)}|${lower(name).replace(lower(brand), '').trim().split(/\s+/).slice(0, 2).join(' ')}`
const asPieces = (all: any[]): LookPiece[] => all.map((item) => ({ item, slot: slotForItemType(item.item_type) as string }))
/** Nothing written is wrong with these together, whole outfit or not. */
const holds = (all: any[]) => !stylingChecks(asPieces(all)).some((c) => c.status === 'fail' && c.key !== 'ready.complete')
const FUSSY = /\b(ruffl|frill|lace|bow|fring|peplum|puff|smock|embroider|embellish|sequin|crystal|bead|feather|print|floral|stripe|check|tartan|leopard|zebra|pyjama|set)/i
const quiet = (it: any) => Number(it.pattern ?? 1) <= 2 && isNeutralPiece(it) && !FUSSY.test(String(it.product_name ?? ''))
const isFinish = (slot: string) => slot === 'shoe' || slot === 'bag'

const FINISH_SCHEMA = { type: 'object', additionalProperties: false, required: ['shoe', 'bag'], properties: { shoe: { type: 'integer' }, bag: { type: 'integer' } } } as const

/** MYRA looks at the shoes and bags that could finish these clothes, and chooses. Null when none is right. */
async function finish(clothes: any[], shoes: any[], bags: any[], occasion: string, spend: (u: any) => void): Promise<{ shoe: any; bag: any } | null> {
  const list = [...clothes, ...shoes, ...bags]
  const built = await lookSheet(list.map((i) => ({ item_id: i.item_id, image_url: i.image_url, item_type: i.item_type, product_name: i.product_name })) as any)
  const shown = (built?.shown ?? []).map((s: any) => list.find((i) => i.item_id === s.item_id))
  if (!built || clothes.some((c) => !shown.includes(c))) return null
  const word = (i: any) => (clothes.includes(i) ? 'THE CLOTHES' : slotForItemType(i.item_type) === 'shoe' ? 'shoes' : 'bag')
  const a = await askEye<{ shoe: number; bag: number }>(built.sheet, `You are a fashion stylist finishing an outfit${occasion ? ` for ${occasion.toLowerCase()}` : ''}. The image shows product photos, left to right:
${shown.map((i, n) => `${n + 1}. ${word(i)}: ${[i.brand?.name, i.product_name].filter(Boolean).join(' ')}`).join('\n')}

The clothes are fixed. Choose the ONE pair of shoes and the ONE bag that make the best outfit with them. Judge from the photos, not the names: the right height and weight for the hem, one season, one level of dressiness, shoes and bag that relate to each other, and at most one statement in the whole outfit, so if the clothes already have one the shoes and bag are quiet. Ignore other clothes a model is wearing. Never choose a photo that does not show the shoes or the bag it names.

Answer with the numbers. 0 when none of them is right.`, FINISH_SCHEMA, { onUsage: spend })
  const shoe = a ? shown[a.shoe - 1] : null, bag = a ? shown[a.bag - 1] : null
  return shoe && bag && shoes.includes(shoe) && bags.includes(bag) ? { shoe, bag } : null
}

const CLOTHES_SCHEMA = { type: 'object', additionalProperties: false, required: ['outfits'], properties: { outfits: { type: 'array', items: { type: 'array', items: { type: 'integer' } } } } } as const

/** MYRA looks at the clothes the recipe would put with the piece, and says which make outfits, best first. */
async function choose(hero: any, others: any[], occasion: string, want: number, spend: (u: any) => void): Promise<any[][]> {
  const list = [hero, ...others]
  const built = await lookSheet(list.map((i) => ({ item_id: i.item_id, image_url: i.image_url, item_type: i.item_type, product_name: i.product_name })) as any)
  const shown = (built?.shown ?? []).map((s: any) => list.find((i) => i.item_id === s.item_id))
  if (!built || shown[0] !== hero) return []
  const slot = (i: any) => slotForItemType(i.item_type) as string
  const need = ['outerwear', 'top', 'bottom', 'dress'].filter((x) => x !== slot(hero) && others.some((i) => slot(i) === x))
  const a = await askEye<{ outfits: number[][] }>(built.sheet, `You are a fashion stylist with a clean, modern, grown-up eye. The image shows product photos, left to right:
${shown.map((i, n) => `${n + 1}. ${i === hero ? 'THE MAIN PIECE' : slot(i)}: ${[i.brand?.name, i.product_name].filter(Boolean).join(' ')}`).join('\n')}

Build up to ${want} different outfits around THE MAIN PIECE${occasion ? ` for ${occasion.toLowerCase()}` : ''}, best first. Each needs a whole set of clothes, from: ${need.join(', ')}. Shoes and a bag are added later. No piece in two outfits.
- One statement in the outfit. If the main piece is printed, embellished or sculptural, everything with it is plain.
- The layers must really go on: nothing with full sleeves, a big collar or volume under a jacket.
- Volume on one half only, and the waist is not hidden by something boxy over a full skirt.
- Colours that are clearly meant: no navy with black, no two near whites, no odd extra colour.
- One season and one level of dressiness, right for the occasion.
- Never half of a matching set, nightwear, or a photo that does not show the piece it names.
Judge from the photos, not the names, and ignore other clothes a model is wearing. Fewer outfits is better than a weak one; an empty list is fine.

Answer with each outfit as the numbers of the pieces that go with the main piece.`, CLOTHES_SCHEMA, { onUsage: spend })
  return (a?.outfits ?? []).map((o) => o.map((n) => shown[n - 1])).filter((o) => o.length > 0 && o.every((i) => i && i !== hero))
}

/** One piece, styled: only outfits that pass, at most a few to a way. */
export async function styleWays(input: EngineInput): Promise<EngineResult> {
  const library: any[] = await getReadyAndLiveItems({ allowStale: true })
  const row = new Map<string, any>(library.map((i) => [String(i.item_id), i]))
  const hero = row.get(input.anchorId) ?? await getItem(input.anchorId)
  const out: EngineResult = { looks: [], tried: 0, pence: 0, blind: false, why: null, faults: [] }
  if (!hero) return out
  const heroSlot = slotForItemType(hero.item_type) as string
  input = { ...input, penceLeft: Math.min(input.penceLeft, PIECE_PENCE) }
  const spend = (u: any) => { out.pence += penceOf(u) }
  const lean = input.lean ?? (() => 0)
  const worn = new Set<string>([...Array.from(input.exclude ?? []), ...(input.beside ?? []).map((i) => i.item_id)])
  const styles = new Set((input.beside ?? []).map((i) => styleKey(i.brand_name, i.product_name)))
  const labels = new Set((input.beside ?? []).map((i) => lower(i.brand_name)))
  const wear = (it: any) => { worn.add(it.item_id); styles.add(styleKey(it.brand?.name, it.product_name)) }
  const fresh = (it: any) => !worn.has(it.item_id) && !styles.has(styleKey(it.brand?.name, it.product_name)) && !isSecondHand(it) && !misfiled(it)
  const ways = input.occasions.filter((w) => !input.way || w === input.way)
  const dress = new Map<string, OccasionStyling | null>(ways.map((w) => [w, stylingFor(input.mood ?? w)]))
  const faults = new Map<string, number>()
  let asked = 0, blind = 0

  /** Plain pieces to go with this one: a statement needs them, and the recipe's own favourites are often statements too. */
  const plain = (slot: string, o: OccasionStyling | null): any[] => {
    const n = new Map<string, number>()
    return library.filter((it) => slotForItemType(it.item_type) === slot && fresh(it) && !itemNeedsScoring(it) && Number(it.price_gbp) > 0 && sellable(it) && it.image_url && quiet(it) && partnerFits(hero, heroSlot, it, slot as any, 0) && (!o || suitsOccasion(it, o, 'types')))
      .map((it) => ({ it, r: pairCompat(hero, it).total + (o ? occasionPull(it, o) : 0) + lean(it) })).sort((a, b) => b.r - a.r)
      .filter(({ it }) => holds([hero, it])).filter(({ it }) => { const k = lower(it.brand?.name), c = n.get(k) ?? 0; n.set(k, c + 1); return c < 1 })
      .slice(0, PLAIN).map(({ it }) => it)
  }

  /** The shoes, or the bags, that suit these clothes on paper: a label twice at most, best first. */
  const choices = (clothes: any[], slot: 'shoe' | 'bag', o: OccasionStyling | null): any[] => {
    const right = library.filter((it) => slotForItemType(it.item_type) === slot && fresh(it) && Number(it.price_gbp) > 0 && sellable(it) && it.image_url && partnerFits(hero, heroSlot, it, slot, 0) && (!o || suitsOccasion(it, o, 'types')))
    const read = right.filter((it) => !itemNeedsScoring(it))
    const n = new Map<string, number>()
    return (read.length >= CHOICES ? read : right)
      .map((it) => ({ it, r: clothes.reduce((s, c) => s + pairCompat(c, it).total, 0) / clothes.length + (o ? occasionPull(it, o) : 0) + lean(it) - (labels.has(lower(it.brand?.name)) ? 0.1 : 0) }))
      .sort((a, b) => b.r - a.r)
      .filter(({ it }) => holds([...clothes, it]))
      .filter(({ it }) => { const k = lower(it.brand?.name), c = n.get(k) ?? 0; n.set(k, c + 1); return c < 2 })
      .slice(0, SHORT).map(({ it }) => it)
  }

  for (let go = 0; go < GOES; go++) {
    const short = ways.filter((w) => out.looks.filter((l) => l.way === w).length < GOOD_EACH)
    // A piece little goes with is not worth a third go.
    if (go === GOES - 1 && out.looks.length < ways.length) break
    if (!short.length || out.pence >= input.penceLeft || (input.deadline && Date.now() > input.deadline - GO_MS)) break
    const built: { way: string; c: ReviewCandidate; clothes: any[]; shoes: any[]; bags: any[] }[] = []
    for (const way of short) {
      const o = dress.get(way) ?? null
      const free = input.mood === ''
      if (!o && !free) continue
      for (const [hold, read] of [['strict', true], ['types', true], ['types', false], ['nevers', false]] as const) {
        const res = await composeForReview(input.anchorId, {
          libraryFilter: (it) => fresh(it) && (!read || !itemNeedsScoring(it)) && (o ? suitsOccasion(it, o, hold) : true),
          count: RECIPES, occasion: (input.mood ?? way).toLowerCase() || null, prefer: (it) => (o ? occasionPull(it, o) : 0) + lean(it), exclude: worn,
        })
        const recipes = (res.candidates ?? []).map((c) => ({ c, clothes: c.items.filter((i) => !isFinish(i.slot) && i.slot !== 'accessory').map((i) => row.get(i.item_id)) }))
          .filter((x) => x.clothes.every((it) => it && fresh(it)) && holds([hero, ...x.clothes]))
        if (!recipes.length) continue
        const theirs = Array.from(new Map(recipes.flatMap((x) => x.clothes).map((it) => [it.item_id, it])).values())
        const calm = theirs.length ? Array.from(new Set(theirs.map((it) => slotForItemType(it.item_type) as string))).filter((x) => ['top', 'bottom', 'dress'].includes(x)).flatMap((x) => plain(x, o)) : []
        const rail = Array.from(new Set([...theirs.slice(0, Math.max(6, RAIL - calm.length)), ...calm])).slice(0, RAIL)
        // Nothing to choose for a dress: it is the clothes.
        const sets = rail.length ? await choose(hero, rail, input.mood ?? way, BUILT_EACH, spend) : [[]]
        let n = 0
        for (const set of sets) {
          if (n >= BUILT_EACH) break
          const clothes = [hero, ...set]
          const slots = clothes.map((it) => slotForItemType(it.item_type) as string)
          const dressed = slots.includes('dress') || (slots.includes('top') && slots.includes('bottom'))
          if (!dressed || new Set(slots).size < slots.length || set.some((it) => !fresh(it)) || !holds(clothes)) continue
          const shoes: any[] = [], bags: any[] = []
          // Whichever pair of shoes and bag is chosen, the two are at one price and not both shouting.
          const s = choices(clothes, 'shoe', o), b = choices(clothes, 'bag', o)
          for (let i = 0; i < SHORT; i++) {
            if (s[i] && shoes.length < CHOICES && bags.every((x) => holds([...clothes, s[i], x]))) shoes.push(s[i])
            if (b[i] && bags.length < CHOICES && shoes.every((x) => holds([...clothes, x, b[i]]))) bags.push(b[i])
          }
          if (!shoes.length || !bags.length) continue
          built.push({ way, c: recipes.find((x) => x.clothes.includes(set[0]))?.c ?? recipes[0].c, clothes, shoes, bags }); n++
          // What one outfit is choosing from, the next does not: two outfits never share a piece.
          for (const it of [...set, ...shoes, ...bags]) wear(it)
        }
        if (n) break
      }
    }
    if (!built.length) break
    // Everything offered here but not chosen is free again for the next go.
    const offered = built.flatMap((b) => [...b.shoes, ...b.bags])
    const used: any[] = []
    let next = 0
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < built.length) {
        const b = built[next++]
        if (out.pence >= input.penceLeft) return
        asked++
        try {
          const f = await finish(b.clothes, b.shoes, b.bags, input.mood ?? b.way, spend)
          if (!f) { faults.set('No shoes and bag were right for the clothes', (faults.get('No shoes and bag were right for the clothes') ?? 0) + 1); continue }
          const all = [...b.clothes, f.shoe, f.bag]
          used.push(f.shoe, f.bag)
          const pieces = asPieces(all)
          const written = stylingChecks(pieces)
          const eye = checksPass(written) && lookFits(hero, heroSlot, pieces.slice(1) as any) ? await eyeChecks(pieces, input.mood ?? b.way, { onUsage: spend }) : null
          if (eye && !eye.ran) { blind++; continue }
          const checks = [...written, ...(eye?.checks ?? [])]
          if (!eye || !checksPass(checks)) { out.faults.push({ way: b.way, items: all.map((i) => String(i.item_id)), why: failedChecks(checks).map((c) => `${c.label}: ${c.note ?? ''}`) }); const w = failedChecks(checks)[0]?.label; if (w) faults.set(w, (faults.get(w) ?? 0) + 1); continue }
          const items: ReviewItem[] = all.slice(1).map((it) => ({
            slot: slotForItemType(it.item_type) as string, item_id: it.item_id, product_name: it.product_name, brand_name: it.brand?.name ?? null, image_url: it.image_url,
            price: pounds(it), compat: Number(pairCompat(hero, it).total.toFixed(3)), stock_status: it.stock_status ?? null, stock_sizes: it.stock_sizes ?? null,
          }))
          out.looks.push({ way: b.way, checks, candidate: { ...b.c, items, score: Number(reviewComboScore(hero, all.slice(1)).toFixed(3)) } })
        } catch (err) { console.error('[ways-engine]', err); blind++ }
      }
    }))
    const kept = new Set(used.map((u) => styleKey(u.brand?.name, u.product_name)))
    for (const it of offered) { const k = styleKey(it.brand?.name, it.product_name); if (!kept.has(k)) { worn.delete(it.item_id); styles.delete(k) } }
    for (const it of used) labels.add(lower(it.brand?.name))
    if (asked && blind === asked) break
  }
  out.tried = asked
  out.blind = asked > 0 && blind === asked
  out.why = Array.from(faults.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  return out
}

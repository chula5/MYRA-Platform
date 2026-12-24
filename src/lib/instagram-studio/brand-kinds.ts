// INSTAGRAM STUDIO — do the brands in one post sit together?
//
// Chloe, 2026-12-24: "the brands need to fall in similar categories if we put them together".
// A post that introduces five labels reads as one thought only when they are the same kind of
// label: five clothing labels, or five accessory labels (bags, shoes, jewellery, belts), at
// prices a reader would shop side by side.
//
// What MYRA holds of a label is not what the label is: Toteme is filed under bags here and
// Khaite under shoes, because those are the pieces MYRA happens to carry. So the label itself
// is judged by Claude, which knows the labels, with MYRA's own figures beside it (what it
// carries of each, its middle price); and the same reading suggests the labels MYRA carries
// that would sit with the ones already chosen. With no answer from Claude, MYRA's own filing
// is used and said to be only that.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase-server'

export const BRAND_KINDS = ['clothing', 'bags', 'shoes', 'jewellery', 'accessories'] as const
export type BrandKind = (typeof BRAND_KINDS)[number]

export interface BrandSits {
  brands: { name: string; makes: BrandKind | null; price: number | null }[]
  /** Null when there is nothing to judge (fewer than two brands, or none could be read). */
  together: boolean | null
  /** One line for her, e.g. "All five are clothing labels" or "Yuzefi makes bags; the others make clothing". */
  line: string
  /** Labels MYRA carries that would sit with these. */
  suggestions: string[]
}

const MODEL = 'claude-sonnet-5-5'
const db = () => createAdminClient() as any
const keyOf = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const wide = (k: BrandKind | null) => (k === null ? null : k === 'clothing' ? 'clothing' : 'accessories')
const KIND_WORDS: Record<BrandKind, string> = { clothing: 'clothing', bags: 'bags', shoes: 'shoes', jewellery: 'jewellery', accessories: 'small accessories' }

interface Row { brand_id: string; name: string; core: string | null; price: number | null; items: number }

/** What MYRA files a label under, from the pieces it carries. */
function filed(core: string | null): BrandKind | null {
  if (!core) return null
  if (core === 'bags' || core === 'shoes' || core === 'jewellery' || core === 'accessories') return core
  return 'clothing'
}

async function library(): Promise<Row[]> {
  const { data } = await db().from('brand').select('brand_id, name, core_category, median_price_overall, vector_item_count').eq('status', 'stocked').limit(2000)
  return ((data ?? []) as any[]).map((b) => ({ brand_id: String(b.brand_id), name: String(b.name), core: b.core_category ?? null, price: b.median_price_overall ? Math.round(Number(b.median_price_overall)) : null, items: Number(b.vector_item_count ?? 0) }))
}

const JUDGE = `You help plan Instagram posts for MYRA, a private styling service. A post introduces several fashion labels together ("5 niche brands you need to know"). It only reads as one thought when the labels are the same kind of label.

You are given the labels in the post and a list of labels MYRA carries. Beside each label in the post is what MYRA carries from it, counted by kind of piece, and the middle price in pounds. Beside each label MYRA carries is MYRA's filing (the kind of piece it carries most of) and the middle price. These are about MYRA's stock, not the label. A well-known label: say what the label itself is (Toteme is a clothing label though MYRA carries mostly its bags). A small label you are not sure of: go by what MYRA carries, never by a guess. Boots, heels, flats, sandals and mules are shoes; a label whose pieces are spread across dresses, knitwear, trousers and extras is a clothing label; a label that is nearly all belts is accessories. A label that made its name on shoes or bags and has since added clothing is still a shoe or bag label (A.Emery: sandals); a label that made its name on clothing is a clothing label whatever else it sells.

For each label in the post say what it is known for making, one of: "clothing" (a ready-to-wear label, even if it also sells bags or shoes), "bags", "shoes", "jewellery", "accessories" (belts, hats, scarves, eyewear and the like).

They sit together when every label is a clothing label, or every label is an accessory label (bags, shoes, jewellery and accessories may share a post called accessory brands). Clothing labels and accessory labels in one post do not sit together.

Then suggest up to 8 labels from MYRA's list that would sit with the ones in the post: the same kind, a price a reader would shop alongside them (roughly half to double), and a similar customer. Smaller, less known labels first; never a label already in the post; names exactly as listed.

Reply with JSON only: {"brands":[{"name":"…","makes":"clothing"}],"suggestions":["…"]}`

function parse(raw: string): any {
  const first = raw.indexOf('{'), last = raw.lastIndexOf('}')
  if (first === -1 || last <= first) return null
  try { return JSON.parse(raw.slice(first, last + 1)) } catch { return null }
}

const count = (n: number) => ['No', 'One', 'Both', 'All three', 'All four', 'All five', 'All six', 'All seven', 'All eight', 'All nine'][n] ?? `All ${n}`

/** The line she reads. */
function lineFor(brands: BrandSits['brands'], sure: boolean): { together: boolean | null; line: string } {
  const known = brands.filter((b) => b.makes)
  if (known.length < 2) return { together: null, line: '' }
  const kinds = Array.from(new Set(known.map((b) => wide(b.makes))))
  const tail = sure ? '' : ' (by what MYRA carries of them)'
  if (kinds.length === 1) {
    const narrow = Array.from(new Set(known.map((b) => b.makes!)))
    const what = kinds[0] === 'clothing' ? 'clothing labels' : narrow.length === 1 ? `${KIND_WORDS[narrow[0]]} labels` : `accessory labels: ${narrow.map((k) => KIND_WORDS[k]).join(', ')}`
    return { together: true, line: `${count(known.length)} are ${what}${tail}` }
  }
  // The smaller side is the odd one out.
  const clothing = known.filter((b) => b.makes === 'clothing'), rest = known.filter((b) => b.makes !== 'clothing')
  const odd = clothing.length <= rest.length ? clothing : rest
  const others = odd === clothing ? 'accessory labels' : 'clothing labels'
  const says = odd.map((b) => `${b.name} makes ${KIND_WORDS[b.makes!]}`).join(', ')
  return { together: false, line: `${says}; the ${known.length - odd.length === 1 ? 'other is one of the' : 'others are'} ${others}${tail}` }
}

const memo = new Map<string, { at: number; value: BrandSits }>()

export async function brandsSit(names: string[]): Promise<BrandSits> {
  const asked = Array.from(new Set(names.map((n) => n.replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean))).slice(0, 12)
  if (!asked.length) return { brands: [], together: null, line: '', suggestions: [] }
  const memoKey = asked.map(keyOf).sort().join('|')
  const kept = memo.get(memoKey)
  if (kept && Date.now() - kept.at < 3_600_000) return kept.value

  const rows = await library().catch(() => [] as Row[])
  // A label can be on two rows (its name and a shop's address): the fullest stands for it.
  const rowsOf = (name: string) => rows.filter((r) => keyOf(r.name) === keyOf(name) || keyOf(r.name).startsWith(`${keyOf(name)} `)).sort((a, b) => b.items - a.items)
  const mine = asked.map((name) => ({ name, row: rowsOf(name)[0] ?? null, ids: rowsOf(name).map((r) => r.brand_id) }))
  const fallback = (): BrandSits => {
    const brands = mine.map(({ name, row }) => ({ name, makes: filed(row?.core ?? null), price: row?.price ?? null }))
    return { brands, ...lineFor(brands, false), suggestions: [] }
  }
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return fallback()

  const inPost = new Set(asked.map(keyOf))
  const offered = rows.filter((r) => r.items >= 8 && r.core && !inPost.has(keyOf(r.name)) && !/\.(com|co|uk|net)\b/i.test(r.name)).sort((a, b) => b.items - a.items).slice(0, 260)
  // What MYRA carries from each label in the post, by kind of piece: "82 belt, 5 corset".
  const carried = new Map<string, string>()
  const ids = mine.flatMap((m) => m.ids)
  if (ids.length) {
    const { data: items } = await db().from('item').select('brand_id, item_type').in('brand_id', ids).eq('ownership', 'retail').limit(4000)
    for (const m of mine) {
      const tally = new Map<string, number>()
      for (const i of (items ?? []) as { brand_id: string; item_type: string | null }[]) if (m.ids.includes(i.brand_id) && i.item_type) tally.set(i.item_type, (tally.get(i.item_type) ?? 0) + 1)
      const line = Array.from(tally.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => `${n} ${t.replace(/_/g, ' ')}`).join(', ')
      if (line) carried.set(m.name, line)
    }
  }
  const inThePost = (name: string, row: Row | null) => (carried.has(name) ? `${name} (MYRA carries: ${carried.get(name)}${row?.price ? `; middle price £${row.price}` : ''})` : said(name, row))
  const said = (name: string, row: Row | null) => `${name}${row ? ` (MYRA files it under ${row.core ?? 'nothing yet'}${row.price ? `, middle price £${row.price}` : ''})` : ' (not in MYRA\u2019s library)'}`
  const user = [`The labels in the post:\n${mine.map(({ name, row }) => `- ${inThePost(name, row)}`).join('\n')}`, `Labels MYRA carries:\n${offered.map((r) => `- ${said(r.name, r)}`).join('\n')}`].join('\n\n')

  let got: any = null
  try {
    const response = await new Anthropic({ apiKey }).messages.create({ model: MODEL, max_tokens: 3000, output_config: { effort: 'low' }, system: JUDGE, messages: [{ role: 'user', content: user }] })
    got = parse(response.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.TextBlock).text).join('\n'))
  } catch (err) {
    console.error('[instagram-studio] brands sit', err)
  }
  if (!got || !Array.isArray(got.brands)) return fallback()

  const read = new Map<string, BrandKind>()
  for (const b of got.brands) if (typeof b?.name === 'string' && (BRAND_KINDS as readonly string[]).includes(b?.makes)) read.set(keyOf(b.name), b.makes)
  const brands = mine.map(({ name, row }) => ({ name, makes: read.get(keyOf(name)) ?? filed(row?.core ?? null), price: row?.price ?? null }))
  const byKey = new Map(offered.map((r) => [keyOf(r.name), r.name]))
  const suggestions = (Array.isArray(got.suggestions) ? got.suggestions : []).map((s: unknown) => (typeof s === 'string' ? byKey.get(keyOf(s)) : undefined)).filter((s: string | undefined): s is string => !!s)
  const value: BrandSits = { brands, ...lineFor(brands, true), suggestions: Array.from(new Set<string>(suggestions)).slice(0, 8) }
  memo.set(memoKey, { at: Date.now(), value })
  return value
}

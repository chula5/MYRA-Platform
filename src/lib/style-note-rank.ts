// Which pieces are worth looking at for a style, from their words alone, and how the chosen
// ones are spread. Pure, so it can be tested (lib/style-note does the looking).

import { sellable } from '@/lib/stock-sellable'

export interface NotePiece {
  item_id: string
  product_name?: string | null
  image_url?: string | null
  item_type?: string | null
  price_gbp?: number | string | null
  stock_class?: string | null
  material_primary?: string | null
  created_at?: string | null
  brand?: { name?: string | null } | null
}

/** Pieces that carry the note's words first, then the newest, no more than four from one label. */
export function rankForNote<T extends NotePiece>(pieces: T[], signs: string[], count: number): T[] {
  const tests = signs.filter((s) => s.length > 2).map((s) => new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'))
  const ranked = pieces
    .filter((p) => p.image_url && Number(p.price_gbp) > 0 && p.stock_class !== 'unique' && sellable(p as any))
    .map((p) => { const text = `${p.product_name ?? ''} ${p.material_primary ?? ''}`; return { p, s: Math.min(3, tests.filter((t) => t.test(text)).length) } })
    .sort((a, b) => b.s - a.s || String(b.p.created_at ?? '').localeCompare(String(a.p.created_at ?? '')))
  const out: T[] = [], per = new Map<string, number>()
  for (const { p } of ranked) {
    const label = p.brand?.name ?? ''
    if (out.length >= count) break
    if ((per.get(label) ?? 0) >= 4) continue
    per.set(label, (per.get(label) ?? 0) + 1)
    out.push(p)
  }
  return out
}

/** The best first, taking turns between the asks, and a label once before any label twice. */
export function spread<T extends { piece: NotePiece; asks: string[] }>(best: T[], count: number): T[] {
  const out: T[] = [], labels = new Map<string, number>(), leads = new Map<string, number>()
  const groups = new Set(best.map((b) => b.asks.join())).size
  for (let most = 1; most <= 2 && out.length < count; most++) {
    for (const b of best) {
      const label = b.piece.brand?.name ?? '', lead = b.asks.join()
      if (out.length >= count) break
      if (out.includes(b) || (labels.get(label) ?? 0) >= most || (leads.get(lead) ?? 0) >= Math.ceil(count / Math.max(1, groups)) + (most - 1) * 3) continue
      out.push(b); labels.set(label, (labels.get(label) ?? 0) + 1); leads.set(lead, (leads.get(lead) ?? 0) + 1)
    }
  }
  return out
}

/** Clearly right, out of ten. */
export const RIGHT = 7
/** Near enough to show her when a piece has nothing better: one piece away from right. */
const NEAR = 5

/** The outfits of one piece worth showing: every one that is right, or else only the nearest. */
export function passing<T>(scored: { l: T; s: number }[]): T[] {
  const best = scored.slice().sort((a, b) => b.s - a.s)
  const right = best.filter((x) => x.s >= RIGHT)
  return (right.length ? right : best.slice(0, 1).filter((x) => x.s >= NEAR)).map((x) => x.l)
}

import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { cleanStyleNote, noteLine, noteOf, readableNotes } from '@/lib/style-note'
import { passing, rankForNote, spread } from '@/lib/style-note-rank'

const piece = (id: string, name: string, brand = id, extra = {}) => ({ item_id: id, product_name: name, image_url: 'https://x/y.jpg', price_gbp: 200, stock_status: 'in_stock', stock_class: 'replenishable', created_at: '2026-12-01', brand: { name: brand }, ...extra })

describe('a style note', () => {
  const note = cleanStyleNote({ note: 'Sheer mesh midi skirts.', asks: ['silk skirt with knitwear'], signs: ['Mesh'], avoid: 'plain' })!
  it('travels with its project and reads as words', () => {
    expect(noteOf(['other', noteLine(note)])).toEqual(note)
    expect(readableNotes([noteLine(note), 'b'])).toEqual(['The style: Sheer mesh midi skirts.', 'b'])
    expect(noteOf(['nothing'])).toBeNull()
    expect(cleanStyleNote({ note: '' })).toBeNull()
  })
  it('looks first at pieces that carry its words, then the newest', () => {
    const got = rankForNote([piece('a', 'Wool skirt'), piece('b', 'Embellished mesh skirt'), piece('c', 'Pleated skirt', 'c', { created_at: '2026-12-20' })], ['mesh', 'embellished'], 3)
    expect(got.map((g) => g.item_id)).toEqual(['b', 'c', 'a'])
  })
  it('never offers a one-off or a sold-out piece, nor a wall of one label', () => {
    expect(rankForNote([piece('a', 'x', 'a', { stock_class: 'unique' }), piece('b', 'x', 'b', { stock_status: 'out_of_stock' })], [], 9)).toEqual([])
    expect(rankForNote(Array.from({ length: 9 }, (_, i) => piece(`${i}`, 'x', 'One')), [], 9)).toHaveLength(4)
  })
  it('spreads the chosen across labels before repeating one', () => {
    const best = [piece('1', 'x', 'A'), piece('2', 'x', 'A'), piece('3', 'x', 'B')].map((p) => ({ piece: p, asks: ['coat'] }))
    expect(spread(best, 2).map((b) => b.piece.item_id)).toEqual(['1', '3'])
  })
  it('keeps what is right, or the one nearest miss, and never a wrong outfit', () => {
    const of = (...s: number[]) => passing(s.map((x) => ({ l: x, s: x })))
    expect(of(5, 8, 7)).toEqual([8, 7])
    expect(of(5, 6, 5)).toEqual([6])
    expect(of(4, 2)).toEqual([])
  })
})

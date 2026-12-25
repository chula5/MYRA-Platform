import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { cleanStyleNote, noteLine, noteOf, readableNotes } from '@/lib/style-note'
import { passing, rankForNote, spread, standing } from '@/lib/style-note-rank'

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

describe('standing: what a theme is built on when too little is right', () => {
  const x = (id: string, score: number, literal: boolean) => ({ id, score, literal })
  const ids = (l: { id: string }[]) => l.map((i) => i.id)
  it('spares are the pieces the brief names, not near misses in another cloth', () => {
    const scored = [x('lumi', 8, true), x('duster', 8, true), x('leather trench', 6, false), x('chester', 5, true), x('robe', 5, true), x('coat', 4, true), x('wrap', 4, true), x('a bag', 0, true)]
    expect(ids(standing(scored, 20))).toEqual(['lumi', 'duster', 'chester', 'robe', 'coat', 'wrap'])
  })
  it('with nothing named, the next best stand behind the right ones', () => {
    expect(ids(standing([x('a', 9, false), x('b', 8, false), x('c', 7, false), x('d', 6, false), x('e', 5, false)], 20))).toEqual(['a', 'b', 'c', 'd'])
  })
  it('enough that are right need no spares', () => {
    expect(ids(standing([x('a', 9, false), x('b', 7, false), x('c', 6, true)], 2))).toEqual(['a', 'b'])
  })
})

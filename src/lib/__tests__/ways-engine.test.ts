import { describe, expect, it } from 'vitest'
import { penceOf, penceToday } from '@/lib/ways-spend'
import { occasionsFor, ofKind, plainInstead, wallOrder } from '@/lib/instagram-studio/ways-themes'
import { stylingFor, misfiled } from '@/lib/occasion-styling'

describe('what checking costs', () => {
  it('counts the tokens in pence', () => expect(penceOf({ input_tokens: 1_000_000, output_tokens: 100_000 })).toBeCloseTo(240))
  it('adds up today only, in London time, over every run', () => {
    const now = new Date('2026-12-26T09:00:00Z')
    expect(penceToday([{ '0': { at: '2026-12-26T00:30:00Z', pence: 12 }, '1': { at: '2026-12-25T23:30:00Z', pence: 50 } }, null, { '0|again|1': { at: now.toISOString(), pence: 3 }, '2': { at: now.toISOString() } }], now)).toBe(15)
  })
})

describe('the wall', () => {
  const p = (name: string, n: number) => ({ brand: { name }, n })
  it('gives her labels every other place, each label in turn', () => {
    const order = wallOrder([p('Tibi', 1), p('Marni', 1), p('Marni', 2), p('Liberowe', 1), p('Ganni', 1), p('Tibi', 2)], new Set())
    expect(order.map((i) => `${i.brand.name}${i.n}`)).toEqual(['Liberowe1', 'Tibi1', 'Marni1', 'Ganni1', 'Marni2', 'Tibi2'])
  })
  it('sorts by what a piece is', () => {
    expect(ofKind('blazer', 'jacket')).toBe(true)
    expect(ofKind('skirt', 'skirt')).toBe(true)
    expect(ofKind('coat', 'jacket')).toBe(false)
    expect(ofKind('coat', '')).toBe(true)
  })
  it('gives every piece three different occasions MYRA knows', () => {
    for (const it of [{ item_type: 'jeans' }, { item_type: 'skirt', product_name: 'Sequin midi' }, { item_type: 'blazer', material_formality: 3 }, {}]) {
      const o = occasionsFor(it)
      expect(new Set(o).size).toBe(3)
      expect(o.every((x) => stylingFor(x))).toBe(true)
    }
  })
  it('drops the occasions when one of them has no good outfit, and there are still three', () => {
    const l = (way_label: string, id: number) => ({ way_label, id })
    const occ = ['A', 'B', 'C']
    expect(plainInstead([l('A', 1), l('A', 2), l('C', 3)], occ)?.map((x) => [x.id, x.way_label])).toEqual([[1, 'WAY 1'], [3, 'WAY 2'], [2, 'WAY 3']])
    expect(plainInstead([l('A', 1), l('B', 2), l('C', 3)], occ)).toBeNull()
    expect(plainInstead([l('A', 1), l('A', 2)], occ)).toBeNull()
  })
  it('never wears a hat as a top', () => {
    expect(misfiled({ item_type: 'knitwear', product_name: 'Hand Crochet Beret' })).toBe(true)
    expect(misfiled({ item_type: 'knitwear', product_name: 'Cashmere crew' })).toBe(false)
  })
})

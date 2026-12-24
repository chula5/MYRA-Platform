import { describe, it, expect } from 'vitest'
import { findPieces } from '@/lib/instagram-studio/ways-search'

const it_ = (item_id: string, brand: string, product_name: string, item_type: string, colour_family = 'black', material_primary = '') => ({ item_id, product_name, item_type, colour_family, material_primary, stock_status: 'in_stock', created_at: '2026-12-01', brand: { name: brand } })
const pool = [
  it_('a', 'Toteme', 'Signature Wool Coat', 'coat', 'camel', 'wool'),
  it_('b', 'Toteme', 'Twisted Seam Jeans', 'jeans', 'blue'),
  it_('c', 'Khaite', 'Leather Midi Skirt', 'skirt', 'burgundy', 'leather'),
  it_('d', 'Tibi', 'Pleated Skirt', 'skirt', 'black'),
  it_('e', 'Khaite', 'Eddy Coat', 'coat', 'black', 'wool'),
]
const ids = (q: string) => findPieces(pool, q, 24).items.map((i) => i.item_id)

describe('finding a piece to style three ways', () => {
  it('a brand alone shows that brand and no other', () => { expect(ids('toteme').sort()).toEqual(['a', 'b']) })
  it('a brand and a type', () => { expect(ids('Toteme coat')).toEqual(['a']) })
  it('never another label when one is named: its other pieces instead, and it says so', () => { const r = findPieces(pool, 'Tibi coat', 24); expect(r.items.map((i) => i.item_id)).toEqual(['d']); expect(r.label).toBe('Tibi') })
  it('a label by its first word, never by a colour or a type', () => {
    const more = [...pool, it_('f', 'DISSH Boutiques', 'Otis Midi Skirt', 'skirt', 'brown', 'leather'), it_('g', 'Mint Velvet', 'Wool Coat', 'coat', 'cream')]
    expect(findPieces(more, 'dissh leather', 24).items.map((i) => i.item_id)).toEqual(['f'])
    expect(findPieces(more, 'mint skirt', 24).label).toBeNull()
  })
  it('takes each label in turn', () => { const r = findPieces([it_('1', 'A', 'x', 'jeans'), it_('2', 'A', 'y', 'jeans'), it_('3', 'B', 'z', 'jeans')], 'jeans', 24); expect(r.items.map((i) => i.brand.name)).toEqual(['A', 'B', 'A']) })
  it('a type, whoever makes it', () => { expect(ids('coat').sort()).toEqual(['a', 'e']) })
  it('a colour and a type', () => { expect(ids('burgundy skirt')).toEqual(['c']) })
  it('a piece by its own name', () => { expect(ids('eddy')).toEqual(['e']); expect(ids('twisted seam')).toEqual(['b']) })
  it('nothing for nonsense or nothing typed', () => { expect(ids('zzqx')).toEqual([]); expect(ids(' ')).toEqual([]) })
})

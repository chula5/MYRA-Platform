import { describe, expect, it } from 'vitest'
import { oneOfEach, styleKey } from '@/lib/review-project-picks'

const p = (item_id: string, brand: string | null, product_name: string) => ({ item_id, product_name, brand: brand ? { name: brand } : null })

describe('oneOfEach', () => {
  const coats = [
    p('lumi', 'Ciao Lucia', 'Lumi Satin Bouquet Coat'),
    p('taimi', 'Ciao Lucia', 'Taimi Satin Bouquet Coat'),
    p('covy1', 'MKDT Studio', 'COVY CREPE GEORGETTE - BURGUNDY'),
    p('covy2', 'MKDT Studio', 'COVY CREPE GEORGETTE - BLACK'),
    p('puffer1', 'Weekend Max Mara', 'Short down jacket in technical satin'),
    p('puffer2', 'Weekend Max Mara', 'Short down jacket in technical satin'),
    p('chester', 'THE POSSE', 'CHESTER COAT'),
  ]
  it('a second colour or a second coat from a label waits until every label has had one', () => {
    expect(oneOfEach(coats).map((c) => c.item_id)).toEqual(['lumi', 'covy1', 'puffer1', 'chester', 'taimi', 'covy2', 'puffer2'])
  })
  it('loses nothing', () => {
    expect(oneOfEach(coats)).toHaveLength(coats.length)
  })
  it('a hyphen inside a word is part of the name, and pieces with no label stand alone', () => {
    expect(styleKey(p('a', 'X', 'T-bar coat'))).toBe('x|t-bar coat')
    expect(oneOfEach([p('a', null, 'One'), p('b', null, 'Two')]).map((x) => x.item_id)).toEqual(['a', 'b'])
  })
})

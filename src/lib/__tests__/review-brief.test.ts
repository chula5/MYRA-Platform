import { describe, expect, it } from 'vitest'
import { matchesPiece, parseOutfitAsk } from '@/lib/outfit-ask'
import { isBagBrief, occasionAsks, pickBagAnchors, separateAsks } from '@/lib/review-brief'

const asksOf = (t: string) => separateAsks(t, parseOutfitAsk(t).pieces)
const coat = (product_name: string, colour_family = 'black') => ({ item_id: product_name, product_name, item_type: 'coat', colour_family })

describe('cloths and colours listed for one garment are alternatives', () => {
  it('satin and silk coats is one coat, in either', () => {
    const { pieces } = parseOutfitAsk('satin and silk coats')
    expect(pieces).toHaveLength(1)
    expect(matchesPiece(coat('Bleza silk coat'), pieces[0])).toBe(true)
    expect(matchesPiece(coat('Duchess satin coat'), pieces[0])).toBe(true)
    expect(matchesPiece(coat('Wool coat'), pieces[0])).toBe(false)
  })
  it('reads back from its own label', () => {
    const label = parseOutfitAsk('velvet, satin and silk coats').pieces[0].label
    const again = parseOutfitAsk(label).pieces
    expect(again).toHaveLength(1)
    expect(again[0].either).toBe(true)
    expect(again[0].materials.slice().sort()).toEqual(['satin', 'silk', 'velvet'])
  })
  it('two pieces stay two', () => {
    expect(parseOutfitAsk('something blue and a silk coat').pieces).toHaveLength(2)
    expect(parseOutfitAsk('silk blouse and wool trousers').pieces).toHaveLength(2)
    expect(parseOutfitAsk('something red with black trousers').pieces).toHaveLength(2)
  })
})

describe('a brief of rival pieces is several sorts of outfit', () => {
  it('splits what cannot be worn together and lends the cloth', () => {
    expect(asksOf('faux fur coats and jackets')).toHaveLength(2)
    expect(parseOutfitAsk(asksOf('faux fur coats and jackets')[1]).pieces[0].materials.length).toBeGreaterThan(0)
    expect(asksOf('silk blouse and tailored trousers')).toEqual(['silk blouse and tailored trousers'])
  })
})

describe('occasions', () => {
  it('New Year\u2019s Day is not New Year\u2019s Eve', () => {
    for (const t of ["New Year's Day lunch outfits", 'New Year\u2019s Day walk']) expect(occasionAsks(t)!.asks.join(' ')).not.toMatch(/sequin|heels|slip/)
    expect(occasionAsks("New Year's Eve party outfits")!.occasion).toBe('party')
  })
})

describe('bags', () => {
  const bag = (product_name: string, brand: string) => ({ item_id: product_name, product_name, item_type: 'shoulder_bag', brand: { name: brand }, image_url: 'x', price_gbp: 300, stock_status: 'in_stock', created_at: '2026-12-01' })
  it('leads with character, a label at a time', () => {
    const spec = isBagBrief('festive bags and gift-worthy handbags styled into complete Christmas outfits', [])!
    expect(spec).toBeTruthy()
    const got = pickBagAnchors([bag('Plain leather tote', 'A'), bag('Beaded bag', 'Staud'), bag('Beaded pouch bag two', 'Staud'), bag('Beaded velvet bag', 'Staud'), bag('Floral jacquard bag', 'Dries Van Noten')], spec, 3)
    expect(got.slice(0, 2).map((b) => b.brand.name).sort()).toEqual(['Dries Van Noten', 'Staud'])
  })
  it('an outfit with a bag in it is not a bag brief', () => expect(isBagBrief('black dress and a red bag', [])).toBeNull())
})

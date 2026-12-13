import { describe, it, expect } from 'vitest'
import { rankSimilar, clothsOf, colourOf, hexFamily, styleOf } from '../similar-pieces'

// The pieces from Chloe's screenshots (2026-12-13), as the library holds them.
const furCoat = { item_id: 'fur', item_type: 'coat', product_name: 'Fileas Faux Fur Coat', colour_family: 'camel', material_category: 'synthetic_woven', price_gbp: 385, brand: { name: 'Vanessa Bruno' } }
const housecoat = { item_id: 'jouy', item_type: 'coat', product_name: 'Jouy Housecoat Old Red', colour_family: 'camel', colour_hex: '#D9505F', material_category: 'natural_woven', material_primary: 'Cotton', pattern: 5, fit: 3, length: 5, price_gbp: 252, brand: { name: 'La Veste' } }
const shearling = { item_id: 'betty', item_type: 'coat', product_name: 'Betty Car Coat in Wool Shearling', colour_family: 'camel', material_category: 'leather_suede', price_gbp: 1406, brand: { name: 'Kallmeyer' } }
const furNear = { item_id: 'near', item_type: 'coat', product_name: 'Long-haired faux fur coat', colour_family: 'camel', price_gbp: 430, brand: { name: 'Adolfo Domínguez' } }
const furBlack = { item_id: 'black', item_type: 'coat', product_name: 'Teddy Faux Fur Coat | Black', colour_family: 'camel', price_gbp: 360, brand: { name: 'Jigsaw' } }
const furCollar = { item_id: 'collar', item_type: 'coat', product_name: 'Long wool coat faux fur collar', colour_family: 'camel', price_gbp: 400, brand: { name: 'Claudie Pierlot' } }

const kilt = { item_id: 'kilt', item_type: 'skirt', product_name: 'Chocolate Gingham Kilt', colour_family: 'brown', colour_hex: '#4A3A2A', material_primary: 'Wool blend', pattern: 3, fit: 2, length: 4, structure: 2, waist_definition: 3, price_gbp: 99, brand: { name: 'Albaray' } }
const floralMini = { item_id: 'joji', item_type: 'skirt', product_name: 'Joji Skirt skirt beige women', colour_family: 'camel', material_category: 'natural_woven', price_gbp: 167, brand: { name: 'Zadig Et Voltaire' } }
const checkSkirt = { item_id: 'check', item_type: 'skirt', product_name: 'Chocolate Checked Belted Skirt', colour_family: 'brown', colour_hex: '#4B3B2C', material_primary: 'Wool blend', pattern: 4, fit: 2, length: 4, structure: 2, waist_definition: 3, price_gbp: 99, brand: { name: 'Albaray' } }
const pleated = { item_id: 'pleat', item_type: 'skirt', product_name: 'Pleated Wool Midi Skirt Brown', colour_family: 'brown', price_gbp: 120, brand: { name: 'COS' } }

describe('similar pieces', () => {
  it('reads the colour from the photograph before the tag, and from the name before a tag that disagrees', () => {
    expect(hexFamily('#D9505F')).toBe('red')
    expect(hexFamily('#4A3A2A')).toBe('brown')
    expect(colourOf(housecoat)).toBe('red')
    expect(colourOf(furBlack)).toBe('black')
  })

  it('knows a fur collar is not a fur coat, and that a kilt is pleated', () => {
    expect(clothsOf(furCoat).has('fur')).toBe(true)
    expect(clothsOf(furCollar).has('fur')).toBe(false)
    expect(styleOf(kilt).has('pleated')).toBe(true)
  })

  it('a faux fur coat is followed by fur coats at its price, never the toile housecoat', () => {
    const out = rankSimilar(furCoat, [housecoat, shearling, furNear, furBlack, furCollar]).map((x) => x.it.item_id)
    expect(out[0]).toBe('near')
    expect(out.indexOf('black')).toBeLessThan(out.indexOf('betty'))
    expect(out).not.toContain('jouy')
    // The wool coat with a fur collar only fills a short row, behind every real fur coat.
    expect(out.indexOf('collar')).toBe(3)
  })

  it('the same thing at four times the money waits behind the same thing at hers', () => {
    const out = rankSimilar(furCoat, [shearling, furNear])
    expect(out.map((x) => x.it.item_id)).toEqual(['near', 'betty'])
    expect(out[1].score.inWindow).toBe(false)
  })

  it('a brown gingham kilt is followed by brown checks and pleats before an unread beige skirt', () => {
    const out = rankSimilar(kilt, [floralMini, checkSkirt, pleated]).map((x) => x.it.item_id)
    expect(out.slice(0, 2).sort()).toEqual(['check', 'pleat'])
    expect(out[out.length - 1]).toBe('joji')
  })
})

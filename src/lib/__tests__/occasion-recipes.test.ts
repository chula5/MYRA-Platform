import { describe, it, expect } from 'vitest'
import { readOccasion, fitsSection, neverReason, labelHas } from '../occasion-recipes'
import { readEventBrief } from '../events/brief'
import { parseQuery } from '../search-taxonomy'

const DEC = new Date('2026-12-02T12:00:00Z')
const JUL = new Date('2026-07-02T12:00:00Z')

describe('readOccasion', () => {
  it('reads the office party as a party, not the office', () => {
    const r = readOccasion('Something for the office party', { now: DEC })!
    expect(r.recipe.key).toBe('office-party')
    expect(r.warmth).toBe('cold')
    expect(r.sections[0].types).toContain('skirt')
    expect(r.never.types).toContain('blazer')
    expect(r.never.types).toContain('tote')
  })

  it('takes the longest phrase', () => {
    expect(readOccasion('dinner with the girls')!.recipe.key).toBe('girls')
    expect(readOccasion('christmas dinner')!.recipe.key).toBe('christmas-day')
    expect(readOccasion('christmas party')!.recipe.key).toBe('office-party')
    expect(readOccasion("New Year's Eve")!.recipe.key).toBe('nye')
    expect(readOccasion('registry office wedding')!.recipe.key).toBe('registry')
  })

  it('lets a season she names beat the month', () => {
    expect(readOccasion('summer wedding', { now: DEC })!.warmth).toBe('warm')
    expect(readOccasion('winter wedding', { now: JUL })!.warmth).toBe('cold')
    expect(readOccasion('wedding', { now: JUL })!.warmth).toBe('warm')
  })

  it('never shows cream or white at a wedding, nor black at a summer one', () => {
    const winter = readOccasion('winter wedding')!
    expect(winter.never.colours).toEqual(expect.arrayContaining(['white', 'cream']))
    expect(winter.never.colours).not.toContain('black')
    expect(readOccasion('summer wedding')!.never.colours).toContain('black')
  })

  it('reads smart and in-town', () => {
    const r = readOccasion('smart dinner in London', { now: DEC })!
    expect(r.modifiers.smart).toBe(true)
    expect(r.modifiers.city).toBe(true)
    expect(r.sections[0].key).toBe('hero')
  })

  it('has no recipe for a plain piece', () => {
    expect(readOccasion('silk slip skirt')).toBeNull()
    expect(readOccasion('leather jacket')).toBeNull()
  })
})

describe('holding a piece to a recipe', () => {
  const r = readOccasion('office party', { now: DEC })!
  const hero = r.sections[0]

  it('wants the right cloth in the hero role', () => {
    expect(fitsSection({ item_type: 'skirt', product_name: 'Bias Cut Slip Skirt in Silk' }, hero)).toBe(true)
    expect(fitsSection({ item_type: 'skirt', product_name: 'Denim A-line skirt' }, hero)).toBe(false)
  })

  it('rules out the plainly wrong', () => {
    expect(neverReason({ item_type: 'blazer', product_name: 'Suit Blazer' }, r.never)).toBeTruthy()
    expect(neverReason({ item_type: 'skirt', product_name: 'Linen midi skirt' }, r.never)).toBeTruthy()
    expect(neverReason({ item_type: 'skirt', product_name: 'Velvet midi skirt' }, r.never)).toBeNull()
  })

  it('keeps a jumpsuit out of a top role', () => {
    const top = r.sections.find((s) => s.key === 'top')!
    expect(fitsSection({ item_type: 'bodysuit', colour_family: 'black', product_name: 'Gigi Wide Leg Jumpsuit' }, top)).toBe(false)
  })

  it('reads label words whole', () => {
    expect(labelHas({ product_name: 'Sequinned mini' }, 'sequin')).toBe(true)
    expect(labelHas({ product_name: 'Sweater' }, 'sweat')).toBe(false)
    expect(labelHas({ product_name: 'Mini Belt  Bag' }, 'belt bag')).toBe(true)
  })
})

describe('events and the search parser share the reading', () => {
  it('an office party event leads with its own pieces', () => {
    const b = readEventBrief('Office Christmas party', null, '2026-12-18')
    expect(b.occasion?.recipe.key).toBe('office-party')
    expect(b.itemTypes[0]).toBe('skirt')
    expect(b.itemTypes).not.toContain('heel')
  })

  it('a named dress keeps the dress', () => {
    const b = readEventBrief('Winter wedding', 'a long dress', '2026-12-18')
    expect(b.itemTypes[0]).toBe('maxi_dress')
    expect(b.occasion?.recipe.key).toBe('wedding')
  })

  it('the parser no longer reads the office party as work', () => {
    const p = parseQuery('something for the office party')
    expect(p.occasionTypes).toEqual([])
  })
})

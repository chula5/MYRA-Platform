import { describe, it, expect } from 'vitest'
import { readBrandBrief, planBrandBrief, type BrandBriefItem } from '@/lib/review-brand-brief'
import { worldOfBrief, worldBrief, projectWorld, PROJECT_WORLDS } from '@/lib/review-worlds'

let n = 0
const piece = (brand: string, aliases: string[], item_type: string, stock_status = 'in_stock'): BrandBriefItem => ({
  item_id: `i${++n}`, product_name: `${brand} ${item_type} ${n}`, item_type, image_url: 'x.jpg', stock_status, brand: { name: brand, aliases },
})
const many = (brand: string, aliases: string[], types: string[], each: number) =>
  types.flatMap((t) => Array.from({ length: each }, () => piece(brand, aliases, t)))

const library: BrandBriefItem[] = [
  ...many('Kallmeyer', ['KALLMEYER'], ['knitwear', 'trousers', 'coat', 'skirt'], 10),
  ...many('TOVE Studio', ['TOVE'], ['coat', 'trousers', 'blouse'], 5),
  ...many('TOTEME', ['Toteme'], ['midi_dress'], 5),
  ...many('TOTEME', ['Toteme'], ['clutch'], 6),
  ...many('KHAITE', ['Khaite'], ['knitwear'], 4),
  ...many('The Row', [], ['coat', 'trousers'], 3),
  ...many('Lemaire', [], ['shirt'], 3),
  ...many('St. Agni', [], ['skirt'], 3), // contemporary: below her labels' price level
  ...many('Rixo', [], ['midi_dress'], 3), // another world
  piece('Phoebe Philo', [], 'coat', 'out_of_stock'),
]
const BRIEF = 'Do some outfits for minilalists like Tove, Kallmeyer, Toteme, Khaite etc'
const brandOf = (id: string) => library.find((i) => i.item_id === id)!.brand!.name!

describe('a brief that names a world of brands', () => {
  it('reads the labels as a set to draw from, typos and all', () => {
    const bb = readBrandBrief(BRIEF, library)!
    expect(bb).not.toBeNull()
    expect(bb.named.map((x) => x.key).sort()).toEqual(['kallmeyer', 'khaite', 'toteme', 'tove'])
    expect(bb.worlds.map((w) => w.key)).toEqual(['quiet_luxury'])
    expect(bb.facet).toBeNull()
  })

  it('shares the anchors between her labels and brings in labels like them', () => {
    const plan = planBrandBrief(readBrandBrief(BRIEF, library)!, library, 20)
    expect(plan.error).toBeUndefined()
    expect(plan.anchorIds).toHaveLength(20)
    const by = new Map<string, number>()
    for (const id of plan.anchorIds) by.set(brandOf(id), (by.get(brandOf(id)) ?? 0) + 1)
    for (const b of ['Kallmeyer', 'TOVE Studio', 'TOTEME', 'KHAITE']) expect(by.get(b) ?? 0).toBeGreaterThanOrEqual(3)
    expect((by.get('The Row') ?? 0) + (by.get('Lemaire') ?? 0)).toBeGreaterThan(0)
    expect(by.has('St. Agni')).toBe(false)
    expect(by.has('Rixo')).toBe(false)
    // Only pieces that can lead a look: never the Toteme clutches.
    expect(plan.anchorIds.every((id) => library.find((i) => i.item_id === id)!.item_type !== 'clutch')).toBe(true)
    expect(plan.notes.join(' ')).not.toMatch(/worn together/)
  })

  it('says which labels have nothing in stock and composes from the rest', () => {
    const plan = planBrandBrief(readBrandBrief('Phoebe Philo, Khaite and Aflalo', library)!, library, 10)
    expect(plan.error).toBeUndefined()
    expect(plan.anchorIds.every((id) => brandOf(id) === 'KHAITE')).toBe(true)
    expect(plan.notes.join(' | ')).toMatch(/Phoebe Philo: no pieces in stock/)
    expect(plan.notes.join(' | ')).toMatch(/Aflalo: not in the library yet/)
  })

  it('keeps strictly to the labels when she does not say "like" or "etc"', () => {
    const bb = readBrandBrief('Kallmeyer and Khaite', library)!
    expect(bb.worlds).toHaveLength(0)
    const plan = planBrandBrief(bb, library, 12)
    expect(new Set(plan.anchorIds.map(brandOf))).toEqual(new Set(['Kallmeyer', 'KHAITE']))
  })

  it('leaves outfit asks and occasions to the usual readers', () => {
    expect(readBrandBrief('Khaite jeans and a silk shirt', library)).toBeNull()
    expect(readBrandBrief('fur coats', library)).toBeNull()
    expect(readBrandBrief('New Year’s Eve party outfits', library)).toBeNull()
  })

  it('holds several labels to one garment said beside them', () => {
    const bb = readBrandBrief('Kallmeyer and Tove coats', library)!
    expect(bb.facet?.itemTypes).toContain('coat')
    const plan = planBrandBrief(bb, library, 8)
    expect(plan.anchorIds.every((id) => library.find((i) => i.item_id === id)!.item_type === 'coat')).toBe(true)
  })
})

describe('a world tapped in the strip', () => {
  it('round-trips through the brief', () => {
    for (const w of PROJECT_WORLDS) expect(worldOfBrief(worldBrief(w))?.key).toBe(w.key)
    expect(projectWorld('shoes')).toBeNull()
  })

  it('composes from every label in the world', () => {
    const bb = readBrandBrief(worldBrief(projectWorld('quiet_luxury')!), library)!
    const plan = planBrandBrief(bb, library, 14)
    expect(plan.anchorIds).toHaveLength(14)
    const brands = new Set(plan.anchorIds.map(brandOf))
    for (const b of ['Kallmeyer', 'TOTEME', 'KHAITE', 'The Row', 'Lemaire', 'St. Agni']) expect(brands.has(b)).toBe(true)
    expect(brands.has('Rixo')).toBe(false)
  })

  it('reads a world said in words', () => {
    expect(readBrandBrief('something for the minimalists', library)?.worlds.map((w) => w.key)).toEqual(['quiet_luxury'])
  })
})

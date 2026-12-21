import { describe, it, expect } from 'vitest'
import {
  stylingChecks, tasteChecks, projectChecks, checksPass, blamedPieces, bootHeight, passesStylingGate, pickScore, TASTE_FLOOR,
  type LookPiece,
} from '@/lib/review-checks'
import { newestFirst, weeksOld } from '@/lib/review-brand-brief'

let n = 0
const piece = (slot: string, item_type: string, over: Record<string, unknown> = {}): LookPiece => ({
  slot,
  item: {
    item_id: `i${++n}`, item_type, product_name: `${item_type} ${n}`, colour_family: 'black', stock_status: 'in_stock',
    price_gbp: 500, material_formality: 3, material_weight: 3, pattern: 1, sheen: 1, brand: { name: 'TOVE Studio', price_tier: 3 },
    ...over,
  },
})
const statusOf = (pieces: LookPiece[], key: string) => stylingChecks(pieces).find((c) => c.key === key)?.status
const trousers = () => piece('bottom', 'trousers', { product_name: 'Yeal Leather Trouser Dark Brown', colour_family: 'brown' })
const knit = () => piece('top', 'knitwear', { product_name: 'Layered wool sweater', colour_family: 'brown' })
const bag = (over = {}) => piece('bag', 'shoulder_bag', { product_name: 'Shoulder bag', colour_family: 'brown', price_gbp: 800, ...over })

describe('boot height', () => {
  it('reads tall and ankle boots from the name, then from the length score', () => {
    expect(bootHeight({ item_type: 'boot', product_name: 'Carlyle Knee High Boot' })).toBe('tall')
    expect(bootHeight({ item_type: 'boot', product_name: 'Nomad OTK Boot 50' })).toBe('tall')
    expect(bootHeight({ item_type: 'boot', product_name: 'Riley Leather Ankle Boot' })).toBe('ankle')
    expect(bootHeight({ item_type: 'boot', product_name: 'Evelyn leather boots', length: 2 })).toBe('ankle')
    expect(bootHeight({ item_type: 'boot', product_name: 'Sasha boot', length: 5 })).toBe('tall')
    expect(bootHeight({ item_type: 'boot', product_name: 'Sellier Boot 105' })).toBeNull()
    expect(bootHeight({ item_type: 'heel', product_name: 'Knee high pump' })).toBeNull()
  })
})

describe('shoes against the hem', () => {
  it('fails a tall boot under trousers and names the boot', () => {
    const boot = piece('shoe', 'boot', { product_name: 'Sellier Knee High Boot 105', colour_family: 'brown' })
    const look = [trousers(), knit(), boot, bag()]
    const hem = stylingChecks(look).find((c) => c.key === 'shoes.hem')!
    expect(hem.status).toBe('fail')
    expect(hem.pieces).toEqual([boot.item.item_id])
    expect(passesStylingGate(look)).toBe(false)
  })
  it('leaves an unnamed boot under trousers to the eye, and passes an ankle boot', () => {
    expect(statusOf([trousers(), knit(), piece('shoe', 'boot', { product_name: 'Sellier Boot 105' }), bag()], 'shoes.hem')).toBe('unknown')
    expect(statusOf([trousers(), knit(), piece('shoe', 'boot', { product_name: 'Mona Ankle Boot' }), bag()], 'shoes.hem')).toBe('pass')
  })
  it('lets a tall boot go under a skirt or a dress', () => {
    const boot = piece('shoe', 'boot', { product_name: 'Carlyle Knee High Boot' })
    expect(statusOf([piece('bottom', 'skirt'), knit(), boot, bag()], 'shoes.hem')).toBe('pass')
    expect(statusOf([piece('dress', 'midi_dress'), boot, bag()], 'shoes.hem')).toBe('pass')
  })
})

describe('shoes: season and dressiness', () => {
  it('fails sandals with winter-weight clothes', () => {
    const look = [piece('top', 'knitwear', { product_name: 'Cashmere sweater', material_weight: 5 }), piece('bottom', 'trousers', { material_weight: 4 }), piece('shoe', 'sandal'), bag()]
    expect(statusOf(look, 'shoes.season')).toBe('fail')
  })
  it('fails an evening shoe with jeans, and a shoe two steps dressier than the clothes', () => {
    expect(statusOf([piece('bottom', 'jeans'), knit(), piece('shoe', 'heel', { product_name: 'Love Affair Crystal Mesh Pump 105' }), bag()], 'shoes.dressiness')).toBe('fail')
    expect(statusOf([piece('bottom', 'trousers', { material_formality: 2 }), piece('top', 'shirt', { material_formality: 2 }), piece('shoe', 'heel', { material_formality: 5 }), bag()], 'shoes.dressiness')).toBe('fail')
  })
  it('says unknown, not pass, when nothing has been scored', () => {
    expect(statusOf([trousers(), knit(), piece('shoe', 'heel', { material_formality: null }), bag()], 'shoes.dressiness')).toBe('unknown')
  })
})

describe('colour', () => {
  it('fails shoes and bag that are two different pops', () => {
    const look = [trousers(), knit(), piece('shoe', 'heel', { colour_family: 'blue' }), bag({ colour_family: 'red' })]
    expect(statusOf(look, 'colour.accessories')).toBe('fail')
  })
  it('passes one pop, an echo of the clothes, and neutrals', () => {
    expect(statusOf([trousers(), knit(), piece('shoe', 'heel', { colour_family: 'blue' }), bag()], 'colour.accessories')).toBe('pass')
    const green = piece('dress', 'maxi_dress', { colour_family: 'green' })
    expect(statusOf([green, piece('shoe', 'heel', { colour_family: 'green' }), bag({ colour_family: 'green' })], 'colour.accessories')).toBe('pass')
  })
  it('fails three colours beside the neutrals', () => {
    const look = [piece('dress', 'midi_dress', { colour_family: 'green' }), piece('shoe', 'heel', { colour_family: 'pink' }), bag({ colour_family: 'orange' })]
    expect(statusOf(look, 'colour.count')).toBe('fail')
  })
})

describe('ready to shoot', () => {
  it('fails a look with no bag, an unpriced piece, or a sold-out piece', () => {
    expect(statusOf([trousers(), knit(), piece('shoe', 'flat')], 'ready.complete')).toBe('fail')
    expect(statusOf([trousers(), knit(), piece('shoe', 'flat', { price_gbp: null, price: null }), bag()], 'ready.priced')).toBe('fail')
    expect(statusOf([trousers(), knit(), piece('shoe', 'flat', { stock_status: 'out_of_stock' }), bag()], 'ready.stock')).toBe('fail')
  })
  it('fails a wallet, a passport cover or a journal cover carried as the bag', () => {
    for (const name of ['CARD WALLET', 'PASSPORT COVER', 'Mini Journal Cover']) {
      expect(statusOf([trousers(), knit(), piece('shoe', 'flat'), bag({ product_name: name })], 'bag.real')).toBe('fail')
    }
    expect(statusOf([trousers(), knit(), piece('shoe', 'flat'), bag()], 'bag.real')).toBe('pass')
  })
  it('passes a plain complete look and blames nothing', () => {
    const look = [trousers(), knit(), piece('shoe', 'flat', { product_name: 'Leather loafer', colour_family: 'brown' }), bag()]
    const checks = stylingChecks(look)
    expect(checks.filter((c) => c.status === 'fail')).toEqual([])
    expect(checksPass(checks)).toBe(true)
    expect(blamedPieces(checks)).toEqual([])
  })
})

describe('bag', () => {
  it('fails a clutch with casual clothes and a tote with an evening dress', () => {
    expect(statusOf([piece('bottom', 'jeans'), knit(), piece('shoe', 'flat'), piece('bag', 'clutch', { product_name: 'Ce Soir Clutch' })], 'bag.occasion')).toBe('fail')
    expect(statusOf([piece('dress', 'maxi_dress', { product_name: 'Sequin gown', material_formality: 5 }), piece('shoe', 'heel', { material_formality: 5 }), piece('bag', 'tote', { product_name: 'Canvas tote' })], 'bag.occasion')).toBe('fail')
  })
})

describe('taste and project', () => {
  it('holds a look to the floor on closeness to her yeses', () => {
    const base = { skippedPairs: [], ejected: [], houseNotes: [] }
    expect(tasteChecks({ ...base, similarity: TASTE_FLOOR - 0.05 }).find((c) => c.key === 'taste.near')!.status).toBe('fail')
    expect(tasteChecks({ ...base, similarity: TASTE_FLOOR + 0.05 }).find((c) => c.key === 'taste.near')!.status).toBe('pass')
    expect(tasteChecks({ ...base, similarity: null }).find((c) => c.key === 'taste.near')!.status).toBe('unknown')
  })
  it('fails on a pairing she skips, a piece she swapped out, a house note', () => {
    const t = tasteChecks({ similarity: 0.9, skippedPairs: ['boot + trousers'], ejected: [{ item_id: 'x', label: 'A pump' }], houseNotes: ['white with cream'] })
    expect(t.filter((c) => c.status === 'fail').map((c) => c.key).sort()).toEqual(['clothes.house', 'taste.ejected', 'taste.skips'])
    expect(blamedPieces(t)).toEqual(['x'])
  })
  it('keeps one piece out of a third pick, and never picks the same look twice', () => {
    const shoe = piece('shoe', 'heel')
    const look = [trousers(), knit(), shoe, bag()]
    const id = shoe.item.item_id
    expect(projectChecks(look, [{ itemIds: ['a', id] }])[0].status).toBe('pass')
    expect(projectChecks(look, [{ itemIds: ['a', id] }, { itemIds: ['b', id] }])[0].status).toBe('fail')
    expect(projectChecks(look, [{ itemIds: look.map((p) => p.item.item_id) }])[0].status).toBe('fail')
  })
  it('ranks the look closer to her yeses first, and marks down unanswered questions', () => {
    const none: any[] = []
    expect(pickScore({ similarity: 0.9, coherence: 0.8, checks: none })).toBeGreaterThan(pickScore({ similarity: 0.8, coherence: 0.9, checks: none }))
    expect(pickScore({ similarity: 0.9, coherence: 0.8, checks: none })).toBeGreaterThan(pickScore({ similarity: 0.9, coherence: 0.8, checks: [{ key: 'k', group: 'shoes', label: 'l', status: 'unknown' }] }))
  })
})

describe('newest first', () => {
  const now = Date.parse('2026-12-20T00:00:00Z')
  const it_ = (id: string, created_at: string, over = {}) => ({ item_id: id, product_name: id, created_at, price_gbp: 500, ...over })
  it('leads with the newest arrival and puts marked-down and archive pieces last', () => {
    const items = [
      it_('june-gown', '2026-06-18T00:00:00Z', { was_price_gbp: 712, price_gbp: 499 }),
      it_('october', '2026-10-12T00:00:00Z'),
      it_('december', '2026-12-09T00:00:00Z'),
      it_('december-sale', '2026-12-09T00:00:00Z', { was_price_gbp: 600, price_gbp: 400 }),
      it_('archive', '2026-12-09T00:00:00Z', { product_name: 'Astrid Skirt - Anthracite (Archives)' }),
    ]
    const order = newestFirst(items, () => 0.5, now).map((i) => i.item_id)
    expect(order[0]).toBe('december')
    expect(order[1]).toBe('october')
    expect(order[order.length - 1]).toBe('june-gown')
    expect(weeksOld(items[2], now)).toBeLessThan(weeksOld(items[3], now))
  })
})

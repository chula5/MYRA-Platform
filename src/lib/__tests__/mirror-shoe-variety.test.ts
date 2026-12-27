import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/app/admin/private-stylist/actions', () => ({}))
vi.mock('@/app/admin/items/analyse-image', () => ({}))

import { composeMemberVariants, type MemberTaste } from '@/lib/pilot-composer'
import { isNotAShoe, shoeKind } from '@/lib/review-checks'
import { keptWithVariety } from '@/lib/mirror/style'

const item = (item_type: string, item_id: string, extra: Record<string, unknown> = {}): any => ({
  item_id, item_type, product_name: `${item_type} ${item_id}`, brand_id: `b-${item_id}`,
  brand: { name: `Brand ${item_id}`, price_tier: 3 }, image_url: `https://x/${item_id}.jpg`,
  status: 'ready', stock_status: 'in_stock', available: true, price_gbp: 200, colour_family: 'black', ...extra,
})
const taste = (types_loved: string[], types_avoided: string[] = []): MemberTaste => ({
  affinity: new Map(), families: new Map(), excludedPairs: new Set(), inputOnlyBrands: new Set(), hiddenBrandIds: new Set(),
  itemSwapOut: new Map(), brandSwapOut: new Map(), pairNet: new Map(),
  prefs: { colours_loved: [], colours_avoided: [], shapes_loved: [], shapes_avoided: [], types_loved, types_avoided },
} as any)
const many = (type: string, n: number, extra = {}) => Array.from({ length: n }, (_, i) => item(type, `${type}${i}`, extra))
const lib = () => [
  item('midi_dress', 'dress'), ...many('shoulder_bag', 6),
  ...many('flat', 12), ...many('heel', 4), ...many('boot', 4, { product_name: 'Knee High Boot' }),
]
const shoes = (looks: any[]) => looks.map((l) => l.items.map((i: any) => shoeKind(i)).find(Boolean))
const style = (t: MemberTaste, l: any[], hero = 'dress') =>
  composeMemberVariants(t, l, hero, 3, undefined, undefined, undefined, { shoeVariety: true })

describe('the Mirror varies the shoes the way Outfit Review does', () => {
  it('finishes three looks with three kinds of shoe, boots she never ticked included', () => {
    expect(new Set(shoes(style(taste(['heel', 'flat']), lib())))).toEqual(new Set(['heel', 'flat', 'tall_boot']))
  })
  it('never shows a type she avoids', () => {
    expect(shoes(style(taste(['flat'], ['heel']), lib()))).not.toContain('heel')
  })
  it('is still led by trainers for a member who loves them', () => {
    expect(new Set(shoes(style(taste(['sneaker']), [...lib(), ...many('sneaker', 5)])))).toEqual(new Set(['sneaker']))
  })
  it('never puts a tall boot under trousers', () => {
    const l = [item('shirt', 'top'), ...many('trousers', 5), ...lib()]
    const got = shoes(style(taste([]), l, 'top'))
    expect(got.length).toBeGreaterThan(0)
    expect(got).not.toContain('tall_boot')
  })
  it('knows bootcut trousers and tights are not boots', () => {
    expect(isNotAShoe({ product_name: 'Low Rise Daddy Bootcut Pants' })).toBe(true)
    expect(isNotAShoe({ product_name: 'Merino Wool Lace Tights' })).toBe(true)
    expect(isNotAShoe({ product_name: 'Knee High Sock Boot' })).toBe(false)
  })
})

describe('looks kept from before', () => {
  const look = (type: string) => ({ items: [{ item_type: 'midi_dress' }, { item_type: type, product_name: type }] })
  it('are built afresh when every one wears the same kind of shoe', () => {
    expect(keptWithVariety([look('flat'), look('flat'), look('flat')], 3)).toBeNull()
  })
  it('are shown with a mix of shoes first', () => {
    const got = keptWithVariety([look('flat'), look('flat'), look('flat'), look('heel'), look('boot')], 3)!
    expect(got.map((l) => l.items[1].item_type)).toEqual(['flat', 'heel', 'boot'])
  })
  it('stand when there is plainly only one kind to choose from', () => {
    expect(keptWithVariety(Array.from({ length: 6 }, () => look('flat')), 3)).toHaveLength(3)
  })
})

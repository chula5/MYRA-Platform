// INSTAGRAM STUDIO — the idea reader (lib/instagram-studio/theme-read): what the library
// offers it, and how its reply is checked before anything is kept.

import { describe, expect, it } from 'vitest'
import { KICKERS, READER, THEMES_PER_PULL, keyOf, libraryContext, namedIn, readerMessage, rowsFromReply, type Headline, type LibraryItem } from '@/lib/instagram-studio/theme-read'

const NOW = new Date('2026-12-22T09:00:00Z').getTime()
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString()
const piece = (over: Partial<LibraryItem> & { brandName?: string }): LibraryItem => ({
  item_id: over.item_id ?? Math.random().toString(36).slice(2), product_name: 'Leopard Jacquard Coat', item_type: 'coat', image_url: 'https://x/y.jpg',
  created_at: daysAgo(2), stock_status: 'in_stock', price_gbp: 420, brand: { name: over.brandName ?? 'Paloma Wool' }, ...over,
})
const stock = (brand: string, n: number): LibraryItem[] => Array.from({ length: n }, (_, i) => piece({ item_id: `${brand}-${i}`, brandName: brand, product_name: `Plain Knit ${i}`, item_type: 'knitwear', created_at: daysAgo(200) }))
const HEADLINES: Headline[] = [
  { source: 'Vogue', title: 'Why Paloma Wool is the label everyone is wearing', link: 'https://vogue/1' },
  { source: 'Elle', title: 'Leopard is everywhere, again', link: 'https://elle/2' },
]

describe('what the reader is asked for', () => {
  it('asks for a full list across every kind of post', () => {
    expect(THEMES_PER_PULL).toBeGreaterThanOrEqual(40)
    for (const k of ['YOU NEED TO KNOW', 'GET THE LOOK', '3 WAYS TO STYLE', 'HOW TO WEAR']) expect(KICKERS).toContain(k)
    expect(READER).toContain(`Write ${THEMES_PER_PULL} themes`)
    expect(READER).toMatch(/Never the name of the garment/)
  })
  it('shows it the headlines, the labels and the new pieces by number', () => {
    const library = libraryContext([...stock('Paloma Wool', 30), piece({ item_id: 'new-1' })], HEADLINES, NOW)
    const msg = readerMessage({ today: 'Tuesday 22 December 2026', known: [{ title: 'FUR SEASON', brief: 'faux fur coats' }], headlines: HEADLINES, library })
    expect(msg).toContain('1. [Vogue] Why Paloma Wool')
    expect(msg).toContain('*Paloma Wool')
    expect(msg).toContain('P1. Paloma Wool: Leopard Jacquard Coat (coat, £420)')
    expect(msg).toContain('FUR SEASON (faux fur coats)')
  })
})

describe('labels named in the headlines', () => {
  it('matches whole names, whatever the accents and case', () => {
    expect(namedIn('Róhe', 'what rohe did next')).toBe(true)
    expect(namedIn('Staud', 'the staudinger sisters')).toBe(false)
    expect(namedIn('Joseph', 'joseph altuzarra on tailoring')).toBe(false)
    expect(namedIn('COS', 'cos you asked')).toBe(false)
  })
})

describe('the new pieces on offer', () => {
  it('keeps new, in-stock garments and leaves out the rest', () => {
    const items = [
      piece({ item_id: 'keep' }),
      piece({ item_id: 'old', created_at: daysAgo(60) }),
      piece({ item_id: 'gone', stock_status: 'out_of_stock' }),
      piece({ item_id: 'cheap', price_gbp: 28 }),
      piece({ item_id: 'bag', item_type: 'tote' }),
      piece({ item_id: 'vintage', product_name: 'Magnin 1960s Leopard Coat' }),
      piece({ item_id: 'preloved', brand: { name: 'Second Shop', source_type: 'second_hand' } as any }),
      piece({ item_id: 'nobrand', brand: null }),
    ]
    expect(libraryContext(items, HEADLINES, NOW).newPieces.map((p) => p.item_id)).toEqual(['keep'])
  })
  it('gives no label more than two, and puts a label in the news first', () => {
    const items = [
      ...['a', 'b', 'c'].map((id) => piece({ item_id: id, brandName: 'Gimaguas', product_name: `Plain Dress ${id}`, item_type: 'midi_dress' })),
      piece({ item_id: 'news', brandName: 'Paloma Wool', product_name: 'Plain Shirt', item_type: 'shirt', created_at: daysAgo(15) }),
    ]
    const got = libraryContext(items, HEADLINES, NOW).newPieces
    expect(got[0].item_id).toBe('news')
    expect(got.filter((p) => p.brand === 'Gimaguas')).toHaveLength(2)
  })
  it('lists only labels with enough pieces to dress a post', () => {
    const { brands } = libraryContext([...stock('Paloma Wool', 30), ...stock('Tiny Label', 3)], HEADLINES, NOW)
    expect(brands).toEqual([{ name: 'Paloma Wool', pieces: 30, inNews: true }])
  })
})

describe('the reply, checked', () => {
  const library = libraryContext([...stock('Paloma Wool', 30), ...stock('Gimaguas', 30), piece({ item_id: 'new-1' })], HEADLINES, NOW)
  const read = (themes: any[], known: string[] = []) => rowsFromReply(themes, { headlines: HEADLINES, library, knownKeys: new Set(known.map(keyOf)) })

  it('keeps a plain theme with its headline', () => {
    const [row] = read([{ title: 'spots before lunch', kicker: 'how to wear', brief: 'leopard coat', kind: 'looks', angle: 'Why now.', headline: 2 }])
    expect(row).toMatchObject({ title: 'SPOTS BEFORE LUNCH', kicker: 'HOW TO WEAR', brief: 'leopard coat', kind: 'looks', source: 'feed', source_name: 'Elle', link: 'https://elle/2', meta: null })
  })
  it('builds a new-piece theme around the piece it was shown', () => {
    const [row] = read([{ title: 'SEEN ACROSS THE SQUARE', kicker: 'THE EDIT', brief: '', kind: 'looks', piece: 'P1', headline: 0 }])
    expect(row.kind).toBe('three_ways')
    expect(row.kicker).toBe('3 WAYS TO STYLE')
    expect(row.meta).toEqual({ format: 'piece', item: expect.objectContaining({ item_id: 'new-1', brand: 'Paloma Wool', price: '£420' }) })
    expect(row.brief).toBe('Paloma Wool Leopard Jacquard Coat')
    expect(row.source).toBe('calendar')
  })
  it('drops a piece it was never shown, and a piece used twice', () => {
    expect(read([{ title: 'A', piece: 9 }, { title: 'B', piece: 1 }, { title: 'C', piece: 1 }]).map((r) => r.title)).toEqual(['B'])
  })
  it('spells labels as the library does and drops ones it does not hold', () => {
    const rows = read([
      { title: 'BARCELONA KEPT THESE', kicker: 'THE EDIT', brands: ['paloma wool', 'GIMAGUAS', 'Not In Library'], headline: 1 },
      { title: 'NOBODY HERE', brands: ['Not In Library'] },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kicker: 'YOU NEED TO KNOW', brief: 'Paloma Wool; Gimaguas', meta: { format: 'brand', brands: ['Paloma Wool', 'Gimaguas'] } })
  })
  it('keeps an icon with her outfit in garment words', () => {
    const rows = read([
      { title: 'KATE, GLASTONBURY 2005', kicker: 'TREND REPORT', icon: 'Kate Moss', look: 'waistcoat, micro shorts and wellies, Glastonbury 2005', brief: 'waistcoat and shorts with boots' },
      { title: 'NO OUTFIT GIVEN', icon: 'Someone' },
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kicker: 'GET THE LOOK', kind: 'looks', meta: { format: 'icon', icon: 'Kate Moss', look: 'waistcoat, micro shorts and wellies, Glastonbury 2005' } })
  })
  it('never repeats what was suggested before, or itself', () => {
    const rows = read([{ title: 'Fur Season!', brief: 'faux fur coats' }, { title: 'TABLE BY ONE', brief: 'lunch outfits' }, { title: 'table by one', brief: 'lunch outfits' }], ['FUR SEASON'])
    expect(rows.map((r) => r.title)).toEqual(['TABLE BY ONE'])
  })
})

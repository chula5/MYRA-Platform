import { describe, expect, it } from 'vitest'
import { LIVE_LAYOUTS, cleanLayout, layoutFewest, layoutTakes, layoutWants, layoutsFor, piecesInWays, sharedPiece, waysTitle, wornWith } from '../instagram-studio/layouts'
import { byLabel } from '@/lib/instagram-studio/ways-themes'

const p = (item_id: string, slot: string, name: string, brand: string | null = null) => ({ item_id, slot, name, brand, price: '£10', image_url: `https://res.cloudinary.com/x/${item_id}.jpg` })
const skirt = p('s', 'bottom', 'Braylin - Camel', 'Munthe'), belt = p('b', 'accessory', 'Leather Belt')
const look = (id: string, pieces: ReturnType<typeof p>[], refused = false) => ({ title: 'fuzzy jumper and leather midi skirt', photo: { lookId: id, refused, pieces } })

describe('3 ways', () => {
  it('finds the piece the outfits share, the skirt before its belt', () => {
    expect(sharedPiece([[belt, skirt, p('1', 'top', 'Vest')], [skirt, belt], [p('2', 'top', 'Shirt'), belt, skirt]])?.item_id).toBe('s')
    expect(sharedPiece([[skirt], [belt]])).toBeNull()
    expect(sharedPiece([])).toBeNull()
  })
  it('knows one piece held twice in the library, and never counts one look twice', () => {
    const again = p('s2', 'bottom', 'BRAYLIN  Camel')
    const ways = piecesInWays([look('1', [skirt, belt]), look('1', [skirt, belt]), look('2', [again, belt]), look('3', [skirt, belt]), look('4', [skirt], true)])
    expect(ways.map((w) => [w.piece.item_id, w.outfits.length, w.title])).toEqual([['s', 3, 'THE LEATHER MIDI SKIRT']])
    expect(piecesInWays([look('1', [skirt]), look('2', [skirt])])).toHaveLength(0)
  })
  it('names the piece plainly', () => {
    expect(waysTitle(p('x', 'anchor', 'Bindy sequin-embellished fringed midi skirt'))).toBe('THE SEQUIN MIDI SKIRT')
    expect(waysTitle(p('x', 'anchor', 'Sequined silk midi skirt'))).toBe('THE SEQUIN MIDI SKIRT')
    expect(waysTitle(p('x', 'bottom', 'Maris'), 'silk shirt looks')).toBe('ONE PIECE')
  })
  it('lists what it is worn with, without the piece', () => {
    expect(wornWith([skirt, belt], skirt).map((x) => x.name)).toEqual(['Leather Belt'])
  })
  it('every 3 ways template takes exactly three, and is not offered for any three photographs', () => {
    const ways = LIVE_LAYOUTS.filter((l) => l.ways)
    expect(ways.map((l) => l.id).sort()).toEqual(['ways-row', 'ways-sheet'])
    for (const d of ways) {
      expect([layoutFewest(d, 'logo'), layoutTakes(d, 10)]).toEqual([3, 3])
      expect(layoutWants(cleanLayout({ layout: d.id, photos: ['https://res.cloudinary.com/x/a.jpg'] }))).toBeNull()
    }
    expect(layoutsFor(3).some((l) => l.ways)).toBe(false)
  })
})

describe('whose pieces lead the 3 WAYS posts', () => {
  const by = (...names: string[]) => names.map((name) => ({ brand: { name } }))
  it('her labels in her order, then labels with no post yet, then the rest', () => {
    const order = byLabel(by('Cinq à Sept', 'ME+EM', 'Tibi', 'JACQUES WEI', 'Liberowe', 'Marni'), new Set(['cinq à sept'])).map((i) => i.brand.name)
    expect(order).toEqual(['Liberowe', 'JACQUES WEI', 'Marni', 'ME+EM', 'Tibi', 'Cinq à Sept'])
  })
})

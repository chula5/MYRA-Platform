import { markedCaption } from '../instagram-studio/caption'
import { describe, expect, it } from 'vitest'
import { LIVE_LAYOUTS, cleanLayout, layoutFewest, layoutTakes, layoutWants, layoutsFor, piecesInWays, sharedPiece, waysTitle, wornWith } from '../instagram-studio/layouts'
import { byLabel, flick, madeInstead } from '@/lib/instagram-studio/ways-themes'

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

describe('flicking between the six outfits', () => {
  const look = (lookId: string) => ({ lookId, chosen: false, photo: `${lookId}.jpg`, shooting: false, shootError: null, pieces: [] })
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map(look)
  it('goes round, and never to one another way is showing', () => {
    expect(flick(six, 'a', 1)).toBe('b')
    expect(flick(six, 'a', -1)).toBe('f')
    expect(flick(six, 'a', 1, ['b', 'c'])).toBe('d')
    expect(flick([look('a')], 'a', 1)).toBe('a')
    expect(flick([], undefined, 1)).toBe(null)
  })
  it('changes the post the piece has, unless it is on Instagram or already shows these', () => {
    const made = [{ postId: 'p', layout: 'ways-sheet', photos: ['a', 'b', 'c'] }]
    expect(madeInstead({ made }, ['a', 'b', 'd'], 'ways-sheet')).toBe('p')
    expect(madeInstead({ made }, ['a', 'b', 'c'], 'ways-sheet')).toBe(null)
    expect(madeInstead({ made }, ['a', 'b', 'd'], 'ways-row')).toBe(null)
    expect(madeInstead({ made: [{ ...made[0], posted: true }] }, ['a', 'b', 'd'], 'ways-sheet')).toBe(null)
  })
})

describe('the caption handed over', () => {
  it('keeps only what is between the marks, never the notes round it', () => {
    expect(markedCaption('Examples are mixed, so I went with the second.\n<caption>\nOne skirt.\n\n1. THE OFFICE: a shirt\n</caption>')).toBe('One skirt.\n\n1. THE OFFICE: a shirt')
    expect(markedCaption('<caption>\u201cOne skirt.\u201d</caption> I left out hashtags.')).toBe('One skirt.')
  })
  it('has no caption when there are no marks', () => {
    expect(markedCaption('Examples are mixed, so I went with the second. One skirt.')).toBeNull()
    expect(markedCaption('<caption> </caption>')).toBeNull()
  })
})

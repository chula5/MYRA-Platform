import { describe, expect, it } from 'vitest'
import { brandsOf, creditsOf, findCard, lookHeading, pieceKind, readLookNumber, type Raster } from '../look-card-layout'

/** A card as the template has it: paper on a grey room, a hanger bar across its top, four photographs. */
function card(opts: { words?: boolean; room?: [number, number, number] } = {}): Raster {
  const width = 270, height = 338, channels = 3
  const data = new Uint8Array(width * height * channels)
  const fill = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set(rgb, (y * width + x) * channels)
  }
  fill(0, 0, width, height, [142, 134, 128])
  fill(20, 30, 242, 320, [243, 238, 230])
  fill(44, 12, 218, 36, [20, 20, 22])
  const room = opts.room ?? [160, 152, 148]
  fill(30, 63, 129, 197, room); fill(132, 63, 232, 197, room)
  fill(60, 200, 129, 289, room); fill(132, 200, 200, 289, room)
  if (opts.words) { fill(30, 44, 90, 54, [20, 20, 20]); fill(108, 298, 156, 310, [20, 20, 20]) }
  return { data, width, height, channels }
}

describe('findCard', () => {
  it('finds the blank paper above and below the photographs, and their edges', () => {
    const found = findCard(card())!
    expect(found).not.toBeNull()
    expect(found.header.top * 338).toBeCloseTo(36, 0)
    expect(found.header.bottom * 338).toBeCloseTo(63, 0)
    expect(found.footer.top * 338).toBeCloseTo(289, 0)
    expect(found.footer.bottom * 338).toBeCloseTo(320, 0)
    expect(found.left * 270).toBeCloseTo(30, 0)
    expect(found.right * 270).toBeCloseTo(232, 0)
  })

  it('finds the lower photographs, which sit in from the upper ones', () => {
    const { lower } = findCard(card())!
    expect(lower).toBeTruthy()
    expect(lower!.left * 270).toBeCloseTo(60, 0)
    expect(lower!.right * 270).toBeCloseTo(200, 0)
    // The thin strip of paper between the two rows of photographs counts as beside them.
    expect(lower!.top * 338).toBeGreaterThanOrEqual(196)
    expect(lower!.top * 338).toBeLessThanOrEqual(200)
    expect(lower!.bottom * 338).toBeCloseTo(289, 0)
  })

  it('still finds them when the template has its own heading and name printed there', () => {
    const blank = findCard(card())!, lettered = findCard(card({ words: true }))!
    expect(lettered.header).toEqual(blank.header)
    expect(lettered.footer).toEqual(blank.footer)
  })

  it('tells cream paper from the grey room lit by flash, which is as bright but cool', () => {
    const plain = findCard(card())!, greyRoom = findCard(card({ room: [224, 224, 229] }))!
    expect(greyRoom).not.toBeNull()
    expect(greyRoom.header).toEqual(plain.header)
    expect(greyRoom.footer).toEqual(plain.footer)
    expect(greyRoom.lower!.left).toBeCloseTo(plain.lower!.left, 2)
  })

  it('says so when there is no card to find', () => {
    const data = new Uint8Array(270 * 338 * 3).fill(120)
    expect(findCard({ data, width: 270, height: 338, channels: 3 })).toBeNull()
  })
})

describe('what is printed', () => {
  it('reads a typed number as the look number and anything else as her own heading', () => {
    expect(readLookNumber('20')).toBe(20)
    expect(readLookNumber(' look 7 ')).toBe(7)
    expect(readLookNumber('LOOK 15')).toBe(15)
    expect(readLookNumber('THE WEDDING GUEST')).toBeNull()
    expect(readLookNumber('')).toBeNull()
    expect(lookHeading(16)).toBe('LOOK 16')
  })

  it('names each piece by the last garment word in its name, else by its place in the outfit', () => {
    expect(pieceKind({ name: 'Velvet officer jacket', slot: 'anchor' })).toBe('JACKET')
    expect(pieceKind({ name: 'Shirt dress in poplin', slot: 'anchor' })).toBe('DRESS')
    expect(pieceKind({ name: 'Suede ballet flats', slot: 'shoe' })).toBe('FLATS')
    expect(pieceKind({ name: 'Le Cagole', slot: 'bag' })).toBe('BAG')
    expect(pieceKind({ name: 'Marlow', slot: 'anchor' })).toBeNull()
    // From the top of the outfit down, whatever order the pieces come in; a piece with no brand is left out.
    expect(creditsOf([{ name: 'Striped wide trousers', slot: 'bottom', brand: 'Kallmeyer' }, { name: 'Cowl neck satin top', slot: 'top', brand: 'Kallmeyer' }, { name: 'Bow', slot: 'jewellery', brand: null }, { name: 'Velvet jacket', slot: 'anchor', brand: 'Zadig et Voltaire' }]))
      .toEqual([{ kind: 'JACKET', brand: 'ZADIG ET VOLTAIRE' }, { kind: 'TOP', brand: 'KALLMEYER' }, { kind: 'TROUSERS', brand: 'KALLMEYER' }])
  })

  it('lists each brand once, in capitals, in the order of the pieces', () => {
    expect(brandsOf([{ brand: 'Zimmermann' }, { brand: null }, { brand: 'By  Malene Birger' }, { brand: 'ZIMMERMANN' }])).toEqual(['ZIMMERMANN', 'BY MALENE BIRGER'])
  })
})

import { describe, expect, it } from 'vitest'
import { COVER_LAYOUTS, COVER_LIGHTS, COVER_PROMPT_LIMIT, COVER_SETS, cleanCover, coverFromQuery, coverOptions, coverQuery, coverShotPrompt, halves, lineBreaks } from '@/lib/instagram-studio/covers'

describe('cover titles', () => {
  it('parts a title as evenly as its words allow', () => {
    expect(halves('MIDI SKIRTS ARE BACK')).toEqual(['MIDI SKIRTS', 'ARE BACK'])
    expect(halves('FUR SEASON')).toEqual(['FUR', 'SEASON'])
    expect(halves('THE COLOUR IS PURPLE')).toEqual(['THE COLOUR', 'IS PURPLE'])
    expect(halves('FUR')).toEqual(['FUR', ''])
  })
  it('lists every way of setting the words on up to three lines, in reading order', () => {
    const ways = lineBreaks('MIDI SKIRTS ARE BACK', 3)
    expect(ways).toContainEqual(['MIDI SKIRTS ARE BACK'])
    expect(ways).toContainEqual(['MIDI SKIRTS', 'ARE BACK'])
    expect(ways).toContainEqual(['MIDI', 'SKIRTS', 'ARE BACK'])
    expect(ways.every((w) => w.length <= 3 && w.join(' ') === 'MIDI SKIRTS ARE BACK')).toBe(true)
    expect(lineBreaks('', 3)).toEqual([])
  })
})

describe('cover choices', () => {
  it('makes anything that arrives drawable', () => {
    const c = cleanCover({ layout: 'nonsense', photo: 'javascript:alert(1)', title: '  fur   season ', ink: 'pink', logo: 'yes' })
    expect(c).toEqual({ layout: 'centre', photo: '', title: 'fur season', kicker: null, logo: false, ink: 'auto', place: 'middle', crop: 'whole' })
  })
  it('survives the trip through an address', () => {
    const c = cleanCover({ layout: 'tiers', photo: 'https://res.cloudinary.com/x/a.jpg', title: 'FUR SEASON', kicker: 'THE EDIT', logo: true, ink: 'black', place: 'low', crop: 'close' })
    expect(coverFromQuery(new URLSearchParams(coverQuery(c)))).toEqual(c)
  })
  it('offers one of each layout, spread over the pictures there are', () => {
    const options = coverOptions({ title: 'FUR SEASON', kicker: 'THE EDIT', ink: 'auto', place: 'middle', crop: 'whole' }, ['https://a/1.jpg', 'https://a/2.jpg'])
    expect(options.map((o) => o.layout)).toEqual(COVER_LAYOUTS.map((l) => l.id))
    expect(options.map((o) => o.photo)).toEqual(['https://a/1.jpg', 'https://a/2.jpg', 'https://a/1.jpg', 'https://a/2.jpg', 'https://a/1.jpg'])
    // The logo only where the layout has a place made for it, unless she says otherwise.
    expect(options.filter((o) => o.logo).map((o) => o.layout)).toEqual(['tiers'])
    expect(coverOptions({ title: 'X', kicker: null, ink: 'auto', place: 'middle', crop: 'whole', logo: false }, ['https://a/1.jpg']).some((o) => o.logo)).toBe(false)
    expect(coverOptions({ title: 'X', kicker: null, ink: 'auto', place: 'middle', crop: 'whole' }, [])).toEqual([])
  })
})

describe('the cover photograph', () => {
  it('lights every place with one of the feed style\'s worlds, in the skill\'s own words', () => {
    expect(Object.keys(COVER_LIGHTS)).toEqual(['after-dark', 'grey-room', 'flash', 'hard-sun'])
    expect(COVER_LIGHTS['after-dark'].light).toBe('dim tungsten interior, single candle and practical lamp, deep warm shadows, amber highlights, out-of-focus bokeh, 35mm film grain, cinematic night editorial')
    expect(COVER_LIGHTS['grey-room'].light).toBe('black and white, cool grey seamless studio, soft directional light, quiet monochrome fashion editorial, fine grain')
    for (const set of COVER_SETS) {
      const p = coverShotPrompt(set.id)
      expect(p).toContain(`LIGHT: ${COVER_LIGHTS[set.light].light}.`)
      expect(p).toContain(set.prompt)
    }
    // Every world has somewhere to be photographed.
    expect(new Set(COVER_SETS.map((s) => s.light)).size).toBe(4)
  })
  it('keeps the outfit, invents the model, withholds her face and never asks for words', () => {
    const p = coverShotPrompt('wood', ['THE KOOPLES shearling jacket'], 'a striking fictional Korean female fashion model in her late 20s')
    expect(p).toMatch(/walnut wood panelling/)
    expect(p).toMatch(/THE KOOPLES shearling jacket/)
    expect(p).toMatch(/a striking fictional Korean female fashion model/)
    expect(p).toMatch(/ONE woman shown ONCE/)
    expect(p).toMatch(/brand-new invented woman/)
    expect(p).toMatch(/Her face is withheld: dark sunglasses/)
    expect(p).toMatch(/each in its true colour/)
    expect(p).toMatch(/No words, letters, logos/)
    // Black and white has no colour to keep true.
    expect(coverShotPrompt('grey')).not.toMatch(/true colour/)
  })
  it('stays inside what Higgsfield will take, however many pieces are named', () => {
    const pieces = Array.from({ length: 12 }, (_, i) => `BRAND NAME ${i} a long product name for a wool and cashmere piece`)
    const longestModel = 'a strikingly beautiful fictional Aboriginal Australian female fashion model in her early thirties, dark chestnut brown hair, flawless skin, slim build, minimal makeup'
    for (const set of COVER_SETS) expect(coverShotPrompt(set.id, pieces, longestModel).length).toBeLessThanOrEqual(COVER_PROMPT_LIMIT)
  })
})

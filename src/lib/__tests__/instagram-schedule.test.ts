import { describe, expect, it } from 'vitest'
import { TIMES_MOST, dayValue, nextTime, spreadTimes } from '../instagram-studio/schedule-plan'
import { misfiled, occasionPull, stylingFor, suitsOccasion } from '../occasion-styling'
import { OCCASIONS, WAYS_PLAIN, WAYS_THEMES, chosenLook, madeWith } from '../instagram-studio/ways-themes'

const show = (d: Date) => `${dayValue(d)} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
const all = [0, 1, 2, 3, 4, 5, 6]
const now = new Date(2026, 11, 24, 12, 0)

describe('spreading posts over days', () => {
  it('fills the times of each day in order, skipping what is past', () => {
    expect(spreadTimes(3, { from: '2026-12-24', times: ['18:00', '09:00'], days: all }, [], now).map(show)).toEqual(['2026-12-24 18:00', '2026-12-25 9:00', '2026-12-25 18:00'])
  })
  it('keeps to the chosen days and leaves taken times alone', () => {
    const taken = [new Date(2026, 11, 28, 18, 0).toISOString()]
    expect(spreadTimes(2, { from: '2026-12-26', times: ['18:00'], days: [1, 3] }, taken, now).map(show)).toEqual(['2026-12-30 18:00', '2027-01-04 18:00'])
  })
  it('stays at the same clock time when the clocks change', () => {
    expect(spreadTimes(3, { from: '2027-03-27', times: ['18:00'], days: all }, [], now).map((d) => d.getHours())).toEqual([18, 18, 18])
  })
  it('plans thirty days at five a day, every post with its own time', () => {
    const at = ['18:00']
    while (at.length < 5) at.push(nextTime(at)!)
    const out = spreadTimes(150, { from: '2026-12-27', times: at, days: all }, [], now)
    expect(new Set(out.map((d) => d.getTime())).size).toBe(150)
    expect(dayValue(out[149])).toBe('2027-01-25')
  })
  it('offers a different time each press, then stops', () => {
    const at: string[] = []
    for (let t = nextTime(at); t; t = nextTime(at)) at.push(t)
    expect(new Set(at).size).toBe(TIMES_MOST)
  })
  it('gives nothing for no days, no times or a bad date', () => {
    expect(spreadTimes(2, { from: '2026-12-26', times: ['18:00'], days: [] }, [], now)).toEqual([])
    expect(spreadTimes(2, { from: '2026-12-26', times: ['25:00'], days: all }, [], now)).toEqual([])
    expect(spreadTimes(2, { from: '', times: ['18:00'], days: all }, [], now)).toEqual([])
  })
})

describe('dressing a piece for an occasion', () => {
  const winter = new Date(2026, 11, 24)
  const it1 = (item_type: string, product_name: string, colour_family = 'black') => ({ item_type, product_name, colour_family })
  it('knows every occasion on the list, in winter and summer', () => {
    for (const o of OCCASIONS) for (const d of [winter, new Date(2026, 6, 1)]) expect(stylingFor(o, d), o).not.toBeNull()
    expect(stylingFor('the moon landing', winter)).toBeNull()
    for (const t of WAYS_THEMES) for (const o of t.occasions) expect(OCCASIONS).toContain(o)
  })
  it('keeps trainers and sequins out of the office, and heels out of the weekend', () => {
    const office = stylingFor('The office', winter)!, weekend = stylingFor('The weekend', winter)!
    expect(suitsOccasion(it1('sneaker', 'Leather trainer'), office, 'nevers')).toBe(false)
    expect(suitsOccasion(it1('blouse', 'Sequin blouse'), office, 'nevers')).toBe(false)
    expect(suitsOccasion(it1('shirt', 'Poplin shirt', 'white'), office, 'strict')).toBe(true)
    expect(suitsOccasion(it1('heel', 'Suede pump'), weekend, 'types')).toBe(false)
    expect(occasionPull(it1('shirt', 'Crisp poplin shirt', 'white'), office)).toBeGreaterThan(0)
  })
  it('an office party is a party, not the office', () => {
    expect(stylingFor('Office party', winter)!.never.words).not.toContain('sequin')
  })
  it('uses the outfit she is looking at, then the one chosen, then the first', () => {
    const l = (lookId: string, chosen = false) => ({ lookId, chosen, pieces: [], photo: null, shooting: false, shootError: null })
    expect(chosenLook([l('a'), l('b', true), l('c')], 'c')?.lookId).toBe('c')
    expect(chosenLook([l('a'), l('b', true)])?.lookId).toBe('b')
    expect(chosenLook([l('a'), l('b')])?.lookId).toBe('a')
    expect(chosenLook([])).toBeNull()
  })
})

describe('pieces filed as something they are not', () => {
  it('never puts trousers on her feet or a phone pouch on her arm', () => {
    expect(misfiled({ item_type: 'boot', product_name: 'Tailored Daddy Bootcut Pants' })).toBe(true)
    expect(misfiled({ item_type: 'crossbody', product_name: 'DIVIO PHONE Tobacco' })).toBe(true)
    expect(misfiled({ item_type: 'boot', product_name: 'Suede ankle boot' })).toBe(false)
    expect(misfiled({ item_type: 'trousers', product_name: 'Bootcut pants' })).toBe(false)
  })
  it('never puts a skirt or a dress on as a top', () => {
    expect(misfiled({ item_type: 'knitwear', product_name: 'Oriana knitted skirt' })).toBe(true)
    expect(misfiled({ item_type: 'blouse', product_name: 'Aurelie Abito Canotta' })).toBe(true)
    expect(misfiled({ item_type: 'shirt', product_name: 'Cotton dress shirt' })).toBe(false)
    expect(misfiled({ item_type: 'blouse', product_name: 'Silk camisole top' })).toBe(false)
  })
})

describe('looks that are all for the same thing', () => {
  it('the sequin theme is three party looks with no occasions, dressed for something MYRA knows', () => {
    expect(WAYS_THEMES.find((t) => t.id === 'sequin-skirt')?.mood).toBe('Party')
    for (const t of WAYS_THEMES) if (t.mood) expect(stylingFor(t.mood)).not.toBeNull()
    expect(WAYS_PLAIN).toHaveLength(3)
  })
})

describe('the post some photographs are already in', () => {
  const made = [{ postId: 'p1', layout: 'ways-sheet', photos: ['a', 'b', 'c'] }]
  it('is found by its three photographs, and by its template when one is named', () => {
    expect(madeWith({ made }, ['a', 'b', 'c'])).toBe('p1')
    expect(madeWith({ made }, ['a', 'b', 'c'], 'ways-row')).toBeNull()
  })
  it('is not found once an outfit was changed or has no photograph', () => {
    expect(madeWith({ made }, ['a', 'b', 'd'])).toBeNull()
    expect(madeWith({ made }, ['a', 'b', null])).toBeNull()
  })
})

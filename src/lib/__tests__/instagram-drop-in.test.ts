import { describe, expect, it } from 'vitest'
import { cleanLayout, slideForMore } from '../instagram-studio/layouts'
import { lookPromptWith, LOOK_PROMPT } from '../review-inspiration'
import { lookAsOutfit } from '../instagram-studio/made-outfits'
import { heldColour } from '../review-inspiration-match'

const slide = (layout: string, title = '') => cleanLayout({ layout, title, photos: ['https://a.com/1.jpg'] })
const look = (over: object) => lookAsOutfit({ look_id: 'l', outfit_id: null, anchor: { item_id: 'a', product_name: 'Coat', brand_name: 'Posse', image_url: 'https://a.com/a.jpg', price: '£1' }, items: [], shoot_status: null, shoot_url: null, created_at: '', ...over } as any)

describe('outfits added to a post', () => {
  it('are drawn like the last slide of one look the post has', () => {
    expect(slideForMore([slide('across', 'SILK'), slide('logo-big', 'LOOK 1'), null]).layout).toBe('logo-big')
    expect(slideForMore([slide('across', 'SILK')]).title).toBe('SILK')
  })
  it('get the full look when the post has no such slide', () => {
    for (const l of ['six', 'ways-one', 'brand-name']) expect(slideForMore([slide(l)]).layout).toBe('across')
    expect(slideForMore([]).layout).toBe('across')
  })
})

describe('a picture dropped in', () => {
  it('is read with her words beside it, and as it is without them', () => {
    expect(lookPromptWith('  ')).toBe(LOOK_PROMPT)
    expect(lookPromptWith('with trousers "instead"')).toContain('with trousers \\"instead\\"')
  })
  it('is held to a colour her words name, and to none when they name none', () => {
    const coat = { colour: 'chocolate' }
    expect(heldColour('in brown, with a midi skirt', coat)).toBe(heldColour('chocolate please', { colour: 'brown' }))
    expect(heldColour('in brown', coat)).toBeTruthy()
    expect(heldColour('in brown', { colour: 'navy' })).toBeNull()
    expect(heldColour('with trousers instead', coat)).toBeNull()
    expect(heldColour(undefined, coat)).toBeNull()
  })
  it('gives outfits that say where their photograph is', () => {
    expect(look({}).state).toBe('none')
    expect(look({ shoot_status: 'queued' }).state).toBe('waiting')
    expect(look({ shoot_status: 'done', shoot_url: 'https://a.com/p.jpg' })).toMatchObject({ state: 'ready', photo: 'https://a.com/p.jpg' })
    expect(look({ shoot_status: 'failed', shoot_url: 'https://a.com/p.jpg' })).toMatchObject({ state: 'refused', photo: null })
    expect(look({}).pieces[0].slot).toBe('anchor')
  })
})

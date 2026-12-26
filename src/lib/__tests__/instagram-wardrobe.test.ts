import { describe, expect, it } from 'vitest'
import { LIVE_LAYOUTS, WARDROBE_POST, cleanLayout, isWardrobeLayout, layoutDef, layoutFewest, layoutWants, layoutsFor, screensFor } from '../instagram-studio/layouts'

describe('the wardrobe post', () => {
  it('is one tile that needs one photograph', () => {
    expect(LIVE_LAYOUTS.filter((l) => l.wardrobe).map((l) => l.id)).toEqual(['wardrobe'])
    expect(layoutFewest(layoutDef('wardrobe')!, 'logo')).toBe(1)
    expect(layoutsFor(6).some((l) => l.wardrobe)).toBe(false)
  })
  it('knows the three slides after the cover, each with its own words', () => {
    for (const id of WARDROBE_POST) { expect(isWardrobeLayout(id)).toBe(true); expect(cleanLayout({ layout: id }).title).toBeTruthy() }
    expect(isWardrobeLayout('photo')).toBe(false)
  })
  it('draws the screens without a photograph, and the ring only with pieces', () => {
    expect(layoutWants(cleanLayout({ layout: 'wardrobe-found' }))).toBeNull()
    expect(layoutWants(cleanLayout({ layout: 'wardrobe-style' }))).toBeNull()
    expect(layoutWants(cleanLayout({ layout: 'wardrobe-ring' }))).toBeTruthy()
    expect(layoutWants(cleanLayout({ layout: 'wardrobe-ring', pieces: [{ image: 'https://res.cloudinary.com/x/a.jpg' }] }))).toBeNull()
  })
  it('takes a screen saved under PHONE SCREENS on any phone, and no other address', () => {
    const saved = 'https://res.cloudinary.com/x/image/upload/v12/instagram-phone-screens/a-piece__albie-dress__abc.jpg'
    for (const layout of ['phone', 'wardrobe-found', 'wardrobe-style']) expect(cleanLayout({ layout, screen: saved }).screen).toBe(saved)
    expect(layoutWants(cleanLayout({ layout: 'phone', screen: saved }))).toBeNull()
    expect(cleanLayout({ layout: 'photo', screen: saved }).screen).not.toBe(saved)
    for (const bad of ['https://example.com/instagram-phone-screens/a.jpg', 'https://res.cloudinary.com/x/image/upload/v1/other/a.jpg', `${saved}?x=1`]) expect(cleanLayout({ layout: 'phone', screen: bad }).screen).toBe('logo')
  })
  it('only ever shows a real screen of the app, and leaves the other phone as it was', () => {
    expect(cleanLayout({ layout: 'wardrobe-found', screen: 'logo' }).screen).toBe('found')
    expect(cleanLayout({ layout: 'wardrobe-style', screen: 'photo' }).screen).toBe('styled')
    expect(cleanLayout({ layout: 'wardrobe-style', screen: '06' }).screen).toBe('06')
    expect(cleanLayout({ layout: 'phone' }).screen).toBe('logo')
    expect(screensFor(layoutDef('phone')!).some((s) => s.id === 'photo')).toBe(true)
  })
})

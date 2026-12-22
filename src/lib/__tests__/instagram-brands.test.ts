import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase-server', () => ({ createAdminClient: () => ({}) }))
import { frontPictures } from '../instagram-studio/brand-pictures'
import { BRAND_COLLECTIONS } from '../instagram-studio/brand-collections'
import { cleanLayout, isBrandLayout, isPictureAddress, layoutDef, layoutWants } from '../instagram-studio/layouts'

describe('brand slides', () => {
  it('every prepared slide can be drawn, from the brands\u2019 own shops', () => {
    for (const c of BRAND_COLLECTIONS) for (const s of c.slides) {
      const l = cleanLayout({ layout: s.layout, title: s.brand, captions: s.names ?? [], photos: s.photos, pieces: (s.pieces ?? []).map((p) => ({ ...p, brand: s.brand, price: '' })) })
      expect(isBrandLayout(l.layout)).toBe(true)
      expect(layoutWants(l)).toBeNull()
      expect(l.photos).toHaveLength(s.photos.length)
      expect(s.photos.length).toBeGreaterThanOrEqual(layoutDef(s.layout)!.min)
      expect([...l.photos, ...l.pieces.map((p) => p.image)].every(isPictureAddress)).toBe(true)
    }
  })
  it('asks for what is missing', () => {
    expect(layoutWants(cleanLayout({ layout: 'brand-name', title: 'Yuzefi' }))).toBeTruthy()
    expect(layoutWants(cleanLayout({ layout: 'brand-name', photos: ['https://cdn.shopify.com/a.jpg'] }))).toBeTruthy()
    expect(layoutWants(cleanLayout({ layout: 'brand-cover' }))).toBeNull()
  })
  it('takes pictures only from the two stores', () => {
    expect(isPictureAddress('https://cdn.shopify.com/s/files/1/1/files/a.jpg')).toBe(true)
    expect(isPictureAddress('https://cdn.shopify.com.example.com/a.jpg')).toBe(false)
    expect(isPictureAddress('http://localhost/a.jpg')).toBe(false)
  })
  it('reads a front page once per picture, without its logos', () => {
    const html = '<img src="//b.com/cdn/shop/files/look_600x.jpg?v=1"><img srcset="https:\\/\\/b.com\\/cdn\\/shop\\/files\\/look.jpg?v=1 2x"><img src="//b.com/cdn/shop/files/logo.png">'
    expect(frontPictures(html, 'https://cdn.shopify.com/s/files/1/9/')).toEqual(['https://cdn.shopify.com/s/files/1/9/files/look.jpg'])
  })
})

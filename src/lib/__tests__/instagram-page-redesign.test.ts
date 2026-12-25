import { describe, expect, it } from 'vitest'
import { brandsInCaption } from '../instagram-studio/caption-looks'
import { cleanLayout } from '../instagram-studio/layouts'
import { openPage, pageLayout, pagePlaces, pageWants, withTemplate } from '../instagram-studio/page-redesign'
import type { PostImage } from '../instagram-studio/types'

const u = (n: string) => `https://res.cloudinary.com/x/${n}.jpg`
const slide = (layout: Record<string, unknown>): PostImage => ({ url: u('s'), template_id: null, template_name: null, text: null, layout: cleanLayout(layout) })
const wants = (d: ReturnType<typeof openPage>) => pageWants(d, pageLayout(d))

describe('a page designed again', () => {
  it('opens as it is', () => {
    const s = slide({ layout: 'four', photos: ['a', 'b', 'c', 'd'].map(u), title: 'MINE', kicker: 'NOW' })
    expect(pageLayout(openPage(s))).toEqual(s.layout)
    const b = slide({ layout: 'brand-four', photos: ['a', 'b'].map(u), captions: ['Toteme', 'Khaite'], title: '' })
    expect(pageLayout(openPage(b)).captions).toEqual(['Toteme', 'Khaite'])
  })
  it('keeps her pictures and words in another template, and says how many more it takes', () => {
    const d = withTemplate(openPage(slide({ layout: 'four', photos: ['a', 'b', 'c', 'd'].map(u), title: 'MINE' })), 'six')
    expect(pageLayout(d)).toMatchObject({ layout: 'six', title: 'MINE', photos: ['a', 'b', 'c', 'd'].map(u) })
    expect(pagePlaces(d)).toHaveLength(6)
    expect(wants(d)).toBe('Choose 2 more outfits')
    expect(wants(withTemplate(d, 'photo'))).toBeNull()
  })
  it('goes to a brand and back without losing the outfits', () => {
    const d = withTemplate(openPage(slide({ layout: 'photo', photos: [u('a')], title: 'MINE' })), 'brand-name')
    expect(pageLayout(d).photos).toEqual([])
    expect(wants(d)).toBe('Search for a brand')
    expect(pageLayout(withTemplate(d, 'photo')).photos).toEqual([u('a')])
  })
  it('names each picture only when four pictures are of different brands', () => {
    const d = openPage(slide({ layout: 'brand-four', photos: ['a', 'b'].map(u), title: 'Toteme' }))
    expect(pageLayout(d)).toMatchObject({ title: 'Toteme', captions: [] })
    const two = { ...d, brandPlaces: [d.brandPlaces[0], { url: u('k'), brand: 'Khaite' }] }
    expect(pageLayout(two)).toMatchObject({ title: '', captions: ['Toteme', 'Khaite'] })
  })
  it('keeps the caption\u2019s list of brands to the ones on the pages', () => {
    const c = 'Two to know.\n\nTOTEME\nKHAITE'
    expect(brandsInCaption(c, ['Toteme', 'Khaite'], ['Yuzefi', 'Khaite'])).toBe('Two to know.\n\nYUZEFI\nKHAITE')
    expect(brandsInCaption(c, ['Toteme', 'Khaite'], ['Toteme', 'Khaite', 'Yuzefi'])).toBe(`${c}\nYUZEFI`)
    expect(brandsInCaption(c, ['Toteme', 'Khaite'], ['Khaite'])).toBe('Two to know.\n\nKHAITE')
    expect(brandsInCaption('I love Toteme.', ['Toteme'], ['Yuzefi'])).toBe('I love Toteme.')
  })
})

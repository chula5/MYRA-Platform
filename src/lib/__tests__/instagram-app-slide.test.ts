import { describe, expect, it } from 'vitest'
import { APP_KICKER, APP_VIEWS, appSlideFromQuery, appSlideQuery, appSlideTitle, cleanAppSlide, fitTitle } from '@/lib/instagram-studio/app-views'

describe('the app slide', () => {
  it('uses the view\'s own line until she writes a headline', () => {
    expect(appSlideTitle({ view: '05', title: null })).toBe('STYLE WHAT YOU OWN')
    expect(appSlideTitle({ view: '05', title: 'one coat, all week' })).toBe('ONE COAT, ALL WEEK')
  })

  it('turns anything from the page into a slide that can be drawn', () => {
    expect(cleanAppSlide(null)).toEqual({ view: '01', ground: 'grey', kicker: APP_KICKER, title: null, button: true, cover: false })
    expect(cleanAppSlide({ view: '99', ground: 'gold', kicker: '', title: '  ', button: false })).toEqual({ view: '01', ground: 'grey', kicker: null, title: null, button: false, cover: false })
    expect(cleanAppSlide({ view: null, ground: 'black', title: 'x'.repeat(200) }).title).toHaveLength(60)
  })

  it('survives the trip through the preview address', () => {
    for (const slide of [
      { view: '04', ground: 'rose' as const, kicker: 'IN SAFARI', title: "DRESSED FOR WHAT'S COMING", button: false, cover: false },
      { view: null, ground: 'black' as const, kicker: null, title: 'YOU DON\'T WEAR ITEMS', button: false, cover: false },
      { view: '01', ground: 'rose' as const, kicker: 'NOW ON THE APP STORE', title: 'YOU DON\'T WEAR ITEMS', button: false, cover: true },
    ]) expect(appSlideFromQuery(new URLSearchParams(appSlideQuery(slide)))).toEqual(slide)
  })

  it('sets a short headline at the full size and never on more than three lines', () => {
    expect(fitTitle('OUTFITS, NOT ITEMS', 900)).toEqual({ size: 133, lines: ['OUTFITS,', 'NOT ITEMS'] })
    for (const view of APP_VIEWS) {
      const { size, lines } = fitTitle(view.line, 900)
      expect(lines.length).toBeLessThanOrEqual(3)
      expect(lines.join(' ')).toBe(view.line)
      expect(size).toBeGreaterThanOrEqual(90)
    }
  })

  it('gives up a little size rather than leave a word on a line of its own', () => {
    expect(fitTitle('INSPIRATION TO PURCHASE', 900).lines).toEqual(['INSPIRATION', 'TO PURCHASE'])
    expect(fitTitle('STYLE WHILE YOU SHOP', 900).lines).toEqual(['STYLE WHILE', 'YOU SHOP'])
    expect(fitTitle('YOUR PERSONAL STYLING ASSISTANT', 900).lines).toEqual(['YOUR PERSONAL', 'STYLING', 'ASSISTANT'])
  })

  it('never makes a cover the download slide', () => {
    expect(cleanAppSlide({ view: '01', cover: true, button: true })).toMatchObject({ cover: true, button: false })
  })

  it('brings the headline down 5px at a time, as the grid asks', () => {
    for (const view of APP_VIEWS) expect((133 - fitTitle(view.line, 900).size) % 5).toBe(0)
  })

  it('shrinks a long word until it fits the slide', () => {
    const { size, lines } = fitTitle('EXTRAORDINARILY LONG', 900)
    expect(size).toBeLessThan(133)
    expect(lines).toEqual(['EXTRAORDINARILY', 'LONG'])
  })
})

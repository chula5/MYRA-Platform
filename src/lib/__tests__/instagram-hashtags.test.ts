import { describe, expect, it } from 'vitest'
import { HASHTAG_LIMIT, chooseHashtags, closeWith, hashtagsIn, withoutHashtags } from '../instagram-studio/hashtags'

const post = (o: any = {}) => ({ post_id: 'a1', project_title: null, pieces: [], images: [], caption: '', ...o }) as any
const slide = (layout: string, o: any = {}) => ({ url: 'u', text: null, layout: { layout, photos: [], pieces: [], captions: [], title: '', kicker: null, ...o } })

describe('hashtags', () => {
  it('says what the post is about, five at most', () => {
    const t = chooseHashtags(post({ project_title: 'The sequin midi skirt · 3 ways', pieces: [{ brand: 'ME+EM', name: 'Sequin Midi Skirt', slot: 'anchor' }] }))
    expect(t).toEqual(expect.arrayContaining(['#sequinskirt', '#meem', '#waystowear']))
    expect(t).toHaveLength(HASHTAG_LIMIT)
    expect(chooseHashtags(post({ project_title: 'New year\u2019s eve party outfit' }))[0]).toBe('#nyeoutfit')
  })
  it('names the brands of a brand post, and gives any post some', () => {
    expect(chooseHashtags(post({ project_title: '5 NICHE BRANDS', images: [slide('brand-cover', { title: 'NICHE BRANDS' }), slide('brand-name', { title: 'Siedrés' }), slide('brand-four', { captions: ['Diotima', 'A.Emery'] })] }))).toEqual(expect.arrayContaining(['#siedres', '#diotima', '#aemery', '#brandstoknow']))
    expect(chooseHashtags(post())).toHaveLength(HASHTAG_LIMIT)
  })
  it('puts them at the foot, once, and leaves hers alone', () => {
    const done = closeWith('One skirt.', ['#a1b', '#c'], 2200)
    expect(done).toBe('One skirt.\n\n#a1b #c')
    expect(closeWith(done, ['#d'], 2200)).toBe(done)
    expect(closeWith('Mine #hers', ['#d'], 2200)).toBe('Mine #hers')
    expect(withoutHashtags(done)).toBe('One skirt.')
    expect(hashtagsIn('Look #1 of the day')).toEqual([])
    expect(closeWith('x'.repeat(2200), ['#abc'], 2200).length).toBeLessThanOrEqual(2200)
  })
})

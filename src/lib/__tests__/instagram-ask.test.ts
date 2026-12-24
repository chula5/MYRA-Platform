import { describe, expect, it } from 'vitest'
import { creditLook } from '@/lib/instagram-studio/caption-looks'
import { plainSubject, sameSubject } from '@/lib/instagram-studio/subject'
import { postOptions, templatesFor } from '@/lib/instagram-studio/post-ask'
import { LIVE_LAYOUTS, layoutFewest } from '@/lib/instagram-studio/layouts'

describe('what a post is about', () => {
  it('finds the project of that name and no other', () => {
    expect(sameSubject('SATIN & SILK COATS', 'silk coats')).toBe(true)
    expect(sameSubject('Silk coats', 'silk coat')).toBe(true)
    expect(sameSubject('Silk blouses', 'silk coats')).toBe(false)
    expect(sameSubject('Composer drafts', '')).toBe(false)
  })
  it('drops the asking', () => expect(plainSubject('can you make a post around silk coats?')).toBe('silk coats'))
})

describe('post options', () => {
  const made = (n: number) => Array.from({ length: n }, (_, i) => ({ lookId: `l${i}`, outfitId: `o${i}`, photo: `https://res.cloudinary.com/x/higgsfield-shoots/${i}.png`, state: 'ready' as const, createdAt: '', pieces: [{ item_id: `i${i}`, image_url: `https://res.cloudinary.com/x/${i}.png`, name: 'Silk coat', brand: 'Brand', price: '£500', slot: 'anchor' }] }))
  it('never offers a template with too few photographs', () => {
    for (let n = 0; n <= 12; n++) for (const id of templatesFor(n)) expect(layoutFewest(LIVE_LAYOUTS.find((l) => l.id === id)!, 'logo')).toBeLessThanOrEqual(n)
  })
  it('no photographs, no options; one look is never repeated in a post', () => {
    expect(postOptions(made(0), ['A'], 'B')).toEqual([])
    for (const n of [1, 3, 4, 5, 9]) for (const o of postOptions(made(n), ['A TITLE', 'ANOTHER'], 'THE EDIT')) expect(new Set(o.photos.map((p) => p.lookId)).size).toBe(o.photos.length)
  })
})

describe('a caption after a swap', () => {
  const caption = 'Words.\n\nLook 1: A, B\nLook 2: C\nLook 3: D'
  it('credits the outfit that is there now', () => expect(creditLook(caption, 1, 3, ['Staud', 'Staud', null, 'The Kooples'])).toBe('Words.\n\nLook 1: A, B\nLook 2: STAUD, THE KOOPLES\nLook 3: D'))
  it('leaves a caption that does not credit every photograph alone', () => {
    expect(creditLook(caption, 1, 4, ['Staud'])).toBe(caption)
    expect(creditLook('No looks named', 0, 1, ['Staud'])).toBe('No looks named')
  })
})

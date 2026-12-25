import { describe, expect, it } from 'vitest'
import { cleanShot, shotPrompt, STILL_MOST } from '@/lib/instagram-studio/cover-brief'
import { COVER_LIGHTS, COVER_PROMPT_LIMIT, coverShotPrompt } from '@/lib/instagram-studio/covers'

const photo = 'https://res.cloudinary.com/x/image/upload/v1/higgsfield-shoots/a.png'
const piece = (n: number, name = `Label Piece ${n}`) => ({ image_url: `https://cdn.shopify.com/${n}.jpg`, name })

describe('cleanShot', () => {
  it('a place keeps its own light; her own setting takes one of the four', () => {
    expect(cleanShot({ kind: 'outfit', photo, set: 'flat', light: 'flash', scene: '' })).toMatchObject({ set: 'flat', light: 'hard-sun' })
    expect(cleanShot({ kind: 'outfit', photo, set: null, light: 'flash', scene: 'she is on a stair' })).toMatchObject({ set: null, light: 'flash' })
    expect(cleanShot({ kind: 'outfit', photo, light: 'neon', scene: 'she is on a stair' })).toMatchObject({ light: 'after-dark' })
  })
  it('refuses a slide with words, and a still life of nothing', () => {
    expect(cleanShot({ kind: 'outfit', photo: 'https://res.cloudinary.com/x/image/upload/v1/instagram-posts/glass-1.jpg' })).toBeNull()
    expect(cleanShot({ kind: 'still', pieces: [{ image_url: 'file:///etc/passwd' }] })).toBeNull()
    expect(cleanShot(null)).toBeNull()
  })
  it('a still life holds each piece once, and no more than can be kept right', () => {
    const s = cleanShot({ kind: 'still', pieces: [piece(1), piece(1), ...Array.from({ length: 9 }, (_, i) => piece(i + 2))] })
    expect(s?.kind === 'still' && s.pieces.length).toBe(STILL_MOST)
  })
})

describe('shotPrompt', () => {
  it('a still life has nobody in it and is lit by the feed style', () => {
    const p = shotPrompt({ kind: 'still', pieces: [piece(1)], light: 'flash', scene: '' }, [])
    expect(p).toMatch(/NOBODY is in the picture/)
    expect(p).toContain(COVER_LIGHTS.flash.light)
  })
  it('stays short enough for Higgsfield at its longest', () => {
    const long = 'x'.repeat(300)
    const pieces = Array.from({ length: STILL_MOST }, (_, i) => piece(i, 'n'.repeat(60)))
    expect(shotPrompt({ kind: 'still', pieces, light: 'after-dark', scene: long }, []).length).toBeLessThanOrEqual(COVER_PROMPT_LIMIT + 100)
    expect(shotPrompt({ kind: 'outfit', photo, set: null, light: 'after-dark', scene: long }, ['p'.repeat(400)], 's'.repeat(140)).length).toBeLessThanOrEqual(COVER_PROMPT_LIMIT + 100)
  })
  it('a place chosen by button is asked for exactly as before', () => {
    expect(shotPrompt({ kind: 'outfit', photo, set: 'wood', light: 'after-dark', scene: '' }, ['A'], 'S')).toBe(coverShotPrompt('wood', ['A'], 'S'))
  })
})

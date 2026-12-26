import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { layoutDef, layoutWants } from '../instagram-studio/layouts'
import { cleanPhone, phoneWants } from '../instagram-studio/phone-slide'
import { WRITING_POSTS, cleanWritingSlide, withWords, wordLimits, wordsOf, writingExample } from '../instagram-studio/writing'
import { readWords } from '../instagram-studio/writing-words'
import { loadSharp } from '../instagram-studio/cover-draw'
import { composePhone } from '../instagram-studio/phone-draw'

const slides = WRITING_POSTS.flatMap((p) => p.slides.map((s, i) => ({ s, at: `${p.id} ${i + 1}` })))

describe('the written carousels', () => {
  it('can all be drawn, and each has its saved picture', () => {
    for (const { s, at } of slides) expect('phone' in s ? phoneWants(s.phone) : 'layout' in s ? layoutWants(s.layout) : null, at).toBeNull()
    for (const p of WRITING_POSTS) p.slides.forEach((_, i) => expect(fs.existsSync(path.join(process.cwd(), 'public', writingExample(p.id, i))), `${p.id} ${i + 1}`).toBe(true))
  })
  it('come through the trip from the page unchanged', () => {
    for (const { s, at } of slides) expect(cleanWritingSlide(JSON.parse(JSON.stringify(s))), at).toEqual(s)
  })
  it('keep to her rules: no arrows, no swipe, no dashes, MYRA on the last slide, no screen twice', () => {
    for (const { s, at } of slides) expect(`${wordsOf(s).title} ${wordsOf(s).small}`, at).not.toMatch(/[→—–!]|SWIPE|ELEVATED|TIMELESS|CURATED/)
    for (const p of WRITING_POSTS) {
      expect('app' in p.slides[p.slides.length - 1], p.id).toBe(true)
      const screens = p.slides.flatMap((s) => ('phone' in s && s.phone.screen ? [s.phone.screen] : []))
      expect(new Set(screens).size, p.id).toBe(screens.length)
      expect(p.slides.length).toBeLessThanOrEqual(10)
    }
  })
  it('fit the letters each slide takes', () => {
    for (const { s, at } of slides) { const w = wordsOf(s), m = wordLimits(s); expect(w.title.length <= m.title && w.small.length <= m.small, at).toBe(true) }
  })
})

describe('words changed on a slide', () => {
  it('go where that kind of slide keeps them', () => {
    for (const { s } of slides) if (wordsOf(s).has) expect(wordsOf(withWords(s, { title: 'NEW', small: 'ALSO' }))).toEqual({ title: 'NEW', small: 'ALSO', has: true })
  })
  it('leave a slide of pieces alone', () => {
    const shop = slides.find(({ s }) => 'layout' in s && layoutDef(s.layout.layout)?.id === 'shop-look')!.s
    expect(withWords(shop, { title: 'NEW' })).toEqual(shop)
  })
  it('come back from the writer whole or not at all', () => {
    const two = WRITING_POSTS[0].slides.slice(0, 2)
    expect(readWords('{"slides":[{"title":"a","small":"b"}]}', two)).toBeNull()
    expect(readWords('nothing', two)).toBeNull()
    const got = readWords(JSON.stringify({ slides: [{ title: 'Bought once \u2014 worn once', small: 'ok' }, { title: 'x'.repeat(90), small: 'lost' }], caption: 'Ask Myra \u2014 now' }), two)!
    expect(got.slides[0]).toEqual({ title: 'BOUGHT ONCE WORN ONCE', small: 'OK' })
    expect(got.slides[1]).toEqual({ title: wordsOf(two[1]).title, small: wordsOf(two[1]).small })
    expect(got.caption).toBe('Ask MYRA, now')
  })
})

it('stands the words on plain colour above a busy picture, the picture as it is', async () => {
  const sharp = await loadSharp()
  const busy = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#20A040' } }).jpeg().toBuffer()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(busy), { headers: { 'content-type': 'image/jpeg' } })))
  const out = await composePhone(cleanPhone({ picture: 'https://res.cloudinary.com/x/image/upload/v1/busy.jpg', framed: true, ground: 'rose', big: true, title: 'TWO WORDS', small: 'AND A LINE' }))
  vi.unstubAllGlobals()
  const at = async (y: number) => Array.from(await sharp(out).extract({ left: 1060, top: y, width: 1, height: 1 }).raw().toBuffer())
  const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 8)
  expect(near(await at(5), [0xb4, 0x6e, 0x69])).toBe(true)
  expect(near(await at(1340), [0x20, 0xa0, 0x40])).toBe(true)
})

it('gives the logo a line of its own in the colour when the words reach across, and stays off the picture', async () => {
  const sharp = await loadSharp()
  const busy = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#20A040' } }).jpeg().toBuffer()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(busy), { headers: { 'content-type': 'image/jpeg' } })))
  const page = { picture: 'https://res.cloudinary.com/x/image/upload/v1/busy2.jpg', framed: true, ground: 'black', big: true, title: 'THE SKIRT WAS NEVER THE PROBLEM', small: '' }
  const [without, withLogo] = await Promise.all([composePhone(cleanPhone(page)), composePhone(cleanPhone({ ...page, logo: 'small' }))])
  vi.unstubAllGlobals()
  // Where the picture starts, down the right edge.
  const starts = async (jpg: Buffer) => { const d = await sharp(jpg).extract({ left: 1070, top: 0, width: 1, height: 1350 }).removeAlpha().raw().toBuffer(); for (let y = 0; y < 1350; y++) if (d[y * 3 + 1] > 120) return y; return -1 }
  const [a, b] = [await starts(without), await starts(withLogo)]
  expect(b).toBeGreaterThan(a + 50)
  const brightest = async (left: number, width: number) => (await sharp(await sharp(withLogo).extract({ left, top: a - 40, width, height: b - a }).png().toBuffer()).greyscale().stats()).channels[0].max
  expect(await brightest(85, 170)).toBeGreaterThan(200)
  expect(await brightest(400, 600)).toBeLessThan(60)
})

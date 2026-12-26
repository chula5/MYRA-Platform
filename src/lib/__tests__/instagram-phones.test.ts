import { describe, expect, it, vi } from 'vitest'
import { PHONE_START, assetName, cleanPhone, phoneQuery, phoneWants, phoneWords, readAssetName, readSlotTag, slotTag } from '../instagram-studio/phone-slide'
import { readIdeas } from '../instagram-studio/phone-ideas'
import { composePhone } from '../instagram-studio/phone-draw'
import { loadSharp } from '../instagram-studio/cover-draw'

const PIC = 'https://res.cloudinary.com/x/image/upload/v1/a.jpg', SCREEN = 'https://res.cloudinary.com/x/image/upload/v1/s.jpg', HELD = 'https://res.cloudinary.com/x/image/upload/v1/h.png'
const slot = [30, 20, 60, 20, 60, 80, 30, 80]

describe('a phone page', () => {
  it('takes only pictures in the store, and puts numbers back in range', () => {
    const p = cleanPhone({ picture: 'https://evil.example/a.jpg', screen: SCREEN, x: 900, size: 'big', title: ' your  style ', ground: 'constructor', ink: 'grey' })
    expect(p).toMatchObject({ picture: null, screen: SCREEN, x: 90, size: PHONE_START.size, title: 'YOUR STYLE', ground: 'grey', ink: 'auto' })
  })
  it('survives the trip through an address and keeps cleaning to itself', () => {
    const p = cleanPhone({ ...PHONE_START, picture: PIC, screen: SCREEN, slot, title: "WHAT'S & NEXT?" })
    const back = cleanPhone(JSON.parse(new URLSearchParams(phoneQuery(p)).get('p')!))
    expect(back).toEqual(p)
  })
  it('keeps her own line breaks for the drawing, not for the list', () => {
    const p = cleanPhone({ screen: SCREEN, title: 'Outfits with it', small: "If you can't answer, / it hangs there / with the label on" })
    expect(p.small).toBe("IF YOU CAN'T ANSWER, / IT HANGS THERE / WITH THE LABEL ON")
    expect(phoneWords(p)).toBe("OUTFITS WITH IT · IF YOU CAN'T ANSWER, IT HANGS THERE WITH THE LABEL ON")
  })
  it('says what is missing', () => {
    expect(phoneWants(PHONE_START)).toMatch(/Choose/)
    expect(phoneWants(cleanPhone({ picture: PIC }))).toBeNull()
    expect(phoneWants(cleanPhone({ picture: PIC, slot }))).toMatch(/screen/)
  })
  it('drops a glass that is not four corners, or has no picture', () => {
    expect(cleanPhone({ picture: PIC, slot: [1, 2, 3] }).slot).toBeNull()
    expect(cleanPhone({ slot }).slot).toBeNull()
  })
  it('keeps the glass and the name in the store', () => {
    expect(readSlotTag(['x', slotTag([15.26, -3.5, 35.62, 15.71, 32.56, 51.66, 12.11, 50.65])])).toEqual([15.26, -3.5, 35.62, 15.71, 32.56, 51.66, 12.11, 50.65])
    expect(readSlotTag(['hidden'])).toBeUndefined()
    expect(readAssetName(`f/${assetName('For you', 'Ask MYRA', 'ab1')}`)).toEqual({ group: 'For you', label: 'Ask MYRA' })
  })
})

describe('caption ideas', () => {
  it('keeps whole new ones only, in MYRA\u2019s lettering', () => {
    const raw = 'Here: ' + JSON.stringify({ ideas: [{ title: 'Start here', small: 'ask myra', caption: 'Myra finds it \u2014 fast.' }, { title: 'SEEN', small: '', caption: 'x' }, { title: 'No caption' }] })
    expect(readIdeas(raw, ['seen'])).toEqual([{ title: 'START HERE', small: 'ASK MYRA', caption: 'MYRA finds it, fast.' }])
    expect(readIdeas('sorry', [])).toEqual([])
  })
})

describe('drawing', () => {
  it('leaves the photograph alone and puts the chosen screen in, on top or behind the hand', async () => {
    const sharp = await loadSharp()
    const flat = (w: number, h: number, c: string) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).png().toBuffer()
    const hole = await sharp(await flat(1080, 1350, '#406080')).ensureAlpha().composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="324" height="810"><rect width="324" height="810" fill="#fff"/></svg>'), left: 324, top: 270, blend: 'dest-out' }]).png().toBuffer()
    const files: [string, Buffer][] = [['/a.jpg', await flat(1080, 1500, '#406080')], ['/s.jpg', await flat(858, 1865, '#e02020')], ['/h.png', hole]]
    vi.stubGlobal('fetch', async (u: string) => new Response(new Uint8Array(files.find(([n]) => String(u).endsWith(n))![1])))
    const at = async (jpg: Buffer, x: number, y: number) => Array.from((await sharp(jpg).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer()) as Buffer)
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 12)
    const over = await composePhone(cleanPhone({ picture: PIC, screen: SCREEN, x: 50, y: 10, size: 32 }))
    expect(await sharp(over).metadata()).toMatchObject({ width: 1080, height: 1350, format: 'jpeg' })
    expect(near(await at(over, 540, 500), [224, 32, 32])).toBe(true)
    expect(near(await at(over, 60, 1320), [64, 96, 128])).toBe(true)
    // A headline over the top of the phone sends the phone down: the ground, not the screen, is under the words.
    const pushed = await composePhone(cleanPhone({ screen: SCREEN, ground: 'grey', big: true, title: 'ONE / TWO / THREE', small: 'MORE', wordsX: 8.3, wordsY: 6.5, x: 50, y: 20, size: 57 }))
    expect(near(await at(pushed, 800, 420), [232, 233, 236])).toBe(true)
    // That ground is the MYRA silver: pale at the top, deeper at the foot.
    expect((await at(pushed, 20, 4)).every((v, i) => Math.abs(v - [241, 242, 244][i]) < 4)).toBe(true)
    expect((await at(pushed, 20, 1345)).every((v, i) => Math.abs(v - [211, 213, 217][i]) < 4)).toBe(true)
    expect(near(await at(pushed, 540, 1200), [224, 32, 32])).toBe(true)
    const held = await composePhone(cleanPhone({ picture: HELD, screen: SCREEN, slot }))
    expect(near(await at(held, 486, 700), [224 * 0.94, 32 * 0.94, 32 * 0.94])).toBe(true)
    expect(near(await at(held, 200, 700), [64, 96, 128])).toBe(true)
    // BEST SPOT: words leave a half black, half white foot for the plain top.
    files[0][1] = await sharp(await flat(1080, 1350, '#f4f4f4')).composite([{ input: await flat(400, 400, '#080808'), left: 0, top: 950 }]).png().toBuffer()
    const other = PIC.replace('v1/a.jpg', 'v2/a.jpg')
    const page = { picture: other, title: 'SOME LONGER WORDS HERE', small: '', ink: 'auto', wordsX: 8.3, wordsY: 86.5 }
    const dark = async (jpg: Buffer) => (await sharp(await sharp(jpg).extract({ left: 90, top: 80, width: 400, height: 50 }).png().toBuffer()).stats()).channels[0].min
    expect(await dark(await composePhone(cleanPhone(page)))).toBeGreaterThan(200)
    expect(await dark(await composePhone(cleanPhone({ ...page, best: true })))).toBeLessThan(60)
    vi.unstubAllGlobals()
  })
})

describe('the logo on a phone page', () => {
  it('takes a corner clear of the phone and the words, and stays off pages saved without it', async () => {
    expect(cleanPhone({ screen: SCREEN }).logo).toBe('none')
    const sharp = await loadSharp()
    const flat = await sharp({ create: { width: 858, height: 1865, channels: 3, background: '#202020' } }).png().toBuffer()
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(flat)))
    // The phone fills the top left and the words the foot's left, so the logo goes top right.
    const jpg = await composePhone(cleanPhone({ screen: SCREEN.replace(/v\d+/, 'v77'), ground: 'black', title: 'WORDS', small: '', wordsX: 8.3, wordsY: 90, x: 21, y: 3, size: 32, logo: 'small' }))
    const max = async (left: number, top: number) => (await sharp(await sharp(jpg).extract({ left, top, width: 170, height: 70 }).png().toBuffer()).greyscale().stats()).channels[0].max
    expect(await max(860, 65)).toBeGreaterThan(240)
    expect(await max(860, 1220)).toBeLessThan(60)
    vi.unstubAllGlobals()
  })
})

describe('a picture with words', () => {
  it('never takes a phone, and centred words are not also "best spot"', () => {
    const p = cleanPhone({ art: true, picture: PIC, screen: SCREEN, slot, best: true, centre: true, logo: 'huge', logoY: 500 })
    expect(p).toMatchObject({ art: true, screen: null, slot: null, best: false, centre: true, logo: 'none', logoY: 95 })
    expect(cleanPhone(p)).toEqual(p)
    expect(phoneWants(cleanPhone({ art: true }))).toMatch(/picture/)
  })
  it('draws the logo where it is put and leaves the rest of the picture alone', async () => {
    const sharp = await loadSharp()
    const flat = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: '#303030' } }).png().toBuffer()
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(flat)))
    const jpg = await composePhone(cleanPhone({ art: true, picture: 'https://res.cloudinary.com/x/image/upload/v1/dark.jpg', logo: 'big', logoY: 25 }))
    const brightest = async (top: number) => (await sharp(await sharp(jpg).extract({ left: 0, top, width: 1080, height: 300 }).png().toBuffer()).greyscale().stats()).channels[0].max
    expect(await brightest(190)).toBeGreaterThan(240)
    expect(await brightest(700)).toBeLessThan(70)
    vi.unstubAllGlobals()
  })
})

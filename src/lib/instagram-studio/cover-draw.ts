// INSTAGRAM STUDIO — drawing a COVER (see covers.ts). 1080 × 1350: the photograph, graded the
// way the feed is (a little grain, colour held back, blacks lifted), and the title over it in
// Archivo capitals, set by MYRA and never by a picture model, so the words are always exact.
//
// How the lettering is fitted: each line is drawn once, large, on its own (next/og), its ink
// measured, then brought to the size the layout wants and laid on the photograph. So a title
// always fills its measure exactly, whatever its letters, without a table of letter widths.
//
// The ink is white unless the photograph is pale where the words sit, then black (the grid's
// rule for grey); in between, the whole picture is dimmed a touch so white still holds.

import 'server-only'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { ImageResponse } from 'next/og'
import { siteUrl } from '@/lib/studio/email'
import { halves, lineBreaks, type PostCover } from './covers'

const W = 1080, H = 1350
/** The grid crops a cover's sides, so words keep clear of them. */
const SIDE = 90
const BOLD = 800, MEDIUM = 500
const FONTS = [
  { file: 'Archivo-ExtraBold.woff', weight: BOLD as 800 },
  { file: 'Archivo-Medium.woff', weight: MEDIUM as 500 },
]

type Sharp = typeof import('sharp')['default']
type Layer = { input: Buffer; left: number; top: number }
/** sharp, however this runtime hands it over (Next, or a script under jiti). */
export async function loadSharp(): Promise<Sharp> {
  const m: any = await import('sharp')
  return typeof m.default === 'function' ? m.default : typeof m === 'function' ? m : m.default?.default
}
type Box = { left: number; top: number; width: number; height: number }

// ─── our own files ───────────────────────────────────────────────────────────

const assetCache = new Map<string, Buffer | null>()
async function loadAsset(rel: string): Promise<Buffer | null> {
  if (assetCache.has(rel)) return assetCache.get(rel) ?? null
  let data: Buffer | null = null
  try { data = await readFile(path.join(process.cwd(), 'public', rel)) } catch { /* not on this machine's disk */ }
  if (!data) {
    try {
      const res = await fetch(siteUrl(`/${rel}`), { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
      if (res.ok) data = Buffer.from(await res.arrayBuffer())
    } catch { /* the caller says what is missing */ }
  }
  if (data) assetCache.set(rel, data)
  return data
}

let fontsLoaded: Promise<{ name: string; data: ArrayBuffer; weight: 800 | 500; style: 'normal' }[]> | null = null
function fonts() {
  fontsLoaded ??= (async () => {
    const loaded = await Promise.all(FONTS.map(async (f) => ({ ...f, data: await loadAsset(`fonts/${f.file}`) })))
    if (loaded.some((f) => !f.data)) throw new Error('The Archivo lettering could not be read, so the cover was not drawn. Try again')
    return loaded.map((f) => ({ name: 'Archivo', data: new Uint8Array(f.data!).buffer as ArrayBuffer, weight: f.weight, style: 'normal' as const }))
  })().catch((err) => { fontsLoaded = null; throw err })
  return fontsLoaded
}

// ─── lettering ───────────────────────────────────────────────────────────────

/** A line of capitals drawn at REF px in white on nothing, cut to its ink left and right. */
interface Strip { png: Buffer; width: number; height: number }
const REF = 200
const BOX = Math.round(REF * 1.5)
const stripCache = new Map<string, Promise<Strip>>()

function strip(sharp: Sharp, text: string, weight: number, track: number): Promise<Strip> {
  const key = `${weight}|${track}|${text}`
  const cached = stripCache.get(key)
  if (cached) return cached
  const made = (async (): Promise<Strip> => {
    const pad = 60
    const width = Math.min(15_000, Math.ceil(Array.from(text).length * REF * (1.05 + Math.max(0, track))) + pad * 2 + REF)
    const el = h('div', { style: { display: 'flex', alignItems: 'center', width: '100%', height: '100%', paddingLeft: pad, fontFamily: 'Archivo', fontWeight: weight, fontSize: REF, lineHeight: 1, letterSpacing: REF * track, color: '#FFFFFF', whiteSpace: 'nowrap' } }, text)
    const png = Buffer.from(await new ImageResponse(el, { width, height: BOX, fonts: await fonts() }).arrayBuffer())
    // Where the ink starts and ends, left to right; the height stays the full line.
    const { info } = await sharp(png).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true })
    const left = Math.max(0, -(info.trimOffsetLeft ?? 0))
    const inkWidth = Math.max(1, Math.min(info.width, width - left))
    return { png: await sharp(png).extract({ left, top: 0, width: inkWidth, height: BOX }).png().toBuffer(), width: inkWidth, height: BOX }
  })()
  stripCache.set(key, made)
  if (stripCache.size > 400) stripCache.delete(stripCache.keys().next().value as string)
  made.catch(() => stripCache.delete(key))
  return made
}

/** Where a capital's top and foot fall inside a strip, as shares of the letter size. */
const capCache = new Map<number, Promise<{ top: number; height: number }>>()
function capOf(sharp: Sharp, weight: number) {
  let c = capCache.get(weight)
  if (!c) {
    c = (async () => {
      const s = await strip(sharp, 'H', weight, 0)
      const { info } = await sharp(s.png).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true })
      return { top: -(info.trimOffsetTop ?? 0) / REF, height: info.height / REF }
    })()
    capCache.set(weight, c)
  }
  return c
}

interface Line { text: string; weight: number; track: number; size: number; strip: Strip; cap: { top: number; height: number } }
const widthAt = (s: Strip, size: number) => (s.width * size) / REF

async function line(sharp: Sharp, text: string, weight: number, track: number, size: number): Promise<Line> {
  return { text, weight, track, size, strip: await strip(sharp, text, weight, track), cap: await capOf(sharp, weight) }
}

/** The largest size (up to `max`) at which every one of these lines is within `measure`. */
const fit = (strips: Strip[], measure: number, max: number) => Math.floor(Math.min(max, ...strips.map((s) => (measure * REF) / s.width)))

type Placed = { layer: Layer; box: Box }
/** Lay a line down by the top of its capitals. `x` is its left edge, centre or right edge. */
async function place(sharp: Sharp, l: Line, x: number, capTop: number, align: 'left' | 'centre' | 'right'): Promise<Placed> {
  const scale = l.size / REF
  const width = Math.max(1, Math.round(l.strip.width * scale)), height = Math.max(1, Math.round(l.strip.height * scale))
  const left = Math.round(align === 'left' ? x : align === 'centre' ? x - width / 2 : x - width)
  const top = Math.round(capTop - l.cap.top * l.size)
  const input = await sharp(l.strip.png).resize({ width, height, fit: 'fill' }).png().toBuffer()
  return { layer: { input, left, top }, box: { left, top: Math.round(capTop), width, height: Math.round(l.cap.height * l.size) } }
}

// ─── the photograph ──────────────────────────────────────────────────────────

const photoCache = new Map<string, Promise<Buffer>>()
/** Only ever fetched from an https address; remembered a while, as five covers share a picture. */
function fetchPhoto(url: string): Promise<Buffer> {
  const cached = photoCache.get(url)
  if (cached) return cached
  const got = (async () => {
    if (!/^https:\/\//i.test(url)) throw new Error('Choose a picture for the cover first')
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error('The cover picture could not be read')
    return Buffer.from(await res.arrayBuffer())
  })()
  photoCache.set(url, got)
  if (photoCache.size > 24) photoCache.delete(photoCache.keys().next().value as string)
  got.catch(() => photoCache.delete(url))
  return got
}

const svg = (inner: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${inner}</svg>`)

/** WHOLE OUTFIT: the wall added above her head and the floor under her shoes, so the small line and the logo sit on neither. */
const FULL_ROOM = { top: 84, bottom: 104 }
/** How even an edge of the photograph must be (the spread of its tones, 0 to 255) to count as plain wall or floor. */
const PLAIN_EDGE = 18

/** The picture filling the cover, graded like the feed. `close` comes in on her top half; `full` keeps her head to toe. */
async function photograph(sharp: Sharp, cover: PostCover, bytes?: Buffer): Promise<Buffer> {
  const input = bytes ?? (await fetchPhoto(cover.photo))
  // A sharp pipeline is one picture: each cut or fit of the photograph starts from the file again.
  const fresh = () => sharp(input).rotate()
  const src = fresh()
  const meta = await src.metadata()
  if (!meta.width || !meta.height) throw new Error('The cover picture could not be read')
  let img = src
  if (cover.crop === 'close') {
    // The crop does the styling: collar to hip, the face often out of frame.
    const zoom = 1.75
    const ratio = W / H
    let cw = meta.width / zoom, ch = cw / ratio
    if (ch > meta.height / 1.2) { ch = meta.height / 1.2; cw = ch * ratio }
    const left = Math.round(Math.min(Math.max(0, meta.width * 0.5 - cw / 2), meta.width - cw))
    const top = Math.round(Math.min(Math.max(0, meta.height * 0.4 - ch / 2), meta.height - ch))
    img = src.extract({ left, top, width: Math.floor(cw), height: Math.floor(ch) })
  }
  let framed = img.resize(W, H, { fit: 'cover', position: 'centre' })
  if (cover.crop === 'full' && meta.width / meta.height < W / H) {
    // A photograph taller than the cover: nothing of her is cut. Her photograph is framed tight,
    // head near the top edge and shoes at the bottom, which is where the small line and the logo
    // go: so she is set a little smaller, with wall added above her and floor below (FULL_ROOM),
    // and the words clear her head and her shoes. The photograph's own edges are drawn out to
    // make the room, which keeps a studio wall and the line of the floor level (mirroring left
    // a crease where the light falls off). An edge that is not plain wall or floor (a photograph
    // that already cuts into her) is left where it is: drawn out, it would smear.
    const plain = async (top: number) => {
      const rows = Math.max(2, Math.round(meta.height! * 0.006))
      // stats() reads the file as it came, not the strip cut from it: the strip is made first.
      const strip = await fresh().extract({ left: 0, top: top ? meta.height! - rows : 0, width: meta.width!, height: rows }).png().toBuffer()
      const { channels } = await sharp(strip).stats()
      return channels.slice(0, 3).every((c) => c.stdev < PLAIN_EDGE)
    }
    const [wall, floor] = await Promise.all([plain(0), plain(1)])
    const top = wall ? FULL_ROOM.top : 0, bottom = floor ? FULL_ROOM.bottom : 0
    const height = H - top - bottom
    const width = Math.min(W, Math.round((height * meta.width) / meta.height))
    const side = W - width
    const tall = await fresh().resize(width, height, { fit: 'fill' }).toBuffer()
    framed = sharp(tall).extend({ top, bottom, left: Math.floor(side / 2), right: Math.ceil(side / 2), extendWith: 'copy' })
  }
  const filled = await framed.modulate({ saturation: 0.9 }).linear(0.95, 9).removeAlpha().toBuffer()
  const grain = await sharp({ create: { width: W, height: H, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 11 } } }).greyscale().png().toBuffer()
  return sharp(filled).composite([{ input: grain, blend: 'soft-light' }]).png().toBuffer()
}

/** How bright the photograph is under these boxes, 0 (black) to 255. */
async function brightness(sharp: Sharp, photo: Buffer, boxes: Box[]): Promise<number> {
  let sum = 0, area = 0
  for (const b of boxes) {
    const left = Math.max(0, Math.min(W - 2, b.left)), top = Math.max(0, Math.min(H - 2, b.top))
    const width = Math.max(1, Math.min(W - left, b.width)), height = Math.max(1, Math.min(H - top, b.height))
    const { channels } = await sharp(photo).extract({ left, top, width, height }).greyscale().stats()
    sum += channels[0].mean * width * height
    area += width * height
  }
  return area ? sum / area : 0
}

// ─── the five layouts ────────────────────────────────────────────────────────

const KICKER = { size: 30, track: 0.22 }

/** The title on up to three lines at the largest size that fits: fewer lines win a near tie. */
async function stacked(sharp: Sharp, title: string, weight: number, track: number, measure: number, max: number, most: number): Promise<Line[]> {
  let best: { lines: string[]; size: number } | null = null
  for (const lines of lineBreaks(title, most)) {
    const strips = await Promise.all(lines.map((t) => strip(sharp, t, weight, track)))
    const size = fit(strips, measure, max)
    // A title on fewer lines reads faster: another line has to earn at least a third more size.
    if (!best || size > best.size * (lines.length > best.lines.length ? 1.35 : 1)) best = { lines, size }
  }
  if (!best) return []
  return Promise.all(best.lines.map((t) => line(sharp, t, weight, track, best!.size)))
}

async function layout(sharp: Sharp, cover: PostCover): Promise<{ words: Placed[]; logo: { height: number; centreX: number; top: number } | null }> {
  const title = cover.title.toUpperCase()
  const kicker = cover.kicker?.toUpperCase() ?? ''
  const words: Placed[] = []
  const put = async (l: Line, x: number, capTop: number, align: 'left' | 'centre' | 'right') => { words.push(await place(sharp, l, x, capTop, align)) }
  const kick = (size = KICKER.size, track = KICKER.track) => (kicker ? line(sharp, kicker, MEDIUM, track, size) : null)
  let logo: { height: number; centreX: number; top: number } | null = null
  const footLogo = { height: 40, centreX: W / 2, top: H - 84 - 40 }
  const topLogo = { height: 36, centreX: W / 2, top: 84 }

  if (cover.layout === 'centre') {
    const lines = await stacked(sharp, title, BOLD, -0.01, W - SIDE * 2 - 40, 156, 3)
    const size = lines[0]?.size ?? 0
    const capH = (lines[0]?.cap.height ?? 0.7) * size
    const pitch = capH + size * 0.2
    const block = lines.length ? capH + (lines.length - 1) * pitch : 0
    const k = await kick()
    const kH = k ? k.cap.height * k.size + 34 : 0
    const top = cover.place === 'top' ? 132 + kH : cover.place === 'low' ? H - 168 - block : Math.round(H * 0.56 - block / 2)
    if (k) await put(k, W / 2, top - kH, 'centre')
    for (let i = 0; i < lines.length; i++) await put(lines[i], W / 2, top + i * pitch, 'centre')
    if (cover.logo) logo = cover.place === 'low' ? topLogo : footLogo
  }

  if (cover.layout === 'split') {
    // One word: the small line takes the top at the same size, so the pair still frames her.
    const [a, b] = title.includes(' ') ? halves(title) : kicker ? [kicker, title] : [title, '']
    const strips = await Promise.all([a, b].filter(Boolean).map((t) => strip(sharp, t, BOLD, -0.01)))
    const size = fit(strips, W - SIDE * 2, 200)
    const top = await line(sharp, a, BOLD, -0.01, size)
    await put(top, W / 2, 104, 'centre')
    if (b) {
      const foot = await line(sharp, b, BOLD, -0.01, size)
      await put(foot, W / 2, H - 104 - foot.cap.height * size, 'centre')
    }
    // No small line here: under the top word it would sit on her face.
  }

  if (cover.layout === 'across') {
    const [a, b] = title.includes(' ') ? halves(title) : kicker ? [kicker, title] : [title, '']
    const gap = 250
    const half = (W - gap) / 2 - 64
    const strips = await Promise.all([a, b].filter(Boolean).map((t) => strip(sharp, t, MEDIUM, 0.05)))
    const size = fit(strips, b ? half : W - SIDE * 2, 92)
    const left = await line(sharp, a, MEDIUM, 0.05, size)
    const capTop = Math.round(H * 0.47 - (left.cap.height * size) / 2)
    if (b) {
      await put(left, W / 2 - gap / 2, capTop, 'right')
      await put(await line(sharp, b, MEDIUM, 0.05, size), W / 2 + gap / 2, capTop, 'left')
    } else await put(left, W / 2, capTop, 'centre')
    const k = title.includes(' ') ? await kick(26) : null
    if (k) await put(k, W / 2, H - 92 - k.cap.height * k.size, 'centre')
    if (cover.logo) logo = topLogo
  }

  if (cover.layout === 'tiers') {
    const k = await kick(32, 0.2)
    if (k) await put(k, W / 2, 108, 'centre')
    const lines = await stacked(sharp, title, MEDIUM, 0.2, W - SIDE * 2, 108, 2)
    const size = lines[0]?.size ?? 0
    const capH = (lines[0]?.cap.height ?? 0.7) * size
    const pitch = capH + size * 0.42
    const block = lines.length ? capH + (lines.length - 1) * pitch : 0
    const top = cover.place === 'top' ? 280 : cover.place === 'low' ? H - 300 - block : Math.round(H * 0.5 - block / 2)
    for (let i = 0; i < lines.length; i++) await put(lines[i], W / 2, top + i * pitch, 'centre')
    if (cover.logo) logo = footLogo
  }

  if (cover.layout === 'corner') {
    const k = await kick(24, 0.16)
    const t = await line(sharp, title, BOLD, 0.07, 54)
    const tW = widthAt(t.strip, t.size)
    const base = H - 92
    const room = W - SIDE * 2 - (k ? widthAt(k.strip, k.size) + 60 : 0)
    if (tW <= room) {
      // Her reference: the name low and right, a quiet line level with it on the left.
      await put(t, W - SIDE, base - t.cap.height * t.size, 'right')
      if (k) await put(k, SIDE, base - k.cap.height * k.size, 'left')
    } else {
      // Too long for one line beside the small one: the grid's label, stacked bottom left.
      const lines = await stacked(sharp, title, BOLD, 0.07, W - SIDE * 2, 54, 3)
      const size = lines[0]?.size ?? 54
      const capH = (lines[0]?.cap.height ?? 0.7) * size
      const pitch = capH + size * 0.34
      const top = base - capH - (lines.length - 1) * pitch
      for (let i = 0; i < lines.length; i++) await put(lines[i], SIDE, top + i * pitch, 'left')
      if (k) await put(k, SIDE, top - 30 - k.cap.height * k.size, 'left')
    }
    if (cover.logo) logo = topLogo
  }

  return { words, logo }
}

/** The cover as a JPEG Instagram takes. Throws with a message she can read. `photoBytes` is
 *  for a picture already in hand (a file on disk), in place of fetching cover.photo. */
export async function composeCover(cover: PostCover, photoBytes?: Buffer): Promise<Buffer> {
  if (!cover.title.trim()) throw new Error('A cover needs its title')
  const sharp = await loadSharp()
  const [photo, set] = await Promise.all([photograph(sharp, cover, photoBytes), layout(sharp, cover)])

  const boxes = set.words.map((w) => w.box)
  const logoFile = set.logo ? await loadAsset('myra-logo-white.png') : null
  let logoLayer: Layer | null = null
  if (set.logo && logoFile) {
    const made = await sharp(logoFile).trim().resize({ height: set.logo.height }).png().toBuffer({ resolveWithObject: true })
    logoLayer = { input: made.data, left: Math.round(set.logo.centreX - made.info.width / 2), top: set.logo.top }
    boxes.push({ left: logoLayer.left, top: logoLayer.top, width: made.info.width, height: made.info.height })
  }

  const lum = await brightness(sharp, photo, boxes)
  const black = cover.ink === 'black' || (cover.ink === 'auto' && lum > 192)
  // White over a mid-bright wall: the whole picture comes down a little, never a box or a band.
  const dim = black ? 0 : Math.max(0, Math.min(0.3, ((lum - 92) / 100) * 0.3))

  const inked = async (l: Layer): Promise<Layer> => (black ? { ...l, input: await sharp(l.input).linear([0, 0, 0], [17, 17, 17]).png().toBuffer() } : l)
  const layers: Layer[] = []
  if (dim > 0.01) layers.push({ input: svg(`<rect width="100%" height="100%" fill="#000" fill-opacity="${dim.toFixed(3)}"/>`), left: 0, top: 0 })
  for (const w of set.words) layers.push(await inked(w.layer))
  if (logoLayer) layers.push(await inked(logoLayer))

  return sharp(photo).composite(layers).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()
}

// The same lettering and files for the studio's other drawn pictures (layout-draw.ts), so
// every word MYRA sets on a post is cut from one fount in one way.
export { line as letterLine, place as placeLine, widthAt as lineWidth, loadAsset as loadOwnFile }
export type { Line as LetterLine, Layer as DrawLayer, Box as DrawBox, Sharp as SharpLib }

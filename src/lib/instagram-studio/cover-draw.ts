// INSTAGRAM STUDIO — drawing a COVER (see covers.ts). 1080 × 1350: the photograph, framed and
// graded the way the feed is (a little grain, colour held back, blacks lifted), and then the
// words, which are the templates' own lockups (layout-draw.ts coverWords): the same sizes of
// Archivo, the same margins, the logo the same width in the same corner as her template slides.
// The words are set by MYRA and never by a picture model, so they are always exact.
//
// How the lettering is fitted: each line is drawn once, large, on its own (next/og), its ink
// measured, then brought to the size the lockup wants and laid on the photograph.

import 'server-only'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { ImageResponse } from 'next/og'
import { siteUrl } from '@/lib/studio/email'
import type { PostCover } from './covers'

const W = 1080, H = 1350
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

/** A take can be 4600px tall and 20MB; a cover is drawn from no more than 2000 across. */
const sized = (url: string) => (/^https:\/\/cdn\.shopify\.com\//.test(url)
  ? `${url.split('?')[0]}?width=2000`
  : url.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, '$1w_2000,c_limit,f_jpg,q_92/'))

const photoCache = new Map<string, Promise<Buffer>>()
/** Only ever fetched from an https address; remembered a while, as five covers share a picture. */
function fetchPhoto(url: string): Promise<Buffer> {
  const cached = photoCache.get(url)
  if (cached) return cached
  const got = (async () => {
    if (!/^https:\/\//i.test(url)) throw new Error('Choose a picture for the cover first')
    const res = await fetch(sized(url), { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error('The cover picture could not be read')
    return Buffer.from(await res.arrayBuffer())
  })()
  photoCache.set(url, got)
  if (photoCache.size > 24) photoCache.delete(photoCache.keys().next().value as string)
  got.catch(() => photoCache.delete(url))
  return got
}

/** WHOLE OUTFIT: the wall added above her head and the floor under her shoes, so her shoes stand clear above the two lines at the foot (the label's small line is at 1197) and her head below the logo's line. */
const FULL_ROOM = { top: 60, bottom: 150 }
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
    // A side is wall when it does not change as it comes in from the edge: the outermost strip
    // against the one beside it, each read as a column of tones.
    const column = (left: number, w: number) => fresh().extract({ left, top: 0, width: w, height: meta.height! }).greyscale().resize(1, 48, { fit: 'fill' }).raw().toBuffer()
    const still = async (right: boolean) => {
      const w = Math.max(2, Math.round(meta.width! * 0.02))
      const [outer, inner] = await Promise.all([column(right ? meta.width! - w : 0, w), column(right ? meta.width! - w * 2 : w, w)])
      let sum = 0
      for (let i = 0; i < outer.length; i++) sum += Math.abs(outer[i] - inner[i])
      return sum / outer.length < 5
    }
    const [wall, floor, leftWall, rightWall] = await Promise.all([plain(0), plain(1), still(false), still(true)])
    const top = wall ? FULL_ROOM.top : 0, bottom = floor ? FULL_ROOM.bottom : 0
    const height = H - top - bottom
    const width = Math.min(W, Math.round((height * meta.width) / meta.height))
    const side = W - width
    const tall = await fresh().resize(width, height, { fit: 'fill' }).removeAlpha().png().toBuffer()
    const left = Math.floor(side / 2), right = Math.ceil(side / 2)
    if (!(leftWall && rightWall)) {
      // A room (a cover photograph: panelling, a window) would smear if its edge were drawn
      // out, so it is carried on in reflection instead.
      const stood = top || bottom ? await sharp(tall).extend({ top, bottom, extendWith: 'copy' }).png().toBuffer() : tall
      framed = sharp(stood).extend({ left, right, extendWith: 'mirror' })
    } else {
      // A plain wall is drawn out from its edge. Two things gave the join away: the grain (one
      // speck drawn out is a streak), so the room is made from the photograph smoothed, with the
      // photograph itself laid back over it; and the light, which falls away towards a studio
      // photograph's edges and then stopped dead, so it is carried on falling at the same rate.
      const soft = await sharp(tall).blur(6).png().toBuffer()
      const stood = top || bottom ? await sharp(soft).extend({ top, bottom, extendWith: 'copy' }).png().toBuffer() : soft
      const room = await sharp(stood).extend({ left, right, extendWith: 'copy' }).png().toBuffer()
      const tone = async (x: number, y: number, w: number, h: number) => (await sharp(await sharp(soft).extract({ left: Math.round(x), top: Math.round(y), width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }).greyscale().png().toBuffer()).stats()).channels[0].mean
      // How far the light falls over `reach` pixels in from an edge, read on the wall (clear of her).
      const reachX = width * 0.06, reachY = height * 0.05
      const [l0, l1, r0, r1, t0, t1] = await Promise.all([
        tone(0, height * 0.15, 4, height * 0.5), tone(reachX, height * 0.15, 4, height * 0.5),
        tone(width - 4, height * 0.15, 4, height * 0.5), tone(width - 4 - reachX, height * 0.15, 4, height * 0.5),
        tone(width * 0.04, 0, width * 0.22, 4), tone(width * 0.04, reachY, width * 0.22, 4),
      ])
      // The shade at the picture's outer edge that carries that fall on across the room: 0 to 0.22.
      const shade = (edge: number, inside: number, reach: number, room: number) => Math.max(0, Math.min(0.22, (((inside - edge) / reach) * room) / Math.max(60, edge)))
      const fall = (x1: number, y1: number, x2: number, y2: number, box: string, a: number, id: string) => (a > 0.01
        ? `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${a.toFixed(3)}"/></linearGradient></defs><rect ${box} fill="url(#${id})"/>`
        : '')
      const falls = [
        left ? fall(left, 0, 0, 0, `x="0" y="0" width="${left}" height="${H}"`, shade(l0, l1, reachX, left), 'l') : '',
        right ? fall(W - right, 0, W, 0, `x="${W - right}" y="0" width="${right}" height="${H}"`, shade(r0, r1, reachX, right), 'r') : '',
        top ? fall(0, top, 0, 0, `x="0" y="0" width="${W}" height="${top}"`, shade(t0, t1, reachY, top), 't') : '',
      ].join('')
      framed = sharp(room).composite([
        ...(falls ? [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${falls}</svg>`), left: 0, top: 0 }] : []),
        { input: tall, left, top },
      ])
    }
  }
  // The framing is finished before the grade: in one pipeline sharp would grade first and lay the photograph over after.
  const filled = await sharp(await framed.png().toBuffer()).modulate({ saturation: 0.9 }).linear(0.95, 9).removeAlpha().toBuffer()
  const grain = await sharp({ create: { width: W, height: H, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 11 } } }).greyscale().png().toBuffer()
  return sharp(filled).composite([{ input: grain, blend: 'soft-light' }]).png().toBuffer()
}

// ─── the cover ───────────────────────────────────────────────────────────────

/** The cover as a JPEG Instagram takes. Throws with a message she can read. `photoBytes` is
 *  for a picture already in hand (a file on disk), in place of fetching cover.photo. */
export async function composeCover(cover: PostCover, photoBytes?: Buffer): Promise<Buffer> {
  if (!cover.title.trim()) throw new Error('A cover needs its title')
  const sharp = await loadSharp()
  const photo = await photograph(sharp, cover, photoBytes)
  // The words are the templates' own lockups, so a cover and the slides after it are one hand.
  // (Asked for here, not at the top: that file takes its lettering from this one.)
  const { coverWords } = await import('./layout-draw')
  return coverWords(sharp, cover.layout, photo, cover.title, cover.kicker, cover.logo)
}

// The same lettering and files for the studio's other drawn pictures (layout-draw.ts), so
// every word MYRA sets on a post is cut from one fount in one way.
export { line as letterLine, place as placeLine, widthAt as lineWidth, loadAsset as loadOwnFile, photograph as coverPhotograph }
export type { Line as LetterLine, Layer as DrawLayer, Box as DrawBox, Sharp as SharpLib }

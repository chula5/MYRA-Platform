// INSTAGRAM STUDIO — drawing a READY TEMPLATE (see layouts.ts). 1080 × 1350.
//
// Every measure below was read off the pictures Chloe sent (2026-12-21), so a drawn post sits
// where hers did: the same margins, the same sizes of Archivo, the logo the same width in the
// same corner. Three kinds of layout:
//
//   on a ground        photographs set as tiles on the feed's off-white, words beside them
//   on a photograph    the photograph fills the picture, the words go over it in white
//   on a backdrop      one of her own photographs with its old pictures cut out (the Polaroid
//                      on its paper, the fold-out strips, the phone in a hand, the binder
//                      page): ours are slid in behind, bent to the same angle, so the paper's
//                      edges, shadows and fingers stay exactly as they were photographed
//
// Photographs are never redrawn, only cropped; a little grain and the feed's grade are laid
// over them the way the covers do it. Nothing here is generated.

import 'server-only'
import { fitTitle } from './app-views'
import { coverPhotograph, letterLine, lineWidth, loadOwnFile, loadSharp, placeLine, type DrawBox, type DrawLayer, type LetterLine, type SharpLib } from './cover-draw'
import { WARDROBE_POST, isSavedScreen, layoutDef, printPrice, shortName, type LayoutPiece, type PhoneScreen, type PostLayout } from './layouts'
import { silverSvg } from './silver'

const W = 1080, H = 1350
const BOLD = 800, MEDIUM = 500
const INK = '#111111', WHITE = '#FFFFFF', BLACK = '#000000'
/** The feed's rose (myra-grid-identity), for the Polaroid's line. */
const ROSE = '#B46E69'
/** The off-white the grids sit on. */
const GROUND = '#FBFBFA'
/** The grid's label: 47px, tracked 8 hundredths, 1.3 apart (her cover spec). */
const LABEL = 47, LABEL_TRACK = 0.08
const SIDE = 90

type Sharp = SharpLib
type Layer = DrawLayer
type Box = DrawBox
type Pt = [number, number]
type Rect = { x: number; y: number; w: number; h: number }

// ─── files and photographs ───────────────────────────────────────────────────

async function own(rel: string, what: string): Promise<Buffer> {
  const file = await loadOwnFile(rel)
  if (!file) throw new Error(`${what} could not be read, so the picture was not drawn. Try again`)
  return file
}

/** A take can be 4600px tall and 20MB; nothing here is drawn from more than 2000 across. */
const sized = (url: string) => (/^https:\/\/cdn\.shopify\.com\//.test(url)
  ? `${url.split('?')[0]}?width=2000`
  : url.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, '$1w_2000,c_limit,f_jpg,q_92/'))

const photoCache = new Map<string, Promise<Buffer>>()
/** Only ever fetched from an https address; remembered a while, as a preview is drawn many times. */
function fetchPicture(url: string): Promise<Buffer> {
  const cached = photoCache.get(url)
  if (cached) return cached
  const got = (async () => {
    if (!/^https:\/\//i.test(url)) throw new Error('One of the pictures has no address')
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error('One of the pictures could not be read')
    return Buffer.from(await res.arrayBuffer())
  })()
  photoCache.set(url, got)
  if (photoCache.size > 60) photoCache.delete(photoCache.keys().next().value as string)
  got.catch(() => photoCache.delete(url))
  return got
}

/**
 * A photograph cut to fill w × h. Across, it keeps the middle (where she stands); down, when
 * it must lose some, it loses more from the foot than the head. `zoom` comes in on a part of
 * it: how much of the width is kept, and where the middle of that is.
 */
async function tile(sharp: Sharp, bytes: Buffer, w: number, h: number, opts: { zoom?: { keep: number; cx: number; cy: number }; blur?: number; plain?: boolean; head?: number } = {}): Promise<Buffer> {
  const turned = await sharp(bytes).rotate().toBuffer({ resolveWithObject: true })
  const mw = turned.info.width, mh = turned.info.height
  const slot = w / h
  let cw = mw, ch = mh, left = 0, top = 0
  if (mw / mh > slot) { cw = mh * slot; left = (mw - cw) / 2 } else { ch = mw / slot; top = (mh - ch) * (opts.head ?? 0.28) }
  if (opts.zoom) {
    const zw = cw * opts.zoom.keep, zh = zw / slot
    left = Math.min(Math.max(0, left + cw * opts.zoom.cx - zw / 2), mw - zw)
    top = Math.min(Math.max(0, top + ch * opts.zoom.cy - zh / 2), mh - zh)
    cw = zw; ch = zh
  }
  let img = sharp(turned.data).extract({ left: Math.round(left), top: Math.round(top), width: Math.max(1, Math.floor(cw)), height: Math.max(1, Math.floor(ch)) }).resize(w, h, { fit: 'fill' })
  if (opts.blur) img = img.blur(opts.blur)
  // The feed's grade, as on the covers: colour held back a little, blacks lifted.
  if (!opts.plain) img = img.modulate({ saturation: 0.9 }).linear(0.95, 9)
  return img.removeAlpha().png().toBuffer()
}

const svg = (inner: string, w = W, h = H) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inner}</svg>`)

async function rounded(sharp: Sharp, png: Buffer, w: number, h: number, r: number): Promise<Buffer> {
  return sharp(png).ensureAlpha().composite([{ input: svg(`<rect width="${w}" height="${h}" rx="${r}" ry="${r}" fill="#fff"/>`, w, h), blend: 'dest-in' }]).png().toBuffer()
}

/** Film grain over a picture, as the feed has it. */
async function grained(sharp: Sharp, picture: Buffer, sigma = 11): Promise<Buffer> {
  const grain = await sharp({ create: { width: W, height: H, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma } } }).greyscale().png().toBuffer()
  return sharp(picture).composite([{ input: grain, blend: 'soft-light' }]).removeAlpha().png().toBuffer()
}

const canvas = (sharp: Sharp, colour: string) => sharp({ create: { width: W, height: H, channels: 3, background: colour } })

async function logo(sharp: Sharp, ink: 'black' | 'white', width: number): Promise<{ png: Buffer; width: number; height: number }> {
  const file = await own(ink === 'white' ? 'myra-logo-white.png' : 'myra-logo-black.png', 'The logo')
  const made = await sharp(file).trim().resize({ width }).png().toBuffer({ resolveWithObject: true })
  return { png: made.data, width: made.info.width, height: made.info.height }
}

/**
 * The logo laid on a photograph: white as her posts have it, black where the photograph is
 * too pale under it for white to be seen (a white studio wall).
 */
async function logoOn(sharp: Sharp, picture: Buffer, width: number, left: number, top: number): Promise<Layer> {
  const white = await logo(sharp, 'white', width)
  const lum = await brightness(sharp, picture, [{ left, top, width: white.width, height: white.height }])
  return { input: lum > 150 ? (await logo(sharp, 'black', width)).png : white.png, left, top }
}

// ─── lettering ───────────────────────────────────────────────────────────────

interface Word { text: string; weight: number; track: number; size: number; x: number; capTop: number; align: 'left' | 'centre' | 'right'; ink: string; max?: number; keepFoot?: boolean }

/** White lettering in another colour, by its own shape. */
async function inked(sharp: Sharp, png: Buffer, hex: string): Promise<Buffer> {
  if (hex === WHITE) return png
  const alpha = await sharp(png).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true })
  return sharp({ create: { width: alpha.info.width, height: alpha.info.height, channels: 3, background: hex } })
    .joinChannel(alpha.data, { raw: { width: alpha.info.width, height: alpha.info.height, channels: 1 } }).png().toBuffer()
}

/** One line of capitals, brought down in size if it is wider than `max`. */
async function word(sharp: Sharp, w: Word): Promise<{ layer: Layer; box: Box } | null> {
  const text = w.text.trim().toUpperCase()
  if (!text) return null
  let l: LetterLine = await letterLine(sharp, text, w.weight, w.track, w.size)
  let capTop = w.capTop
  const wide = lineWidth(l.strip, l.size)
  if (w.max && wide > w.max) {
    const size = Math.max(12, Math.floor((w.size * w.max) / wide))
    // The line keeps its foot where it was, so what is under it does not move.
    if (w.keepFoot !== false) capTop += l.cap.height * (w.size - size)
    l = { ...l, size }
  }
  const placed = await placeLine(sharp, l, w.x, capTop, w.align)
  return { layer: { ...placed.layer, input: await inked(sharp, placed.layer.input, w.ink) }, box: placed.box }
}

async function words(sharp: Sharp, list: Word[]): Promise<{ layers: Layer[]; boxes: Box[] }> {
  const made = (await Promise.all(list.map((w) => word(sharp, w)))).filter((p): p is { layer: Layer; box: Box } => !!p)
  return { layers: made.map((p) => p.layer), boxes: made.map((p) => p.box) }
}

/**
 * THE RULE (Chloe, 2026-12-24): the title, bold, goes on top; the small line, not bold, goes
 * under it. Never a thin line above a title ("the thin text above the text looks very
 * Claude-y… please make it a rule"). Every pair below was first set the other way up, read off
 * her reference pictures: this gives where the two go now. The title takes the top of the old
 * pair and the small line its foot, so the pair fills the same room and nothing around it
 * moves. With no small line the title stays at the foot, where it was.
 */
async function titleFirst(sharp: Sharp, small: { top: number; size: number }, title: { top: number; size: number }, hasSmall: boolean): Promise<{ title: number; small: number }> {
  if (!hasSmall) return { title: title.top, small: small.top }
  const [k, t] = await Promise.all([letterLine(sharp, 'H', MEDIUM, 0, small.size), letterLine(sharp, 'H', BOLD, 0, title.size)])
  return { title: small.top, small: Math.round(title.top + t.cap.height * title.size - k.cap.height * small.size) }
}

/** How bright a picture is under these boxes, 0 (black) to 255. */
async function brightness(sharp: Sharp, picture: Buffer, boxes: Box[]): Promise<number> {
  let sum = 0, area = 0
  for (const b of boxes) {
    const left = Math.max(0, Math.min(W - 2, b.left)), top = Math.max(0, Math.min(H - 2, b.top))
    const width = Math.max(1, Math.min(W - left, b.width)), height = Math.max(1, Math.min(H - top, b.height))
    // Cut out first: sharp's stats() reads the picture it was given, not the part asked for.
    const part = await sharp(picture).extract({ left, top, width, height }).greyscale().png().toBuffer()
    const { channels } = await sharp(part).stats()
    sum += channels[0].mean * width * height
    area += width * height
  }
  return area ? sum / area : 0
}

/**
 * THE RULE (Chloe, 2026-12-26): nothing dark is laid over a photograph for the words' sake.
 * "I like the images you chose and the lighting but not the dark hues… make sure none of the
 * cover photos have that." So the photograph stays as it was taken, and the words take the
 * ink that can be read on it. ONE ink for the whole lockup, white or pure black, never both:
 * letters that changed colour where they crossed from wall to cloth "look terrible, choose
 * one" (the same day). White where it holds from end to end (as her posts have it), and white
 * too whenever dark clothes lie under part of the words; black only on ground that is pale
 * all the way along. No fade, no veil, no shadow behind the words, and no second ink: do not
 * bring any of them back to rescue a line that crosses her. A different picture or lockup does that.
 */
const light = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const grounds = new WeakMap<Buffer, Promise<{ data: Buffer; step: number }>>()
/** The picture in greys, a little softened, so grain and a single thread do not count as ground. */
function groundOf(sharp: Sharp, picture: Buffer): Promise<{ data: Buffer; step: number }> {
  let got = grounds.get(picture)
  if (!got) grounds.set(picture, got = sharp(picture).greyscale().blur(6).raw().toBuffer({ resolveWithObject: true }).then((r) => ({ data: r.data, step: r.info.channels })))
  return got
}
/** One lockup's words on a photograph (1080 × 1350), in the one ink its ground asks for. */
async function wordsOn(sharp: Sharp, picture: Buffer, list: Word[]): Promise<{ layers: Layer[]; boxes: Box[] }> {
  const white = await words(sharp, list.map((w) => ({ ...w, ink: WHITE })))
  if (!white.layers.length) return white
  const [sheet, under] = await Promise.all([
    sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(white.layers).raw().toBuffer(),
    groundOf(sharp, picture),
  ])
  // What the words stand on, by how much of them stands on each grey.
  const seen = new Uint32Array(256)
  let n = 0
  for (let p = 0; p < W * H; p++) if (sheet[p * 4 + 3] > 40) { seen[under.data[p * under.step]]++; n++ }
  if (!n) return white
  const onWhite = (v: number) => 1.05 / (light(v) + 0.05), onBlack = (v: number) => (light(v) + 0.05) / 0.05
  const at = (share: number) => { let run = 0; for (let v = 0; v < 256; v++) { run += seen[v]; if (run >= n * share) return v } return 255 }
  // White wherever it holds from end to end (read against the palest ground, a stray speck left
  // out). Past that, black only where nothing dark lies under the words: when a title on a pale
  // wall crosses a black dress it is white, not black (Chloe, 2026-12-26, on THE GUEST LIST in
  // black over the dress: "should be white text obviously for this kind of thing as the dress is
  // black"). A boot under one letter is not a dress: a fifth of the words is
  // (THE GUEST LIST has 29% of its lettering on the dress, THE FUR TRIM 13% on a boot).
  const HOLDS = 3, DARK_SHARE = 0.2
  let dark = 0
  for (let v = 0; v < 256; v++) if (onBlack(v) < HOLDS) dark += seen[v]
  const black = onWhite(at(0.96)) < HOLDS && dark / n < DARK_SHARE
  return black ? words(sharp, list.map((w) => ({ ...w, ink: BLACK }))) : white
}

/**
 * The two lines her photograph posts carry bottom left: the title in ExtraBold and, under it,
 * the small line in Medium, both at the grid's label size. White where white can be read, black
 * where the photograph is pale under them; the photograph itself is never darkened (wordsOn).
 */
async function photoWords(sharp: Sharp, picture: Buffer, kicker: string | null, title: string, withLogo: boolean): Promise<Layer[]> {
  const at = await titleFirst(sharp, { top: 1197, size: LABEL }, { top: 1258, size: LABEL }, !!kicker?.trim())
  const set = await wordsOn(sharp, picture, [
    { text: title, weight: BOLD, track: LABEL_TRACK, size: LABEL, x: SIDE, capTop: at.title, align: 'left', ink: WHITE, max: W - SIDE * 2 },
    { text: kicker ?? '', weight: MEDIUM, track: LABEL_TRACK, size: LABEL, x: SIDE, capTop: at.small, align: 'left', ink: WHITE, max: W - SIDE * 2 },
  ])
  return [...(withLogo ? [await logoOn(sharp, picture, 150, SIDE, 73)] : []), ...set.layers]
}

const jpeg = (sharp: Sharp, picture: Buffer, layers: Layer[] = []) => sharp(picture).composite(layers).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()

// ─── bending a picture into a photographed window ────────────────────────────

/** The eight numbers that carry one four-cornered shape on to another. */
function homography(from: Pt[], to: Pt[]): number[] {
  const A: number[][] = [], b: number[] = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v)
  }
  for (let i = 0; i < 8; i++) {
    let p = i
    for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r
    ;[A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]
    for (let r = i + 1; r < 8; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i] }
  }
  const h = new Array(8).fill(0)
  for (let i = 7; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < 8; c++) s -= A[i][c] * h[c]; h[i] = s / A[i][i] }
  return h
}

/** A window's corners pushed out a little, so the picture runs under the backdrop's edge. */
function grown(quad: Pt[], by: number): Pt[] {
  const cx = quad.reduce((s, p) => s + p[0], 0) / 4, cy = quad.reduce((s, p) => s + p[1], 0) / 4
  return quad.map(([x, y]) => { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1; return [x + (dx / d) * by, y + (dy / d) * by] as Pt })
}

/**
 * Pictures laid into four-cornered windows (corners clockwise from top left), on a sheet the
 * size of the post that is see-through everywhere else. The backdrop goes over it.
 */
async function bent(sharp: Sharp, items: { png: Buffer; quad: Pt[] }[]): Promise<Buffer> {
  const out = Buffer.alloc(W * H * 4)
  for (const item of items) {
    const { data, info } = await sharp(item.png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const w = info.width, h = info.height
    const quad = grown(item.quad, 3)
    const m = homography(quad, [[0, 0], [w, 0], [w, h], [0, h]])
    const xs = quad.map((p) => p[0]), ys = quad.map((p) => p[1])
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)))
    const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = m[6] * x + m[7] * y + 1
      const u = (m[0] * x + m[1] * y + m[2]) / d - 0.5, v = (m[3] * x + m[4] * y + m[5]) / d - 0.5
      if (u < -1 || v < -1 || u > w || v > h) continue
      const cu = Math.min(w - 1.001, Math.max(0, u)), cv = Math.min(h - 1.001, Math.max(0, v))
      const ix = Math.floor(cu), iy = Math.floor(cv), fx = cu - ix, fy = cv - iy
      const a = (iy * w + ix) * 3, b2 = a + 3, c = a + w * 3, e = c + 3
      const o = (y * W + x) * 4
      for (let k = 0; k < 3; k++) out[o + k] = Math.round((data[a + k] * (1 - fx) + data[b2 + k] * fx) * (1 - fy) + (data[c + k] * (1 - fx) + data[e + k] * fx) * fy)
      out[o + 3] = 255
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()
}

/** How wide and tall a window is, to cut its picture the right shape before bending it. */
function sizeOf(quad: Pt[]): { w: number; h: number } {
  const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
  return { w: Math.round((d(quad[0], quad[1]) + d(quad[3], quad[2])) / 2), h: Math.round((d(quad[0], quad[3]) + d(quad[1], quad[2])) / 2) }
}

/** Ours behind hers: the pictures bent into the windows, grained, then her backdrop over them. */
async function onBackdrop(sharp: Sharp, backdrop: string, items: { png: Buffer; quad: Pt[] }[]): Promise<Buffer> {
  const [plate, sheet] = await Promise.all([own(`instagram/layouts/${backdrop}.webp`, 'The template\u2019s backdrop'), bent(sharp, items)])
  const under = await grained(sharp, await canvas(sharp, '#DDDDDB').composite([{ input: sheet, left: 0, top: 0 }]).png().toBuffer(), 13)
  return sharp(under).composite([{ input: plate, left: 0, top: 0 }]).removeAlpha().png().toBuffer()
}

// Where the windows are in her photographs, corners clockwise from top left.
const POLAROID: Pt[][] = [
  [[126, 313], [466, 269], [522, 692], [183, 737]],
  [[477, 267], [812, 225], [869, 645], [534, 690]],
]
const FOLD_ROW: Pt[][] = [
  [[105.5, 166], [377.5, 183], [377.5, 556], [105.5, 574.5]],
  [[403, 183], [674, 166], [674, 574.5], [403, 556]],
  [[706.5, 166], [977.5, 183], [977.5, 556.5], [706.5, 574.5]],
]
const FOLD_OUT: Pt[][] = [...FOLD_ROW, ...FOLD_ROW.map((q) => q.map(([x, y]) => [x, y + 500] as Pt))]
const PHONE: Pt[] = [[282, 484.6], [518.2, 400.2], [742.3, 885.4], [521.2, 989]]

// ─── pieces: a shop picture lifted off its ground ────────────────────────────

/**
 * A piece's shop picture with its plain ground taken away, cut close to the piece. `lifted`
 * is false when the ground is not plain (a street, a model, cream on cream): the picture is
 * then given back whole, to be shown as a small print instead.
 */
async function lifted(sharp: Sharp, bytes: Buffer, max: number): Promise<{ png: Buffer; width: number; height: number; lifted: boolean }> {
  const src = await sharp(bytes).rotate().resize({ width: max, height: max, fit: 'inside', withoutEnlargement: false }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = src.info.width, h = src.info.height, px = src.data
  const whole = async () => ({ png: await sharp(px, { raw: { width: w, height: h, channels: 4 } }).flatten({ background: '#ffffff' }).png().toBuffer(), width: w, height: h, lifted: false })
  // Already a cut-out: its own see-through edge is the cut.
  let clear = 0
  const border: number[] = []
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1)
  for (const p of border) if (px[p * 4 + 3] < 40) clear++
  const keep = new Uint8Array(w * h).fill(1)
  if (clear > border.length * 0.6) {
    for (let p = 0; p < w * h; p++) keep[p] = px[p * 4 + 3] > 40 ? 1 : 0
  } else {
    // The ground: what most of the edge is. It must be pale and all one colour to be lifted.
    const med = [0, 1, 2].map((c) => { const v = border.map((p) => px[p * 4 + c]).sort((a, b) => a - b); return v[v.length >> 1] })
    const near = (p: number, tol: number) => Math.abs(px[p * 4] - med[0]) <= tol && Math.abs(px[p * 4 + 1] - med[1]) <= tol && Math.abs(px[p * 4 + 2] - med[2]) <= tol
    const plain = border.filter((p) => near(p, 14)).length / border.length
    if (plain < 0.8 || Math.min(...med) < 150) return whole()
    const stack: number[] = []
    for (const p of border) if (keep[p] && near(p, 16)) { keep[p] = 0; stack.push(p) }
    while (stack.length) {
      const p = stack.pop()!, x = p % w
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= w * h || Math.abs((q % w) - x) > 1 || !keep[q] || !near(q, 16)) continue
        keep[q] = 0; stack.push(q)
      }
    }
  }
  let x0 = w, x1 = -1, y0 = h, y1 = -1, kept = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (keep[y * w + x]) { kept++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  // Nearly nothing or nearly everything left: the piece is the colour of its ground, or fills the frame.
  if (kept < w * h * 0.05 || kept > w * h * 0.93) return whole()
  const out = Buffer.alloc(w * h * 4)
  for (let p = 0; p < w * h; p++) { out[p * 4] = px[p * 4]; out[p * 4 + 1] = px[p * 4 + 1]; out[p * 4 + 2] = px[p * 4 + 2]; out[p * 4 + 3] = keep[p] ? 255 : 0 }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1
  const cut = await sharp(out, { raw: { width: w, height: h, channels: 4 } }).extract({ left: x0, top: y0, width: cw, height: ch }).png().toBuffer()
  // The cut's edge softened by a hair, so it does not look scissored.
  const png = await withShape(sharp, await sharp(cut).removeAlpha().raw().toBuffer(), await shapeOf(sharp, cut, 0.7, 1), cw, ch)
  return { png, width: cw, height: ch, lifted: true }
}

/**
 * A cut-out's shape (its alpha) as one byte a pixel, softened and thinned. Read and written
 * by hand: sharp takes alpha off at the very end of a pipeline, after any channel is joined,
 * and gives a one-channel picture back as three, so neither can be trusted mid-pipeline.
 */
async function shapeOf(sharp: Sharp, png: Buffer, blur: number, gain: number): Promise<Buffer> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const n = info.width * info.height
  const grey = Buffer.alloc(n * 3)
  for (let p = 0; p < n; p++) grey[p * 3] = grey[p * 3 + 1] = grey[p * 3 + 2] = data[p * 4 + 3]
  const soft = await sharp(grey, { raw: { width: info.width, height: info.height, channels: 3 } }).blur(blur).raw().toBuffer({ resolveWithObject: true })
  const out = Buffer.alloc(n)
  for (let p = 0; p < n; p++) out[p] = Math.round(soft.data[p * soft.info.channels] * gain)
  return out
}

/** Three bytes a pixel of colour and one of shape, as a see-through PNG. */
function withShape(sharp: Sharp, rgb: Buffer, shape: Buffer, w: number, h: number): Promise<Buffer> {
  const out = Buffer.alloc(w * h * 4)
  for (let p = 0; p < w * h; p++) { out[p * 4] = rgb[p * 3]; out[p * 4 + 1] = rgb[p * 3 + 1]; out[p * 4 + 2] = rgb[p * 3 + 2]; out[p * 4 + 3] = shape[p] }
  return sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
}

/** A lifted piece, or its whole picture as a small white-edged print, fitted inside w × h. */
async function pieceIn(sharp: Sharp, piece: LayoutPiece, w: number, h: number): Promise<{ png: Buffer; width: number; height: number; lifted: boolean }> {
  const cut = await lifted(sharp, await fetchPicture(piece.image), 700)
  const scale = Math.min(w / cut.width, h / cut.height)
  const width = Math.max(1, Math.round(cut.width * scale)), height = Math.max(1, Math.round(cut.height * scale))
  const png = await sharp(cut.png).resize(width, height, { fit: 'fill' }).png().toBuffer()
  return { png, width, height, lifted: cut.lifted }
}

/** A line broken to a measure: as many words as fit on each, `most` lines at the outside. */
async function wrapped(sharp: Sharp, text: string, weight: number, track: number, size: number, max: number, most: number): Promise<string[]> {
  const all = text.toUpperCase().split(' ').filter(Boolean)
  const lines: string[] = []
  for (const w of all) {
    const last = lines[lines.length - 1]
    if (last !== undefined) {
      const tried = await letterLine(sharp, `${last} ${w}`, weight, track, size)
      if (lineWidth(tried.strip, size) <= max) { lines[lines.length - 1] = `${last} ${w}`; continue }
      if (lines.length === most) break
    }
    lines.push(w)
  }
  return lines
}

// ─── where she is in a photograph ────────────────────────────────────────────

interface Figure { w: number; h: number; x0: number; x1: number; y0: number; y1: number; middle: (from: number, to: number) => number }
/**
 * Where the figure stands, in the photograph's own pixels: from the first sharp edge in a row
 * to the last. A wall's own light (a vignette, a soft corner) changes too slowly to count. `middle` is the centre of her between two heights (0 head, 1 feet).
 * A photograph with no plain wall counts as all figure.
 */
async function figure(sharp: Sharp, bytes: Buffer): Promise<Figure> {
  const turned = await sharp(bytes).rotate().toBuffer({ resolveWithObject: true })
  const w = turned.info.width, h = turned.info.height
  const sw = 240, sh = Math.round((sw * h) / w)
  const px = await sharp(turned.data).resize(sw, sh, { fit: 'fill' }).blur(0.8).removeAlpha().toColourspace('srgb').raw().toBuffer()
  const rows: { a: number; b: number }[] = []
  for (let y = 0; y < sh; y++) {
    let a = -1, b = -1, n = 0
    for (let x = 4; x < sw - 4; x++) {
      let d = 0
      for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(px[(y * sw + x + 2) * 3 + c] - px[(y * sw + x - 2) * 3 + c]))
      if (d > 26) { if (a < 0) a = x; b = x; n++ }
    }
    rows.push(n >= 3 && b - a >= 3 ? { a, b } : { a: -1, b: -1 })
  }
  const y0 = rows.findIndex((r) => r.a >= 0)
  let y1 = sh - 1
  while (y1 > 0 && rows[y1].a < 0) y1--
  if (y0 < 0 || y1 - y0 < sh * 0.4) return { w, h, x0: 0, x1: w, y0: 0, y1: h, middle: () => w / 2 }
  const on = rows.slice(y0, y1 + 1).filter((r) => r.a >= 0)
  const k = w / sw
  return {
    w, h, x0: Math.min(...on.map((r) => r.a)) * k, x1: Math.max(...on.map((r) => r.b)) * k, y0: y0 * k, y1: (y1 + 1) * k,
    middle: (from, to) => {
      const some = rows.slice(Math.round(y0 + (y1 - y0) * from), Math.round(y0 + (y1 - y0) * to) + 1).filter((r) => r.a >= 0).map((r) => (r.a + r.b) / 2).sort((p, q) => p - q)
      return some.length ? some[some.length >> 1] * k : w / 2
    },
  }
}

const graded = (img: ReturnType<Sharp>) => img.modulate({ saturation: 0.9 }).linear(0.95, 9)

/** The part of her between two heights (0 head, 1 feet), cut to w × h and centred on her. */
async function partOf(sharp: Sharp, bytes: Buffer, w: number, h: number, from: number, to: number, asIs = false): Promise<Buffer> {
  const f = await figure(sharp, bytes)
  const tall = f.y1 - f.y0
  let ch = tall * (to - from), cw = (ch * w) / h
  const shrink = Math.min(1, f.w / cw, f.h / ch)
  cw *= shrink; ch *= shrink
  const cx = f.middle(Math.max(0, from), Math.min(1, to)), cy = f.y0 + (tall * (from + to)) / 2
  const left = Math.min(Math.max(0, cx - cw / 2), f.w - cw), top = Math.min(Math.max(0, cy - ch / 2), f.h - ch)
  const turned = await sharp(bytes).rotate().toBuffer()
  const part = sharp(turned).extract({ left: Math.floor(left), top: Math.floor(top), width: Math.floor(cw), height: Math.floor(ch) }).resize(w, h, { fit: 'fill' })
  return (asIs ? part : graded(part)).removeAlpha().png().toBuffer()
}

/**
 * The whole photograph on the post with her standing between two heights, never cropped into
 * her: where the photograph runs out, its own wall and floor are carried on to the edges.
 */
async function standing(sharp: Sharp, bytes: Buffer, head: number, feet: number, W = 1080, H = 1350, middle = W / 2, instead?: () => Promise<Buffer>): Promise<Buffer> {
  const f = await figure(sharp, bytes)
  const scale = Math.min((feet - head) / (f.y1 - f.y0), (W * 0.94) / (f.x1 - f.x0))
  const w = Math.round(f.w * scale), h = Math.round(f.h * scale)
  const turned = await sharp(bytes).rotate().toBuffer()
  let img = await sharp(turned).resize(w, h, { fit: 'fill' }).removeAlpha().png().toBuffer()
  // Her feet on the line; across, the middle of her on the middle of the post.
  const x = Math.round(middle - ((f.x0 + f.x1) / 2) * scale), y = Math.round(feet - f.y1 * scale)
  const need = { left: Math.max(0, x), right: Math.max(0, W - x - w), top: Math.max(0, y), bottom: Math.max(0, H - y - h) }
  const room = { left: f.x0 * scale, right: (f.w - f.x1) * scale, top: f.y0 * scale, bottom: (f.h - f.y1) * scale }
  // No clear wall at all on a side that needs more of it: the photograph fills the post instead.
  const sides = ['left', 'right', 'top', 'bottom'] as const
  if (sides.some((side) => need[side] > 12 && (room[side] < 8 || need[side] > room[side] * 16))) return instead ? instead() : tile(sharp, bytes, W, H)
  for (const side of sides) {
    const more = need[side]
    if (!more) continue
    // A narrow strip at the very edge (a deeper one would bring a vignette's light back up and
    // leave a dark band where the photograph ended), turned back on itself and drawn out to the length
    // wanted, so the wall carries on from where it stopped and she is never in it.
    const m = await sharp(img).metadata()
    const iw = m.width!, ih = m.height!, across = side === 'left' || side === 'right'
    const deep = Math.max(4, Math.min(more, 24, Math.floor(room[side] * 0.85)))
    const from = { left: side === 'right' ? iw - deep : 0, top: side === 'bottom' ? ih - deep : 0, width: across ? deep : iw, height: across ? ih : deep }
    const strip = await sharp(img).extract(from).png().toBuffer()
    const long = more / deep
    let made = (across ? sharp(strip).flop() : sharp(strip).flip()).resize(across ? more : iw, across ? ih : more, { fit: 'fill', kernel: 'cubic' })
    if (long > 1.5) made = sharp(await made.png().toBuffer()).blur(Math.min(10, 1 + long))
    const at = { left: side === 'right' ? iw : 0, top: side === 'bottom' ? ih : 0 }
    img = await sharp(await sharp(img).extend({ top: 0, bottom: 0, left: 0, right: 0, [side]: more, extendWith: 'copy' }).png().toBuffer())
      .composite([{ input: await made.png().toBuffer(), ...at }]).removeAlpha().png().toBuffer()
  }
  return graded(sharp(img).extract({ left: Math.max(0, -x), top: Math.max(0, -y), width: W, height: H })).png().toBuffer()
}

// ─── the layouts ─────────────────────────────────────────────────────────────

interface Ctx { sharp: Sharp; l: PostLayout; photo: (i: number) => Promise<Buffer> }

/** Tiles on the off-white ground, then grain over the lot (her grids are grained edge to edge). */
async function onGround(c: Ctx, places: Rect[], from = 0): Promise<Buffer> {
  const tiles = await Promise.all(places.map(async (r, i) => ({ input: await tile(c.sharp, await c.photo(from + i), r.w, r.h), left: r.x, top: r.y })))
  return grained(c.sharp, await canvas(c.sharp, GROUND).composite(tiles).png().toBuffer(), 9)
}

const grid = (cols: number, rows: number, x: number, y: number, w: number, h: number, gx: number, gy: number): Rect[] =>
  Array.from({ length: cols * rows }, (_, i) => ({ x: x + (i % cols) * (w + gx), y: y + Math.floor(i / cols) * (h + gy), w, h }))

async function drawPhoto(c: Ctx): Promise<Buffer> {
  const picture = await grained(c.sharp, await tile(c.sharp, await c.photo(0), W, H))
  return jpeg(c.sharp, picture, await photoWords(c.sharp, picture, c.l.kicker, c.l.title, true))
}

/** A headline at the grid's big size across the top, one whole look standing under it to the right, the small line beside her. */
async function drawBeside(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const top = 90, max = W - SIDE - 60
  let size = 133, lines = await wrapped(sharp, c.l.title, BOLD, -0.01, size, max, 9)
  if (lines.length > 3) { const fit = fitTitle(c.l.title, max); size = fit.size; lines = fit.lines }
  const pitch = Math.round(size * 0.92), cap = (await letterLine(sharp, 'H', BOLD, -0.01, size)).cap.height * size
  const foot = Math.round(top + (lines.length - 1) * pitch + cap), feet = 1285, head = foot + 45, middle = 745
  const bytes = await c.photo(0)
  const f = await figure(sharp, bytes)
  const half = ((f.x1 - f.x0) * Math.min((feet - head) / (f.y1 - f.y0), (W * 0.94) / (f.x1 - f.x0))) / 2
  // A wall that falls dark at its corners, or none to spare round her, cannot be drawn out: the
  // photograph then stands whole on MYRA's silver, down to the foot of the page.
  const framed = async () => {
    const h = H - head, w = Math.min(690, Math.round((h * f.w) / f.h))
    return sharp(Buffer.from(silverSvg(W, H))).removeAlpha().composite([{ input: await sharp(bytes).rotate().resize(w, h, { fit: 'cover', position: 'bottom' }).png().toBuffer(), left: W - w, top: head }]).png().toBuffer()
  }
  const wall = await sharp(bytes).rotate().resize(24, 32, { fit: 'fill' }).greyscale().raw().toBuffer()
  const dim = Math.min(wall[0], wall[23], wall[24 * 31], wall[24 * 32 - 1]) < Math.max(wall[24 * 12 + 1], wall[24 * 12 + 22], wall[24 * 8 + 4], wall[24 * 8 + 19]) - 34
  const asFrame = dim || await standing(sharp, bytes, head, feet, W, H, middle, async () => Buffer.alloc(0)).then((b) => !b.length)
  const picture = asFrame ? await framed() : await grained(sharp, await standing(sharp, bytes, head, feet, W, H, middle), 6)
  const room = Math.max(260, (asFrame ? W - Math.min(690, ((H - head) * f.w) / f.h) : middle - half) - SIDE - 30)
  // " / " is a line break she set herself.
  const small = (await Promise.all((c.l.kicker ?? '').split(' / ').map((t) => t.trim()).filter(Boolean).map((t) => wrapped(sharp, t, MEDIUM, 0.14, 43, room, 6)))).flat()
  const set = await wordsOn(sharp, picture, [
    ...lines.map((text, i) => ({ text, weight: BOLD, track: -0.01, size, x: SIDE, capTop: top + i * pitch, align: 'left' as const, ink: BLACK })),
    ...small.map((text, i) => ({ text, weight: MEDIUM, track: 0.14, size: 43, x: SIDE, capTop: foot + 35 + i * 61, align: 'left' as const, ink: BLACK })),
  ])
  return jpeg(sharp, picture, [...set.layers, await logoOn(sharp, picture, 130, SIDE, 1230)])
}

async function drawHalves(c: Ctx): Promise<Buffer> {
  const [a, b] = await Promise.all([tile(c.sharp, await c.photo(0), W / 2, H), tile(c.sharp, await c.photo(1), W / 2, H)])
  const picture = await grained(c.sharp, await canvas(c.sharp, '#000000').composite([{ input: a, left: 0, top: 0 }, { input: b, left: W / 2, top: 0 }]).png().toBuffer())
  return jpeg(c.sharp, picture, await photoWords(c.sharp, picture, c.l.kicker, c.l.title, true))
}

async function drawCard(c: Ctx): Promise<Buffer> {
  const bytes = await c.photo(0)
  const card: Rect = { x: 190, y: 210, w: 700, h: 930 }
  // Behind the card: the same photograph, come right in on the cloth and thrown out of focus.
  const [close, front] = await Promise.all([
    tile(c.sharp, bytes, W, H, { zoom: { keep: 0.34, cx: 0.5, cy: 0.42 }, blur: 7 }),
    tile(c.sharp, bytes, card.w, card.h),
  ])
  const picture = await grained(c.sharp, await sharp2(c.sharp, close).composite([{ input: front, left: card.x, top: card.y }]).png().toBuffer())
  const at = await titleFirst(c.sharp, { top: 1046, size: 29 }, { top: 1085, size: 33 }, !!c.l.kicker?.trim())
  const set = await wordsOn(c.sharp, picture, [
    { text: c.l.title, weight: BOLD, track: 0.1, size: 33, x: card.x + 37, capTop: at.title, align: 'left', ink: WHITE, max: card.w - 74 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.14, size: 29, x: card.x + 37, capTop: at.small, align: 'left', ink: WHITE, max: card.w - 74 },
  ])
  return jpeg(c.sharp, picture, [await logoOn(c.sharp, picture, 130, card.x + 36, card.y + 40), ...set.layers])
}
const sharp2 = (sharp: Sharp, png: Buffer) => sharp(png)

async function drawFour(c: Ctx): Promise<Buffer> {
  const picture = await onGround(c, grid(2, 2, 30, 30, 504, 560, 12, 12))
  const at = await titleFirst(c.sharp, { top: 1209, size: 34 }, { top: 1258, size: LABEL }, !!c.l.kicker?.trim())
  const set = await words(c.sharp, [
    { text: c.l.title, weight: BOLD, track: LABEL_TRACK, size: LABEL, x: 30, capTop: at.title, align: 'left', ink: INK, max: 820 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.14, size: 34, x: 30, capTop: at.small, align: 'left', ink: INK, max: 820 },
  ])
  const mark = await logo(c.sharp, 'black', 150)
  return jpeg(c.sharp, picture, [...set.layers, { input: mark.png, left: 1050 - mark.width, top: 1244 }])
}

async function drawFourCaptions(c: Ctx): Promise<Buffer> {
  const captionOf = (i: number) => (c.l.captions[Math.floor(i / 2)] ?? '').split('/').map((s) => s.trim()).filter(Boolean).slice(0, 2)
  // Her page: the caption in white on the photograph, low, where the floor is dark enough of
  // itself for white to be read. Nothing is laid over a floor to make it so.
  const on = grid(2, 2, 18, 14, 514, 653, 16, 16)
  let picture = await onGround(c, on)
  const lums = await Promise.all(on.map((r) => brightness(c.sharp, picture, [{ left: r.x + 80, top: r.y + Math.round(r.h * 0.82), width: r.w - 160, height: 70 }])))
  if (Math.max(...lums) <= 118) {
    const list: Word[] = []
    on.forEach((r, i) => {
      const lines = captionOf(i)
      lines.forEach((text, n) => list.push({ text, weight: MEDIUM, track: 0.1, size: 22, x: r.x + r.w / 2, capTop: r.y + Math.round(r.h * 0.868) + (n - (lines.length - 1)) * 32 + (lines.length - 1) * 16, align: 'centre', ink: WHITE, max: r.w - 60 }))
    })
    return jpeg(c.sharp, picture, (await words(c.sharp, list)).layers)
  }
  // On a paler floor white words cannot be read, and black ones land on her shoes: there the
  // photographs are a little shorter and each caption is set beneath its own, in black.
  const under = grid(2, 2, 18, 14, 514, 578, 16, 84)
  picture = await onGround(c, under)
  const list: Word[] = []
  under.forEach((r, i) => captionOf(i).forEach((text, n) => list.push({ text, weight: n === 0 ? BOLD : MEDIUM, track: 0.1, size: 21, x: r.x + r.w / 2, capTop: r.y + r.h + 20 + n * 29, align: 'centre', ink: INK, max: r.w - 40, keepFoot: false })))
  return jpeg(c.sharp, picture, (await words(c.sharp, list)).layers)
}

async function drawSix(c: Ctx): Promise<Buffer> {
  const picture = await onGround(c, grid(3, 2, 30, 230, 332, 440, 12, 12))
  const set = await words(c.sharp, [
    { text: c.l.title, weight: BOLD, track: 0.13, size: 34, x: W / 2, capTop: 127, align: 'centre', ink: INK, max: W - 120 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.14, size: 34, x: W / 2, capTop: 1192, align: 'centre', ink: INK, max: W - 120 },
  ])
  const mark = await logo(c.sharp, 'black', 150)
  return jpeg(c.sharp, picture, [...set.layers, { input: mark.png, left: Math.round((W - mark.width) / 2), top: 1255 }])
}

async function drawEditFive(c: Ctx): Promise<Buffer> {
  const picture = await onGround(c, [{ x: 0, y: 350, w: 520, h: 1000 }, ...grid(2, 2, 560, 350, 236, 470, 24, 30)])
  const at = await titleFirst(c.sharp, { top: 121, size: 42 }, { top: 197, size: 135 }, !!c.l.kicker?.trim())
  const set = await words(c.sharp, [
    { text: c.l.title, weight: BOLD, track: -0.02, size: 135, x: SIDE - 2, capTop: at.title, align: 'left', ink: INK, max: W - SIDE * 2 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.14, size: 42, x: SIDE, capTop: at.small, align: 'left', ink: INK, max: 640 },
  ])
  const mark = await logo(c.sharp, 'black', 150)
  return jpeg(c.sharp, picture, [...set.layers, { input: mark.png, left: 990 - mark.width, top: 112 }])
}

async function drawHeroFour(c: Ctx): Promise<Buffer> {
  const picture = await onGround(c, [{ x: 280, y: 250, w: 520, h: 650 }, ...grid(4, 1, 90, 930, 216, 330, 12, 0)])
  const at = await titleFirst(c.sharp, { top: 97, size: 33 }, { top: 158, size: LABEL }, !!c.l.kicker?.trim())
  const set = await words(c.sharp, [
    { text: c.l.title, weight: BOLD, track: LABEL_TRACK, size: LABEL, x: W / 2, capTop: at.title, align: 'centre', ink: INK, max: W - SIDE * 2 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.14, size: 33, x: W / 2, capTop: at.small, align: 'centre', ink: INK, max: W - SIDE * 2 },
  ])
  const mark = await logo(c.sharp, 'black', 130)
  return jpeg(c.sharp, picture, [...set.layers, { input: mark.png, left: Math.round((W - mark.width) / 2), top: 1288 }])
}

async function drawFoldOut(c: Ctx): Promise<Buffer> {
  const items = await Promise.all(FOLD_OUT.map(async (quad, i) => { const s = sizeOf(quad); return { png: await tile(c.sharp, await c.photo(i), s.w, s.h), quad } }))
  const picture = await onBackdrop(c.sharp, 'fold-out', items)
  const at = await titleFirst(c.sharp, { top: 1226, size: 29 }, { top: 1267, size: 33 }, !!c.l.kicker?.trim())
  const set = await words(c.sharp, [
    { text: c.l.title, weight: BOLD, track: 0.1, size: 33, x: SIDE, capTop: at.title, align: 'left', ink: INK, max: 660 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.14, size: 29, x: SIDE, capTop: at.small, align: 'left', ink: INK, max: 660 },
  ])
  const mark = await logo(c.sharp, 'black', 170)
  return jpeg(c.sharp, picture, [...set.layers, { input: mark.png, left: 990 - mark.width, top: 1232 }])
}

async function drawPolaroid(c: Ctx): Promise<Buffer> {
  const items = await Promise.all(POLAROID.map(async (quad, i) => { const s = sizeOf(quad); return { png: await tile(c.sharp, await c.photo(i), s.w, s.h), quad } }))
  const picture = await onBackdrop(c.sharp, 'polaroid', items)
  const at = await titleFirst(c.sharp, { top: 858, size: 26 }, { top: 903, size: LABEL }, !!c.l.kicker?.trim())
  const set = await words(c.sharp, [
    { text: c.l.title, weight: BOLD, track: LABEL_TRACK, size: LABEL, x: 541, capTop: at.title, align: 'centre', ink: ROSE, max: 600 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.16, size: 26, x: 541, capTop: at.small, align: 'centre', ink: ROSE, max: 560 },
  ])
  const mark = await logo(c.sharp, 'black', 190)
  return jpeg(c.sharp, picture, [...set.layers, { input: mark.png, left: Math.round(540 - mark.width / 2), top: 978 }])
}

/** A screen of the app: one of ours, or one she saved. A saved screenshot leaves the island out, so it is drawn on. */
async function screenFile(sharp: Sharp, id: PhoneScreen): Promise<Buffer> {
  if (!isSavedScreen(id)) return own(`instagram/layouts/screens/${id}.webp`, 'That screen of the app')
  const w = 921, h = 2000
  return sharp(await fetchPicture(sized(id))).rotate().resize(w, h, { fit: 'cover', position: 'top' })
    .composite([{ input: svg(`<rect x="${w / 2 - 128}" y="35" width="256" height="77" rx="38.5" fill="#000"/>`, w, h) }]).png().toBuffer()
}

/** What the phone shows, upright, a little larger than it will be once it is in the hand. */
async function phoneScreen(c: Ctx): Promise<Buffer> {
  const s = sizeOf(PHONE), w = Math.round(s.w * 1.3), h = Math.round(s.h * 1.3)
  if (c.l.screen === 'photo') return tile(c.sharp, await c.photo(0), w, h)
  if (c.l.screen === 'logo') {
    const mark = await logo(c.sharp, 'black', Math.round(w * 0.6))
    return c.sharp({ create: { width: w, height: h, channels: 3, background: '#EFEFED' } }).composite([{ input: mark.png, left: Math.round((w - mark.width) / 2), top: Math.round(h * 0.4 - mark.height / 2) }]).png().toBuffer()
  }
  return c.sharp(await screenFile(c.sharp, c.l.screen)).resize(w, h, { fit: 'cover', position: 'top' }).removeAlpha().png().toBuffer()
}

async function drawPhone(c: Ctx): Promise<Buffer> {
  const picture = await onBackdrop(c.sharp, 'phone', [{ png: await phoneScreen(c), quad: PHONE }])
  return jpeg(c.sharp, picture, await photoWords(c.sharp, picture, c.l.kicker, c.l.title, false))
}

async function drawGlass(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const base = await tile(sharp, await c.photo(0), W, H)
  const panels: (Rect & { r: number })[] = [{ x: 60, y: 643, w: 340, h: 369, r: 30 }, { x: 562, y: 520, w: 458, h: 590, r: 32 }]
  const layers: Layer[] = []
  for (const p of panels) {
    // Frosted glass: what is behind it, out of focus and lifted towards white.
    const frost = await sharp(base).extract({ left: p.x, top: p.y, width: p.w, height: p.h }).blur(24).linear(0.78, 52).png().toBuffer()
    layers.push({ input: await rounded(sharp, frost, p.w, p.h, p.r), left: p.x, top: p.y })
    layers.push({ input: svg(`<rect x="1" y="1" width="${p.w - 2}" height="${p.h - 2}" rx="${p.r}" ry="${p.r}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="2"/>`, p.w, p.h), left: p.x, top: p.y })
  }
  // The looks in the panels: the other photographs, going round again if there are few.
  const others = Math.max(1, c.l.photos.length - 1)
  const look = (i: number) => c.photo(c.l.photos.length > 1 ? 1 + (i % others) : 0)
  const saved = grid(2, 2, 84, 690, 140, 140, 16, 16), styled = grid(3, 2, 584, 640, 128, 170, 12, 16)
  const thumbs = await Promise.all([...saved.map((r) => ({ r, round: 16 })), ...styled.map((r) => ({ r, round: 14 }))].map(async ({ r, round }, i) =>
    ({ input: await rounded(sharp, await tile(sharp, await look(i), r.w, r.h), r.w, r.h, round), left: r.x, top: r.y })))
  const mark = await logo(sharp, 'black', 130)
  const labels = await words(sharp, [
    { text: 'SAVED', weight: BOLD, track: 0.2, size: 22, x: 84, capTop: 662, align: 'left', ink: INK },
    { text: 'STYLED FOR YOU', weight: BOLD, track: 0.2, size: 22, x: 584, capTop: 1053, align: 'left', ink: INK },
  ])
  const picture = await grained(sharp, await sharp(base).composite([...layers, ...thumbs, { input: mark.png, left: 584, top: 562 }, ...labels.layers]).png().toBuffer())
  return jpeg(sharp, picture, await photoWords(sharp, picture, c.l.kicker, c.l.title, true))
}

async function drawShopLook(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const TOP = 105, EDGE = 560, RULE = 772
  const layers: Layer[] = [
    { input: await tile(sharp, await c.photo(0), EDGE, H - TOP), left: 0, top: TOP },
    { input: svg(`<rect y="${TOP - 3}" width="${W}" height="2" fill="${INK}"/>`), left: 0, top: 0 },
  ]
  const mark = await logo(sharp, 'black', 130)
  layers.push({ input: mark.png, left: W - 47 - mark.width, top: Math.round((TOP - 3 - mark.height) / 2) })

  const pieces = c.l.pieces.slice(0, 4)
  const rowH = (H - TOP - 30) / Math.max(pieces.length, 3)
  const list: Word[] = []
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]
    const cy = TOP + 20 + rowH * (i + 0.5)
    // Odd and even rows mirror each other, as on her page: picture then words, words then picture.
    const pictureLeft = i % 2 === 0
    const cut = await pieceIn(sharp, p, pictureLeft ? 250 : 236, Math.min(250, rowH - 40))
    const cx = pictureLeft ? (cut.lifted ? 610 : 650) : 926
    const input = cut.lifted ? cut.png : await sharp(cut.png).extend({ top: 4, bottom: 4, left: 4, right: 4, background: '#ffffff' }).png().toBuffer()
    layers.push({ input, left: Math.round(cx - cut.width / 2) - (cut.lifted ? 0 : 4), top: Math.round(cy - cut.height / 2) - (cut.lifted ? 0 : 4) })

    const measure = pictureLeft ? W - 30 - (RULE + 22) : 176
    const x = pictureLeft ? RULE + 22 : RULE - 22, align = pictureLeft ? 'left' as const : 'right' as const
    const name = await wrapped(sharp, shortName(p.name, p.brand), MEDIUM, 0.06, 19, measure, 3)
    const price = printPrice(p.price)
    // brand, the name's lines, the price: one block, centred on the row
    const heights = [p.brand ? 30 : 0, name.length * 26, price ? 30 : 0]
    const block = heights[0] + heights[1] + heights[2]
    let y = Math.round(cy - block / 2)
    layers.push({ input: svg(`<rect width="2" height="${Math.max(120, block + 16)}" fill="${INK}"/>`, 2, Math.max(120, block + 16)), left: RULE, top: Math.round(cy - Math.max(120, block + 16) / 2) })
    if (p.brand) { list.push({ text: p.brand, weight: BOLD, track: 0.04, size: 26, x, capTop: y, align, ink: INK, max: measure }); y += 30 }
    for (const text of name) { list.push({ text, weight: MEDIUM, track: 0.06, size: 19, x, capTop: y + 5, align, ink: INK, max: measure }); y += 26 }
    if (price) list.push({ text: price, weight: BOLD, track: 0.02, size: 22, x, capTop: y + 9, align, ink: INK, max: measure })
  }
  const picture = await canvas(sharp, '#FFFFFF').composite(layers).png().toBuffer()
  // A post in a series says so in the strip at the top, opposite the logo.
  if (c.l.kicker) list.push({ text: c.l.kicker, weight: MEDIUM, track: 0.14, size: 25, x: 47, capTop: Math.round((TOP - 3) / 2) - 9, align: 'left', ink: INK, max: W - 47 * 2 - mark.width - 60 })
  return jpeg(sharp, picture, (await words(sharp, list)).layers)
}

async function drawBinder(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const page = await sharp(await own('instagram/layouts/binder.webp', 'The binder page')).resize(W, H, { fit: 'cover' }).removeAlpha().png().toBuffer()
  const piece = c.l.pieces[0]
  const layers: Layer[] = []
  if (piece) {
    const cut = await pieceIn(sharp, piece, 640, 720)
    const left = Math.round(640 - cut.width / 2), top = Math.round(620 - cut.height / 2)
    if (cut.lifted) {
      // The flash's shadow: the piece's own shape, thrown down and to the right, barely soft.
      const dark = Buffer.alloc(cut.width * cut.height * 3)
      for (let i = 0; i < dark.length; i += 3) { dark[i] = 0x2a; dark[i + 1] = 0x26; dark[i + 2] = 0x20 }
      const shadow = await withShape(sharp, dark, await shapeOf(sharp, cut.png, 5, 0.22), cut.width, cut.height)
      layers.push({ input: shadow, left: left + 9, top: top + 11 }, { input: cut.png, left, top })
    } else {
      // Not a plain ground (a model, a grey studio): shown as a white-edged print laid on the page.
      const small = await sharp(cut.png).resize({ width: Math.round(cut.width * 0.8) }).extend({ top: 14, bottom: 14, left: 14, right: 14, background: '#FDFDFB' }).png().toBuffer({ resolveWithObject: true })
      const pw = small.info.width, ph = small.info.height
      const under = svg(`<defs><filter id="b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="7"/></filter></defs><rect x="16" y="18" width="${pw}" height="${ph}" fill="#2A2620" fill-opacity="0.3" filter="url(#b)"/>`, pw + 40, ph + 40)
      layers.push({ input: under, left: Math.round(640 - pw / 2) - 8, top: Math.round(620 - ph / 2) - 6 }, { input: small.data, left: Math.round(640 - pw / 2), top: Math.round(620 - ph / 2) })
    }
  }
  const FOOT = 1268, PITCH = 27, SIZE = 21
  const lines = await wrapped(sharp, c.l.title, BOLD, 0.02, SIZE, 330, 3)
  const list: Word[] = lines.map((text, i) => ({ text, weight: BOLD, track: 0.02, size: SIZE, x: 590, capTop: FOOT - (lines.length - 1 - i) * PITCH, align: 'right' as const, ink: INK }))
  if (piece?.brand) list.push({ text: piece.brand, weight: BOLD, track: 0.02, size: SIZE, x: 650, capTop: FOOT, align: 'left', ink: INK, max: 250 })
  const last = c.l.kicker || (piece ? printPrice(piece.price) : '')
  if (last) list.push({ text: last, weight: BOLD, track: 0.02, size: SIZE, x: 1020, capTop: FOOT, align: 'right', ink: INK, max: 110 })
  const picture = await grained(sharp, await sharp(page).composite(layers).png().toBuffer(), 8)
  return jpeg(sharp, picture, (await words(sharp, list)).layers)
}

/** The logo and her line set across the figure, the season and the piece named at the foot. */
/** The logo and a line set across her, the small line at the foot and, beside it, what she wears. `picture` is already cut and grained. */
async function acrossOn(sharp: Sharp, picture: Buffer, title: string, kicker: string | null, caption: string, wallAt?: number[]): Promise<Buffer> {
  const LOGO_CAP = 0.785, LOGO_CAP_TOP = 0.145, CAP = 72, TOP = 640, FOOT = 1195, PITCH = 37, SMALL = 30, COL = 560
  // The logo is the real file. Its mirror stands taller than its letters, so it is sized and
  // set by the letters: their capitals match the line beside them.
  const mark = await sharp(await own('myra-logo-white.png', 'The logo')).trim().resize({ height: Math.round(CAP / LOGO_CAP) }).png().toBuffer({ resolveWithObject: true })
  const probe = await letterLine(sharp, 'H', BOLD, 0, 100)
  const big = CAP / probe.cap.height
  const across = await words(sharp, [{ text: title, weight: BOLD, track: 0, size: big, x: W - SIDE, capTop: TOP, align: 'right', ink: WHITE, max: W - SIDE * 2 - mark.info.width - 60 }])
  const [brand = '', piece = ''] = caption.split('/').map((s) => s.trim())
  const name = piece ? await wrapped(sharp, piece, MEDIUM, 0.05, SMALL, W - SIDE - COL, 2) : []
  if (name.length) name[name.length - 1] = name[name.length - 1].replace(/\s+(IN|WITH|AND|OF|FOR|THE|A|&)$/, '')
  const foot = await words(sharp, [
    { text: kicker ?? '', weight: MEDIUM, track: 0.05, size: SMALL, x: SIDE, capTop: FOOT, align: 'left', ink: WHITE, max: COL - SIDE - 40 },
    { text: brand, weight: BOLD, track: 0.05, size: SMALL, x: COL, capTop: FOOT, align: 'left', ink: WHITE, max: W - SIDE - COL },
    ...name.map((text, i) => ({ text, weight: MEDIUM, track: 0.05, size: SMALL, x: COL, capTop: FOOT + PITCH * (i + (brand ? 1 : 0)), align: 'left' as const, ink: WHITE, max: W - SIDE - COL })),
  ])
  const layers: Layer[] = [{ input: mark.data, left: SIDE, top: TOP - Math.round(LOGO_CAP_TOP * mark.info.height) }, ...across.layers, ...foot.layers]
  const sheet = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers).png().toBuffer()
  return jpeg(sharp, picture, [{ input: await twoInks(sharp, picture, sheet, 5, wallAt), left: 0, top: 0 }])
}

async function drawAcross(c: Ctx): Promise<Buffer> {
  return acrossOn(c.sharp, await grained(c.sharp, await standing(c.sharp, await c.photo(0), 120, 1142)), c.l.title, c.l.kicker, c.l.captions[0] ?? '')
}

/**
 * Lettering that crosses from a pale wall on to dark cloth: black on the pale, white on the
 * dark, changing at the garment's edge, so every letter can be read whatever she wears. On a
 * coloured wall (the slate, the rose) it is white throughout, and black only over pale cloth.
 */
async function twoInks(sharp: Sharp, picture: Buffer, sheet: Buffer, soft = 5, wallAt = [20, 50, W - 50, W - 20]): Promise<Buffer> {
  const under = await sharp(picture).greyscale().blur(soft).raw().toBuffer({ resolveWithObject: true })
  const ink = await sharp(sheet).ensureAlpha().raw().toBuffer()
  const step = under.info.channels
  // The wall, read beside her at the height of the line: the edges of the post.
  const edge = wallAt.flatMap((x) => [600, 680, 760].map((y) => under.data[(y * W + x) * step])).sort((a, b) => a - b)
  const turn = edge[edge.length >> 1] < 182 ? 196 : 112
  // The small lines at the foot are one colour throughout: they lie on the floor, not on her.
  const FOOT_FROM = 1180
  let sum = 0, n = 0
  for (let p = FOOT_FROM * W; p < W * H; p++) if (ink[p * 4 + 3]) { sum += under.data[p * step]; n++ }
  const footInk = n && sum / n < 135 ? 255 : turn > 150 ? 255 : 17
  for (let p = 0; p < W * H; p++) {
    if (!ink[p * 4 + 3]) continue
    const v = p >= FOOT_FROM * W ? footInk : Math.round(255 - Math.max(0, Math.min(1, (under.data[p * step] - turn) / 10)) * 238)
    ink[p * 4] = ink[p * 4 + 1] = ink[p * 4 + 2] = v
  }
  return sharp(ink, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer()
}

// The four prints, read off her photograph of them: each sheet of paper, the picture on it,
// and the part of her it shows (0 head, 1 feet).
const PRINTS: { paper: Pt[]; picture: Pt[]; from: number; to: number; whole?: boolean }[] = [
  { paper: [[14, 28], [531, 28], [537, 616], [12, 622]], picture: [[25, 37], [525, 34], [527, 611], [20, 615]], from: 0.26, to: 0.6 },
  { paper: [[528, 25], [1048, 18], [1066, 615], [540, 622]], picture: [[549, 53], [1030, 48], [1043, 582], [554, 591]], from: 0.46, to: 1.04 },
  { paper: [[7, 632], [537, 622], [546, 1219], [23, 1228]], picture: [[26, 663], [514, 654], [524, 1190], [39, 1196]], from: 0, to: 1, whole: true },
  { paper: [[540, 625], [1063, 616], [1071, 1207], [549, 1222]], picture: [[557, 650], [1044, 644], [1050, 1177], [563, 1186]], from: -0.05, to: 0.5 },
]

async function drawPrints(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const items = await Promise.all(PRINTS.map(async (p, i) => { const s = sizeOf(p.picture), bytes = await c.photo(i); return { png: p.whole ? await standing(sharp, bytes, Math.round(s.h * 0.07), Math.round(s.h * 0.93), s.w, s.h) : await partOf(sharp, bytes, s.w, s.h, p.from, p.to), quad: p.picture } }))
  const poly = (q: Pt[]) => q.map((p) => p.join(',')).join(' ')
  const board = svg(`<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E4E5DF"/><stop offset="1" stop-color="#EDEDE8"/></linearGradient><linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7F8F8"/><stop offset="1" stop-color="#FDFDFC"/></linearGradient><filter id="s" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="6"/></filter></defs><rect width="100%" height="100%" fill="url(#b)"/>${PRINTS.map((p) => `<polygon points="${poly(p.paper.map(([x, y]) => [x + 3, y + 6] as Pt))}" fill="#3A3A36" fill-opacity="0.34" filter="url(#s)"/><polygon points="${poly(p.paper)}" fill="url(#p)" stroke="#CFCFCA" stroke-width="0.8"/>`).join('')}`)
  // Each picture trimmed to its own edge, so a print's slight turn stays a clean line.
  const sheet = await sharp(await bent(sharp, items)).composite([{ input: svg(PRINTS.map((p) => `<polygon points="${poly(p.picture)}" fill="#fff"/>`).join('')), blend: 'dest-in' }]).png().toBuffer()
  // Daylight from the right across the lot, as on her board.
  const light = svg('<defs><linearGradient id="l" x1="0" y1="0.2" x2="1" y2="0.6"><stop offset="0" stop-color="#2A2C30" stop-opacity="0.1"/><stop offset="0.6" stop-color="#2A2C30" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="0.08"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#l)"/>')
  const picture = await grained(sharp, await sharp(board).composite([{ input: sheet, left: 0, top: 0 }, { input: light, left: 0, top: 0 }]).png().toBuffer(), 10)
  const mark = await logo(sharp, 'black', 120)
  const kick = await words(sharp, [{ text: c.l.kicker ?? '', weight: MEDIUM, track: LABEL_TRACK, size: 32, x: 40, capTop: 1267, align: 'left', ink: INK, max: 380 }])
  const at = kick.boxes[0] ? kick.boxes[0].left + kick.boxes[0].width + 28 : 40
  const title = await words(sharp, [{ text: c.l.title, weight: BOLD, track: LABEL_TRACK, size: 32, x: at, capTop: 1267, align: 'left', ink: INK, max: 1040 - mark.width - 40 - at }])
  return jpeg(sharp, picture, [...kick.layers, ...title.layers, { input: mark.png, left: 1040 - mark.width, top: 1278 - Math.round(mark.height / 2) }])
}

// ─── the logo huge across her ────────────────────────────────────────────────

/** The account, where her references have the page's own name. */
const HANDLE = '@MYRAASSISTANT'

/** The near-white her Acne pictures stand on. */
const PAPER_WHITE = 246

/**
 * A pale studio wall evened out to near-white: the wall's own light is read beside her and
 * divided out, so she is lit as she was and the wall is one flat tone. A wall that is not
 * pale (the rose, the slate) is left alone. `pale` says which.
 */
async function whitened(sharp: Sharp, picture: Buffer): Promise<{ png: Buffer; pale: boolean }> {
  const f = await figure(sharp, picture)
  const { data, info } = await sharp(picture).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  const w = info.width, h = info.height
  const pts: { x: number; y: number; p: number }[] = []
  for (let y = 10; y < h; y += 26) for (let x = 8; x < w; x += 24) {
    if (x > f.x0 - w * 0.05 && x < f.x1 + w * 0.05 && y > f.y0 - h * 0.03) continue
    pts.push({ x: x / w - 0.5, y: y / h - 0.5, p: (y * w + x) * 3 })
  }
  if (pts.length < 60) return { png: picture, pale: false }
  const lums = pts.map((q) => (data[q.p] + data[q.p + 1] + data[q.p + 2]) / 3).sort((a, b) => a - b)
  const mid = lums[lums.length >> 1]
  if (mid < 165) return { png: picture, pale: false }
  // A smooth sheet (1, x, y, x², y², xy) through the wall, one for each colour.
  const terms = (x: number, y: number) => [1, x, y, x * x, y * y, x * y]
  const fit = (k: number): number[] => {
    const A = Array.from({ length: 6 }, () => new Array(7).fill(0))
    for (const q of pts) { const t = terms(q.x, q.y), v = data[q.p + k]; for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) A[i][j] += t[i] * t[j]; A[i][6] += t[i] * v } }
    for (let i = 0; i < 6; i++) {
      A[i][i] += 1e-6
      for (let r = 0; r < 6; r++) if (r !== i) { const g = A[r][i] / A[i][i]; for (let c = i; c < 7; c++) A[r][c] -= g * A[i][c] }
    }
    return A.map((r, i) => r[6] / r[i])
  }
  const sheets = [0, 1, 2].map(fit)
  const out = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = terms(x / w - 0.5, y / h - 0.5), p = (y * w + x) * 3
    for (let k = 0; k < 3; k++) {
      let wall = 0
      for (let i = 0; i < 6; i++) wall += sheets[k][i] * t[i]
      const v = data[p + k] * Math.max(0.9, Math.min(1.55, PAPER_WHITE / Math.max(wall, 1)))
      // The brightest tones roll off rather than clip.
      out[p + k] = Math.min(255, Math.round(v > 235 ? 235 + (v - 235) * 0.8 : v))
    }
  }
  // Away from her the wall settles to one flat tone, so no corner, floor line or join shows.
  const near = w * 0.1, far = w * 0.26
  for (let x = 0; x < w; x++) {
    const away = Math.max(f.x0 - x, x - f.x1, 0)
    const k = Math.max(0, Math.min(1, (away - near) / (far - near))), t = k * k * (3 - 2 * k)
    if (t) for (let y = 0; y < h; y++) { const p = (y * w + x) * 3; for (let c = 0; c < 3; c++) out[p + c] = Math.round(out[p + c] * (1 - t) + PAPER_WHITE * t) }
  }
  return { png: await sharp(out, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer(), pale: true }
}

/** One look on near-white, the logo across her hips, the small staggered words by her head. */
async function bigLogo(c: Ctx, i: number, o: { name?: boolean; logo?: boolean; size?: number; title?: string } = {}): Promise<Buffer> {
  const { sharp } = c
  const { png, pale } = await whitened(sharp, await standing(sharp, await c.photo(i), 62, 1290))
  const picture = await grained(sharp, png, 7)
  const layers: Layer[] = []
  if (o.logo !== false) {
    const mark = await logo(sharp, pale ? 'black' : 'white', 940)
    layers.push({ input: mark.png, left: Math.round((W - mark.width) / 2), top: Math.round(675 - mark.height / 2) })
  }
  const SIZE = o.size ?? 25, PITCH = Math.round(SIZE * 1.36), ink = pale ? INK : WHITE
  const [brand = ''] = (c.l.captions[0] ?? '').split('/').map((s) => s.trim())
  const list: Word[] = []
  const put = (text: string, x: number, align: 'left' | 'right', row: number) => { if (text) list.push({ text, weight: BOLD, track: 0.05, size: SIZE, x, capTop: 196 + row * PITCH, align, ink, max: 238 }) }
  const by = o.size ? 0 : 1
  put(o.title ?? c.l.title, 728 - (by ? 0 : 20), 'left', 0)
  put(c.l.kicker ?? '', W - SIDE + (by ? 0 : 20), 'right', 1)
  if (o.name) { put(brand, 752, 'left', 2); put(HANDLE, W - SIDE, 'right', brand ? 4 : 3) }
  return sharp(picture).composite([...layers, ...(await words(sharp, list)).layers]).removeAlpha().png().toBuffer()
}

/** The same figure washed with light, the logo a little smaller and nothing else. */
async function softLogo(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const { png } = await whitened(sharp, await standing(sharp, await c.photo(0), 62, 1290))
  // Light spilling round her: her own picture, blurred, screened back over, then the blacks lifted.
  const glow = await sharp(png).blur(26).linear(0.42, 0).png().toBuffer()
  const lit = await sharp(await sharp(png).composite([{ input: glow, blend: 'screen' }]).removeAlpha().png().toBuffer()).modulate({ saturation: 0.86 }).linear([0.71, 0.7, 0.69], [74, 73, 72]).png().toBuffer()
  const mark = await logo(sharp, 'black', 800)
  return sharp(await grained(sharp, lit, 9)).composite([{ input: mark.png, left: Math.round((W - mark.width) / 2), top: Math.round(585 - mark.height / 2) }]).removeAlpha().png().toBuffer()
}

async function drawLogoFour(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const cells = await Promise.all([0, 1, 2, 3].map(async (i) => ({
    input: await sharp(await bigLogo(c, i, { logo: i === 0 || i === 3, size: 38, title: `LOOK ${i + 1}` })).resize(W / 2, H / 2).png().toBuffer(),
    left: (i % 2) * (W / 2), top: i > 1 ? H / 2 : 0,
  })))
  return jpeg(sharp, await canvas(sharp, '#F6F6F6').composite(cells).png().toBuffer())
}

// ─── one piece, three ways ───────────────────────────────────────────────────
// Chloe, 2026-12-24: STYLE IT 3 WAYS in the bold and the piece in the lighter weight; black only,
// never a grey.

/** Three outfits side by side, each numbered over her head, the piece named at the foot. */
async function drawWaysRow(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const w = W / 3
  const tiles = await Promise.all([0, 1, 2].map(async (i) => ({ input: await standing(sharp, await c.photo(i), 205, 1130, w, H), left: i * w, top: 0 })))
  const picture = await grained(sharp, await canvas(sharp, '#FFFFFF').composite([...tiles, { input: svg([1, 2].map((i) => `<rect x="${i * w - 2}" width="4" height="100%" fill="#fff"/>`).join('')), left: 0, top: 0 }]).png().toBuffer())
  const numbers = await Promise.all([0, 1, 2].map(async (i) => {
    const at: Word = { text: String(i + 1), weight: BOLD, track: 0, size: 76, x: i * w + w / 2, capTop: 88, align: 'centre', ink: WHITE }
    const white = (await word(sharp, at))!
    return (await brightness(sharp, picture, [white.box])) > 150 ? (await word(sharp, { ...at, ink: BLACK }))! : white
  }))
  // On pale floors the words are black, so nothing has to be laid over the shoes for white to hold.
  const pale = (await brightness(sharp, picture, [{ left: SIDE, top: 1190, width: W - SIDE * 2, height: 110 }])) > 170
  const mark = await logo(sharp, pale ? 'black' : 'white', 130)
  const foot = pale ? (await words(sharp, [
    { text: c.l.kicker ?? '', weight: BOLD, track: LABEL_TRACK, size: LABEL, x: SIDE, capTop: 1197, align: 'left', ink: BLACK, max: W - SIDE * 2 - 170 },
    { text: c.l.title, weight: MEDIUM, track: LABEL_TRACK, size: LABEL, x: SIDE, capTop: 1258, align: 'left', ink: BLACK, max: W - SIDE * 2 },
  ])).layers : await photoWords(sharp, picture, c.l.kicker, c.l.title, false)
  const occasions = await wordsOn(sharp, picture, [0, 1, 2].filter((i) => c.l.captions[i]).map((i) => ({ text: c.l.captions[i], weight: MEDIUM, track: 0.1, size: 28, x: i * w + w / 2, capTop: 162, align: 'centre' as const, ink: BLACK, max: w - 30 })))
  return jpeg(sharp, picture, [...foot, ...numbers.map((n) => n.layer), ...occasions.layers, { input: mark.png, left: W - SIDE - mark.width, top: 1210 - Math.round(mark.height / 2) }])
}

/** The three outfits on one white wall, the words huge across them as the logo is on Big logo. */
async function drawWaysWall(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const each = await Promise.all([0, 1, 2].map(async (i) => whitened(sharp, await standing(sharp, await c.photo(i), 236, 1180))))
  const STEP = 338
  let base: Buffer
  const pale = each.every((e) => e.pale)
  if (pale) {
    // Every wall is the same near-white by now, so the darker of the two at each point is always
    // a figure: laid over each other they stand along one wall with no join.
    const wall = { r: PAPER_WHITE, g: PAPER_WHITE, b: PAPER_WHITE }
    const moved = await Promise.all(each.map(async (e, i) => {
      const by = (i - 1) * STEP
      if (!by) return e.png
      const part = await sharp(e.png).extract({ left: Math.max(0, -by), top: 0, width: W - Math.abs(by), height: H }).toBuffer()
      return sharp({ create: { width: W, height: H, channels: 3, background: wall } }).composite([{ input: part, left: Math.max(0, by), top: 0 }]).png().toBuffer()
    }))
    base = await sharp(moved[0]).composite([{ input: moved[1], blend: 'darken' }, { input: moved[2], blend: 'darken' }]).removeAlpha().png().toBuffer()
  } else {
    const tiles = await Promise.all([0, 1, 2].map(async (i) => ({ input: await standing(sharp, await c.photo(i), 236, 1180, W / 3, H), left: (i * W) / 3, top: 0 })))
    base = await canvas(sharp, '#FFFFFF').composite(tiles).png().toBuffer()
  }
  const picture = await grained(sharp, base, 7)
  const ink = pale ? BLACK : WHITE
  const mark = await logo(sharp, pale ? 'black' : 'white', 150)
  const set = await words(sharp, [
    { text: c.l.kicker || '3 WAYS', weight: BOLD, track: -0.02, size: 262, x: W / 2, capTop: 640, align: 'centre', ink, max: 960, keepFoot: false },
    { text: c.l.title, weight: MEDIUM, track: LABEL_TRACK, size: 40, x: W / 2, capTop: 1254, align: 'centre', ink, max: W - SIDE * 2 },
  ])
  // Black on the wall and white on dark cloth, or the words go missing over a navy skirt.
  const sheet = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(set.layers).png().toBuffer()
  return jpeg(sharp, picture, [{ input: mark.png, left: Math.round((W - mark.width) / 2), top: 78 }, { input: pale && (await darkUnder(sharp, picture, sheet)) > 0.3 ? await twoInks(sharp, picture, sheet, 16) : sheet, left: 0, top: 0 }])
}
/** How much of the big words lies over dark cloth, 0 to 1. A little (a belt) is no reason to change ink. */
async function darkUnder(sharp: Sharp, picture: Buffer, sheet: Buffer): Promise<number> {
  const under = await sharp(picture).greyscale().blur(16).raw().toBuffer({ resolveWithObject: true })
  const ink = await sharp(sheet).ensureAlpha().raw().toBuffer()
  let dark = 0, n = 0
  for (let p = 0; p < W * 1180; p++) if (ink[p * 4 + 3] > 128) { n++; if (under.data[p * under.info.channels] < 112) dark++ }
  return n ? dark / n : 0
}

/**
 * Whether a cut-out is a person wearing the piece, not the piece: a white top goes with the
 * white wall and leaves a head over a gap, and a whole figure is far taller than it is wide.
 */
async function onSomeone(sharp: Sharp, cut: { png: Buffer; width: number; height: number }): Promise<boolean> {
  if (cut.height > cut.width * 2.9) return true
  const { data, info } = await sharp(cut.png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let empty = 0
  for (let y = 0; y < info.height; y++) {
    let any = false
    for (let x = 0; x < info.width && !any; x++) any = data[(y * info.width + x) * 4 + 3] > 60
    if (!any && y > 4 && y < info.height - 5) empty++
  }
  return empty > 3
}

/** The piece on its own: cut out where its shop shows it alone, else come in on it in her own photograph. */
async function pieceAlone(c: Ctx, w: number, h: number, worn?: Promise<Buffer>): Promise<{ cut: { png: Buffer; width: number; height: number; lifted: boolean } } | { close: Buffer }> {
  const piece = c.l.pieces[0]
  // A shop that will not hand its picture over (some refuse a server) is no reason to have no post.
  const cut = piece ? await cutOut(c.sharp, piece, w, h).catch(() => null) : null
  if (cut?.lifted && (cut.wall ?? 0) < 0.3 && !(await onSomeone(c.sharp, cut))) return { cut }
  const what = `${c.l.title} ${piece?.name ?? ''}`
  const [from, to] = /skirt|trouser|jean|pant|short/i.test(what) ? [0.36, 0.86] : /shoe|boot|heel|loafer|pump/i.test(what) ? [0.8, 1.03] : /dress|coat/i.test(what) ? [0.1, 0.8] : [0.08, 0.5]
  return { close: await partOf(c.sharp, await (worn ?? c.photo(0)), w, h, from, to, !!worn) }
}

/** A look sheet: the piece first, then the three ways, each with its occasion when they have different ones. */
async function drawWaysSheet(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const HW = W / 2, HH = H / 2
  const tiles = [0, 1, 2].map((n) => bigLogo({ ...c, l: { ...c.l, kicker: null, title: '' } }, n, { logo: false }))
  const looks = await Promise.all([1, 2, 3].map(async (n) => ({
    input: await sharp(await tiles[n - 1]).resize(HW, HH).png().toBuffer(),
    left: (n % 2) * HW, top: n > 1 ? HH : 0,
  })))
  const [alone, mark] = await Promise.all([pieceAlone(c, 300, 430, tiles[0]), logo(sharp, 'black', 130)])
  const base = await canvas(sharp, '#F6F6F6').composite([...looks, ...('cut' in alone
    ? await laid(sharp, alone.cut, HW / 2, 370)
    : [{ input: await sharp(alone.close).resize(300, 430).png().toBuffer(), left: Math.round(HW / 2 - 150), top: 155 }])]).png().toBuffer()
  // A long occasion goes on two lines, clear of her face.
  const fors = await Promise.all([0, 1, 2].map((i) => (c.l.captions[i] ? wrapped(sharp, c.l.captions[i], MEDIUM, 0.04, 22, 150, 2) : Promise.resolve([] as string[]))))
  const set = await words(sharp, [
    { text: c.l.kicker ?? '', weight: BOLD, track: 0.02, size: 32, x: 45, capTop: 54, align: 'left', ink: BLACK, max: HW - 80 },
    { text: c.l.title, weight: MEDIUM, track: 0.04, size: 27, x: 45, capTop: 95, align: 'left', ink: BLACK, max: HW - 80, keepFoot: false },
    // Beside her head: which way it is, and what it is for when there is an occasion.
    ...[1, 2, 3].flatMap((n) => {
      const occasion = c.l.captions[n - 1] ?? '', x = ((n % 2) + 1) * HW - 45, top = (n > 1 ? HH : 0) + 54
      return [
        { text: `WAY ${n}`, weight: BOLD, track: 0.04, size: 24, x, capTop: top, align: 'right' as const, ink: BLACK, max: 180 },
        ...fors[n - 1].map((text, k) => ({ text, weight: MEDIUM, track: 0.04, size: 22, x, capTop: top + 32 + k * 27, align: 'right' as const, ink: BLACK, max: 156 })),
      ]
    }),
  ])
  return jpeg(sharp, base, [{ input: mark.png, left: 45, top: H - 45 - mark.height }, ...set.layers])
}

/** The piece on creased paper, three white-edged prints of it worn laid down the right. */
async function drawWaysPaper(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const PW = 330, PH = 400, EDGE = 12
  const spots = [{ x: 862, y: 252, turn: 1.6 }, { x: 720, y: 672, turn: -1.8 }, { x: 862, y: 1096, turn: 1.2 }]
  const [sheet, alone, prints] = await Promise.all([paper(sharp), pieceAlone(c, 470, 760), Promise.all(spots.map(async (s, i) => {
    const number = (await word(sharp, { text: String(i + 1), weight: BOLD, track: 0, size: 44, x: 26, capTop: 24, align: 'left', ink: BLACK }))!
    const shown = await standing(sharp, await c.photo(i), 24, PH - 16, PW, PH)
    const dark = (await sharp(await sharp(shown).extract({ left: 20, top: 20, width: 40, height: 40 }).greyscale().png().toBuffer()).stats()).channels[0].mean < 120
    const flat = await sharp(shown).composite([dark ? { ...number.layer, input: await inkedWhite(sharp, number.layer.input) } : number.layer])
      .extend({ top: EDGE, bottom: EDGE, left: EDGE, right: EDGE, background: '#FDFDFB' }).png().toBuffer()
    const turned = await sharp(flat).ensureAlpha().rotate(s.turn, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true })
    return { png: turned.data, width: turned.info.width, height: turned.info.height, lifted: false }
  }))])
  const piece = 'cut' in alone ? alone.cut
    : { png: await sharp(alone.close).resize(400, 646).extend({ top: EDGE, bottom: EDGE, left: EDGE, right: EDGE, background: '#FDFDFB' }).png().toBuffer(), width: 424, height: 670, lifted: false }
  const layers: Layer[] = [...await laid(sharp, piece, 'cut' in alone ? 290 : 272, 560)]
  for (let i = 0; i < 3; i++) layers.push(...await laid(sharp, prints[i], spots[i].x, spots[i].y))
  const picture = await grained(sharp, await sharp(sheet).composite(layers).removeAlpha().png().toBuffer(), 9)
  const lines = await wrapped(sharp, c.l.title, MEDIUM, -0.01, 70, 560, 3)
  const mark = await logo(sharp, 'black', 130)
  const top = 1290 - lines.length * 66
  const set = await words(sharp, [
    { text: c.l.kicker ?? '', weight: BOLD, track: 0.02, size: 46, x: 60, capTop: top - 58, align: 'left', ink: BLACK, max: 560 },
    ...lines.map((text, i) => ({ text, weight: MEDIUM, track: -0.01, size: 70, x: 60, capTop: top + i * 66, align: 'left' as const, ink: BLACK, max: 560 })),
  ])
  return jpeg(sharp, picture, [{ input: mark.png, left: 60, top: 60 }, ...set.layers])
}
/** Black lettering turned white, by its own shape. */
const inkedWhite = async (sharp: Sharp, png: Buffer) => sharp(png).negate({ alpha: false }).png().toBuffer()

/** One way: its number large at the left, her at the right, what the piece is worn with at the foot. */
async function drawWaysOne(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const { png, pale } = await whitened(sharp, await standing(sharp, await c.photo(0), 76, 1270))
  const BY = 185
  const base = pale
    ? await sharp({ create: { width: W, height: H, channels: 3, background: { r: PAPER_WHITE, g: PAPER_WHITE, b: PAPER_WHITE } } }).composite([{ input: await sharp(png).extract({ left: 0, top: 0, width: W - BY, height: H }).toBuffer(), left: BY, top: 0 }]).png().toBuffer()
    : png
  const picture = await grained(sharp, base, 7)
  const ink = pale ? BLACK : WHITE
  const mark = await logo(sharp, pale ? 'black' : 'white', 150)
  const MAX = 330, SMALL = 23, PITCH = 31
  const list: Word[] = [
    { text: c.l.kicker || '1', weight: BOLD, track: -0.02, size: 440, x: 72, capTop: 196, align: 'left', ink, max: 330, keepFoot: false },
    { text: c.l.title, weight: MEDIUM, track: 0.04, size: 30, x: SIDE, capTop: 566, align: 'left', ink, max: MAX },
  ]
  const rows: { brand: string; name: string[] }[] = []
  for (const p of c.l.pieces.slice(0, 4)) rows.push({ brand: p.brand, name: await wrapped(sharp, shortName(p.name, p.brand), MEDIUM, 0.04, SMALL, MAX, 2) })
  const tall = rows.reduce((s, r) => s + (r.brand ? 1 : 0) + r.name.length, 0) * PITCH + (rows.length - 1) * 20
  let y = 1262 - tall
  if (rows.length) list.push({ text: 'WORN WITH', weight: MEDIUM, track: LABEL_TRACK, size: SMALL, x: SIDE, capTop: y - 48, align: 'left', ink, max: MAX })
  for (const r of rows) {
    if (r.brand) { list.push({ text: r.brand, weight: BOLD, track: 0.04, size: SMALL, x: SIDE, capTop: y, align: 'left', ink, max: MAX }); y += PITCH }
    for (const text of r.name) { list.push({ text, weight: MEDIUM, track: 0.04, size: SMALL, x: SIDE, capTop: y, align: 'left', ink, max: MAX }); y += PITCH }
    y += 20
  }
  return jpeg(sharp, picture, [{ input: mark.png, left: SIDE, top: 73 }, ...(await words(sharp, list)).layers])
}

// ─── brand slides ────────────────────────────────────────────────────────────


/** A brand's own pictures are framed close to the head already, so almost nothing comes off the top. */
const HIGH = { head: 0.05 }

/** The big headline: the small line and the title at the foot, the logo top left. On `base` (a picture already cut and grained) or, with none, on rose. */
async function headlineOn(sharp: Sharp, base: Buffer | null, title: string, kicker: string | null, withLogo = true): Promise<Buffer> {
  const SIZE = 133, PITCH = Math.round(SIZE * 0.92)
  const lines = await wrapped(sharp, title, BOLD, -0.01, SIZE, W - SIDE * 2, 4)
  const cap = (await letterLine(sharp, 'H', BOLD, -0.01, SIZE)).cap.height * SIZE
  // The title on top, the small line under it (the rule above): the small line stands where
  // the title's foot was, the title 35 above it.
  const SMALL = 43, small = kicker?.trim() ? (await letterLine(sharp, 'H', MEDIUM, 0.14, SMALL)).cap.height * SMALL : 0
  const under = H - 118 - small
  const last = (small ? under - 35 : H - 118) - cap, first = last - (lines.length - 1) * PITCH
  const list: Word[] = [
    ...lines.map((text, i) => ({ text, weight: BOLD, track: -0.01, size: SIZE, x: SIDE, capTop: first + i * PITCH, align: 'left' as const, ink: WHITE, max: W - SIDE * 2 })),
    { text: kicker ?? '', weight: MEDIUM, track: 0.14, size: SMALL, x: SIDE, capTop: under, align: 'left', ink: WHITE, max: W - SIDE * 2 },
  ]
  const mark: Layer[] = withLogo ? [{ input: (await logo(sharp, 'white', 150)).png, left: SIDE, top: 73 }] : []
  if (!base) return jpeg(sharp, await grained(sharp, await canvas(sharp, ROSE).png().toBuffer(), 6), [...mark, ...(await words(sharp, list)).layers])
  // A photograph under the words (Chloe, 2026-12-24: "would want a cover photo, not just the
  // pink"), left exactly as it is from head to foot (2026-12-26: no dark fade under the title).
  return jpeg(sharp, base, [...(withLogo ? [await logoOn(sharp, base, 150, SIDE, 73)] : []), ...(await wordsOn(sharp, base, list)).layers])
}

async function drawBrandCover(c: Ctx): Promise<Buffer> {
  return headlineOn(c.sharp, c.l.photos.length ? await grained(c.sharp, await tile(c.sharp, await c.photo(0), W, H, HIGH), 9) : null, c.l.title, c.l.kicker)
}

/** The brand's name in the middle of its own picture, the picture left as it is. */
async function nameOn(sharp: Sharp, base: Buffer, title: string, kicker: string | null, withLogo = false): Promise<Buffer> {
  const set = await wordsOn(sharp, base, [
    { text: title, weight: BOLD, track: -0.01, size: 92, x: W / 2, capTop: 628, align: 'centre', ink: WHITE, max: W - SIDE * 2, keepFoot: false },
    { text: kicker ?? '', weight: MEDIUM, track: LABEL_TRACK, size: 32, x: W / 2, capTop: 738, align: 'centre', ink: WHITE, max: W - SIDE * 2 },
  ])
  // The handle at the foot stands on other ground than the name, so its ink is chosen on its own.
  const handle = await wordsOn(sharp, base, [{ text: HANDLE, weight: MEDIUM, track: 0.04, size: 27, x: W / 2, capTop: 1240, align: 'centre', ink: WHITE }])
  return jpeg(sharp, base, [...(withLogo ? [await logoOn(sharp, base, 150, SIDE, 73)] : []), ...set.layers, ...handle.layers])
}

async function drawBrandName(c: Ctx): Promise<Buffer> {
  return nameOn(c.sharp, await grained(c.sharp, await tile(c.sharp, await c.photo(0), W, H, HIGH), 9), c.l.title, c.l.kicker)
}

/** The picture left as it is, the name at the left edge, white or black by what is under it. */
async function sideOn(sharp: Sharp, picture: Buffer, title: string, kicker: string | null, withLogo = false): Promise<Buffer> {
  const set = await wordsOn(sharp, picture, [
    { text: title, weight: BOLD, track: 0, size: 54, x: 60, capTop: 720, align: 'left', ink: WHITE, max: 620 },
    { text: kicker ?? '', weight: MEDIUM, track: LABEL_TRACK, size: 28, x: 60, capTop: 784, align: 'left', ink: WHITE, max: 620 },
  ])
  return jpeg(sharp, picture, [...(withLogo ? [await logoOn(sharp, picture, 150, SIDE, 73)] : []), ...set.layers])
}

async function drawBrandSide(c: Ctx): Promise<Buffer> {
  return sideOn(c.sharp, await grained(c.sharp, await tile(c.sharp, await c.photo(0), W, H, HIGH), 9), c.l.title, c.l.kicker)
}

/** Pasted paper: a warm off-white, a slow uneven light, and a few fine creases. */
async function paper(sharp: Sharp): Promise<Buffer> {
  // A coarse sheet of fixed numbers drawn out smooth: the same paper every time, with no banding.
  const cw = 9, ch = 11, seed = Buffer.from(Array.from({ length: cw * ch }, (_, i) => 218 + Math.round((Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1) * 30)))
  const uneven = await sharp(await sharp(seed, { raw: { width: cw, height: ch, channels: 1 } }).resize(W, H, { fit: 'fill', kernel: 'cubic' }).toColourspace('srgb').png().toBuffer()).blur(22).toColourspace('srgb').png().toBuffer()
  // Each crease is a lit edge beside a dark one, wandering a little.
  const crease = (d: string, o: number) => `<path d="${d}" transform="translate(2,2)" stroke="#fff" stroke-opacity="${o}" stroke-width="2.4"/><path d="${d}" stroke="#6E675B" stroke-opacity="${o * 0.62}" stroke-width="1.5"/>`
  const folds = svg(`<defs><filter id="b"><feGaussianBlur stdDeviation="0.9"/></filter></defs><g fill="none" filter="url(#b)">${[
    crease('M640 236 C700 214 742 262 806 238 S930 196 1080 228', 0.5), crease('M806 238 C822 330 788 392 812 470 S842 610 824 700', 0.42),
    crease('M600 560 C690 590 770 548 860 584 S1010 640 1080 612', 0.4), crease('M986 0 C972 92 1004 150 990 212', 0.42),
    crease('M780 900 C860 872 930 930 1080 890', 0.45), crease('M930 916 C914 1030 952 1130 926 1350', 0.4), crease('M770 1210 C880 1240 960 1196 1080 1226', 0.36),
  ].join('')}</g>`)
  return sharp(uneven).composite([{ input: svg('<rect width="100%" height="100%" fill="#E9E4D9"/>'), blend: 'multiply' }, { input: folds, left: 0, top: 0 }]).removeAlpha().linear(1.04, 0).png().toBuffer()
}

/**
 * A piece cut out to lie on a picture, where every scrap of its old ground would show: the
 * ground seen through a handle goes, and the soft shadow it stood on, and the pale hairline
 * round its edge. A picture that will not lift comes back as `pieceIn` gives it.
 */
async function cutOut(sharp: Sharp, piece: LayoutPiece, w: number, h: number): Promise<{ png: Buffer; width: number; height: number; lifted: boolean; wall?: number }> {
  const bytes = await fetchPicture(piece.image)
  const plain = () => pieceIn(sharp, piece, w, h)
  const src = await sharp(bytes).rotate().resize({ width: 1100, height: 1100, fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const sw = src.info.width, sh = src.info.height, px = src.data, n = sw * sh
  const border: number[] = []
  for (let x = 0; x < sw; x++) border.push(x, (sh - 1) * sw + x)
  for (let y = 1; y < sh - 1; y++) border.push(y * sw, y * sw + sw - 1)
  if (border.some((p) => px[p * 4 + 3] < 250)) return plain()
  const med = [0, 1, 2].map((c) => { const v = border.map((p) => px[p * 4 + c]).sort((a, b) => a - b); return v[v.length >> 1] })
  const off = (p: number) => Math.max(Math.abs(px[p * 4] - med[0]), Math.abs(px[p * 4 + 1] - med[1]), Math.abs(px[p * 4 + 2] - med[2]))
  if (Math.min(...med) < 150 || border.filter((p) => off(p) <= 14).length < border.length * 0.8) return plain()
  const next = (p: number) => { const x = p % sw; return [x ? p - 1 : -1, x < sw - 1 ? p + 1 : -1, p - sw, p + sw < n ? p + sw : -1].filter((q) => q >= 0) }
  const gone = new Uint8Array(n)
  const stack: number[] = []
  // As pale as the ground is not enough: a cream skirt on grey is a different colour, and stays whole.
  const tint = (p: number) => { const d = [0, 1, 2].map((c) => med[c] - px[p * 4 + c]), m = (d[0] + d[1] + d[2]) / 3; return Math.max(...d.map((v) => Math.abs(v - m))) }
  const isGround = (p: number) => off(p) <= 16 && (off(p) <= 5 || tint(p) <= 4)
  for (const p of border) if (isGround(p) && !gone[p]) { gone[p] = 1; stack.push(p) }
  while (stack.length) for (const q of next(stack.pop()!)) if (!gone[q] && isGround(q)) { gone[q] = 1; stack.push(q) }
  // Ground seen through the piece: enclosed, big enough to notice, and as flat as the ground itself.
  const seen = new Uint8Array(n)
  for (let p = 0; p < n; p++) {
    if (gone[p] || seen[p] || off(p) > 7) continue
    const patch = [p]; seen[p] = 1
    let sum = 0
    for (let i = 0; i < patch.length; i++) { sum += off(patch[i]); for (const q of next(patch[i])) if (!gone[q] && !seen[q] && off(q) <= 9) { seen[q] = 1; patch.push(q) } }
    if (patch.length > n * 0.0012 && sum / patch.length < 3.2) for (const q of patch) gone[q] = 1
  }
  // The shadow it stood on: darker than the ground but the same colour, and changing slowly.
  const lum = (p: number) => (px[p * 4] + px[p * 4 + 1] + px[p * 4 + 2]) / 3
  const ground = (med[0] + med[1] + med[2]) / 3
  const shade = (p: number) => { const d = ground - lum(p); return d > -4 && d < 105 && Math.max(...[0, 1, 2].map((c) => Math.abs(med[c] - px[p * 4 + c] - d))) < 9 }
  let kept = 0
  for (let p = 0; p < n; p++) if (!gone[p]) kept++
  if (kept < n * 0.03 || kept > n * 0.93) return plain()
  const more: number[] = [], trail: number[] = []
  for (let p = 0; p < n; p++) if (gone[p]) trail.push(p)
  const also = new Uint8Array(n)
  while (trail.length) { const p = trail.pop()!; for (const q of next(p)) if (!gone[q] && !also[q] && shade(q) && Math.abs(lum(q) - lum(p)) <= 5) { also[q] = 1; more.push(q); trail.push(q) } }
  // More than a strip means it has run into a pale piece: the shadow stays, the piece is whole.
  if (more.length < kept * 0.09) for (const q of more) gone[q] = 1
  // Only the piece itself: loose crumbs of shadow are dropped.
  const part = new Int32Array(n).fill(-1), sizes: number[] = []
  for (let p = 0; p < n; p++) {
    if (gone[p] || part[p] >= 0) continue
    const id = sizes.length, run = [p]; part[p] = id
    for (let i = 0; i < run.length; i++) for (const q of next(run[i])) if (!gone[q] && part[q] < 0) { part[q] = id; run.push(q) }
    sizes.push(run.length)
  }
  const big = Math.max(...sizes)
  let x0 = sw, x1 = -1, y0 = sh, y1 = -1
  const out = Buffer.alloc(n * 4)
  // How much of what is left is still the wall, a shade darker: a real photograph's wall is never one colour.
  let wall = 0, whole = 0
  for (let p = 0; p < n; p++) {
    if (gone[p] || sizes[part[p]] < big * 0.03) continue
    whole++; if (off(p) < 45 && tint(p) <= 6) wall++
    const x = p % sw, y = (p / sw) | 0
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
    out[p * 4] = px[p * 4]; out[p * 4 + 1] = px[p * 4 + 1]; out[p * 4 + 2] = px[p * 4 + 2]; out[p * 4 + 3] = 255
  }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1
  const cut = await sharp(out, { raw: { width: sw, height: sh, channels: 4 } }).extract({ left: x0, top: y0, width: cw, height: ch }).png().toBuffer()
  // Drawn in by a pixel and a half, then softened: the ground's pale hairline goes with it.
  const soft = await shapeOf(sharp, cut, 1.7, 1)
  for (let i = 0; i < soft.length; i++) soft[i] = Math.max(0, Math.min(255, Math.round((soft[i] - 150) * 2.9)))
  const clean = await withShape(sharp, await sharp(cut).removeAlpha().raw().toBuffer(), soft, cw, ch)
  const scale = Math.min(w / cw, h / ch), width = Math.max(1, Math.round(cw * scale)), height = Math.max(1, Math.round(ch * scale))
  return { png: await sharp(clean).resize(width, height, { fit: 'fill' }).png().toBuffer(), width, height, lifted: true, wall: wall / Math.max(1, whole) }
}

/** A cut-out with the slight shadow of something laid on a page, centred on a point. */
async function laid(sharp: Sharp, cut: { png: Buffer; width: number; height: number; lifted: boolean }, cx: number, cy: number): Promise<Layer[]> {
  let left = Math.round(cx - cut.width / 2), top = Math.round(cy - cut.height / 2)
  left = Math.max(0, Math.min(W - cut.width, left)); top = Math.max(0, Math.min(H - cut.height, top))
  // Room round it, or the soft shadow stops dead at the piece's own edges.
  const dx = Math.min(6, W - cut.width - left), dy = Math.min(9, H - cut.height - top)
  const room = Math.max(0, Math.min(24, left + dx, top + dy, W - cut.width - left - dx, H - cut.height - top - dy))
  const sw = cut.width + room * 2, sh = cut.height + room * 2
  const wide = await sharp(cut.png).ensureAlpha().extend({ top: room, bottom: room, left: room, right: room, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  const shadow = await withShape(sharp, Buffer.alloc(sw * sh * 3, 24), await shapeOf(sharp, wide, 7, cut.lifted ? 0.26 : 0.34), sw, sh)
  return [{ input: shadow, left: left + dx - room, top: top + dy - room }, { input: cut.png, left, top }]
}

/** Two of their pictures pasted on paper, their pieces cut out and laid over the join. */
async function drawBrandCollage(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const A: Rect = { x: 0, y: 0, w: 596, h: 640 }, B: Rect = { x: 0, y: 640, w: 770, h: 710 }
  const [one, two, sheet] = await Promise.all([
    tile(sharp, await c.photo(0), A.w, A.h, HIGH), tile(sharp, await c.photo(1), B.w, B.h, HIGH), paper(sharp),
  ])
  const n = c.l.pieces.length
  const spots = n === 1 ? [{ cx: 800, cy: 760, w: 470, h: 860 }] : n === 2
    ? [{ cx: 836, cy: 496, w: 420, h: 660 }, { cx: 846, cy: 1080, w: 410, h: 470 }]
    : [{ cx: 836, cy: 446, w: 420, h: 560 }, { cx: 880, cy: 1060, w: 350, h: 500 }, { cx: 560, cy: 690, w: 270, h: 300 }]
  const cuts = await Promise.all(c.l.pieces.slice(0, 3).map((p, i) => cutOut(sharp, p, spots[i].w, spots[i].h)))
  const layers: Layer[] = [
    { input: one, left: A.x, top: A.y }, { input: two, left: B.x, top: B.y },
    { input: svg(`<rect x="0" y="${B.y - 3}" width="${B.w + 3}" height="5" fill="${INK}"/><rect x="${B.w}" y="${B.y - 3}" width="4" height="${B.h + 3}" fill="${INK}"/>`), left: 0, top: 0 },
  ]
  for (let i = 0; i < cuts.length; i++) layers.push(...await laid(sharp, cuts[i], spots[i].cx, spots[i].cy))
  const picture = await grained(sharp, await sharp(sheet).composite(layers).removeAlpha().png().toBuffer(), 9)
  const set = await words(sharp, [
    { text: c.l.title, weight: BOLD, track: 0, size: 56, x: 1035, capTop: 62, align: 'right', ink: INK, max: 405 },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.05, size: 24, x: 1035, capTop: 122, align: 'right', ink: INK, max: 405 },
  ])
  return jpeg(sharp, picture, set.layers)
}

/** One of their pictures edge to edge, their pieces cut out down the right and across the foot. */
async function drawBrandOver(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const base = await tile(sharp, await c.photo(0), W, H, HIGH)
  const n = c.l.pieces.length
  const spots = n === 1 ? [{ cx: 780, cy: 1070, w: 480, h: 420 }] : n === 2
    ? [{ cx: 290, cy: 1095, w: 430, h: 400 }, { cx: 790, cy: 1080, w: 430, h: 440 }]
    : [{ cx: 205, cy: 1095, w: 310, h: 410 }, { cx: 540, cy: 1120, w: 310, h: 360 }, { cx: 880, cy: 1085, w: 310, h: 430 }]
  const cuts = await Promise.all(c.l.pieces.slice(0, 3).map((p, i) => cutOut(sharp, p, spots[i].w, spots[i].h)))
  const layers: Layer[] = []
  for (let i = 0; i < cuts.length; i++) layers.push(...await laid(sharp, cuts[i], spots[i].cx, spots[i].cy))
  const picture = await grained(sharp, await sharp(base).composite(layers).removeAlpha().png().toBuffer(), 9)
  const set = await wordsOn(sharp, picture, [
    { text: c.l.title, weight: BOLD, track: -0.01, size: 84, x: 60, capTop: 742, align: 'left', ink: WHITE, max: W - 120, keepFoot: false },
    { text: c.l.kicker ?? '', weight: MEDIUM, track: LABEL_TRACK, size: 30, x: 60, capTop: 828, align: 'left', ink: WHITE, max: W - 120 },
  ])
  return jpeg(sharp, picture, set.layers)
}

/** Four pictures, a thin white cross between them; one name at the foot, or a name on each. */
async function drawBrandFour(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const GAP = 10, w = (W - GAP) / 2, h = (H - GAP) / 2
  const places = grid(2, 2, 0, 0, w, h, GAP, GAP)
  const tiles = await Promise.all(places.map(async (r, i) => ({ input: await tile(sharp, await c.photo(i), r.w, r.h, HIGH), left: r.x, top: r.y })))
  const picture = await grained(sharp, await canvas(sharp, '#FFFFFF').composite(tiles).png().toBuffer(), 9)
  const names = c.l.captions.some(Boolean)
  const list: Word[] = names
    // Each name at the foot of its own picture: at the top it would cross a face.
    ? places.flatMap((r, i) => (c.l.captions[i] ? [{ text: c.l.captions[i], weight: BOLD, track: -0.005, size: 46, x: r.x + r.w / 2, capTop: r.y + r.h - 78, align: 'centre' as const, ink: WHITE, max: r.w - 70, keepFoot: false }] : []))
    : [{ text: c.l.title, weight: BOLD, track: 0, size: 76, x: W / 2, capTop: 1222, align: 'centre', ink: WHITE, max: W - SIDE * 2 }]
  // Each name by the picture it stands on: white on a dark one, black on a pale one.
  const layers: Layer[] = []
  for (const one of list) layers.push(...(await wordsOn(sharp, picture, [one])).layers)
  return jpeg(sharp, picture, layers)
}

// ─── the wardrobe post ───────────────────────────────────────────────────────

/**
 * The photograph, never shaded. A mirror photo of hers fills the picture with the title big at
 * the foot. One of our studio photographs is a whole outfit, so nothing of it is cut or written
 * over: it is framed head to shoes as a WHOLE OUTFIT cover is, the words small on the floor below.
 */
async function drawWardrobeCover(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  if (/\/higgsfield-shoots\//.test(c.l.photos[0])) {
    const picture = await coverPhotograph(sharp, { layout: 'label', photo: c.l.photos[0], title: c.l.title, kicker: c.l.kicker, logo: true, ink: 'auto', place: 'low', crop: 'full' })
    const at = await titleFirst(sharp, { top: 1197, size: LABEL }, { top: 1258, size: LABEL }, !!c.l.kicker?.trim())
    const label = (ink: string): Word[] => [
      { text: c.l.title, weight: BOLD, track: LABEL_TRACK, size: LABEL, x: SIDE, capTop: at.title, align: 'left', ink, max: W - SIDE * 2 },
      { text: c.l.kicker ?? '', weight: MEDIUM, track: LABEL_TRACK, size: LABEL, x: SIDE, capTop: at.small, align: 'left', ink, max: W - SIDE * 2 },
    ]
    const black = await words(sharp, label(INK))
    const dark = black.boxes.length > 0 && (await brightness(sharp, picture, black.boxes)) < 115
    return jpeg(sharp, picture, [await logoOn(sharp, picture, 150, SIDE, 73), ...(dark ? await words(sharp, label(WHITE)) : black).layers])
  }
  const picture = await tile(sharp, await c.photo(0), W, H, { plain: true, head: 0.5 })
  const { size, lines } = await stepTitle(sharp, c.l.title, W - SIDE * 2, 133, 3)
  const step = size * 0.94, small = c.l.kicker ? 80 : 0
  const cap = (await letterLine(sharp, 'H', BOLD, 0, size)).cap.height * size
  const top = H - 84 - small - cap - step * (lines.length - 1)
  const set = (ink: string): Word[] => [
    ...lines.map((text, i): Word => ({ text, weight: BOLD, track: -0.01, size, x: SIDE, capTop: top + i * step, align: 'left', ink })),
    { text: c.l.kicker ?? '', weight: MEDIUM, track: 0.14, size: 43, x: SIDE, capTop: H - 84 - 30, align: 'left', ink, max: W - SIDE * 2 },
  ]
  const white = await words(sharp, set(WHITE))
  const pale = white.boxes.length > 0 && (await brightness(sharp, picture, white.boxes)) > 165
  return jpeg(sharp, picture, [await logoOn(sharp, picture, 150, SIDE, 73), ...(pale ? await words(sharp, set(INK)) : white).layers])
}

/** Where an app's first screen puts things: a whole phone, in a phone's own proportions, on a 1080 × 1350 slide. */
const STEP = { x: 238, y: 30, w: 604, h: 1290, r: 88 }
const PANEL: Rect = { x: 256, y: 128, w: 568, h: 640 }
const PANEL_R = 54, PANEL_GROUND = '#ECECED'

/** A title broken over as few lines as it needs, at the largest size that lets it. */
async function stepTitle(sharp: Sharp, text: string, max: number, from: number, most: number): Promise<{ size: number; lines: string[] }> {
  for (let size = from; ; size -= 4) {
    const lines = await wrapped(sharp, text, BOLD, -0.01, size, max, 20)
    const widest = Math.max(0, ...await Promise.all(lines.map(async (l) => lineWidth((await letterLine(sharp, l, BOLD, -0.01, size)).strip, size))))
    if ((lines.length <= most && widest <= max) || size <= 40) return { size, lines: lines.slice(0, most) }
  }
}

/**
 * One of the three slides: the phone's own white screen, its picture panel, the title in bold
 * with the line under it, and the button (the App Store badge on the last).
 */
/** How much of its size the handset keeps, so its edge has ground all round it. */
const HELD = 0.955
/** The handset behind the white screen: a black edge in a fine metal rim, with its side buttons (Chloe, 2026-12-26). */
function handset(): Buffer {
  const { x, y, w, h, r } = STEP, black = 15, rim = 5, out = black + rim
  const key = (left: number, top: number, tall: number) => `<rect x="${left}" y="${top}" width="9" height="${tall}" rx="3" fill="#55565A"/>`
  return svg(`<defs><linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8E8F94"/><stop offset="0.5" stop-color="#4A4B4F"/><stop offset="1" stop-color="#85868B"/></linearGradient></defs>`
    + key(x - out - 5, y + 200, 44) + key(x - out - 5, y + 280, 84) + key(x - out - 5, y + 384, 84) + key(x + w + out - 4, y + 310, 132)
    + `<rect x="${x - out}" y="${y - out}" width="${w + out * 2}" height="${h + out * 2}" rx="${r + out}" fill="url(#rim)"/>`
    + `<rect x="${x - black}" y="${y - black}" width="${w + black * 2}" height="${h + black * 2}" rx="${r + black}" fill="#0A0A0A"/>`)
}

async function onStep(c: Ctx, at: number, panel: Buffer): Promise<Buffer> {
  const { sharp } = c
  const { x, y, w, h, r } = STEP
  const last = at === WARDROBE_POST.length - 1
  const middle = W / 2
  const dots = WARDROBE_POST.map((_, i) => ({ w: i === at ? 26 : 10, on: i === at }))
  const wide = dots.reduce((n, d) => n + d.w, 0) + (dots.length - 1) * 8
  let dx = middle - wide / 2
  const dotY = PANEL.y + PANEL.h - 32
  const dotMarks = dots.map((d) => { const s = `<rect x="${dx}" y="${dotY - 5}" width="${d.w}" height="10" rx="5" fill="${d.on ? INK : '#C9C9CC'}"/>`; dx += d.w + 8; return s }).join('')
  const right = x + w - 44, line = y + 53
  const bars = [0, 1, 2, 3].map((i) => `<rect x="${right - 112 + i * 8}" y="${line + 3 - i * 4}" width="5.5" height="${7 + i * 4}" rx="1.5" fill="${INK}"/>`).join('')
  const wx = right - 56, wy = line + 10
  const wifi = [19, 12.5, 6].map((q) => `<path d="M ${wx - q * 0.72} ${wy - q * 0.72} A ${q} ${q} 0 0 1 ${wx + q * 0.72} ${wy - q * 0.72}" fill="none" stroke="${INK}" stroke-width="4"/>`).join('')
  const button: Rect = { x: x + 32, y: 1094, w: w - 64, h: 98 }
  const card = svg(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#fff"/><rect x="${middle - 95}" y="${y + 24}" width="190" height="56" rx="28" fill="#000"/>${bars}${wifi}`
    + `<rect x="${right - 32}" y="${line - 8}" width="32" height="18" rx="6" fill="${INK}"/><rect x="${right + 2}" y="${line - 2}" width="3" height="6" rx="1.5" fill="${INK}"/>`
    + (last ? '' : `<rect x="${button.x}" y="${button.y}" width="${button.w}" height="${button.h}" rx="32" fill="${INK}"/>`)
    + `<rect x="${middle - 102}" y="${y + h - 26}" width="204" height="8" rx="4" fill="#000"/>`)
  const title = await stepTitle(sharp, c.l.title, 528, 60, 2)
  const SMALL = 32, APART = 43
  let small = await wrapped(sharp, c.l.kicker ?? '', MEDIUM, 0.06, SMALL, 520, 2)
  // Two lines of much the same length: one word is never left on its own under the rest.
  for (let max = 470; small.length === 2 && small[1].length < small[0].length * 0.7 && max > 240; max -= 30) {
    const tried = await wrapped(sharp, c.l.kicker ?? '', MEDIUM, 0.06, SMALL, max, 9)
    if (tried.length > 2) break
    small = tried
  }
  const cap = (await letterLine(sharp, 'H', BOLD, 0, title.size)).cap.height * title.size
  const lead = title.size * 0.98, tall = cap + lead * (title.lines.length - 1) + (small.length ? 36 + 22 + (small.length - 1) * APART : 0)
  // The words sit in the middle of the room between the panel and the button.
  let top = Math.round((PANEL.y + PANEL.h + button.y - tall) / 2)
  const list: Word[] = title.lines.map((text, i) => ({ text, weight: BOLD, track: -0.01, size: title.size, x: middle, capTop: top + i * lead, align: 'centre', ink: INK, max: 528 }))
  top += cap + lead * (title.lines.length - 1) + 36
  small.forEach((text, i) => list.push({ text, weight: MEDIUM, track: 0.06, size: SMALL, x: middle, capTop: top + i * APART, align: 'centre', ink: INK, max: 528 }))
  list.push({ text: '9:41', weight: BOLD, track: 0, size: 28, x: x + 66, capTop: y + 43, align: 'left', ink: INK })
  if (!last) list.push({ text: 'NEXT', weight: BOLD, track: 0.04, size: 34, x: middle, capTop: button.y + 37, align: 'centre', ink: WHITE })
  const layers: Layer[] = [
    { input: card, left: 0, top: 0 },
    { input: await rounded(sharp, panel, PANEL.w, PANEL.h, PANEL_R), left: PANEL.x, top: PANEL.y },
    { input: svg(`<rect x="${middle - wide / 2 - 14}" y="${dotY - 14}" width="${wide + 28}" height="28" rx="14" fill="#fff"/>${dotMarks}`), left: 0, top: 0 },
    ...(await words(sharp, list)).layers,
  ]
  if (last) {
    const badge = await sharp(await own('instagram/app-store-badge.png', 'The App Store badge')).resize({ height: 104 }).png().toBuffer({ resolveWithObject: true })
    layers.push({ input: badge.data, left: Math.round(middle - badge.info.width / 2), top: button.y - 3 })
  }
  // The phone's own edge round the white, then the whole handset brought in from the slide's edges.
  const held = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: handset(), left: 0, top: 0 }, ...layers]).png().toBuffer()
  const across = Math.round(W * HELD), down = Math.round(H * HELD)
  return jpeg(sharp, await sharp(Buffer.from(silverSvg(W, H))).png().toBuffer(), [{ input: await sharp(held).resize(across, down).png().toBuffer(), left: Math.round((W - across) / 2), top: Math.round((H - down) / 2) }])
}

const panelOf = (sharp: Sharp, layers: Layer[]) => sharp({ create: { width: PANEL.w, height: PANEL.h, channels: 3, background: PANEL_GROUND } }).composite(layers).png().toBuffer()

/** The pieces in a ring of white circles, side by side as they go round. Few pieces take larger circles. */
async function ringPanel(c: Ctx): Promise<Buffer> {
  const { sharp } = c
  const n = c.l.pieces.length
  const d = n >= 7 ? 140 : n >= 5 ? 168 : n === 1 ? 400 : n === 4 ? 190 : n === 3 ? 164 : 230
  const cx = PANEL.w / 2, cy = PANEL.h / 2 - 14
  const reach = n === 1 ? 0 : (PANEL.w - 36 - d) / 2
  const layers = await Promise.all(c.l.pieces.map(async (p, i): Promise<Layer> => {
    const turn = -Math.PI / 2 + (i * 2 * Math.PI) / n
    // Two or three pieces stand in a row: a ring of them reads as scattered.
    const x = n <= 3 && n > 1 ? cx + (i - (n - 1) / 2) * (d + 16) : cx + Math.cos(turn) * reach, y = n <= 3 ? cy : cy + Math.sin(turn) * reach
    const room = Math.round(d * 0.68)
    const cut = await pieceIn(sharp, p, room, room)
    const circle = await sharp(svg(`<circle cx="${d / 2}" cy="${d / 2}" r="${d / 2 - 1}" fill="#fff" stroke="#E2E2E4" stroke-width="1.5"/>`, d, d))
      .composite([{ input: cut.png, left: Math.round((d - cut.width) / 2), top: Math.round((d - cut.height) / 2) }]).png().toBuffer()
    return { input: circle, left: Math.round(x - d / 2), top: Math.round(y - d / 2) }
  }))
  return panelOf(sharp, layers)
}

/** A screen of the app in a phone `w` across, cut to what shows in the panel. `from` is how far down it starts. */
async function phoneIn(sharp: Sharp, id: PhoneScreen, w: number, left: number, top: number, from = 0): Promise<Layer[]> {
  const shot = await sharp(await screenFile(sharp, id)).resize({ width: w }).png().toBuffer({ resolveWithObject: true })
  const edge = Math.round(w * 0.022), whole = shot.info.height + edge * 2, across = w + edge * 2, r = Math.round(w * 0.13)
  const body = await sharp(svg(`<rect width="${across}" height="${whole}" rx="${r + edge}" fill="#0A0A0A"/>`, across, whole))
    .composite([{ input: await rounded(sharp, shot.data, w, shot.info.height, r), left: edge, top: edge }]).png().toBuffer()
  const skip = Math.round(shot.info.height * from), height = Math.min(whole - skip, PANEL.h - top)
  return [{ input: await sharp(body).extract({ left: 0, top: skip, width: across, height }).png().toBuffer(), left, top }]
}

/** One screen, close. "Found in your photos" opens on the piece it found, down to the yes. */
const foundPanel = async (c: Ctx) => c.l.screen === 'found'
  ? panelOf(c.sharp, await phoneIn(c.sharp, 'found', 526, (PANEL.w - 550) / 2, 0, 0.345))
  : panelOf(c.sharp, await phoneIn(c.sharp, c.l.screen, 400, (PANEL.w - 418) / 2, 36))

/**
 * Her wardrobe and, in front of it, the screen she chose. On her own two screens the piece is
 * ringed in the wardrobe and an arrow carries it to the outfit it was styled in (Chloe, 2026-12-26:
 * "circle the black blazer and then do an arrow to the styled outfit").
 */
async function stylePanel(c: Ctx): Promise<Buffer> {
  const back = { w: 372, left: 16, top: 26 }, front = { w: 292, left: PANEL.w - 16 - 304, top: 96 }
  const layers = [...await phoneIn(c.sharp, 'wardrobe', back.w, back.left, back.top), ...await phoneIn(c.sharp, c.l.screen, front.w, front.left, front.top)]
  if (c.l.screen === 'styled') {
    // Where the blazer is on each screen, in the screens' own pixels (921 across).
    const on = (p: { w: number; left: number; top: number }, x: number, y: number) => ({ x: p.left + p.w * 0.022 + (x * p.w) / 921, y: p.top + p.w * 0.022 + (y * p.w) / 921 })
    const from = on(back, 188, 1050), to = on(front, 92, 560)
    const rx = 66, ry = 76
    const start = { x: from.x + rx * 0.8, y: from.y - ry * 0.68 }
    const bend = { x: start.x + 34, y: to.y - 14 }
    const angle = Math.atan2(to.y - bend.y, to.x - bend.x)
    const barb = (t: number) => `${to.x - 30 * Math.cos(angle + t)} ${to.y - 30 * Math.sin(angle + t)}`
    const marks = `<ellipse cx="${from.x}" cy="${from.y}" rx="${rx}" ry="${ry}"/><path d="M ${start.x} ${start.y} Q ${bend.x} ${bend.y} ${to.x} ${to.y}"/><path d="M ${barb(0.55)} L ${to.x} ${to.y} L ${barb(-0.55)}"/>`
    layers.push({ input: svg(`<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" stroke-width="13">${marks}</g><g stroke="${ROSE}" stroke-width="7">${marks}</g></g>`, PANEL.w, PANEL.h), left: 0, top: 0 })
  }
  return panelOf(c.sharp, layers)
}

/** The template as a JPEG Instagram takes. Throws with a message she can read. */
/**
 * The words of a post's COVER (covers.ts). A cover is lettered with the templates' own lockups
 * and nothing else (Chloe, 2026-12-24: the covers' own arrangements "look too Claude-y… make
 * sure you are sticking to brand guidelines"), so a cover and a template slide are one hand:
 *   label     the photograph post: the title and, under it, the small line, bottom left at the grid's label size, logo top left
 *   headline  the brand cover: the title at 133 at the foot, the small line under it
 *   middle    the name in the middle, the small line under it
 *   across    the logo and the title on one line across her
 *   side      the name small at the left, the picture left as it is
 * `picture` is the cover's photograph, already framed 1080 × 1350 and grained.
 */
export async function coverWords(sharp: Sharp, lockup: 'label' | 'headline' | 'middle' | 'across' | 'side', picture: Buffer, title: string, kicker: string | null, withLogo: boolean): Promise<Buffer> {
  switch (lockup) {
    case 'headline': return headlineOn(sharp, picture, title, kicker, withLogo)
    case 'middle': return nameOn(sharp, picture, title, kicker, withLogo)
    // A cover's wall is read nearer her: where its sides were added, the light has been let fall away.
    case 'across': return acrossOn(sharp, picture, title, kicker, '', [180, 240, W - 240, W - 180])
    case 'side': return sideOn(sharp, picture, title, kicker, withLogo)
    default: return jpeg(sharp, picture, await photoWords(sharp, picture, kicker, title, withLogo))
  }
}

export async function composeLayout(l: PostLayout): Promise<Buffer> {
  const def = layoutDef(l.layout)
  if (!def) throw new Error('That template is no longer there')
  const sharp = await loadSharp()
  // A brand post's cover stands without a photograph: the title on rose.
  const needsPhoto = def.photos > 0 && def.id !== 'brand-cover' && !(def.id === 'phone' && l.screen !== 'photo')
  if (needsPhoto && !l.photos.length) throw new Error(def.photos === 1 ? 'Choose a photograph for it first' : 'Choose its photographs first')
  if (def.pieces && !def.brand && !def.ways && !l.pieces.length) throw new Error('Choose the piece it shows first')
  // A layout with more places than photographs goes round them again, so it always draws.
  const photo = (i: number) => fetchPicture(sized(l.photos[i % l.photos.length]))
  const c: Ctx = { sharp, l, photo }
  switch (def.id) {
    case 'photo': return drawPhoto(c)
    case 'beside': return drawBeside(c)
    case 'halves': return drawHalves(c)
    case 'card': return drawCard(c)
    case 'four': return drawFour(c)
    case 'four-captions': return drawFourCaptions(c)
    case 'six': return drawSix(c)
    case 'edit-five': return drawEditFive(c)
    case 'hero-four': return drawHeroFour(c)
    case 'fold-out': return drawFoldOut(c)
    case 'polaroid': return drawPolaroid(c)
    case 'phone': return drawPhone(c)
    case 'glass': return drawGlass(c)
    case 'shop-look': return drawShopLook(c)
    case 'binder': return drawBinder(c)
    case 'across': return drawAcross(c)
    case 'prints': return drawPrints(c)
    case 'logo-big': return jpeg(sharp, await bigLogo(c, 0, { name: true }))
    case 'logo-soft': return jpeg(sharp, await softLogo(c))
    case 'logo-four': return drawLogoFour(c)
    case 'wardrobe': return drawWardrobeCover(c)
    case 'wardrobe-ring': return onStep(c, 0, await ringPanel(c))
    case 'wardrobe-found': return onStep(c, 1, await foundPanel(c))
    case 'wardrobe-style': return onStep(c, 2, await stylePanel(c))
    case 'ways-row': return drawWaysRow(c)
    case 'ways-wall': return drawWaysWall(c)
    case 'ways-sheet': return drawWaysSheet(c)
    case 'ways-paper': return drawWaysPaper(c)
    case 'ways-one': return drawWaysOne(c)
    case 'brand-cover': return drawBrandCover(c)
    case 'brand-name': return drawBrandName(c)
    case 'brand-side': return drawBrandSide(c)
    case 'brand-collage': return drawBrandCollage(c)
    case 'brand-over': return drawBrandOver(c)
    case 'brand-four': return drawBrandFour(c)
  }
}

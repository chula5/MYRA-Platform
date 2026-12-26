// INSTAGRAM STUDIO — drawing a PHONE PAGE (phone-slide.ts). 1080 × 1350.
//
// The photograph is only cropped: no fade, no veil, no grade (it was chosen for its light). The
// phone is drawn round the screenshot, with its own soft shadow. The words are Archivo at the
// grid's sizes, in one colour: black or white, whichever the ground under them carries.

import 'server-only'
import { letterLine, loadOwnFile, loadSharp, placeLine, type DrawLayer, type SharpLib } from './cover-draw'
import { fitTitle } from './app-views'
import { silverSvg } from './silver'
import { PHONE_GROUNDS, WORD_PLACES, phoneWants, type PhoneSlide } from './phone-slide'

const W = 1080, H = 1350, MARGIN = 60
/** The phone, at the size it is built before it is brought down: the glass, its edge, its corner. */
const GLASS = { w: 858, h: 1865, edge: 22, corner: 118 }

const cache = new Map<string, Promise<Buffer>>()
function read(url: string, whole = false): Promise<Buffer> {
  const was = cache.get(url)
  if (was) return was
  const got = (async () => {
    const res = await fetch(whole ? url : url.replace(/(\/image\/upload\/)(?=v\d+\/)/, '$1w_2000,c_limit,f_jpg,q_94/'), { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error('One of the pictures could not be read. Try again')
    return Buffer.from(await res.arrayBuffer())
  })()
  cache.set(url, got)
  if (cache.size > 40) cache.delete(cache.keys().next().value as string)
  got.catch(() => cache.delete(url))
  return got
}

const svg = (w: number, h: number, inner: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inner}</svg>`)

async function phone(sharp: SharpLib, screen: Buffer, width: number): Promise<{ png: Buffer; w: number; h: number }> {
  const { w, h, edge: b, corner: r } = GLASS
  // The island is drawn on: a screenshot leaves it out.
  const glass = await sharp(await sharp(screen).rotate().resize(w, h, { fit: 'cover', position: 'top', kernel: 'lanczos3' }).ensureAlpha()
    .composite([{ input: svg(w, h, `<rect x="${w / 2 - 119}" y="33" width="238" height="72" rx="36" fill="#000"/>`) }]).png().toBuffer())
    .composite([{ input: svg(w, h, `<rect width="${w}" height="${h}" rx="${r}" fill="#fff"/>`), blend: 'dest-in' }]).png().toBuffer()
  const W2 = w + b * 2, H2 = h + b * 2
  const whole = await sharp(svg(W2, H2, `<rect width="${W2}" height="${H2}" rx="${r + b}" fill="#0a0a0b"/><rect x="2" y="2" width="${W2 - 4}" height="${H2 - 4}" rx="${r + b - 2}" fill="none" stroke="#4a4a4e" stroke-width="2"/>`)).composite([{ input: glass, left: b, top: b }]).png().toBuffer()
  const made = await sharp(whole).resize({ width, kernel: 'lanczos3' }).png().toBuffer({ resolveWithObject: true })
  return { png: made.data, w: made.info.width, h: made.info.height }
}

/** The eight numbers that carry the glass's four corners on to the screenshot's. */
function homography(from: number[][], to: number[][]): number[] {
  const A: number[][] = [], b: number[] = []
  from.forEach(([x, y], i) => { const [u, v] = to[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(u, v) })
  for (let i = 0; i < 8; i++) {
    let p = i
    for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r
    ;[A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]
    for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i] }
  }
  return b.map((v, i) => v / A[i][i])
}

/** The screen in a phone that is part of the photograph: turned to its angle, behind the picture, seen through the glass. */
async function inHand(sharp: SharpLib, picture: Buffer, screen: Buffer, slot: number[]): Promise<Buffer> {
  const q = [0, 1, 2, 3].map((i) => [(slot[i * 2] / 100) * W, (slot[i * 2 + 1] / 100) * H])
  const mid = [0, 1].map((k) => q.reduce((a, p) => a + p[k], 0) / 4)
  // A hair larger than the glass, so no edge of it is left empty.
  const big = q.map((p) => { const l = Math.hypot(p[0] - mid[0], p[1] - mid[1]); return [p[0] + ((p[0] - mid[0]) / l) * 3, p[1] + ((p[1] - mid[1]) / l) * 3] })
  const sw = Math.max(200, Math.min(GLASS.w, Math.round(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) * 1.6))), sh = Math.round((sw * GLASS.h) / GLASS.w), k = sw / GLASS.w
  const s = await sharp(await sharp(screen).rotate().resize(sw, sh, { fit: 'cover', position: 'top', kernel: 'lanczos3' }).png().toBuffer())
    .composite([{ input: svg(sw, sh, `<rect x="${sw / 2 - 119 * k}" y="${33 * k}" width="${238 * k}" height="${72 * k}" rx="${36 * k}" fill="#000"/>`) }]).removeAlpha().raw().toBuffer()
  const h = homography(big, [[0, 0], [sw, 0], [sw, sh], [0, sh]])
  const out = Buffer.alloc(W * H * 3, 10)
  const x0 = Math.max(0, Math.floor(Math.min(...big.map((p) => p[0])))), x1 = Math.min(W - 1, Math.ceil(Math.max(...big.map((p) => p[0]))))
  const y0 = Math.max(0, Math.floor(Math.min(...big.map((p) => p[1])))), y1 = Math.min(H - 1, Math.ceil(Math.max(...big.map((p) => p[1]))))
  const N = 3, DIM = 0.94 // glass in a room is a little under white
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const sum = [0, 0, 0]
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const px = x + (i + 0.5) / N, py = y + (j + 0.5) / N, w = h[6] * px + h[7] * py + 1
      const u = Math.max(0, Math.min(sw - 1.001, (h[0] * px + h[1] * py + h[2]) / w - 0.5)), v = Math.max(0, Math.min(sh - 1.001, (h[3] * px + h[4] * py + h[5]) / w - 0.5))
      const a = u | 0, b = v | 0, f = u - a, g = v - b, at = (b * sw + a) * 3
      for (let c = 0; c < 3; c++) sum[c] += (s[at + c] * (1 - f) + s[at + 3 + c] * f) * (1 - g) + (s[at + sw * 3 + c] * (1 - f) + s[at + sw * 3 + 3 + c] * f) * g
    }
    for (let c = 0; c < 3; c++) out[(y * W + x) * 3 + c] = Math.round((sum[c] / (N * N)) * DIM)
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).composite([{ input: await sharp(picture).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer() }]).png().toBuffer()
}

/** A layer that may hang off the page, cut to what is on it. */
async function onPage(sharp: SharpLib, png: Buffer, left: number, top: number): Promise<DrawLayer | null> {
  const m = await sharp(png).metadata()
  const x0 = Math.max(0, -left), y0 = Math.max(0, -top), x1 = Math.min(m.width!, W - left), y1 = Math.min(m.height!, H - top)
  if (x1 <= x0 || y1 <= y0) return null
  return { input: await sharp(png).extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }).png().toBuffer(), left: left + x0, top: top + y0 }
}

async function withPhone(sharp: SharpLib, page: Buffer, p: PhoneSlide): Promise<Buffer> {
  if (!p.screen) return page
  const ph = await phone(sharp, await read(p.screen), Math.round((p.size / 100) * W))
  const left = Math.round((p.x / 100) * W - ph.w / 2), top = Math.round((p.y / 100) * H)
  const m = 60, r = Math.round((ph.w * 140) / 902)
  const shadow = await sharp(svg(ph.w + m * 2, ph.h + m * 2, `<rect x="${m}" y="${m}" width="${ph.w}" height="${ph.h}" rx="${r}" fill="#000" fill-opacity="0.5"/>`)).blur(14).png().toBuffer()
  const layers = (await Promise.all([onPage(sharp, shadow, left - m + 14, top - m + 16), onPage(sharp, ph.png, left, top)])).filter((l): l is DrawLayer => !!l)
  return sharp(page).composite(layers).png().toBuffer()
}

/** The title over as many lines as it needs, never wider than the page leaves it. */
async function broken(sharp: SharpLib, text: string, weight: number, track: number, size: number, max: number): Promise<string[]> {
  // " / " is a line break she set herself; past that, as many words as fit.
  const parts = text.split(' / ').filter(Boolean)
  if (parts.length > 1) return (await Promise.all(parts.map((t) => broken(sharp, t, weight, track, size, max)))).flat()
  const lines: string[] = []
  for (const word of text.split(' ').filter(Boolean)) {
    const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word
    const l = await letterLine(sharp, next, weight, track, size)
    if (lines.length && (l.strip.width * size) / 200 <= max) lines[lines.length - 1] = next
    else lines.push(word)
  }
  return lines
}

type Set = Awaited<ReturnType<typeof placeLine>>[]
async function setWords(sharp: SharpLib, p: PhoneSlide): Promise<Set> {
  let T = p.big ? { size: 133, track: -0.01, pitch: 122 } : { size: 47, track: 0.08, pitch: 61 }
  const S = p.big ? { size: 43, track: 0.14 } : { size: 47, track: 0.08 }
  const x = p.centre ? W / 2 : Math.round((p.wordsX / 100) * W), max = p.centre ? W - 180 : W - MARGIN - x
  const align = p.centre ? 'centre' as const : 'left' as const
  let title = await broken(sharp, p.title, 800, T.track, T.size, max)
  // Three lines at most: a longer headline is brought down as the app slides bring theirs.
  if (p.big && title.length > 3 && !p.title.includes(' / ')) { const fit = fitTitle(p.title, max); title = fit.lines; T = { ...T, size: fit.size, pitch: Math.round(fit.size * 0.92) } }
  const small = await broken(sharp, p.small, 500, S.track, S.size, max)
  const cap = async (weight: number, size: number) => (await letterLine(sharp, 'H', weight, 0, size)).cap.height * size
  const capT = await cap(800, T.size), capS = await cap(500, S.size)
  const gap = p.big ? 35 : T.pitch - capT
  const tall = (title.length ? (title.length - 1) * T.pitch + capT : 0) + (title.length && small.length ? gap : 0) + (small.length ? (small.length - 1) * 61 + capS : 0)
  // Words that would run off the foot come up; the words are never made smaller.
  let y = Math.max(MARGIN, Math.min((p.wordsY / 100) * H - (p.centre ? tall / 2 : 0), H - MARGIN - tall))
  const set: Set = []
  for (const t of title) { set.push(await placeLine(sharp, await letterLine(sharp, t, 800, T.track, T.size), x, y, align)); y += T.pitch }
  if (title.length) y += capT + gap - T.pitch
  for (const s of small) { set.push(await placeLine(sharp, await letterLine(sharp, s, 500, S.track, S.size), x, y, align)); y += 61 }

  return set
}

type Box = { left: number; top: number; width: number; height: number }
/** How plainly the words would stand off what is under them, in black and in white: 0 to 255,
 *  judged where they are nearly lost, because one unreadable letter spoils the line. */
async function reads(sharp: SharpLib, page: Buffer, set: { box: Box }[]): Promise<{ black: number; white: number }> {
  const lum: number[] = []
  for (const { box: b } of set) {
    const left = Math.max(0, Math.min(W - 2, b.left)), top = Math.max(0, Math.min(H - 2, b.top))
    const width = Math.max(1, Math.min(W - left, b.width)), height = Math.max(1, Math.min(H - top, b.height))
    lum.push(...Array.from((await sharp(page).extract({ left, top, width, height }).greyscale().resize(Math.max(8, Math.round(width / 12)), 5, { fit: 'fill' }).raw().toBuffer()) as Buffer))
  }
  lum.sort((x, y) => x - y)
  const at = (q: number) => lum[Math.min(lum.length - 1, Math.floor(q * lum.length))] ?? 128
  return { black: at(0.04), white: 255 - at(0.96) }
}

/** Whether words would run over the phone laid on the page. */
function onPhone(p: PhoneSlide, set: { box: Box }[]): boolean {
  let box: number[] | null = null
  if (p.slot) { const xs = [0, 2, 4, 6].map((i) => (p.slot![i] / 100) * W), ys = [1, 3, 5, 7].map((i) => (p.slot![i] / 100) * H); box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  else if (p.screen) { const w = (p.size / 100) * W, h = (w * (GLASS.h + GLASS.edge * 2)) / (GLASS.w + GLASS.edge * 2), l = (p.x / 100) * W - w / 2, t = (p.y / 100) * H; box = [l, t, l + w, t + h] }
  return !!box && set.some(({ box: b }) => b.left < box![2] + 20 && b.left + b.width > box![0] - 20 && b.top < box![3] + 14 && b.top + b.height > box![1] - 14)
}

/** A headline that has grown a line pushes the phone under it down; the phone never sits on the words. */
async function clearOfWords(sharp: SharpLib, p: PhoneSlide): Promise<PhoneSlide> {
  if (!p.big || p.best || p.picture || !p.screen || p.y <= p.wordsY) return p
  const set = await setWords(sharp, p)
  if (!onPhone(p, set)) return p
  const foot = Math.max(...set.map(({ box: b }) => b.top + b.height))
  return { ...p, y: Math.max(p.y, ((foot + 56) / H) * 100) }
}

/** The logo's place on the page. The small one goes to the top corner the words are not in; on a
 *  page with a phone, to the corner it reads best in, in the words' own ink. */
async function logoAt(sharp: SharpLib, p: PhoneSlide, words: Set, page?: Buffer, ink: 'black' | 'white' = 'white') {
  const file = await loadOwnFile('myra-logo-white.png')
  if (!file) throw new Error('The logo could not be read, so the page was not drawn. Try again')
  const made = await sharp(file).trim().resize({ width: p.logo === 'big' ? 760 : 150 }).png().toBuffer({ resolveWithObject: true })
  const { width, height } = made.info
  if (p.logo === 'big') return { png: made.data as Buffer, box: { left: Math.round((W - width) / 2), top: Math.round((p.logoY / 100) * H - height / 2), width, height } }
  if (page && p.screen) {
    const right = W - MARGIN - width, foot = H - 73 - height
    let best: Box | null = null, most = -Infinity
    const corners = [[MARGIN, 73], [right, 73], [right, foot], [MARGIN, foot]]
    // No clear corner: over the words, or under them, where the ground is already known to carry their ink.
    if (words.length) {
      const left = Math.min(...words.map(({ box: b }) => b.left)), first = Math.min(...words.map(({ box: b }) => b.top)), last = Math.max(...words.map(({ box: b }) => b.top + b.height))
      if (first - 44 - height > 73) corners.push([left, first - 44 - height])
      if (last + 44 + height < H - 73) corners.push([left, last + 44])
    }
    for (let i = 0; i < corners.length; i++) {
      const [left, top] = corners[i]
      const box = { left, top, width, height }
      const score = (await reads(sharp, page, [{ box }]))[ink] - i * 4 - (i > 3 ? 20 : 0) - (onPhone(p, [{ box }]) ? 600 : 0) - (words.some(({ box: b }) => over(b, box)) ? 600 : 0)
      if (score > most) { most = score; best = box }
    }
    return { png: made.data as Buffer, box: best! }
  }
  const taken = words.some(({ box: b }) => b.top < 73 + height + 20 && b.left < MARGIN + width + 20)
  return { png: made.data as Buffer, box: { left: taken ? W - MARGIN - width : MARGIN, top: 73, width, height } }
}

const over = (a: { left: number; top: number; width: number; height: number }, b: typeof a) => a.left < b.left + b.width + 20 && a.left + a.width > b.left - 20 && a.top < b.top + b.height + 20 && a.top + a.height > b.top - 20

async function lettered(sharp: SharpLib, page: Buffer, p: PhoneSlide): Promise<Buffer> {
  if (!p.title && !p.small && p.logo === 'none') return page
  const spots = p.best ? [WORD_PLACES['bottom left'], WORD_PLACES['top left'], WORD_PLACES['bottom right'], WORD_PLACES['top right']] : [{ wordsX: p.wordsX, wordsY: p.wordsY }]
  let set: Set = [], ink: 'black' | 'white' = 'white', most = -Infinity
  for (let i = 0; i < spots.length; i++) {
    const tried = await setWords(sharp, { ...p, ...spots[i] })
    const r = await reads(sharp, page, tried)
    // On a plain colour the grid decides: black on grey and white, white on rose and black.
    const as = p.ink === 'auto' ? (!p.picture ? (p.ground === 'rose' || p.ground === 'black' ? 'white' : 'black') : r.black > r.white ? 'black' : 'white') : p.ink
    // Bottom left is the grid's own place, so another has to be clearly better to win.
    const mark = p.logo === 'big' ? (await logoAt(sharp, p, tried)).box : null
    const score = Math.min(r[as], 150) - i * 6 - (onPhone(p, tried) ? 200 : 0) - (mark && tried.some(({ box }) => over(box, mark)) ? 400 : 0)
    if (score > most) { most = score; set = tried; ink = as }
  }
  const marks: { layer: DrawLayer }[] = []
  if (p.logo !== 'none') {
    const { png, box } = await logoAt(sharp, p, set, page, ink)
    marks.push({ layer: { input: png, left: box.left, top: box.top } })
    // Alone on the picture the logo takes its own ink; with words it takes theirs.
    if (!set.length && p.ink === 'auto') {
      const lum = (await sharp(page).extract({ ...box, top: Math.max(0, Math.min(H - box.height, box.top)) }).greyscale().resize(1, 1, { fit: 'fill' }).raw().toBuffer())[0]
      ink = lum > 150 ? 'black' : 'white'
    }
  }
  const layers = await Promise.all([...set, ...marks].map(async ({ layer }) => {
    const png = ink === 'white' ? layer.input : await sharp(layer.input).ensureAlpha().linear([0, 0, 0, 1], [0, 0, 0, 0]).png().toBuffer()
    return onPage(sharp, png, layer.left, layer.top)
  }))
  return sharp(page).composite(layers.filter((l): l is DrawLayer => !!l)).png().toBuffer()
}

/** The words on a plain colour, and the photograph edge to edge under them, just as it is. */
async function framed(sharp: SharpLib, p: PhoneSlide): Promise<Buffer> {
  const set = await setWords(sharp, { ...p, best: false, ...WORD_PLACES['top left'] })
  let foot = set.length ? Math.max(...set.map(({ box: b }) => b.top + b.height)) : 0
  // The logo sits in the colour too, at the right on the last line, or on a line of its own when the words reach it.
  let logo: DrawLayer | null = null
  if (p.logo !== 'none') {
    const { png, box } = await logoAt(sharp, { ...p, logo: 'small' }, set)
    const edge = set.length ? Math.round(Math.min(...set.map(({ box: b }) => b.left))) : MARGIN
    const at = { ...box, left: W - edge - box.width, top: Math.max(73, Math.round(foot - box.height)) }
    if (set.some(({ box: b }) => over(b, at))) Object.assign(at, { left: edge, top: Math.round(foot + 36) })
    foot = Math.max(foot, at.top + at.height)
    const white = p.ink === 'auto' ? p.ground === 'rose' || p.ground === 'black' : p.ink === 'white'
    logo = { input: white ? png : await sharp(png).ensureAlpha().linear([0, 0, 0, 1], [0, 0, 0, 0]).png().toBuffer(), left: at.left, top: at.top }
  }
  const top = foot ? Math.round(foot + 52) : 0
  const whole = p.slot && p.screen ? await inHand(sharp, await read(p.picture!, true), await read(p.screen), p.slot) : await sharp(await read(p.picture!)).rotate().removeAlpha().png().toBuffer()
  const wide = await sharp(whole).resize({ width: W, kernel: 'lanczos3' }).png().toBuffer({ resolveWithObject: true })
  const h = Math.min(H - top, wide.info.height)
  const part = await sharp(wide.data).extract({ left: 0, top: Math.round(((wide.info.height - h) * p.crop) / 100), width: W, height: h }).png().toBuffer()
  const page = await (p.ground === 'grey' ? sharp(Buffer.from(silverSvg(W, H))).removeAlpha() : sharp({ create: { width: W, height: H, channels: 3, background: PHONE_GROUNDS[p.ground] } })).composite([{ input: part, left: 0, top: H - h }, ...(logo ? [logo] : [])]).png().toBuffer()
  return sharp(await lettered(sharp, page, { ...p, picture: null, slot: null, screen: null, logo: 'none', best: false, ...WORD_PLACES['top left'] })).removeAlpha().jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer()
}

/** The page as a JPEG Instagram takes. Throws with a message she can read. */
export async function composePhone(p: PhoneSlide): Promise<Buffer> {
  const wants = phoneWants(p)
  if (wants) throw new Error(wants)
  const sharp = await loadSharp()
  let page: Buffer
  if (p.picture && p.framed) return framed(sharp, p)
  if (p.picture && p.slot && p.screen) {
    const page = await inHand(sharp, await read(p.picture, true), await read(p.screen), p.slot)
    return sharp(await lettered(sharp, page, p)).removeAlpha().jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer()
  }
  if (p.picture) {
    const turned = await sharp(await read(p.picture)).rotate().toBuffer({ resolveWithObject: true })
    const { width: mw, height: mh } = turned.info
    const cw = Math.min(mw, Math.floor((mh * W) / H)), ch = Math.min(mh, Math.floor((mw * H) / W))
    page = await sharp(turned.data).extract({ left: Math.round(((mw - cw) * (p.art ? p.crop : 50)) / 100), top: Math.round(((mh - ch) * p.crop) / 100), width: cw, height: ch }).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha().png().toBuffer()
  } else {
    page = await (p.ground === 'grey' ? sharp(Buffer.from(silverSvg(W, H))).removeAlpha() : sharp({ create: { width: W, height: H, channels: 3, background: PHONE_GROUNDS[p.ground] } })).png().toBuffer()
  }
  p = await clearOfWords(sharp, p)
  return sharp(await lettered(sharp, await withPhone(sharp, page, p), p)).removeAlpha().jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer()
}

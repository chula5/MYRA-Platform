// REEL ASSETS — pictures made ready for the film, and the film recorded.
//
// A shop's product photo sits on its own white or pale ground; on the MYRA silver that would
// be a white box. So each piece is lifted off its ground here, in the browser (the ground is
// found from the picture's edges and removed from the outside in). A picture that will not
// lift cleanly (a piece photographed in a street, or the colour of the wall behind it) is cut
// out by Cloudinary instead, as MYRA's own model photos are; until that is ready, and on the
// small cards where it has never been asked for, it is shown whole, as a photograph on a card.
//
// The video is the same canvas drawing, encoded one frame at a time (WebCodecs): every frame
// is drawn for its own exact moment, so the film is even however busy the computer is. Chloe,
// 2026-12-20: the first version recorded the canvas as it played and came out juddery.

import { thumbUrl } from '@/lib/image-utils'
import type { PhotoPiece } from '@/lib/review-photos'
import { videoTemplate, type ReelAnchor, type VideoTemplateId } from '@/lib/instagram-studio/types'
import { REEL_FPS, REEL_H, REEL_W, drawReel, filmSeconds, type LayPiece, type Scene, type SceneFrame, type Sprite } from './reel-engine'
import { writeMp4, type Mp4Colour, type Mp4Sample } from './reel-mp4'

let api = '/api/admin/instagram/reels'
/** Where the studio's video route is (one place to change it). */
export function setReelApi(path: string) { api = path }

/** One line of the film: this piece, with this one of its looks. */
export interface FrameChoice { anchor: ReelAnchor; look: number }

const sprites = new Map<string, Promise<Sprite | null>>()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 'later' = Cloudinary is still making it (it answers 423 while it cuts a model out, which
 *  can take a minute the first time a photo is asked for). */
async function bitmap(src: string, patient = false): Promise<ImageBitmap | 'later' | null> {
  let later = false
  for (let i = 0; i < (patient ? 4 : 2); i++) {
    try {
      const res: Response = await fetch(src, { cache: later ? 'reload' : 'default' })
      if (res.ok) return await createImageBitmap(await res.blob())
      later = res.status === 423
      if (!later && res.status < 500) return null
    } catch { /* try once more */ }
    await sleep(patient ? 2500 : 600)
  }
  return later ? 'later' : null
}
const drawn = (b: ImageBitmap | 'later' | null): ImageBitmap | null => (b === 'later' ? null : b)

function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w))
  canvas.height = Math.max(1, Math.round(h))
  return canvas
}

/** Crop to what is actually there. Null when nearly nothing is. */
function trimmed(src: HTMLCanvasElement, data: Uint8ClampedArray): Sprite | null {
  const { width: w, height: h } = src
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < x0 || y1 < y0 || (x1 - x0) * (y1 - y0) < w * h * 0.02) return null
  const out = canvasOf(x1 - x0 + 1, y1 - y0 + 1)
  out.getContext('2d')!.drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
  return { source: out, w: out.width, h: out.height, cut: true }
}

/** Lift a piece off its plain ground; a picture without one comes back whole (cut: false). */
function liftOff(bmp: ImageBitmap): Sprite {
  const w = bmp.width
  const h = bmp.height
  const canvas = canvasOf(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0)
  const whole: Sprite = { source: canvas, w, h, cut: false }
  let image: ImageData
  try { image = ctx.getImageData(0, 0, w, h) } catch { return whole }
  const d = image.data

  // Already a cut-out (clear corners): only the empty margin goes.
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].filter((p) => d[p * 4 + 3] < 16).length
  if (corners >= 3) return trimmed(canvas, d) ?? whole

  // The ground's colour: the middle of what runs round the edge.
  const edge: number[] = []
  for (let x = 0; x < w; x += 2) { edge.push(x, (h - 1) * w + x) }
  for (let y = 0; y < h; y += 2) { edge.push(y * w, y * w + w - 1) }
  const mid = (c: number) => { const v = edge.map((p) => d[p * 4 + c]).sort((a, b) => a - b); return v[v.length >> 1] }
  const [r, g, b] = [mid(0), mid(1), mid(2)]
  const far = (p: number) => Math.max(Math.abs(d[p * 4] - r), Math.abs(d[p * 4 + 1] - g), Math.abs(d[p * 4 + 2] - b))
  const plain = edge.filter((p) => far(p) < 26).length / edge.length
  const light = 0.299 * r + 0.587 * g + 0.114 * b
  if (plain < 0.72 || light < 150) return whole

  // From the edge inwards, everything that is still the ground.
  const TOLERANCE = 30
  const gone = new Uint8Array(w * h)
  const stack: number[] = []
  for (const p of edge) if (!gone[p] && far(p) < TOLERANCE) { gone[p] = 1; stack.push(p) }
  while (stack.length) {
    const p = stack.pop()!
    const x = p % w
    if (x > 0 && !gone[p - 1] && far(p - 1) < TOLERANCE) { gone[p - 1] = 1; stack.push(p - 1) }
    if (x < w - 1 && !gone[p + 1] && far(p + 1) < TOLERANCE) { gone[p + 1] = 1; stack.push(p + 1) }
    if (p >= w && !gone[p - w] && far(p - w) < TOLERANCE) { gone[p - w] = 1; stack.push(p - w) }
    if (p < w * (h - 1) && !gone[p + w] && far(p + w) < TOLERANCE) { gone[p + w] = 1; stack.push(p + w) }
  }
  let removed = 0
  for (let p = 0; p < gone.length; p++) if (gone[p]) removed++
  const share = removed / gone.length
  // Too little gone = it was not a ground; nearly all gone = the piece went with it.
  if (share < 0.1 || share > 0.965) return whole

  // Where the cut runs, the piece should stand clearly apart from the ground. If much of the
  // edge is a near match (a cream dress on a cream wall), the ground has eaten into the piece:
  // better the whole photograph than a piece with bites out of it.
  const edgeOf: number[] = []
  let faint = 0
  for (let p = 0; p < gone.length; p++) {
    if (gone[p]) continue
    const x = p % w
    const touches = (x > 0 && gone[p - 1]) || (x < w - 1 && gone[p + 1]) || (p >= w && gone[p - w]) || (p < w * (h - 1) && gone[p + w])
    if (!touches) continue
    edgeOf.push(p)
    if (far(p) < 52) faint++
  }
  if (edgeOf.length && faint / edgeOf.length > 0.4) return whole

  for (let p = 0; p < gone.length; p++) if (gone[p]) d[p * 4 + 3] = 0
  // Soften the cut edge so it does not look scissored.
  for (const p of edgeOf) d[p * 4 + 3] = Math.min(d[p * 4 + 3], 150)
  ctx.putImageData(image, 0, 0)
  return trimmed(canvas, d) ?? whole
}

/** A cut-out as it arrives from Cloudinary, trimmed to the piece. */
function cutSprite(bmp: ImageBitmap): Sprite | null {
  const canvas = canvasOf(bmp.width, bmp.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0)
  try { return trimmed(canvas, ctx.getImageData(0, 0, canvas.width, canvas.height).data) } catch { return null }
}

// The cut-outs Cloudinary has already been asked for, by piece, remembered in this browser so
// the small cards can show them without asking (asking is what costs).
const CUTS_KEY = 'myra-reel-cuts-v1'
function knownCuts(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(CUTS_KEY) ?? '{}') ?? {} } catch { return {} }
}
function rememberCut(itemId: string, url: string) {
  try { localStorage.setItem(CUTS_KEY, JSON.stringify({ ...knownCuts(), [itemId]: url })) } catch { /* private window: asked again next time */ }
}
const asked = new Map<string, Promise<string | null>>()
function askForCut(itemId: string): Promise<string | null> {
  let made = asked.get(itemId)
  if (!made) {
    made = fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'cut', itemId }) })
      .then((r) => r.json()).then((j) => (typeof j?.url === 'string' ? j.url : null)).catch(() => null)
    asked.set(itemId, made)
  }
  return made
}

/** A piece from the library, off its ground. `size` is the widest it will be drawn. `cut`
 *  names the piece when a picture that will not lift here may be sent to Cloudinary for it:
 *  'ask' for the pieces of a film she is making, 'known' for cards (only what already exists). */
export function pieceSprite(url: string, size: 256 | 640, cut?: { itemId: string; mode: 'ask' | 'known' }): Promise<Sprite | null> {
  const key = `piece:${size}:${cut?.mode ?? '-'}:${url}`
  let made = sprites.get(key)
  if (!made) {
    made = (async () => {
      const bmp = drawn(await bitmap(thumbUrl(url, size)))
      if (!bmp) return null
      const lifted = liftOff(bmp)
      if (lifted.cut || !cut) return lifted
      const address = knownCuts()[cut.itemId] ?? (cut.mode === 'ask' ? await askForCut(cut.itemId) : null)
      if (!address) return lifted
      rememberCut(cut.itemId, address)
      const got = await bitmap(address, cut.mode === 'ask')
      const sprite = got && got !== 'later' ? cutSprite(got) : null
      if (sprite) return sprite
      // Not remembered while the cut-out is on its way, so the next build asks for it again.
      if (got === 'later') sprites.delete(key)
      return { ...lifted, pending: got === 'later' && cut.mode === 'ask' }
    })()
    sprites.set(key, made)
  }
  return made
}

/** One address for a shoot's cut-out, always the same, so Cloudinary cuts each photo once. */
export function modelCutUrl(url: string): string | null {
  const i = url.indexOf('/upload/')
  if (!url.includes('res.cloudinary.com') || i === -1) return null
  return `${url.slice(0, i + 8)}e_background_removal/f_png,w_900,c_limit/${url.slice(i + 8)}`
}

// The model photos whose cut-outs exist, remembered in this browser like the pieces' are: a
// cut-out that exists costs nothing to open again, one that does not costs 76 transformations
// of a small monthly allowance. So the small cards open only what is known to exist, and the
// editor asks the server first, which says no once the allowance is nearly gone. (2026-12-21:
// a page of Line-up cards each asking for nine cut-outs spent an eighth of the month in a minute.)
const MODEL_CUTS_KEY = 'myra-reel-model-cuts-v1'
function knownModelCuts(): string[] {
  try { const list = JSON.parse(localStorage.getItem(MODEL_CUTS_KEY) ?? '[]'); return Array.isArray(list) ? list : [] } catch { return [] }
}
function rememberModelCut(url: string) {
  try { const list = knownModelCuts(); if (!list.includes(url)) localStorage.setItem(MODEL_CUTS_KEY, JSON.stringify([...list, url])) } catch { /* private window: asked again next time */ }
}
let refused = false
/** True once the server has said the month's cut-out allowance is nearly gone. */
export const cutOutsRefused = () => refused
const askedModels = new Map<string, Promise<string | null>>()
function askForModelCut(url: string): Promise<string | null> {
  let made = askedModels.get(url)
  if (!made) {
    made = fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'cut', shootUrl: url }) })
      .then((r) => r.json()).then((j) => { if (j?.error === 'allowance') refused = true; return typeof j?.url === 'string' ? j.url : null }).catch(() => null)
    askedModels.set(url, made)
  }
  return made
}

/** A picture that arrives already cut out (a PNG with nothing behind the figure), trimmed to
 *  her; null for an ordinary photograph. An icon's pictures can be either. */
async function alreadyCut(url: string, width: number): Promise<Sprite | null> {
  if (!/\.(png|webp|avif|gif)(\?|$)/i.test(url)) return null
  const i = url.indexOf('/upload/')
  const bmp = drawn(await bitmap(url.includes('res.cloudinary.com') && i !== -1 ? `${url.slice(0, i + 8)}f_png,w_${width},c_limit/${url.slice(i + 8)}` : url))
  if (!bmp) return null
  const canvas = canvasOf(bmp.width, bmp.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0)
  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    let clear = 0
    for (let p = 3; p < data.length; p += 16) if (data[p] < 12) clear++
    // A cut-out figure leaves most of its frame empty; a photograph leaves none.
    return clear > data.length / 16 * 0.15 ? trimmed(canvas, data) : null
  } catch { return null }
}

/** The look on a model: cut out when it is one of MYRA's own shoots, else the photo whole.
 *  'ask' (the film she is making) may have a new cut-out made; 'known' (the cards) may not.
 *  `own`: the picture may be a cut-out already (an icon's), and is then used as it is. */
export function modelSprite(url: string, mode: 'ask' | 'known' = 'ask', own = false): Promise<Sprite | null> {
  const key = `model:${mode}:${own}:${url}`
  let made = sprites.get(key)
  if (!made) {
    made = (async () => {
      // Small for the cards, which look at every picture of everyone on the page.
      const ready = own ? await alreadyCut(url, mode === 'ask' ? 900 : 320) : null
      if (ready) return ready
      const direct = modelCutUrl(url)
      const cut = !direct ? null : knownModelCuts().includes(url) ? direct : mode === 'ask' ? await askForModelCut(url) : null
      const got = cut ? await bitmap(cut, true) : null
      const bmp = drawn(got)
      if (bmp) {
        const canvas = canvasOf(bmp.width, bmp.height)
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(bmp, 0, 0)
        try {
          const sprite = trimmed(canvas, ctx.getImageData(0, 0, canvas.width, canvas.height).data)
          if (sprite) { rememberModelCut(url); return sprite }
        } catch { /* shown whole below */ }
      }
      const whole = drawn(await bitmap(thumbUrl(url, 828)))
      // Not remembered while the cut-out is on its way, so the next build asks for it again.
      if (got === 'later') sprites.delete(key)
      return whole ? { source: whole, w: whole.width, h: whole.height, cut: false, pending: got === 'later' } : null
    })()
    sprites.set(key, made)
  }
  return made
}

// How each model photograph stands, for the films that put cut-out figures side by side
// (lib/instagram-studio/poses). Read once by the server, then remembered in this browser.
export type Poses = Record<string, { ok: boolean; why: string }>
const POSES_KEY = 'myra-reel-poses-v1'
function knownPoses(): Poses {
  try { return JSON.parse(localStorage.getItem(POSES_KEY) ?? '{}') ?? {} } catch { return {} }
}
/** The poses of these photographs, for those that could be read. One not in the answer is unknown, and is used. */
export async function posesOf(urls: string[]): Promise<Poses> {
  const known = knownPoses()
  const fresh = Array.from(new Set(urls)).filter((u) => !known[u])
  for (let i = 0; i < fresh.length; i += 16) {
    const json = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'poses', urls: fresh.slice(i, i + 16) }) })
      .then((r) => r.json()).catch(() => null)
    if (json?.poses && typeof json.poses === 'object') Object.assign(known, json.poses)
  }
  if (fresh.length) { try { localStorage.setItem(POSES_KEY, JSON.stringify(known)) } catch { /* private window: read again next time */ } }
  const out: Poses = {}
  for (const u of urls) if (known[u]) out[u] = known[u]
  return out
}

/** A model photograph whole, backdrop and all, for the films that fill the screen with it. The
 *  shoots are far bigger than the film; 2400 across keeps a close-up sharp. An ordinary resize,
 *  not a cut-out, so it costs next to nothing. */
export function photoSprite(url: string, width: 600 | 2400): Promise<Sprite | null> {
  const key = `photo:${width}:${url}`
  let made = sprites.get(key)
  if (!made) {
    made = (async () => {
      const i = url.indexOf('/upload/')
      const src = url.includes('res.cloudinary.com') && i !== -1 ? `${url.slice(0, i + 8)}f_jpg,q_90,w_${width},c_limit/${url.slice(i + 8)}` : thumbUrl(url, 828)
      const bmp = drawn(await bitmap(src, true))
      return bmp ? { source: bmp, w: bmp.width, h: bmp.height, cut: false } : null
    })()
    sprites.set(key, made)
  }
  return made
}

let lettered: Promise<void> | null = null
/** Archivo, for the words on a film: a canvas only draws a face the page has already loaded.
 *  If it will not load the words are drawn in the site's own face instead. */
function lettering(): Promise<void> {
  lettered ??= Promise.all([['ExtraBold', '800'], ['Medium', '500']].map(async ([file, weight]) => {
    const face = new FontFace('Archivo', `url(/fonts/Archivo-${file}.woff)`, { weight, style: 'normal' })
    document.fonts.add(await face.load())
  })).then(() => undefined, () => { lettered = null })
  return lettered
}

let icon: Promise<Sprite | null> | null = null
/** The MYRA logo, trimmed to its letters. */
function iconSprite(): Promise<Sprite | null> {
  icon ??= (async () => {
    const bmp = drawn(await bitmap('/myra-logo-black.png'))
    if (!bmp) return null
    const canvas = canvasOf(bmp.width, bmp.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bmp, 0, 0)
    try { return trimmed(canvas, ctx.getImageData(0, 0, canvas.width, canvas.height).data) } catch { return { source: bmp, w: bmp.width, h: bmp.height, cut: true } }
  })()
  return icon
}

/** Top to toe, for an outfit that has no model photo yet. */
const LAY_ORDER = ['outerwear', 'top', 'dress', 'bottom', 'shoe', 'bag']

/** The pieces a flat lay shows: the theme's piece and up to three more, in the order they are
 *  worn. Jewellery and small accessories are too small to read in a film and are left out. */
export function layPieces(anchor: ReelAnchor, pieces: PhotoPiece[]): PhotoPiece[] {
  const rank = (p: PhotoPiece) => LAY_ORDER.indexOf(p.item_id === anchor.piece.item_id ? anchor.slot : p.slot)
  const others = pieces.filter((p) => p.item_id !== anchor.piece.item_id && rank(p) !== -1).sort((a, b) => rank(a) - rank(b)).slice(0, 3)
  const at = Math.max(0, rank(anchor.piece))
  return [...others.filter((p) => rank(p) < at), anchor.piece, ...others.filter((p) => rank(p) >= at)]
}

/** Everything a film needs, loaded. `size` 256 is for the small previews. A frame whose
 *  pictures will not load is left out rather than drawn empty. */
export async function buildScene(choices: FrameChoice[], opts: { size: 256 | 640; words?: string | null; film?: VideoTemplateId }): Promise<Scene> {
  const film = opts.film ?? 'piece-to-outfit'
  const uses = videoTemplate(film).uses
  const words = opts.words?.trim() || null
  const [icon] = await Promise.all([iconSprite(), lettering()])
  const cuts = opts.size === 640 ? 'ask' : 'known'
  const own = videoTemplate(film).source === 'icon'

  // The films made of model photographs: a look that has not been photographed is not in them,
  // and no piece is cut out for them (they never show one).
  if (uses !== 'pieces') {
    const shot = await Promise.all(choices.map(async ({ anchor, look }): Promise<SceneFrame | null> => {
      const url = (anchor.looks[look] ?? anchor.looks[0])?.shoot_url
      if (!url) return null
      if (uses === 'photos') {
        const photo = await photoSprite(url, opts.size === 640 ? 2400 : 600)
        return photo ? { piece: photo, model: null, photo, lay: [] } : null
      }
      // A line-up stands the models on the silver, so each must come off her backdrop.
      const model = await modelSprite(url, cuts, own)
      return model && (model.cut || model.pending) ? { piece: model, model, lay: [] } : null
    }))
    const frames = shot.filter((f): f is SceneFrame => !!f)
    return { film, frames, pending: frames.some((f) => f.model?.pending), icon, words }
  }

  const built = await Promise.all(choices.map(async ({ anchor, look }): Promise<SceneFrame | null> => {
    const chosen = anchor.looks[look] ?? anchor.looks[0]
    const [piece, model] = await Promise.all([
      pieceSprite(anchor.piece.image_url, opts.size, { itemId: anchor.piece.item_id, mode: opts.size === 640 ? 'ask' : 'known' }),
      chosen?.shoot_url ? modelSprite(chosen.shoot_url, cuts) : Promise.resolve(null),
    ])
    if (!piece) return null
    if (model) return { piece, model, lay: [] }
    const lay = (await Promise.all(layPieces(anchor, chosen?.pieces ?? []).map(async (p): Promise<LayPiece | null> => {
      const mine = p.item_id === anchor.piece.item_id
      const sprite = mine ? piece : await pieceSprite(p.image_url, opts.size)
      return sprite ? { sprite, small: /^(shoe|bag)$/.test(mine ? anchor.slot : p.slot) } : null
    }))).filter((p): p is LayPiece => !!p)
    return { piece, model: null, lay: lay.length ? lay : [{ sprite: piece, small: false }] }
  }))
  const frames = built.filter((f): f is SceneFrame => !!f)
  return { film, frames, pending: frames.some((f) => f.model?.pending || f.piece.pending), icon, words }
}

export class RecordingError extends Error {}

/** The film as a video file: built a frame at a time where the browser can, else recorded as it plays. */
export async function recordReel(scene: Scene, onProgress: (done: number) => void): Promise<{ blob: Blob; exact: boolean }> {
  const exact = await filmExact(scene, onProgress)
  if (exact) return { blob: exact, exact: true }
  return { blob: await filmLive(scene, onProgress), exact: false }
}

const H264 = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032', 'avc1.42e032']

/** The film of a scene, a frame at a time. The last frame is the one before the film comes back
 *  to where it began, so it loops without a repeated picture. */
function filmExact(scene: Scene, onProgress: (done: number) => void): Promise<Blob | null> {
  return encodeFrames(Math.round(filmSeconds(scene) * REEL_FPS), (ctx, i) => drawReel(ctx, scene, i / REEL_FPS), onProgress)
}

/**
 * `total` frames, each drawn for its own exact moment by `draw` and handed to the browser's
 * H.264 encoder, then written into an MP4 at a steady thirty frames a second. `draw` may wait
 * (a film cut from moving clips has to find each clip's frame first). Null when this browser
 * has no such encoder (the caller falls back to recording the canvas as it plays).
 */
export async function encodeFrames(total: number, draw: (ctx: CanvasRenderingContext2D, i: number) => void | Promise<void>, onProgress: (done: number) => void): Promise<Blob | null> {
  const Encoder = (globalThis as any).VideoEncoder
  const Frame = (globalThis as any).VideoFrame
  if (!Encoder || !Frame) return null
  const base = { width: REEL_W, height: REEL_H, bitrate: 12_000_000, framerate: REEL_FPS, avc: { format: 'avc' }, latencyMode: 'quality' }
  let config: Record<string, unknown> | null = null
  for (const codec of H264) {
    try { if ((await Encoder.isConfigSupported({ ...base, codec }))?.supported) { config = { ...base, codec }; break } } catch { /* try the next */ }
  }
  if (!config) return null

  const canvas = canvasOf(REEL_W, REEL_H)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const samples: (Mp4Sample & { at: number })[] = []
  let avcC: Uint8Array | null = null
  let colour: Mp4Colour | null = null
  let failed = false
  const encoder = new Encoder({
    output: (chunk: any, meta: any) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      samples.push({ data, key: chunk.type === 'key', at: chunk.timestamp })
      const made = meta?.decoderConfig
      if (made?.description && !avcC) avcC = made.description instanceof ArrayBuffer ? new Uint8Array(made.description.slice(0)) : new Uint8Array(made.description.buffer.slice(made.description.byteOffset, made.description.byteOffset + made.description.byteLength))
      if (made?.colorSpace && !colour) colour = { primaries: made.colorSpace.primaries, transfer: made.colorSpace.transfer, matrix: made.colorSpace.matrix, fullRange: made.colorSpace.fullRange }
    },
    error: () => { failed = true },
  })
  try {
    encoder.configure(config)
    const tick = 1_000_000 / REEL_FPS
    for (let i = 0; i < total && !failed; i++) {
      await draw(ctx, i)
      const frame = new Frame(canvas, { timestamp: Math.round(i * tick), duration: Math.round(tick) })
      encoder.encode(frame, { keyFrame: i % REEL_FPS === 0 })
      frame.close()
      // Let the encoder keep up, and the page show how far it has got.
      while (encoder.encodeQueueSize > 4 && !failed) await sleep(4)
      if (i % 4 === 0) { onProgress(i / total); await sleep(0) }
    }
    if (!failed) await encoder.flush()
    onProgress(1)
    if (failed || !avcC || samples.length !== total) return null
    samples.sort((a, b) => a.at - b.at)
    return writeMp4(samples, { width: REEL_W, height: REEL_H, fps: REEL_FPS, avcC, colour })
  } catch {
    return null
  } finally {
    try { if (encoder.state !== 'closed') encoder.close() } catch { /* already gone */ }
  }
}

/** The older way, for a browser with no encoder of its own: the canvas recorded as it plays.
 *  Chrome writes MP4; others WebM, which Cloudinary turns into MP4 on the way to Instagram. */
async function filmLive(scene: Scene, onProgress: (done: number) => void): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') throw new RecordingError('This browser cannot record video. Use Chrome')
  const canvas = canvasOf(REEL_W, REEL_H)
  const ctx = canvas.getContext('2d')
  const stream = (canvas as HTMLCanvasElement & { captureStream?: (fps: number) => MediaStream }).captureStream?.(REEL_FPS)
  if (!ctx || !stream) throw new RecordingError('This browser cannot record video. Use Chrome')
  const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m))
  const recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 12_000_000 })
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const stopped = new Promise<void>((done) => { recorder.onstop = () => done() })
  const seconds = filmSeconds(scene)

  drawReel(ctx, scene, 0)
  recorder.start(250)
  const began = performance.now()
  let hidden = document.hidden
  const watch = () => { if (document.hidden) hidden = true }
  document.addEventListener('visibilitychange', watch)
  try {
    await new Promise<void>((done) => {
      const tick = () => {
        const t = (performance.now() - began) / 1000
        drawReel(ctx, scene, Math.min(t, seconds))
        onProgress(Math.min(1, t / seconds))
        // A beat on the last frame (the same picture as the first) so the loop point is never clipped.
        if (t >= seconds + 0.5 || hidden) done()
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  } finally {
    document.removeEventListener('visibilitychange', watch)
    recorder.stop()
    await stopped
    stream.getTracks().forEach((track) => track.stop())
  }
  if (hidden) throw new RecordingError('The video stopped because this tab went out of view. Keep it in front and make it again')
  const blob = new Blob(chunks, { type: mime?.split(';')[0] ?? 'video/webm' })
  if (blob.size < 20_000) throw new RecordingError('The video came out empty. Try again')
  return blob
}

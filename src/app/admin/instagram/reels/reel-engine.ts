// REEL ENGINE — the "piece to outfit" film, drawn on a canvas.
//
// Chloe, 2026-12-20, from a reel she liked: pieces run down the left, one is clicked (a ring opens on
// it and it swells), and the outfit built around it appears on the right; the MYRA silver behind,
// the MYRA logo at the bottom in the middle. Everything here is a pure function of time, so the same drawing is
// the small preview on a card, the big preview in the editor and every frame of the video.
// The film ends as it began (the first piece back in place, its outfit showing), so it loops
// without a jump.

import type { VideoTemplateId } from '@/lib/instagram-studio/types'

export const REEL_W = 1080
export const REEL_H = 1920
export const REEL_FPS = 30

/** A picture ready to draw. `cut` = it has no background of its own (a cut-out); otherwise it
 *  is shown as a photograph, on a soft-cornered card. */
export interface Sprite {
  source: CanvasImageSource
  w: number
  h: number
  cut: boolean
  /** A model photo shown whole for now: its cut-out is still being made and will replace it. */
  pending?: boolean
}

/** A piece in a flat lay: a garment, worn down the body, or something small beside it (shoes, a bag). */
export interface LayPiece { sprite: Sprite; small: boolean }

export interface SceneFrame {
  piece: Sprite
  /** The outfit on a model, when it has been shot (cut out of its background when that is ready). */
  model: Sprite | null
  /** The whole model photograph, backdrop and all, for the films that fill the screen with it. */
  photo?: Sprite | null
  /** Otherwise the outfit's own pieces, laid out top to toe. */
  lay: LayPiece[]
}

export interface Scene {
  /** Which film this is (types.VIDEO_TEMPLATES). Absent = piece to outfit, the first one. */
  film?: VideoTemplateId
  /** Some model photos are still being cut out; the scene is worth building again shortly. */
  pending?: boolean
  frames: SceneFrame[]
  /** The MYRA logo. */
  icon: Sprite | null
  /** Words across the top, if she asked for any. */
  words: string | null
}

// ─── time ────────────────────────────────────────────────────────────────────

// The pace of the reel she sent (measured from it, 2026-12-20): about 1.2 seconds a piece. The
// rail glides to the next piece, the piece swells as it is chosen, and the outfit changes almost
// at once; then everything is still until the next. Nothing fades in and out along the way.
const INTRO = 0.7 // the first piece and its outfit, held
const STEP = 1.2 // one piece: the rail moves, the piece is chosen, the outfit changes, hold
const SCROLL = 0.5
const GROW_AT = 0.34 // the chosen piece starts to swell as it arrives
const GROW_LEN = 0.3
const SHRINK_LEN = 0.3 // and the one before settles back as the rail sets off
const TAP_AT = 0.34 // the click: a ring opens on the piece (Chloe, 2026-12-20: she liked it, keep it)
const TAP_LEN = 0.42
const SWAP_AT = 0.42
const SWAP_LEN = 0.14
const GROW = 0.16

// The other films (Chloe, 2026-12-21, each from a reel she sent). All hard cuts, as theirs are.
const FLICK_FULL = 0.5 // Flick: a look head to toe…
const FLICK_CLOSE = 0.42 // …then closer, and on to the next
const BOOK_FULL = 1.5 // Lookbook: the camera moves slowly in on the whole look…
const BOOK_CLOSE = 1.1 // …then a close-up, drifting
const GRID_HOLD = 0.8 // Nine: the grid, still…
const GRID_FLIP = 0.36 // …then one picture changes at a time
const GRID_FLIPS = 12
const GRID_REST = 0.6
const GRID_WORDS = 1.0 // her words on the silver, if she gave any…
const GRID_LOGO = 1.5 // …and the logo to end on
const LINE_HOLD = 0.7 // Line-up: three models, still…
const LINE_STEP = 0.45 // …then one of them changes at a time
const FRONT_STEP = 0.6 // Front row: how long each look stands in front
const BELT_HOLD = 1.0 // The Icon Edit: an outfit stands in the middle…
const BELT_MOVE = 1.0 // …then the rail runs on to the next stop

/** A front row goes along the looks and back again (first, second … last … second), so every
 *  change, the one back to the start included, is one model swapping with the one in front. */
const frontSteps = (n: number) => Math.max(1, 2 * n - 2)

/** The Icon Edit's rail runs past an outfit or two between stops, and ends back where it began
 *  (the last run is whatever is left of the lap), so the film loops without a jump. */
const beltStride = (n: number) => (n >= 10 ? 3 : 2)
const beltStops = (n: number) => Math.ceil(Math.max(n, 1) / beltStride(n))
/** Which outfits, counted from 0 in the order she set, the rail stops on. */
export const beltStopsAt = (n: number) => Array.from({ length: beltStops(n) }, (_, k) => k * beltStride(n))

/** How many times a line-up changes before it comes round again. */
const lineUpSteps = (n: number) => Math.min(18, Math.max(9, 2 * n))

/** How long a film of `frames` looks runs. */
export function reelSeconds(frames: number, film: VideoTemplateId = 'piece-to-outfit', words = false): number {
  const n = Math.max(frames, 1)
  switch (film) {
    case 'flick': return n * (FLICK_FULL + FLICK_CLOSE)
    case 'lookbook': return n * (BOOK_FULL + BOOK_CLOSE)
    case 'grid': return GRID_HOLD + GRID_FLIPS * GRID_FLIP + GRID_REST + (words ? GRID_WORDS : 0) + GRID_LOGO
    case 'line-up': return LINE_HOLD + lineUpSteps(n) * LINE_STEP
    case 'front-row': return frontSteps(n) * FRONT_STEP
    case 'icon-edit': return beltStops(n) * (BELT_HOLD + BELT_MOVE)
    default: return INTRO + n * STEP
  }
}
export const filmSeconds = (scene: Scene) => reelSeconds(scene.frames.length, scene.film, !!scene.words)

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
const smooth = (x: number) => x * x * (3 - 2 * x)

/** `grow`: how far the piece being chosen (`target`) has swelled; `leave`: how much of its
 *  swell the piece before it still has. */
interface Moment { pos: number; from: number; to: number; mix: number; target: number; grow: number; leave: number; tap: number }

function momentAt(t: number, n: number): Moment {
  const u = t - INTRO
  if (u <= 0 || n < 2) return { pos: 0, from: 0, to: 0, mix: 1, target: 0, grow: 1, leave: 0, tap: 0 }
  const k = Math.min(n - 1, Math.floor(u / STEP))
  const local = u - k * STEP
  return {
    pos: k + ease(clamp(local / SCROLL)),
    from: k % n,
    to: (k + 1) % n,
    mix: smooth(clamp((local - SWAP_AT) / SWAP_LEN)),
    target: k + 1,
    grow: easeOut(clamp((local - GROW_AT) / GROW_LEN)),
    leave: 1 - smooth(clamp(local / SHRINK_LEN)),
    tap: clamp((local - TAP_AT) / TAP_LEN),
  }
}

// ─── the room ────────────────────────────────────────────────────────────────

const RAIL_X = 232 // the rail's centre line
const RAIL_W = 318
const RAIL_MAX_H = 620
const RAIL_CARD_W = 286
const RAIL_CARD_H = 380
const RAIL_GAP = 140
const FOCUS_Y = 900 // where the chosen piece comes to rest

const STAGE_X = 728 // the outfit's centre line
const STAGE_Y = 900
const STAGE_W = 524 // clear of the rail on one side and of Instagram's buttons on the other
const STAGE_H = 1200

// The MYRA logo (the wordmark with the mirror for its Y), bottom centre. Chloe, 2026-12-20: the
// logo, not the mirror on its own.
const LOGO_W = 300
const LOGO_H = 120
const LOGO_Y = REEL_H - 178

let ground: { canvas: HTMLCanvasElement; w: number; h: number } | null = null

/** The app's silver (.myra-app in globals.css), with the light that falls across the pearl. */
function drawGround(ctx: CanvasRenderingContext2D) {
  if (!ground) {
    const canvas = document.createElement('canvas')
    canvas.width = REEL_W / 2
    canvas.height = REEL_H / 2
    const g = canvas.getContext('2d')!
    g.scale(0.5, 0.5)
    const down = g.createLinearGradient(0, 0, 0, REEL_H)
    down.addColorStop(0, '#F1F2F4')
    down.addColorStop(0.45, '#E4E5E8')
    down.addColorStop(1, '#D3D5D9')
    g.fillStyle = down
    g.fillRect(0, 0, REEL_W, REEL_H)
    const across = g.createLinearGradient(0, REEL_H * 0.1, REEL_W, REEL_H * 0.75)
    across.addColorStop(0, 'rgba(255,255,255,0.55)')
    across.addColorStop(0.32, 'rgba(255,255,255,0)')
    across.addColorStop(0.62, 'rgba(255,255,255,0)')
    across.addColorStop(1, 'rgba(255,255,255,0.28)')
    g.fillStyle = across
    g.fillRect(0, 0, REEL_W, REEL_H)
    ground = { canvas, w: REEL_W, h: REEL_H }
  }
  ctx.drawImage(ground.canvas, 0, 0, REEL_W, REEL_H)
}

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Draw a sprite centred on (cx, cy) at the given size; a photograph gets its card. */
function drawSprite(ctx: CanvasRenderingContext2D, s: Sprite, cx: number, cy: number, w: number, h: number, alpha: number) {
  if (alpha <= 0.003) return
  ctx.save()
  ctx.globalAlpha = alpha
  const x = cx - w / 2
  const y = cy - h / 2
  if (s.cut) {
    ctx.drawImage(s.source, x, y, w, h)
  } else {
    ctx.shadowColor = 'rgba(96, 102, 112, 0.28)'
    ctx.shadowBlur = 44
    ctx.shadowOffsetY = 20
    roundedPath(ctx, x, y, w, h, 26)
    ctx.fillStyle = '#FFFFFF'
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.clip()
    ctx.drawImage(s.source, x, y, w, h)
  }
  ctx.restore()
}

const fit = (s: Sprite, maxW: number, maxH: number) => {
  const k = Math.min(maxW / s.w, maxH / s.h)
  return { w: s.w * k, h: s.h * k }
}

const railSize = (s: Sprite) => (s.cut ? fit(s, RAIL_W, RAIL_MAX_H) : fit(s, RAIL_CARD_W, RAIL_CARD_H))

function drawRail(ctx: CanvasRenderingContext2D, scene: Scene, m: Moment) {
  const n = scene.frames.length
  const sizes = scene.frames.map((f) => railSize(f.piece))
  // Each piece's centre down the rail, and the length of one full turn of it.
  const centres: number[] = []
  let run = 0
  for (const s of sizes) { centres.push(run + s.h / 2); run += s.h + RAIL_GAP }
  const turn = run
  const centreOf = (k: number) => centres[((k % n) + n) % n] + Math.floor(k / n) * turn
  const k0 = Math.floor(m.pos)
  const at = centreOf(k0) + (centreOf(k0 + 1) - centreOf(k0)) * (m.pos - k0)

  // Enough turns either side to fill the height however few pieces there are.
  const reach = Math.ceil(REEL_H / Math.max(turn, 1)) * n + n
  for (let k = k0 - reach; k <= k0 + reach; k++) {
    const i = ((k % n) + n) % n
    const size = sizes[i]
    const cy = FOCUS_Y + centreOf(k) - at
    if (cy + size.h / 2 < -60 || cy - size.h / 2 > REEL_H + 60) continue
    // Every piece is fully there; the chosen one is simply bigger.
    const scale = 1 + GROW * (k === m.target ? m.grow : k === m.target - 1 ? m.leave : 0)
    drawSprite(ctx, scene.frames[i].piece, RAIL_X, cy, size.w * scale, size.h * scale, 1)
  }

  // The click: a soft ring that opens on the chosen piece and is gone.
  if (m.tap > 0 && m.tap < 1) {
    const p = easeOut(m.tap)
    ctx.save()
    ctx.globalAlpha = 0.9 * (1 - p)
    ctx.beginPath()
    ctx.arc(RAIL_X, FOCUS_Y + centreOf(m.target) - at, 36 + 100 * p, 0, Math.PI * 2)
    ctx.lineWidth = 8 - 4 * p
    ctx.strokeStyle = '#FFFFFF'
    ctx.shadowColor = 'rgba(96, 102, 112, 0.4)'
    ctx.shadowBlur = 18
    ctx.stroke()
    ctx.restore()
  }
}

/** An outfit with no model photo: its garments down the middle, each just overlapping the one
 *  above as they would be worn, with the shoes and bag set beside the lower half. */
function drawLay(ctx: CanvasRenderingContext2D, lay: LayPiece[], alpha: number, rise: number) {
  if (!lay.length) return
  let garments = lay.filter((p) => !p.small).map((p) => p.sprite)
  let smalls = lay.filter((p) => p.small).map((p) => p.sprite)
  // Only small things (a theme of shoes or bags): they are the outfit, so they take the middle.
  if (!garments.length) { garments = smalls; smalls = [] }
  const beside = smalls.length > 0
  const columnX = beside ? STAGE_X - 96 : STAGE_X
  const columnW = beside ? 372 : 460
  const overlap = (s: Sprite) => (s.cut ? 34 : -26) // cut-outs tuck under; photographs keep a gap
  let sizes = garments.map((s) => fit(s, s.cut ? columnW : columnW - 50, s.cut ? 660 : 470))
  const joins = garments.slice(1).reduce((a, s) => a + overlap(s), 0)
  const tall = sizes.reduce((a, s) => a + s.h, 0)
  if (tall - joins > STAGE_H) {
    const k = (STAGE_H + joins) / tall
    sizes = sizes.map((s) => ({ w: s.w * k, h: s.h * k }))
  }
  const height = sizes.reduce((a, s) => a + s.h, 0) - joins
  const top = STAGE_Y - height / 2 + rise
  // Drawn from the feet up, so a top lies over the waistband of what is under it.
  const tops: number[] = []
  let y = top
  garments.forEach((s, i) => { if (i > 0) y -= overlap(s); tops.push(y); y += sizes[i].h })
  for (let i = garments.length - 1; i >= 0; i--) drawSprite(ctx, garments[i], columnX, tops[i] + sizes[i].h / 2, sizes[i].w, sizes[i].h, alpha)

  if (!beside) return
  const smallSizes = smalls.map((s) => fit(s, s.cut ? 226 : 190, s.cut ? 250 : 230))
  const gap = 56
  const smallHeight = smallSizes.reduce((a, s) => a + s.h, 0) + gap * (smalls.length - 1)
  let sy = Math.min(top + height - smallHeight, STAGE_Y + 150 - smallHeight / 2 + rise)
  smalls.forEach((s, i) => {
    drawSprite(ctx, s, STAGE_X + 196, sy + smallSizes[i].h / 2, smallSizes[i].w, smallSizes[i].h, alpha)
    sy += smallSizes[i].h + gap
  })
}

function drawOutfit(ctx: CanvasRenderingContext2D, frame: SceneFrame, alpha: number, rise: number) {
  if (alpha <= 0.003) return
  if (frame.model) {
    const size = frame.model.cut ? fit(frame.model, STAGE_W, STAGE_H) : fit(frame.model, STAGE_W - 40, STAGE_H - 220)
    drawSprite(ctx, frame.model, STAGE_X, STAGE_Y + rise, size.w, size.h, alpha)
  } else {
    drawLay(ctx, frame.lay, alpha, rise)
  }
}

/** Words need clear silver behind them: the ground is laid back over the top of the frame, solid
 *  behind the line and thinning out below it, so pieces running up the rail slip under it. */
function clearForWords(ctx: CanvasRenderingContext2D) {
  const SOLID = 262, FADE = 110, STRIPS = 11
  const band = (y: number, h: number, alpha: number) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, y, REEL_W, h)
    ctx.clip()
    ctx.globalAlpha = alpha
    drawGround(ctx)
    ctx.restore()
  }
  band(0, SOLID, 1)
  for (let i = 0; i < STRIPS; i++) band(SOLID + (i * FADE) / STRIPS, FADE / STRIPS + 0.5, 1 - (i + 1) / (STRIPS + 1))
}

/** Her words, in capitals. By default across the top on cleared silver; `over` a photograph
 *  they are white with a soft shadow, so they read on any backdrop. */
function drawWords(ctx: CanvasRenderingContext2D, words: string, at: { y?: number; size?: number; over?: boolean; alpha?: number; clear?: boolean; colour?: string; spacing?: number; weight?: 800 | 500 } = {}) {
  if (at.clear !== false && !at.over) clearForWords(ctx)
  ctx.save()
  ctx.globalAlpha = at.alpha ?? 1
  ctx.fillStyle = at.over ? '#FFFFFF' : at.colour ?? '#0E0F11'
  if (at.over) { ctx.shadowColor = 'rgba(14, 15, 17, 0.45)'; ctx.shadowBlur = 26 }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const text = words.toUpperCase()
  let size = at.size ?? 58
  // Archivo, as on the covers and the grid (loaded by reel-assets before a film is drawn).
  const setFont = () => { ctx.font = `${at.weight ?? 800} ${size}px Archivo, Manrope, 'Arial Black', sans-serif` }
  setFont()
  try { (ctx as unknown as { letterSpacing: string }).letterSpacing = `${at.spacing ?? 7}px` } catch { /* older canvases draw it unspaced */ }
  while (size > 30 && ctx.measureText(text).width > REEL_W - 160) { size -= 2; setFont() }
  ctx.fillText(text, REEL_W / 2, at.y ?? 168)
  ctx.restore()
}

// ─── the films that fill the screen with the model photographs ──────────────

/** A photograph filling a box: scaled to cover it, then `zoom` closer with the point (fx, fy)
 *  of the photograph brought to the middle, as far as its edges allow. */
function drawCover(ctx: CanvasRenderingContext2D, s: Sprite, x: number, y: number, w: number, h: number, zoom = 1, fx = 0.5, fy = 0.5) {
  const k = Math.max(w / s.w, h / s.h) * zoom
  const dw = s.w * k
  const dh = s.h * k
  const left = clamp(x + w / 2 - fx * dw, x + w - dw, x)
  const top = clamp(y + h / 2 - fy * dh, y + h - dh, y)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(s.source, left, top, dw, dh)
  ctx.restore()
}

function drawBottomLogo(ctx: CanvasRenderingContext2D, scene: Scene, y = LOGO_Y) {
  if (!scene.icon) return
  const size = fit(scene.icon, LOGO_W, LOGO_H)
  drawSprite(ctx, { ...scene.icon, cut: true }, REEL_W / 2, y, size.w, size.h, 1)
}

// A photograph fills the frame down to a strip of the MYRA silver that carries the logo, bottom
// centre as on the first film. Laid over the photograph the logo sat on a face (top) or on the
// shoes (bottom); the strip is also where Instagram puts the caption, so no outfit is lost to it.
const STRIP = 236
const PHOTO_H = REEL_H - STRIP

function drawStrip(ctx: CanvasRenderingContext2D, scene: Scene) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, PHOTO_H, REEL_W, STRIP)
  ctx.clip()
  drawGround(ctx)
  ctx.restore()
  drawBottomLogo(ctx, scene, PHOTO_H + STRIP / 2)
}

// How a model photograph is framed. The shoots are full length with the model in the middle
// and her head a little under the top, so "closer" is head to hip without knowing more.
// `fy: 0` keeps the top of the photograph at the top of the frame, so a head is never cut.
const FULL = { zoom: 1, fx: 0.5, fy: 0.5 }
const CLOSE = { zoom: 1.7, fx: 0.5, fy: 0 }

/** Her words over the opening second of a full-screen film, then gone. */
function openingWords(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  if (!scene.words || t > 1.15) return
  drawWords(ctx, scene.words, { y: PHOTO_H * 0.5, size: 76, over: true, alpha: 1 - smooth(clamp((t - 0.95) / 0.2)) })
}

/** Flick: each look head to toe, then closer, cut on cut. A breath of movement inside each
 *  shot so it does not read as a slideshow. */
function drawFlick(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  const per = FLICK_FULL + FLICK_CLOSE
  const i = Math.min(scene.frames.length - 1, Math.floor(t / per))
  const photo = scene.frames[i].photo
  if (!photo) return
  const local = t - i * per
  const close = local >= FLICK_FULL
  const p = close ? (local - FLICK_FULL) / FLICK_CLOSE : local / FLICK_FULL
  const frame = close ? CLOSE : FULL
  drawCover(ctx, photo, 0, 0, REEL_W, PHOTO_H, frame.zoom * (1 + 0.03 * p), frame.fx, frame.fy)
  drawStrip(ctx, scene)
  openingWords(ctx, scene, t)
}

/** Lookbook: the camera moves slowly in on the whole look, then a close-up that drifts
 *  sideways (one way, then the other on the next look). */
function drawLookbook(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  const per = BOOK_FULL + BOOK_CLOSE
  const i = Math.min(scene.frames.length - 1, Math.floor(t / per))
  const photo = scene.frames[i].photo
  if (!photo) return
  const local = t - i * per
  if (local < BOOK_FULL) {
    const p = local / BOOK_FULL
    drawCover(ctx, photo, 0, 0, REEL_W, PHOTO_H, 1 + 0.12 * p, 0.5, 0.42)
  } else {
    const p = (local - BOOK_FULL) / BOOK_CLOSE
    const way = i % 2 ? -1 : 1
    drawCover(ctx, photo, 0, 0, REEL_W, PHOTO_H, 1.9 + 0.1 * p, 0.5 + way * (p - 0.5) * 0.07, 0)
  }
  drawStrip(ctx, scene)
  openingWords(ctx, scene, t)
}

// The order the grid's nine pictures change in: never two neighbours running.
const GRID_ORDER = [4, 0, 8, 2, 6, 1, 7, 3, 5]

/** Nine: a three-by-three grid of the looks, one picture changing at a time, then the silver
 *  with her words (if any) and the logo. Each photograph gives two pictures: whole, and closer. */
function drawGrid(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  const n = scene.frames.length
  const gridEnds = GRID_HOLD + GRID_FLIPS * GRID_FLIP + GRID_REST
  if (t >= gridEnds) {
    drawGround(ctx)
    const u = t - gridEnds
    if (scene.words && u < GRID_WORDS) { drawWords(ctx, scene.words, { y: REEL_H * 0.47, size: 70, clear: false }); return }
    if (scene.icon) {
      const size = fit(scene.icon, 600, 240)
      drawSprite(ctx, { ...scene.icon, cut: true }, REEL_W / 2, REEL_H * 0.47, size.w, size.h, 1)
    }
    return
  }
  const flipped = clamp(Math.floor((t - GRID_HOLD) / GRID_FLIP) + 1, 0, GRID_FLIPS)
  // A picture that changes moves nine on: with nine looks that is the same look, closer (and
  // back out the next time); with fewer, a look that was showing somewhere else.
  const tiles = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  for (let j = 0; j < flipped; j++) tiles[GRID_ORDER[j % 9]] += 9
  const w = REEL_W / 3
  const h = REEL_H / 3
  tiles.forEach((tile, cell) => {
    const photo = scene.frames[tile % n].photo
    if (!photo) return
    const frame = Math.floor(tile / n) % 2 ? { zoom: 1.7, fx: 0.5, fy: 0.3 } : FULL
    // A hair over the cell, so no line of ground shows between pictures.
    drawCover(ctx, photo, (cell % 3) * w, Math.floor(cell / 3) * h, w + 0.5, h + 0.5, frame.zoom, frame.fx, frame.fy)
  })
}

const lineUps = new Map<number, number[][]>()
/** Who stands where at each step of a line-up: three of the looks, and at every step one place
 *  takes a look that is not showing, so the same look is never up twice. */
function lineUpStates(n: number): number[][] {
  let states = lineUps.get(n)
  if (!states) {
    const shown = [0, 1 % n, 2 % n]
    const waiting: number[] = []
    for (let i = 3; i < n; i++) waiting.push(i)
    states = [shown.slice()]
    for (let step = 0; step < lineUpSteps(n); step++) {
      const place = step % 3
      const next = waiting.shift()
      if (next !== undefined) { waiting.push(shown[place]); shown[place] = next }
      states.push(shown.slice())
    }
    lineUps.set(n, states)
  }
  return states
}

// Everyone is drawn to the same height where she can be: a model caught mid-stride is wider
// than her place, and is let overlap her neighbours a little rather than be shrunk to half size.
const LINE_X = [200, 540, 880]
// Every model the same height: one standing with her feet apart is allowed to be wider than
// her place and overlap her neighbour, rather than be shrunk to fit it (Chloe, 2026-12-21:
// "the small girl… doesn't work").
const LINE_W = 520
const LINE_H = 1110
const LINE_FEET = 1580

/** Line-up: three models side by side on the silver, standing on one line, changing in turn. */
function drawLineUp(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  drawGround(ctx)
  const states = lineUpStates(scene.frames.length)
  const step = clamp(Math.floor((t - LINE_HOLD) / LINE_STEP) + 1, 0, states.length - 1)
  states[step].forEach((look, place) => {
    const model = scene.frames[look]?.model
    if (!model) return
    const size = fit(model, LINE_W, LINE_H)
    // Kept inside the frame at the ends of the line.
    const x = clamp(LINE_X[place], size.w / 2 + 12, REEL_W - size.w / 2 - 12)
    drawSprite(ctx, model, x, LINE_FEET - size.h / 2, size.w, size.h, 1)
  })
  if (scene.words) drawWords(ctx, scene.words)
  drawBottomLogo(ctx, scene)
}

const frontRows = new Map<number, { front: number; row: number[] }[]>()
/** Who is in front and who stands where behind her, at each step. The looks start in a row,
 *  left to right, with the first in front; whoever comes forward gives her place to the one
 *  going back, so the row is always full and nobody is in the picture twice. */
function frontRowStates(n: number) {
  let states = frontRows.get(n)
  if (!states) {
    const row: number[] = []
    for (let i = 1; i < n; i++) row.push(i)
    let front = 0
    states = [{ front, row: row.slice() }]
    const order: number[] = []
    for (let i = 1; i < n; i++) order.push(i)
    for (let i = n - 2; i >= 1; i--) order.push(i)
    for (const next of order) {
      row[row.indexOf(next)] = front
      front = next
      states.push({ front, row: row.slice() })
    }
    frontRows.set(n, states)
  }
  return states
}

/** Where the row stands, as a share of the width: half to the left of the one in front, half
 *  to the right, closing up towards her as in the picture Chloe sent. */
function rowPlaces(count: number): number[] {
  const left = Math.ceil(count / 2)
  const right = count - left
  const spread = (k: number, from: number, to: number) => Array.from({ length: k }, (_, i) => (k === 1 ? (from + to) / 2 : from + ((to - from) * i) / (k - 1)))
  // The outermost stand far enough in that a wide pose is not cut by the edge of the frame.
  return [...spread(left, 0.14, 0.365), ...spread(right, 0.635, 0.86)]
}

const ROW = { w: 400, h: 780, feet: 1420 }
const LEAD = { w: 560, h: 1090, feet: 1540 }

/** Front row: the looks in a row on the silver, one out in front and larger, changing by a cut. */
function drawFrontRow(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  drawGround(ctx)
  const states = frontRowStates(scene.frames.length)
  const state = states[clamp(Math.floor(t / FRONT_STEP), 0, states.length - 1)]
  const places = rowPlaces(state.row.length)
  // From the edges inwards, so each model stands a little in front of the one outside her.
  const inwards = places.map((x, i) => i).sort((a, b) => Math.abs(places[b] - 0.5) - Math.abs(places[a] - 0.5))
  for (const i of inwards) {
    const model = scene.frames[state.row[i]]?.model
    if (!model) continue
    const size = fit(model, ROW.w, ROW.h)
    drawSprite(ctx, model, places[i] * REEL_W, ROW.feet - size.h / 2, size.w, size.h, 1)
  }
  const lead = scene.frames[state.front]?.model
  if (lead) {
    const size = fit(lead, LEAD.w, LEAD.h)
    drawSprite(ctx, lead, REEL_W / 2, LEAD.feet - size.h / 2, size.w, size.h, 1)
  }
  if (scene.words) drawWords(ctx, scene.words)
  drawBottomLogo(ctx, scene)
}

// ─── The Icon Edit: one person's outfits passing like a rail ────────────────

/** Where the rail is at `t`, counted in outfits: still on a stop, then running on to the next. */
function beltAt(t: number, n: number): number {
  const stride = beltStride(n)
  const stops = beltStops(n)
  const each = BELT_HOLD + BELT_MOVE
  const seg = clamp(Math.floor(t / each), 0, stops - 1)
  const from = Math.min(seg * stride, n)
  const to = Math.min((seg + 1) * stride, n)
  const u = t - seg * each
  return u <= BELT_HOLD ? from : from + (to - from) * ease(clamp((u - BELT_HOLD) / BELT_MOVE))
}

// An outfit is its full size in the middle and smaller to either side, standing a little
// further back; `push` moves the neighbours clear of the one in the middle.
const BELT = { gap: 250, push: 64, small: { w: 320, h: 790 }, big: { w: 600, h: 1110 }, feet: 1430, drop: 110, sight: 2.6 }

/** The Icon Edit: Chloe, 2026-12-21: "like a conveyor belt going round, across the screen, and
 *  then stops on certain outfits". The outfits stand in a line that runs from right to left;
 *  whichever is in the middle is large, and the line goes round, so the last is followed by
 *  the first. */
function drawIconEdit(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  drawGround(ctx)
  const n = scene.frames.length
  const pos = beltAt(t, n)
  const seen: { d: number; model: Sprite }[] = []
  for (let i = 0; i < n; i++) {
    const model = scene.frames[i].model
    if (!model) continue
    let d = (((i - pos) % n) + n) % n
    if (d > n / 2) d -= n
    // The rail goes round: an outfit leaving on the left is already arriving on the right.
    for (const at of [d, d - n, d + n]) if (Math.abs(at) < BELT.sight) seen.push({ d: at, model })
  }
  // The furthest first, so the one in the middle stands in front of her neighbours.
  seen.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
  for (const { d, model } of seen) {
    const out = smooth(clamp(Math.abs(d)))
    const near = 1 - out
    const size = fit(model, BELT.small.w + (BELT.big.w - BELT.small.w) * near, BELT.small.h + (BELT.big.h - BELT.small.h) * near)
    const x = REEL_W / 2 + d * BELT.gap + Math.sign(d) * BELT.push * out
    drawSprite(ctx, model, x, BELT.feet + BELT.drop * near - size.h / 2, size.w, size.h, 1)
  }
  // The title in bold, her name under it and not bold (Chloe, 2026-12-22).
  drawWords(ctx, 'The Icon Edit', { y: 160, size: 62 })
  if (scene.words) drawWords(ctx, scene.words, { y: 244, size: 40, weight: 500, spacing: 11, clear: false })
  drawBottomLogo(ctx, scene)
}

function drawPieceToOutfit(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  drawGround(ctx)
  const n = scene.frames.length
  const m = momentAt(clamp(t, 0, reelSeconds(n)), n)
  drawRail(ctx, scene, m)
  if (m.from === m.to || m.mix >= 1) {
    drawOutfit(ctx, scene.frames[m.to], 1, 0)
  } else {
    // A change, not a dissolve: four frames from one outfit to the next, nothing moving.
    drawOutfit(ctx, scene.frames[m.from], 1 - m.mix, 0)
    drawOutfit(ctx, scene.frames[m.to], m.mix, 0)
  }
  if (scene.words) drawWords(ctx, scene.words)
  drawBottomLogo(ctx, scene)
}

/** One frame of the film at `t` seconds. The canvas may be any size: it is drawn in the
 *  film's own 1080 × 1920 and scaled to fit. */
export function drawReel(ctx: CanvasRenderingContext2D, scene: Scene, t: number) {
  const canvas = ctx.canvas
  ctx.save()
  ctx.setTransform(canvas.width / REEL_W, 0, 0, canvas.height / REEL_H, 0, 0)
  ctx.imageSmoothingQuality = 'high'
  if (!scene.frames.length) {
    drawGround(ctx)
    drawBottomLogo(ctx, scene)
  } else {
    const at = clamp(t, 0, filmSeconds(scene))
    switch (scene.film) {
      case 'flick': drawFlick(ctx, scene, at); break
      case 'lookbook': drawLookbook(ctx, scene, at); break
      case 'grid': drawGrid(ctx, scene, at); break
      case 'line-up': drawLineUp(ctx, scene, at); break
      case 'front-row': drawFrontRow(ctx, scene, at); break
      case 'icon-edit': drawIconEdit(ctx, scene, at); break
      default: drawPieceToOutfit(ctx, scene, at)
    }
  }
  ctx.restore()
}

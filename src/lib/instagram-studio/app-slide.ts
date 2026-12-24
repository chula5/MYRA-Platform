// INSTAGRAM STUDIO — drawing the APP SLIDE (see app-views.ts). 1080 × 1350, the grid's type
// (Archivo, capitals), one of its grounds, the real logo file (never retyped in a font).
//
//   a slide        the small line and (on the end slide) the logo across the top, the headline
//                  under them, the App Store badge under that on the end slide, then the phone
//                  running off the foot of the picture.
//   a cover        the grid's PHOTO COVER: the phones are the picture, lit like the studio rooms
//                  (a flash on the backdrop, a crisp shadow), the bottom 38% darkened, and the
//                  small line over the title bottom left at 47px. Nothing else.
//   no phone       the grid's COLOUR SLIDE: flat colour, the small line and the big headline
//                  bottom left. Nothing else.
//
// Nothing here is generated, so the same choices always draw the same picture.

import 'server-only'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { ImageResponse } from 'next/og'
import { siteUrl } from '@/lib/studio/email'
import { APP_GROUNDS, COVER_FAN, TITLE_TRACK, appSlideTitle, appView, fitTitle, type AppSlide, type AppView } from './app-views'

const W = 1080, H = 1350
/** The grid crops a cover's sides, so type keeps 90px from them and 70px from the foot. */
const SIDE = 90, TOP = 84, FOOT = 70
const KICKER = 43, KICKER_TRACK = 0.14
/** The grid's leading; a comma or a Q above another line needs a little more or it touches it. */
const TITLE_LEAD = 0.92, TITLE_LEAD_LOOSE = 0.96
const LABEL = 47, LABEL_TRACK = 0.08, LABEL_LEAD = 1.3
const BADGE_HEIGHT = 112
const FONTS = [
  { file: 'Archivo-ExtraBold.woff', weight: 800 as const },
  { file: 'Archivo-Medium.woff', weight: 500 as const },
]

const assetCache = new Map<string, Buffer | null>()

/** One of our own files: from the checkout when it is on disk, else from the site. */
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

async function fonts() {
  const loaded = await Promise.all(FONTS.map(async (f) => ({ ...f, data: await loadAsset(`fonts/${f.file}`) })))
  if (loaded.some((f) => !f.data)) throw new Error('The Archivo lettering could not be read, so the slide was not drawn. Try again')
  return loaded.map((f) => ({ name: 'Archivo', data: new Uint8Array(f.data!).buffer as ArrayBuffer, weight: f.weight, style: 'normal' as const }))
}

type Sharp = typeof import('sharp')['default']
type Layer = { input: Buffer; left: number; top: number }

async function viewFile(view: AppView): Promise<Buffer> {
  const file = await loadAsset(`instagram/app-views/${view.id}.webp`)
  if (!file) throw new Error('That view of the app could not be read. Choose another')
  return file
}

/**
 * The cover's picture: the phones, large, in front of the backdrop with the flash's crisp
 * shadow behind each. A single phone stands in front of two others fanned out behind it; a
 * view that is already two phones is shown as it is.
 */
async function coverPicture(sharp: Sharp, view: AppView): Promise<Layer> {
  // Phones lean and run off the picture, so they are laid on a larger sheet and the slide cut from it.
  const PAD = 500
  const placed: { input: Buffer; left: number; top: number }[] = []
  const place = async (v: AppView, width: number, turn: number, centreX: number, top: number) => {
    const turned = await sharp(await viewFile(v)).resize({ width }).rotate(turn, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true })
    const left = Math.round(PAD + centreX - turned.info.width / 2), y = Math.round(PAD + top)
    // The shadow is the phone's own shape, thrown down and to the right, barely softened.
    const alpha = await sharp(turned.data).extractChannel('alpha').linear(0.3, 0).blur(2.5).toBuffer()
    const shadow = await sharp({ create: { width: turned.info.width, height: turned.info.height, channels: 3, background: '#000000' } }).joinChannel(alpha).png().toBuffer()
    // A finished picture with its own labels keeps its own soft shadow: lettering must not throw one.
    if (!v.whole) placed.push({ input: shadow, left: left + Math.round(width * 0.05), top: y + Math.round(width * 0.04) })
    placed.push({ input: turned.data, left, top: y })
  }
  // Everything stands above the label: the phones end where the words begin.
  if (view.wide) {
    await place(view, view.whole ? 980 : 900, 0, W / 2, view.whole ? 150 : 64)
  } else {
    const others = COVER_FAN.filter((id) => id !== view.id).map((id) => appView(id)).filter((v): v is AppView => !!v)
    if (others[0]) await place(others[0], 452, -12, 232, 150)
    if (others[1]) await place(others[1], 452, 10, 852, 128)
    await place(view, 524, -3, 545, 56)
  }
  const sheet = await sharp({ create: { width: W + PAD * 2, height: H + PAD * 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(placed).png().toBuffer()
  return { input: await sharp(sheet).extract({ left: PAD, top: PAD, width: W, height: H }).png().toBuffer(), left: 0, top: 0 }
}

const svg = (inner: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${inner}</svg>`)
/** The flash on the backdrop: brighter where it lands, falling away to the corners. */
const ROOM_LIGHT = svg('<defs><radialGradient id="l" cx="50%" cy="36%" r="78%"><stop offset="0" stop-color="#fff" stop-opacity="0.2"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.2"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#l)"/>')
/** The grid's photo cover: only the bottom 38% is darkened, to 62% black at the foot. */
const COVER_SHADE = svg(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.62"/></linearGradient></defs><rect y="${Math.round(H * 0.62)}" width="100%" height="${Math.round(H * 0.38)}" fill="url(#g)"/>`)

/** The slide as a JPEG Instagram takes. Throws with a message she can read. */
export async function composeAppSlide(slide: AppSlide): Promise<Buffer> {
  const sharp = (await import('sharp')).default
  const ground = APP_GROUNDS[slide.ground]
  const view = appView(slide.view)
  const kicker = slide.kicker?.trim().toUpperCase() || null
  const title = appSlideTitle(slide)
  const base = () => sharp({ create: { width: W, height: H, channels: 3, background: ground.colour } })
  const finish = (layers: Layer[]) => base().composite(layers).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()
  const letter = async (el: ReturnType<typeof h>): Promise<Layer> => ({ input: Buffer.from(await new ImageResponse(el, { width: W, height: H, fonts: await fonts() }).arrayBuffer()), left: 0, top: 0 })
  const page = (style: Record<string, unknown>, ...children: (ReturnType<typeof h> | null)[]) =>
    h('div', { style: { display: 'flex', flexDirection: 'column', width: '100%', height: '100%', fontFamily: 'Archivo', ...style } }, ...children)

  // A cover with phones: the picture, the shade, and the small label. White on any ground.
  if (slide.cover && view) {
    const label = (text: string, weight: number) => h('div', { style: { display: 'flex', flexWrap: 'wrap', maxWidth: W - SIDE * 2, fontWeight: weight, fontSize: LABEL, lineHeight: LABEL_LEAD, letterSpacing: LABEL * LABEL_TRACK } },
      ...text.split(' ').map((word, i) => h('span', { key: i, style: { marginRight: LABEL * 0.3 } }, word)))
    return finish([
      { input: ROOM_LIGHT, left: 0, top: 0 },
      await coverPicture(sharp, view),
      { input: COVER_SHADE, left: 0, top: 0 },
      await letter(page({ color: '#FFFFFF', justifyContent: 'flex-end', padding: `0 ${SIDE}px ${FOOT}px` }, title ? label(title, 800) : null, kicker ? label(kicker, 500) : null)),
    ])
  }

  const { size, lines } = fitTitle(title, W - SIDE * 2)
  const lead = lines.slice(0, -1).some((l) => /[,;Q]/.test(l)) ? TITLE_LEAD_LOOSE : TITLE_LEAD
  // The rule (Chloe, 2026-12-24): the title, bold, on top; the small line, not bold, under it. Never a thin line above a title.
  const kickerEl = (height: number, marginTop = 0) => h('div', { style: { display: 'flex', alignItems: 'center', height, marginTop, fontWeight: 500, fontSize: KICKER, letterSpacing: KICKER * KICKER_TRACK, whiteSpace: 'nowrap' } }, kicker ?? '')
  const titleEl = (marginTop: number) => h('div', { style: { display: 'flex', flexDirection: 'column', marginTop, fontWeight: 800, fontSize: size, lineHeight: lead, letterSpacing: size * TITLE_TRACK } },
    ...lines.map((line, i) => h('div', { key: i, style: { display: 'flex', whiteSpace: 'nowrap' } }, line)))

  // No phone: the colour slide. Flat colour, the words bottom left, nothing else.
  if (!view) {
    return finish([await letter(page({ color: ground.ink, justifyContent: 'flex-end', padding: `0 ${SIDE}px ${FOOT}px` },
      lines.length ? titleEl(0) : null, kicker ? kickerEl(KICKER * 1.2, lines.length ? 35 : 0) : null))])
  }

  // A slide inside the carousel: the words open it and the phone runs off the foot. The end
  // slide adds the logo beside the small line (under the headline) and the App Store badge under both.
  const light = ground.ink !== '#111111'
  const logoHeight = 50
  const kickerHeight = kicker || slide.button ? Math.max(KICKER * 1.2, slide.button ? logoHeight : 0) : 0
  const gap = kickerHeight && lines.length ? 35 : 0
  const wordsFoot = TOP + kickerHeight + gap + lines.length * size * lead
  const layers: Layer[] = [await letter(page({ color: ground.ink, padding: `${TOP}px ${SIDE}px 0` }, lines.length ? titleEl(0) : null, kickerHeight ? kickerEl(kickerHeight, gap) : null))]

  if (slide.button) {
    const [logoFile, badgeFile] = await Promise.all([loadAsset(light ? 'myra-logo-white.png' : 'myra-logo-black.png'), loadAsset('instagram/app-store-badge.png')])
    if (!logoFile || !badgeFile) throw new Error('The logo or the App Store badge could not be read, so the slide was not drawn. Try again')
    const logo = await sharp(logoFile).trim().resize({ height: logoHeight }).png().toBuffer({ resolveWithObject: true })
    layers.push({ input: logo.data, left: W - SIDE - logo.info.width, top: Math.round(wordsFoot - kickerHeight / 2 - logoHeight / 2) })
    layers.push({ input: await sharp(badgeFile).resize({ height: BADGE_HEIGHT }).png().toBuffer(), left: SIDE, top: Math.round(wordsFoot + 44) })
  }

  const top = Math.round(wordsFoot + (slide.button ? 44 + BADGE_HEIGHT : 0) + 54)
  const file = await viewFile(view)
  const meta = await sharp(file).metadata()
  const full = view.wide ? 900 : 620
  const width = view.whole && meta.width && meta.height ? Math.round(Math.min(full, ((H - top - FOOT) * meta.width) / meta.height)) : full
  const phone = await sharp(file).resize({ width }).png().toBuffer({ resolveWithObject: true })
  const shown = Math.min(phone.info.height, H - top)
  // The phone runs off the foot; only what is inside the picture is laid down.
  const input = shown < phone.info.height ? await sharp(phone.data).extract({ left: 0, top: 0, width: phone.info.width, height: shown }).png().toBuffer() : phone.data
  layers.unshift({ input, left: Math.round((W - phone.info.width) / 2), top })
  return finish(layers)
}

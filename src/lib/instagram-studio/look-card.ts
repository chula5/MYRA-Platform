// INSTAGRAM STUDIO — the LOOK CARD finish: MYRA's own printing on a card the picture model
// left blank. The look number above the photographs, the real logo (never retyped in a font)
// at the foot, and the outfit's brands in small letters under it. See look-card-layout.ts
// for how the card is found.
//
// Everything is printed by multiplying black-on-white on to the paper, the way ink sits on
// it: the paper's own shading shows through and nothing has a hard edge around it.

import 'server-only'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { createElement as h, type ReactNode } from 'react'
import { ImageResponse } from 'next/og'
import { siteUrl } from '@/lib/studio/email'
import type { PhotoPiece } from '@/lib/review-photos'
import { USUAL_CARD, brandsOf, creditsOf, findCard, paperOf, type Card, type Raster } from './look-card-layout'

const INK = '#141414'
/** The grid's one typeface (Archivo); without its files the lettering falls back to a plain sans. */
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
    } catch { /* the caller decides whether it can do without */ }
  }
  assetCache.set(rel, data)
  return data
}

async function fonts() {
  const loaded = await Promise.all(FONTS.map(async (f) => ({ ...f, data: await loadAsset(`fonts/${f.file}`) })))
  return loaded.filter((f) => f.data).map((f) => ({ name: 'Archivo', data: new Uint8Array(f.data!).buffer as ArrayBuffer, weight: f.weight, style: 'normal' as const }))
}

/** Lettering as a black-on-white picture of exactly this size. */
async function letter(text: ReactNode, box: { width: number; height: number }, style: Record<string, unknown>): Promise<Buffer> {
  const faces = await fonts()
  const el = h('div', {
    style: {
      width: '100%', height: '100%', display: 'flex', background: '#fff', color: INK,
      ...(faces.length ? { fontFamily: 'Archivo' } : {}), ...style,
    },
  }, text)
  const res = new ImageResponse(el, { width: box.width, height: box.height, ...(faces.length ? { fonts: faces } : {}) })
  return Buffer.from(await res.arrayBuffer())
}

async function small(image: Buffer, width: number): Promise<Raster> {
  const sharp = (await import('sharp')).default
  const { data, info } = await sharp(image).resize({ width }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8Array(data), width: info.width, height: info.height, channels: info.channels }
}

/**
 * The template with its own heading and name taken off the paper, so the picture model is
 * shown a blank card and has nothing to copy. A template whose card cannot be made out is
 * returned as it is.
 */
export async function blankCard(png: Buffer): Promise<Buffer> {
  const sharp = (await import('sharp')).default
  const card = findCard(await small(png, 270))
  if (!card) return png
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: ht, channels: c } = info
  const paper = paperOf({ data: new Uint8Array(data), width: w, height: ht, channels: c })
  if (!paper) return png
  const reach = Math.max(2, Math.round(w / 300))
  const x0 = Math.round(card.left * w), x1 = Math.round(card.right * w)
  for (const strip of [card.header, card.footer]) {
    const y0 = Math.round(strip.top * ht), y1 = Math.round(strip.bottom * ht)
    // Anything that is not paper, and a little around it, is lettering.
    const ink = new Uint8Array(w * ht)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (paper[y * w + x]) continue
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const yy = y + dy, xx = x + dx
        if (yy >= y0 && yy < y1 && xx >= x0 && xx < x1) ink[yy * w + xx] = 1
      }
    }
    for (let y = y0; y < y1; y++) {
      // The row's own paper colour, so the card keeps its shading from top to foot.
      const tone: number[][] = [[], [], []]
      for (let x = x0; x < x1; x++) if (!ink[y * w + x]) for (let k = 0; k < 3; k++) tone[k].push(data[(y * w + x) * c + k])
      if (!tone[0].length) continue
      const fill = tone.map((t) => t.sort((a, b) => a - b)[Math.floor(t.length / 2)])
      for (let x = x0; x < x1; x++) if (ink[y * w + x]) for (let k = 0; k < 3; k++) data[(y * w + x) * c + k] = fill[k]
    }
  }
  return sharp(data, { raw: { width: w, height: ht, channels: c } }).png().toBuffer()
}

/** The finished card: the look number, the logo and the brands printed on the blank paper. */
export async function finishLookCard(jpeg: Buffer, input: { heading: string | null; pieces: Pick<PhotoPiece, 'name' | 'slot' | 'brand'>[] }): Promise<Buffer> {
  const sharp = (await import('sharp')).default
  const meta = await sharp(jpeg).metadata()
  const W = meta.width ?? 1080, H = meta.height ?? 1350
  const card: Card = findCard(await small(jpeg, 270)) ?? USUAL_CARD

  const left = Math.round(card.left * W), right = Math.round(card.right * W)
  const inner = right - left
  const prints: { input: Buffer; left: number; top: number; blend: 'multiply' }[] = []
  const place = (input: Buffer, x: number, y: number) => prints.push({ input, left: Math.max(0, Math.round(x)), top: Math.max(0, Math.round(y)), blend: 'multiply' })

  // The heading sits on the photographs' left edge, in the middle of its strip; if the strip
  // runs up into the background, as near the photographs as it would in a strip of the usual depth.
  const heading = input.heading?.trim().toUpperCase()
  if (heading) {
    const top = card.header.top * H, bottom = card.header.bottom * H
    let size = Math.min(inner * 0.058, (bottom - top) * 0.5)
    size = Math.min(size, inner / (heading.length * 0.78))
    const box = { width: inner, height: Math.round(size * 1.4) }
    const middle = bottom - Math.min((bottom - top) / 2, H * 0.045)
    place(await letter(heading, box, { alignItems: 'center', fontWeight: 800, fontSize: size, letterSpacing: size * 0.08, whiteSpace: 'nowrap' }), left, middle - box.height / 2)
  }

  // Each piece is named with its brand in the blank paper either side of the lower photographs,
  // set against their foot like captions: the first half of the outfit on the left, the rest on
  // the right. A card with no room there carries the brands in one line under the logo instead.
  const credits = creditsOf(input.pieces)
  const low = card.lower
  const pad = W * 0.014
  const gutterL = low ? (low.left - card.left) * W - pad : 0, gutterR = low ? (card.right - low.right) * W - pad : 0
  const beside = !!low && credits.length > 0 && Math.min(gutterL, gutterR) >= inner * 0.09
  if (beside && low) {
    const half = Math.ceil(credits.length / 2)
    const columns = [
      { items: credits.slice(0, half), width: gutterL, x: left, side: 'left' as const },
      { items: credits.slice(half), width: gutterR, x: right - gutterR, side: 'right' as const },
    ]
    const longest = Math.max(...credits.flatMap((c) => [...c.brand.split(' '), c.kind ?? '']).map((word) => word.length))
    const size = Math.max(10, Math.min(inner * 0.0215, Math.min(gutterL, gutterR) / (longest * 0.74)))
    for (const col of columns) {
      if (!col.items.length) continue
      const box = { width: Math.round(col.width), height: Math.round((low.bottom - low.top) * H) }
      const align = col.side === 'left' ? 'flex-start' : 'flex-end'
      const lines = col.items.map((c, i) => h('div', { key: i, style: { display: 'flex', flexDirection: 'column', alignItems: align, width: '100%', marginTop: i ? size * 1.15 : 0 } },
        c.kind ? h('div', { style: { display: 'flex', fontWeight: 500, fontSize: size * 0.74, letterSpacing: size * 0.74 * 0.16, color: '#6A6A6A', marginBottom: size * 0.3 } }, c.kind) : null,
        h('div', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: align, fontWeight: 800, fontSize: size, lineHeight: 1.28, letterSpacing: size * 0.06 } },
          ...c.brand.split(' ').map((word, k, all) => h('span', { key: k, style: { marginRight: col.side === 'left' && k < all.length - 1 ? size * 0.34 : 0, marginLeft: col.side === 'right' && k ? size * 0.34 : 0 } }, word))),
      ))
      place(await letter(lines, box, { flexDirection: 'column', justifyContent: 'flex-end', alignItems: align }), col.x, low.top * H)
    }
  }

  // The foot: the logo, with the brands beneath it when they are not beside the photographs, as one block in the middle of the strip.
  const logoFile = await loadAsset('myra-logo-black.png')
  if (!logoFile) throw new Error('The MYRA logo could not be read, so the card was not finished. Try again')
  const top = card.footer.top * H, bottom = card.footer.bottom * H
  const brands = beside ? '' : brandsOf(input.pieces).map((b) => b.replace(/ /g, '\u00A0')).join('  ·  ')
  let scale = 1
  let logoW = 0, logoH = 0, gap = 0, type = 0, lines = 0, brandsH = 0
  const trimmed = await sharp(logoFile).flatten({ background: '#fff' }).trim().toBuffer({ resolveWithObject: true })
  const shape = trimmed.info.width / trimmed.info.height
  for (let tries = 0; tries < 6; tries++) {
    logoW = inner * (beside ? 0.22 : 0.19) * scale
    logoH = logoW / shape
    type = Math.max(13, inner * 0.0235 * scale)
    lines = brands ? Math.min(3, Math.ceil((brands.length * type * 0.8) / inner)) : 0
    gap = lines ? logoH * 0.36 : 0
    brandsH = lines * type * 1.5
    if (logoH + gap + brandsH <= (bottom - top) * 0.84) break
    scale *= 0.88
  }
  const block = logoH + gap + brandsH
  const blockTop = top + Math.min((bottom - top) / 2, H * 0.05) - block / 2
  const centre = (left + right) / 2
  const logo = await sharp(trimmed.data).resize({ width: Math.round(logoW) }).png().toBuffer()
  place(logo, centre - logoW / 2, Math.max(top, blockTop))
  if (lines) {
    const box = { width: inner, height: Math.round(brandsH) }
    place(
      await letter(brands, box, { justifyContent: 'center', alignItems: 'flex-start', textAlign: 'center', fontWeight: 500, fontSize: type, lineHeight: 1.5, letterSpacing: type * 0.14 }),
      left, Math.max(top, blockTop) + logoH + gap,
    )
  }

  // Nothing may hang off the picture: a print that would is left off rather than failing the post.
  const fits = await Promise.all(prints.map(async (p) => { const m = await sharp(p.input).metadata(); return p.left + (m.width ?? 0) <= W && p.top + (m.height ?? 0) <= H }))
  return sharp(jpeg).composite(prints.filter((_, i) => fits[i])).jpeg({ quality: 92 }).toBuffer()
}

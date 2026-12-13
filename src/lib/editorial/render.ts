// THE EDITORIAL PICTURE-MAKER: one outfit on one model in one scene, in a
// single call to OpenAI's image model (GPT Image 2.6 "Sunburst").
//
// Chloe, 2026-12-06: the Higgsfield route only runs on her Mac and invents the
// model from a line of text; this runs anywhere OPENAI_API_KEY is set (Vercel
// included) and holds the light, the pose and the person. Tested that day on
// two real outfits: about one minute and roughly $0.06–0.08 a picture at medium
// quality with full-size product photos ($8/M image-in, $30/M image-out).
//
// What goes in, in order: the model's FACE (identity only), up to five PRODUCT
// photos (clothes only), and our own SCENE picture (pose, light and background
// only). The written brief says which is which and spells the light out in
// words, because the reference picture alone drifts (it went peach, lost the
// wall shadow) until the words pin it.
//
//   EDITORIAL_SHOOTS=off     turns it off (the Higgsfield route is used again)
//   EDITORIAL_IMAGE_MODEL    default gpt-image-2.6-sunburst
//   EDITORIAL_IMAGE_QUALITY  default medium

import 'server-only'
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { uploadImageBytesToCloudinary } from '@/lib/cloudinary-persist'
import { siteUrl } from '@/lib/studio/email'
import type { ShootItem } from '@/lib/higgsfield-shoot'
import type { EditorialCast } from './library'
import { buildEditorialPrompt } from './prompt'
import { onePersonOnly, ONE_PERSON_CORRECTION } from '@/lib/one-person'

export { buildEditorialPrompt }

const API = 'https://api.openai.com/v1/images/edits'
const MAX_PRODUCTS = 5

export function editorialRendererAvailable(): boolean {
  return !!process.env.OPENAI_API_KEY && process.env.EDITORIAL_SHOOTS !== 'off'
}

const assetCache = new Map<string, Buffer>()

/** One of our own pictures: from the checkout when it is on disk, else from the site. */
async function loadAsset(rel: string): Promise<Buffer | null> {
  const hit = assetCache.get(rel)
  if (hit) return hit
  let data: Buffer | null = null
  try { data = await readFile(path.join(process.cwd(), 'public', 'editorial', rel)) } catch { /* not on this machine's disk */ }
  if (!data) {
    try {
      const res = await fetch(siteUrl(`/editorial/${rel}`), { cache: 'no-store' })
      if (res.ok) data = Buffer.from(await res.arrayBuffer())
    } catch { /* reported by the caller */ }
  }
  if (data) assetCache.set(rel, data)
  return data
}

/** A product photo as a flat JPEG no wider than 1024px (shops serve PNG and WebP behind .jpg links). */
async function loadProduct(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', Accept: 'image/*,*/*;q=0.8' },
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) return null
    const sharp = (await import('sharp')).default
    return await sharp(Buffer.from(await res.arrayBuffer()))
      .flatten({ background: '#ffffff' })
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer()
  } catch {
    return null
  }
}

/**
 * Outfit + cast → one picture kept on Cloudinary under editorial-shoots/<publicId>.
 * Same result shape as runHiggsfieldGeneration, so a caller can hold either.
 * `productUrls` runs parallel to the items that have a photo (already
 * de-identified by the caller where it wants that). Only a picture of one
 * model, once, comes back (lib/one-person).
 */
export async function runEditorialGeneration(
  items: ShootItem[],
  productUrls: string[],
  publicId: string,
  cast: EditorialCast,
  opts: { notes?: string; budgetMs?: number } = {},
): Promise<Awaited<ReturnType<typeof generateOnce>>> {
  return onePersonOnly(
    (attempt) => attempt === 1
      ? generateOnce(items, productUrls, publicId, cast, opts)
      : generateOnce(items, productUrls, `${publicId}-again`, cast, { notes: `${opts.notes ?? ''}${ONE_PERSON_CORRECTION}`.trim(), budgetMs: 120_000 }),
    { retryWithinMs: 130_000 },
  )
}

async function generateOnce(
  items: ShootItem[],
  productUrls: string[],
  publicId: string,
  cast: EditorialCast,
  opts: { notes?: string; budgetMs?: number } = {},
): Promise<{ imageUrl?: string; imageUrls?: string[]; error?: string; cost?: { imageIn: number; textIn: number; imageOut: number } }> {
  const key = process.env.OPENAI_API_KEY
  if (!key) return { error: 'No OPENAI_API_KEY here' }

  const withPhoto = items.filter((it) => it.image_url).slice(0, MAX_PRODUCTS)
  const urls = productUrls.slice(0, withPhoto.length)
  const [face, sceneRef, ...loaded] = await Promise.all([
    loadAsset(`faces/${cast.model.key}.jpg`),
    loadAsset(`scenes/${cast.scene.key}.jpg`),
    ...urls.map(loadProduct),
  ])
  if (!face) return { error: `No face picture for model ${cast.model.key}` }
  if (!sceneRef) return { error: `No scene picture for ${cast.scene.key}` }
  // A product photo that would not load drops out of BOTH lists, so the
  // brief never names a picture that was not sent.
  const sent = withPhoto.map((it, i) => ({ it, data: loaded[i] })).filter((p): p is { it: ShootItem; data: Buffer } => !!p.data)
  if (!sent.length) return { error: 'No product photo could be read for this outfit' }

  const form = new FormData()
  form.set('model', process.env.EDITORIAL_IMAGE_MODEL || 'gpt-image-2.6-sunburst')
  form.set('quality', process.env.EDITORIAL_IMAGE_QUALITY || 'medium')
  form.set('size', '1024x1536')
  form.set('n', '1')
  form.set('output_format', 'png')
  form.set('prompt', buildEditorialPrompt(cast, sent.map((p) => p.it), opts.notes))
  const jpeg = (data: Buffer, name: string) => form.append('image[]', new Blob([new Uint8Array(data)], { type: 'image/jpeg' }), name)
  jpeg(face, 'model.jpg')
  sent.forEach((p, i) => jpeg(p.data, `piece-${i + 1}.jpg`))
  jpeg(sceneRef, 'scene.jpg')

  let body: any
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(opts.budgetMs ?? 240_000),
    })
    body = await res.json().catch(() => ({}))
    if (!res.ok) return { error: body?.error?.message ?? `OpenAI image request failed (${res.status})` }
  } catch (err) {
    return { error: err instanceof Error ? `OpenAI image request: ${err.message}` : 'OpenAI image request failed' }
  }
  const b64: string | undefined = body?.data?.[0]?.b64_json
  if (!b64) return { error: 'OpenAI returned no picture' }

  const imageUrl = await uploadImageBytesToCloudinary(Buffer.from(b64, 'base64'), 'image/png', { folder: 'editorial-shoots', publicId })
  if (!imageUrl) return { error: 'The picture was made but could not be saved to Cloudinary' }
  const u = body.usage ?? {}
  return {
    imageUrl,
    imageUrls: [imageUrl],
    cost: {
      imageIn: u.input_tokens_details?.image_tokens ?? 0,
      textIn: u.input_tokens_details?.text_tokens ?? 0,
      imageOut: u.output_tokens ?? 0,
    },
  }
}

// INSTAGRAM STUDIO — a COVER PHOTOGRAPH. The project photos are lookbook pictures (one model,
// front on, a plain wall): right for the slides, too plain for a cover. So the cover's picture
// is taken again: the outfit photo is the reference, and the same outfit is shot on a new model
// in one of the cover places (covers.ts, COVER_SETS), lit by one of the feed style's four light
// worlds, with room left for the title. No words are ever asked for: MYRA sets those.
//
// The picture-maker is Seedream and nothing else (Chloe, 2026-12-21: "make sure you are using
// the MYRA style skill for lighting and Seedream model for producing images"), through
// Higgsfield, by the shoot skill's settings (3:4, high, one picture, the reference sent as a
// JPEG with any face pixelated): Seedream 4.5 on the Higgsfield CLI on her Mac, as every studio
// shoot; Seedream 5.0 Pro over Higgsfield's cloud API wherever HF_API_KEY_ID/SECRET are set,
// which is how the live site takes one (4.5 is not sold there). Where neither is, no photograph
// is taken and she is told why: no other model stands in.

import 'server-only'
import crypto from 'node:crypto'
import { cloudRendererAvailable } from '@/lib/higgsfield-cloud'
import { randomModelSubject, toHiggsfieldJpg } from '@/lib/higgsfield-shoot'
import { checkNobody, NOBODY_CORRECTION, onePersonOnly, ONE_PERSON_CORRECTION } from '@/lib/one-person'
import { rendererAvailable as higgsfieldCliAvailable } from '@/lib/studio/render-queue'
import { loadSharp } from './cover-draw'
import { COVER_PROMPT_LIMIT } from './covers'
import { shotPrompt, type CoverShot } from './cover-brief'

/** Said when this machine has no way to Seedream: the live site before its two keys are in. */
export const NO_SEEDREAM = 'Seedream is not connected here yet. The live site needs the two Higgsfield API keys (HF_API_KEY_ID and HF_API_KEY_SECRET) in Vercel; on the Mac it runs through Higgsfield as it is.'

/** How this machine reaches Seedream: the CLI on the Mac (4.5), the cloud API (5.0 Pro), or not at all. */
export function seedreamHere(): 'cli' | 'cloud' | null {
  const cli = higgsfieldCliAvailable()
  const cloud = cloudRendererAvailable()
  if (cli && cloud) return process.env.HIGGSFIELD_PREFER_CLOUD === '1' ? 'cloud' : 'cli'
  return cli ? 'cli' : cloud ? 'cloud' : null
}

// ─── Seedream over Higgsfield's cloud API ────────────────────────────────────
//
// lib/higgsfield-cloud's own runner asks for whichever model the site's default is; a cover asks
// for Seedream by name, so the request is made here (the same documented calls: POST /<model>
// → { request_id, status_url }, then GET status_url until completed → images[].url).

const CLOUD_API = 'https://api.higgsfield.ai'
const SEEDREAM_CLOUD_MODEL = 'bytedance/seedream/v5.0/pro/edit'
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

async function seedreamCloud(prompt: string, refs: string[], budgetMs: number): Promise<{ imageUrl?: string; error?: string; submitted?: boolean }> {
  const auth = `Key ${process.env.HF_API_KEY_ID}:${process.env.HF_API_KEY_SECRET}`
  const submit = (resolution: string) => fetch(`${CLOUD_API}/${SEEDREAM_CLOUD_MODEL}`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ prompt, image_urls: refs, aspect_ratio: '3:4', resolution }),
    signal: AbortSignal.timeout(30_000),
  })
  let submitted: any
  try {
    // 1.5k is the most Seedream's lower price covers and more than a 1080 cover needs.
    let res = await submit('1.5k')
    let text = await res.text()
    if ((res.status === 400 || res.status === 422) && /resolution/i.test(text)) { res = await submit('2k'); text = await res.text() }
    if (!res.ok) return { error: `Higgsfield ${res.status}: ${text.slice(0, 300)}` }
    submitted = JSON.parse(text)
  } catch (err) {
    return { error: `Higgsfield could not be reached: ${err instanceof Error ? err.message : String(err)}` }
  }
  const statusUrl: string = submitted?.status_url || (submitted?.request_id ? `${CLOUD_API}/requests/${submitted.request_id}/status` : '')
  if (!statusUrl) return { error: 'Higgsfield returned no request id' }
  const t0 = Date.now()
  let wait = 2000
  while (Date.now() - t0 < budgetMs) {
    await sleep(wait + Math.random() * 500)
    wait = Math.min(10_000, Math.round(wait * 1.4))
    let last: any
    try {
      const res = await fetch(statusUrl, { headers: { Authorization: auth }, signal: AbortSignal.timeout(20_000) })
      if (res.status === 401) return { error: 'Higgsfield rejected the API key', submitted: true }
      if (res.status === 404) return { error: 'Higgsfield lost the request', submitted: true }
      if (!res.ok) continue
      last = await res.json()
    } catch { continue }
    const status = String(last?.status ?? '')
    if (status === 'completed') {
      const url = Array.isArray(last?.images) ? last.images.map((i: any) => i?.url).find((u: unknown) => typeof u === 'string' && !!u) : undefined
      return url ? { imageUrl: url, submitted: true } : { error: 'Higgsfield sent no picture back', submitted: true }
    }
    if (status === 'failed' || status === 'nsfw' || status === 'canceled') return { error: `Higgsfield ${status}${last?.error ? `: ${String(last.error).slice(0, 200)}` : ''}`, submitted: true }
  }
  return { error: 'Seedream is still working on it. Try again in a minute.', submitted: true }
}

// ─── the photograph ──────────────────────────────────────────────────────────

/**
 * A cover photograph by Seedream: an outfit shot again, or a still life of pieces. A 1080 × 1350
 * JPEG and which Seedream made it; throws with a message she can read. An outfit comes back only
 * as one woman, once (lib/one-person), as with every shoot; a still life only with nobody in it.
 */
export async function shootCoverPhoto(shotAsked: CoverShot, pieces: string[] = []): Promise<{ jpeg: Buffer; by: 'seedream-4.5' | 'seedream-5.0-pro' }> {
  const seedream = seedreamHere()
  if (!seedream) throw new Error(NO_SEEDREAM)
  const still = shotAsked.kind === 'still'
  const from = still ? shotAsked.pieces.map((p) => p.image_url) : [shotAsked.photo]
  if (!from.length || from.some((u) => !/^https:\/\//i.test(u))) throw new Error('Choose the outfit photo first')
  const prompt = shotPrompt(shotAsked, pieces, randomModelSubject())
  if (prompt.length > COVER_PROMPT_LIMIT + 100) throw new Error('The brief for this photograph came out too long')
  const refs = from.map(toHiggsfieldJpg)
  const publicId = `cover-${still ? 'still' : shotAsked.set ?? 'asked'}-${Date.now()}`

  let shot: { imageUrl?: string; error?: string }
  if (seedream === 'cloud') {
    shot = await onePersonOnly(
      (attempt) => attempt === 1 ? seedreamCloud(prompt, refs, 170_000) : seedreamCloud(prompt + (still ? NOBODY_CORRECTION : ONE_PERSON_CORRECTION), refs, 100_000),
      { retryWithinMs: 110_000, ...(still ? { check: checkNobody } : {}) },
    )
  } else {
    // The studio's own runner: Seedream 4.5, 3:4, high, one-model check included.
    const { runHiggsfieldGeneration } = await import('@/app/admin/projects/higgsfield-actions')
    shot = await runHiggsfieldGeneration(prompt, refs, publicId, { nobody: still })
  }
  if (!shot.imageUrl) throw new Error(still && /one model/.test(shot.error ?? '') ? 'Somebody got into the still life twice over, so it was not kept. Try again' : shot.error ?? 'Seedream sent no picture back')

  const res = await fetch(shot.imageUrl, { signal: AbortSignal.timeout(60_000) }).catch(() => null)
  if (!res?.ok) throw new Error('The photograph was taken but could not be fetched')
  const sharp = await loadSharp()
  const jpeg = await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize(1080, 1350, { fit: 'cover', position: 'centre' }).jpeg({ quality: 93 }).toBuffer()
  return { jpeg, by: seedream === 'cli' ? 'seedream-4.5' : 'seedream-5.0-pro' }
}

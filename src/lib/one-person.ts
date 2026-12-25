// ONE MODEL, ONCE — the strict rule on every generated shoot.
//
// Chloe, 2026-12-13: a member's inspiration look came out as the same model
// twice, side by side. "It should never show the two models next to each other…
// these photos should not come through, should be strict." The fidelity check
// had looked at that picture and scored the clothes; nothing counted people.
//
// So the picture-makers themselves (the Higgsfield CLI, its cloud API and the
// editorial route) hand every picture through here before any caller sees it.
// Not exactly one person in one photograph → it is thrown away and shot again
// once; still wrong → the shoot fails and the look keeps waiting for a picture.
// It fails CLOSED: a picture nobody could count is not shown either.

import Anthropic from '@anthropic-ai/sdk'

const PROMPT = `This picture should be a fashion photograph of exactly one person. Count every human figure in it: a second model, the same woman shown twice, a twin, a before-and-after pair, a reflection, a person inside an inset or a split panel each count separately. Then say whether the picture is one single photograph or a collage, split screen or side-by-side of several. Reply ONLY with JSON: {"people": <number>, "single_photo": true|false}`

export interface OnePersonResult { ok: boolean; people: number | null; error?: string }

/** Read the checker's reply. Anything but a clear "one person, one photograph" is a no. */
export function readOnePersonReply(text: string): OnePersonResult {
  const json = text.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return { ok: false, people: null, error: 'Unreadable reply' }
  try {
    const r = JSON.parse(json)
    if (typeof r.people !== 'number') return { ok: false, people: null, error: 'Unreadable reply' }
    return { ok: r.people === 1 && r.single_photo === true, people: r.people }
  } catch {
    return { ok: false, people: null, error: 'Unreadable reply' }
  }
}

/** Is this picture one photograph of one person? Tries three times before giving up (and giving up is a no). */
export async function checkOnePerson(imageUrl: string): Promise<OnePersonResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return { ok: false, people: null, error: 'ANTHROPIC_API_KEY not configured' }
  const small = imageUrl.includes('res.cloudinary.com') && /\/upload\/v\d+\//.test(imageUrl)
    ? imageUrl.replace('/upload/', '/upload/w_640,q_auto,f_jpg/') : imageUrl
  const client = new Anthropic({ apiKey })
  let last: OnePersonResult = { ok: false, people: null, error: 'Not checked' }
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500 * i))
    try {
      const res = await fetch(small, { signal: AbortSignal.timeout(45_000) })
      if (!res.ok) { last = { ok: false, people: null, error: `Picture could not be read (${res.status})` }; continue }
      // Always shrunk here: a renderer's own PNG can be 14MB, far over the checker's limit.
      const sharp = (await import('sharp')).default
      const data = (await sharp(Buffer.from(await res.arrayBuffer())).flatten({ background: '#ffffff' })
        .resize({ width: 640, height: 960, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString('base64')
      const reply = await client.messages.create({
        model: 'claude-haiku-5-5',
        max_tokens: 200,
        thinking: { type: 'disabled' },
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
          { type: 'text', text: PROMPT },
        ] }],
      }, { timeout: 20_000, maxRetries: 1 })
      const text = reply.content.find((b) => b.type === 'text')
      last = readOnePersonReply(text && text.type === 'text' ? text.text : '')
      if (!last.error) return last
    } catch (err) {
      last = { ok: false, people: null, error: err instanceof Error ? err.message : 'Check failed' }
    }
  }
  return last
}

/** The other rule, for a still life: nobody at all. A picture nobody could count is not let through either. */
export async function checkNobody(imageUrl: string): Promise<OnePersonResult> {
  const r = await checkOnePerson(imageUrl)
  return { ...r, ok: !r.error && r.people === 0 }
}
export const NOBODY_CORRECTION =
  ' MANDATORY: the previous picture had a person in it. Show ONLY the pieces, lying or standing by themselves: no woman, no body, no hands, no legs, no mannequin.'

/** Added to the brief of the second attempt. */
export const ONE_PERSON_CORRECTION =
  ' MANDATORY: the previous picture showed more than one figure. Show ONE woman, ONCE, centred, in ONE single photograph: no second figure, no pair, no side-by-side, no split screen, no collage.'

interface Shot { imageUrl?: string; imageUrls?: string[]; error?: string; submitted?: boolean }

/**
 * Run a shoot and let through only its one-person pictures. `shoot(1)` is the
 * picture as asked; `shoot(2)` is the single second chance, which the caller
 * writes ONE_PERSON_CORRECTION into. `retry: false` for a caller that accounts
 * for every paid generation itself; `retryWithinMs` where a serverless function
 * would run out of time on a second one.
 */
export async function onePersonOnly<T extends Shot>(
  shoot: (attempt: 1 | 2) => Promise<T>,
  opts: { retry?: boolean; retryWithinMs?: number; check?: (url: string) => Promise<OnePersonResult> } = {},
): Promise<T> {
  const check = opts.check ?? checkOnePerson
  const t0 = Date.now()
  for (const attempt of [1, 2] as const) {
    const shot = await shoot(attempt)
    if (!shot.imageUrl) return shot
    const urls = Array.from(new Set([shot.imageUrl, ...(shot.imageUrls ?? [])]))
    const results = await Promise.all(urls.map((u) => check(u)))
    const good = urls.filter((_, i) => results[i].ok)
    if (good.length) return { ...shot, imageUrl: good[0], imageUrls: good }
    const uncounted = results.every((r) => r.error)
    console.error('[one-person] rejected', urls.map((u, i) => `${results[i].error ?? `${results[i].people} people`}: ${u}`).join(' | '))
    const again = attempt === 1 && !uncounted && opts.retry !== false && Date.now() - t0 < (opts.retryWithinMs ?? Infinity)
    // No job ids on purpose: a rejected picture must never be "recovered" later.
    if (!again) return { submitted: true, error: uncounted ? `Picture could not be checked for one model only (${results[0].error})` : 'Picture rejected: it must show one model, once' } as T
  }
  return { submitted: true, error: 'Picture rejected: it must show one model, once' } as T
}

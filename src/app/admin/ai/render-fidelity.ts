// NOT a 'use server' module, on purpose: every export of a 'use server' file is
// callable by anyone from the browser, and these run without an admin session
// (cron, src/lib pipelines, /me client actions). Browser-facing callers must go
// through an admin-gated 'use server' wrapper. Don't add 'use server' here.

// RENDER FIDELITY CHECK — mandatory after every Higgsfield render.
//
// A published image that misrepresents the clothes is brand-damaging, so before
// a render can become the outfit's display image we vision-compare it against
// the source item photos: colour, silhouette, cut and length must be faithful.
// Fail → auto-reject, retry ONCE with corrective prompt notes. Second failure →
// flag to Chloé (needs_review) and keep the previous display image.

import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase-server'

export interface FidelityIssue {
  item: string
  field: 'colour' | 'silhouette' | 'cut' | 'length' | 'missing' | 'occluded' | 'other'
  expected: string
  seen: string
}

export interface FidelityResult {
  passed: boolean
  score: number          // 0..1 overall fidelity
  issues: FidelityIssue[]
  correctiveNotes: string | null   // feed into the retry prompt
  /** The check did not run. NOT a pass: nothing unchecked may be shown (Chloe, 2026-12-13). */
  error?: string
}

/** 80%+ with nothing missing still holds: the checker fails a render on any one nit. */
export const FIDELITY_BAR = 0.8

/**
 * May this picture be shown? Only when the check really ran and the pieces are
 * right. On 7–8 December 2026 the checker was down, every skipped check came
 * back as a pass, and 214 unchecked pictures went to members.
 */
export function fidelityHolds(f: Pick<FidelityResult, 'passed' | 'score' | 'issues' | 'error'>): boolean {
  if (f.error) return false
  if (f.passed) return true
  return f.score >= FIDELITY_BAR && !(f.issues ?? []).some((i) => i?.field === 'missing')
}

const notChecked = (error: string): FidelityResult => ({ passed: false, score: 0, issues: [], correctiveNotes: null, error })

// Keep every image under Claude's vision limit.
function capImage(url: string): string {
  if (!url.includes('res.cloudinary.com')) return url
  if (/\/upload\/[^/]*[wqf]_/.test(url)) return url
  return url.replace('/upload/', '/upload/w_1200,q_auto,f_jpg/')
}

async function fetchAsBase64(url: string): Promise<{ data: string; mediaType: string } | null> {
  try {
    // Shops refuse a request with no browser name, and serve files far over the limit.
    const res = await fetch(capImage(url), {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', Accept: 'image/*,*/*;q=0.8' },
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) return null
    const sharp = (await import('sharp')).default
    const buf = await sharp(Buffer.from(await res.arrayBuffer())).flatten({ background: '#ffffff' })
      .resize({ width: 1200, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()
    return { data: buf.toString('base64'), mediaType: 'image/jpeg' }
  } catch {
    return null
  }
}

const PROMPT = `You are MYRA's render-fidelity inspector. The FIRST image is an AI-generated editorial render of an outfit. The following images are the REAL product photos of the items that outfit must contain, each labelled.

For each real item, check whether the render represents it faithfully on these dimensions:
- colour (the exact colour family and depth — cream is not white, navy is not black)
- silhouette (volume, fit — wide-leg must stay wide-leg, oversized must stay oversized)
- cut (neckline, sleeve, rise, shape details)
- length (cropped/waist/hip/midi/maxi must not shift by more than one step)

Judge ONLY what the render actually shows of each item. A real editorial shot
layers and turns: a dress under a jacket, a bag behind an arm, a boot shaft
under a maxi skirt. That is styling, not infidelity — report it as "occluded"
and judge the visible part alone. Never fail an outfit for an item being
partly or wholly hidden, and never call a hidden item missing.

MISSING means something else is in its place, or a piece that should be the
outer layer simply is not there.

Be strict about silhouette and colour where you CAN see them — a wide-leg
trouser rendered as a cargo, a striped blouse rendered plain, black rendered
brown: those are failures. Minor styling drift (tucking, accessory placement,
lighting) is acceptable.

Return ONLY JSON:
{
  "score": 0.0-1.0 overall fidelity,
  "passed": true|false (false if ANY VISIBLE item has a wrong colour family, distorted silhouette, wrong cut, length shifted 2+ steps, or is missing — occlusion never fails),
  "issues": [{ "item": "label", "field": "colour|silhouette|cut|length|missing|occluded|other", "expected": "…", "seen": "…" }],
  "corrective_notes": "one or two imperative sentences to add to the generation prompt to fix the issues, or null if passed"
}`

/** Tries again when the checker itself fails; a check that never ran comes back with `error`, never as a pass. */
export async function checkRenderFidelity(
  renderUrl: string,
  items: { label: string; image_url: string }[],
): Promise<FidelityResult> {
  let last = notChecked('Not checked')
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 2000 * i))
    last = await checkOnce(renderUrl, items)
    if (!last.error || /not configured/.test(last.error)) return last
  }
  return last
}

async function checkOnce(
  renderUrl: string,
  items: { label: string; image_url: string }[],
): Promise<FidelityResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return notChecked('ANTHROPIC_API_KEY not configured')

  try {
    const render = await fetchAsBase64(renderUrl)
    if (!render) return notChecked('Could not fetch render')

    const content: Anthropic.ContentBlockParam[] = [
      { type: 'text', text: 'RENDER (the AI-generated image under inspection):' },
      { type: 'image', source: { type: 'base64', media_type: render.mediaType as any, data: render.data } },
    ]
    // Cap at 6 item references to stay within request limits.
    for (const it of items.filter((i) => i.image_url).slice(0, 6)) {
      const img = await fetchAsBase64(it.image_url)
      // A piece nobody could compare was never checked.
      if (!img) return notChecked(`Could not read the product photo of ${it.label}`)
      content.push({ type: 'text', text: `REAL ITEM — ${it.label}:` })
      content.push({ type: 'image', source: { type: 'base64', media_type: img.mediaType as any, data: img.data } })
    }
    content.push({ type: 'text', text: PROMPT })

    const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 })
    const response = await client.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 1024,
      messages: [{ role: 'user', content }],
    })
    const text = response.content.find((b) => b.type === 'text')
    if (!text || text.type !== 'text') return notChecked('No response')
    const jsonStr = text.text.replace(/^```[a-z]*\n?/, '').replace(/```$/, '').match(/\{[\s\S]*\}/)?.[0]
    if (!jsonStr) return notChecked('Unparseable response')
    const parsed = JSON.parse(jsonStr)
    return {
      passed: !!parsed.passed,
      score: typeof parsed.score === 'number' ? parsed.score : 0,
      issues: Array.isArray(parsed.issues) ? parsed.issues : [],
      correctiveNotes: parsed.corrective_notes ?? null,
    }
  } catch (err) {
    console.error('[checkRenderFidelity]', err)
    return notChecked(err instanceof Error ? err.message : 'Check failed')
  }
}

// Persist one check attempt to the render_check log.
export async function logRenderCheck(opts: {
  outfitId: string
  imageUrl: string
  attempt: number
  result: FidelityResult
  needsReview?: boolean
}): Promise<void> {
  try {
    const admin = createAdminClient()
    await (admin.from('render_check') as any).insert({
      outfit_id: opts.outfitId,
      image_url: opts.imageUrl,
      attempt: opts.attempt,
      passed: opts.result.passed,
      score: opts.result.score,
      issues: opts.result.issues,
      notes: opts.result.correctiveNotes ?? opts.result.error ?? null,
      needs_review: opts.needsReview ?? false,
    })
  } catch (err) {
    console.error('[logRenderCheck]', err)
  }
}

// Renders flagged after a second failure — surfaced on the Style Brain screen.
export interface FlaggedRender {
  outfit_id: string
  image_url: string
  issues: FidelityIssue[]
  created_at: string
}

export async function loadFlaggedRenders(limit = 12): Promise<FlaggedRender[]> {
  try {
    const admin = createAdminClient()
    const { data } = await admin
      .from('render_check' as any)
      .select('outfit_id, image_url, issues, created_at')
      .eq('needs_review', true)
      .order('created_at', { ascending: false })
      .limit(limit)
    return ((data ?? []) as any[]).map((r) => ({ ...r, issues: Array.isArray(r.issues) ? r.issues : [] }))
  } catch {
    return []
  }
}

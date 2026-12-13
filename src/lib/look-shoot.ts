// HER LOOKS — the pictures (LOCAL ONLY, like lib/styled-ways-shoot).
//
// Chloe, 2026-10-20: a look in her Looks room opened on a close-up of one
// earring, because 34 of her 39 looks had never been shot — the card falls
// back to the pieces. Every look should show MYRA's Higgsfield shoot of the
// whole outfit. The shoot runs through the Higgsfield CLI on her Mac, so this
// fills in the looks that have no picture, newest first, one at a time, and
// on Vercel it simply reports that the renderer is not there.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { rendererAvailable } from '@/lib/studio/render-queue'
import { renderMembers } from '@/lib/styled-ways-shoot'
import { higgsfieldShootForLook } from '@/app/admin/private-stylist/actions'
import { waitUntil } from '@vercel/functions'
import { siteUrl } from '@/lib/studio/email'
import { modelRenderer } from '@/lib/mirror/model-shot'
import { editorialRendererAvailable } from '@/lib/editorial/render'

/** A look shot in the last day that still has no picture failed its fidelity check — leave it for a person. */
const RETRY_AFTER_MS = 24 * 3_600_000

export async function renderMemberLooks(opts: { memberId?: string; limit?: number; budgetMs?: number } = {}):
  Promise<{ members: number; wanted: number; made: number; failed: number; skipped?: string; results: { id: string; ok: boolean; note: string; ms: number }[] }> {
  const admin = createAdminClient() as any
  // The editorial route (lib/editorial: Chloe's scenes and models, on OpenAI)
  // runs anywhere its key is set; the Higgsfield CLI is the fallback on her Mac.
  const editorial = editorialRendererAvailable()
  if (!editorial && !rendererAvailable()) return { members: 0, wanted: 0, made: 0, failed: 0, skipped: 'No picture-maker here (no OPENAI_API_KEY, no Higgsfield CLI)', results: [] }
  const members = await renderMembers(admin, opts.memberId)
  const limit = opts.limit ?? 6
  const budgetMs = opts.budgetMs ?? 20 * 60_000
  const startedAt = Date.now()
  const results: { id: string; ok: boolean; note: string; ms: number }[] = []
  let wanted = 0, made = 0, failed = 0
  for (const memberId of members) {
    const { data: dels } = await admin.from('pilot_delivery').select('delivery_id').eq('member_id', memberId)
    const ids = ((dels ?? []) as any[]).map((d) => d.delivery_id)
    if (!ids.length) continue
    const { data: rows } = await admin.from('pilot_look').select('look_id, shoot_history, response')
      .in('delivery_id', ids).eq('visible_to_client', true).is('image_url', null)
      .order('published_at', { ascending: false }).limit(limit * 4)
    const todo = ((rows ?? []) as any[])
      .filter((r) => r.response !== 'no')
      .filter((r) => {
        const last = (Array.isArray(r.shoot_history) ? r.shoot_history : []).map((h: any) => Date.parse(h?.created_at ?? '')).filter(Number.isFinite)
        return !last.length || Date.now() - Math.max(...last) > RETRY_AFTER_MS
      })
      .slice(0, limit)
    wanted += todo.length
    for (const r of todo) {
      if (made + failed >= limit || Date.now() - startedAt > budgetMs) break
      const t0 = Date.now()
      // Light: one generation and one fidelity check — a failed check keeps the render in history, not on the look.
      const res = await higgsfieldShootForLook(r.look_id, 'E5', editorial ? { light: true, renderer: 'editorial', deidentify: true } : { light: true }).catch((e) => ({ error: e instanceof Error ? e.message : String(e) } as { imageUrl?: string; error?: string }))
      if (res.imageUrl) made++; else failed++
      results.push({ id: r.look_id, ok: !!res.imageUrl, note: res.error ?? 'shot', ms: Date.now() - t0 })
    }
  }
  return { members: members.length, wanted, made, failed, results }
}


// ─── HER ASKS, ON THE MODEL (Chloe, 2026-12-02) ─────────────────────────────
// "Every outfit someone asks for should come out as the model look, so she
// sees it on the model first." The moment an ask's looks are published, each
// one is shot: over the Higgsfield cloud API where HF_API_KEY_ID/SECRET are
// set (Vercel), or the CLI on the Mac. References are de-identified first, and
// only a render the fidelity check passes (or finds 80%+ faithful) becomes the look's picture —
// until then (or if it fails) her Looks show the grid of pieces.

export async function shootAskedLooks(lookIds: string[], budgetMs = 280_000):
  Promise<{ renderer: 'cli' | 'cloud' | 'editorial' | null; made: number; failed: number; skipped?: string; results: { id: string; ok: boolean; note: string; ms: number }[] }> {
  const renderer: 'cli' | 'cloud' | 'editorial' | null = editorialRendererAvailable() ? 'editorial' : modelRenderer()
  if (!renderer) return { renderer, made: 0, failed: 0, skipped: 'No picture-maker here (no OPENAI_API_KEY, no Higgsfield CLI or API keys)', results: [] }
  const admin = createAdminClient() as any
  const { data: rows } = await admin.from('pilot_look').select('look_id').in('look_id', lookIds).is('image_url', null)
  const todo = ((rows ?? []) as any[]).map((r) => r.look_id as string)
  const startedAt = Date.now()
  const shootOne = async (id: string, i = 0) => {
    const t0 = Date.now()
    const res = await higgsfieldShootForLook(id, 'E5', { light: true, renderer, deidentify: true, requirePass: true, castOffset: i })
      .catch((e) => ({ error: e instanceof Error ? e.message : String(e) } as { imageUrl?: string; error?: string }))
    return { id, ok: !!res.imageUrl, note: res.error ?? 'shot', ms: Date.now() - t0 }
  }
  const results: { id: string; ok: boolean; note: string; ms: number }[] = []
  if (renderer === 'cloud' || renderer === 'editorial') {
    // The API takes them side by side; the whole ask lands together.
    results.push(...await Promise.all(todo.map((id, i) => shootOne(id, i))))
  } else {
    // The CLI is one machine: one at a time, inside the budget.
    for (const id of todo) {
      if (Date.now() - startedAt > budgetMs) break
      results.push(await shootOne(id))
    }
  }
  return { renderer, made: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results }
}

/**
 * REDO one look's picture, whatever it has now (a picture Chloe turned down).
 * The old one stays in shoot_history; the look only changes when the new
 * picture passes the same checks an ask does, one model only included.
 */
export async function reshootLook(lookId: string): Promise<{ imageUrl?: string; error?: string }> {
  const renderer = editorialRendererAvailable() ? 'editorial' as const : modelRenderer()
  if (!renderer) return { error: 'No picture-maker here (no OPENAI_API_KEY, no Higgsfield CLI or API keys)' }
  return higgsfieldShootForLook(lookId, 'E5', { light: true, renderer, deidentify: true, requirePass: true })
}

/**
 * Start the shoot without holding her page. On Vercel it borrows the
 * looks-render function's 300s (the page has 60); locally it simply runs.
 */
export function kickAskedLooksShoot(lookIds: string[]): void {
  if (!lookIds.length) return
  const secret = process.env.CRON_SECRET
  if (process.env.VERCEL) {
    const req = fetch(siteUrl(`/api/cron/looks-render?looks=${lookIds.join(',')}`), {
      headers: secret ? { authorization: `Bearer ${secret}` } : {}, cache: 'no-store',
    })
      .then((r) => { if (!r.ok) console.error('[look-shoot] kick', r.status) })
      .catch((e) => console.error('[look-shoot] kick', e))
    try { waitUntil(Promise.race([req, new Promise((r) => setTimeout(r, 3_000))])) } catch { /* local */ }
    return
  }
  const work = shootAskedLooks(lookIds).then((r) => console.log('[look-shoot] asked looks', JSON.stringify({ renderer: r.renderer, made: r.made, failed: r.failed, skipped: r.skipped })))
    .catch((e) => console.error('[look-shoot] asked looks', e))
  try { waitUntil(work) } catch { /* local dev: the promise simply runs */ }
}

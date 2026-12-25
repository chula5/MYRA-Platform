// NOT a 'use server' module, on purpose: every export of a 'use server' file is
// callable by anyone from the browser, and these run without an admin session
// (cron, src/lib pipelines, /me client actions). The admin UI calls the admin-gated
// wrappers in ./higgsfield-actions.gated.ts. Don't add 'use server' here.

import { execFile } from 'child_process'
import { promisify } from 'util'
import { writeFile, mkdtemp, rm } from 'fs/promises'
import os from 'os'
import path from 'path'
import { createAdminClient } from '@/lib/supabase-server'
import { getOutfit } from '@/lib/admin-queries'
import {
  HIGGSFIELD_COMBOS,
  buildGenerationPrompt,
  buildReferenceUrls,
  toHiggsfieldJpg,
  type ShootItem,
} from '@/lib/higgsfield-shoot'
import { buildEditorialPrompt } from '@/lib/editorial/prompt'
import { studioEditorialOn, nextStudioCast, studioCastFiles, STUDIO_EDITORIAL_MODEL } from '@/lib/editorial/studio'
import { persistImageToCloudinary } from '@/lib/cloudinary-persist'
import { checkNobody, NOBODY_CORRECTION, onePersonOnly, ONE_PERSON_CORRECTION } from '@/lib/one-person'

const execFileP = promisify(execFile)

const HF_MODEL = 'seedream_v4_5'

/** Extract the first JSON array/object from CLI stdout (ignores any progress lines). */
/**
 * Every top-level JSON document in the CLI's stdout, in order. The old version
 * sliced from the first '[' to the last ']', which cut the middle out of a job
 * OBJECT that merely contains arrays (input_images, reference_elements) — so
 * `generate wait` and `generate get` parsed as garbage from CLI 1.1.23 on
 * (found 2026-10-11). This walks balanced brackets, honouring strings.
 */
function extractJsonDocs(stdout: string): string[] {
  const s = stdout
  const docs: string[] = []
  let i = 0
  while (i < s.length) {
    const a = s.indexOf('{', i)
    const b = s.indexOf('[', i)
    const start = a === -1 ? b : b === -1 ? a : Math.min(a, b)
    if (start === -1) break
    let depth = 0
    let inStr = false
    let esc = false
    let end = -1
    for (let j = start; j < s.length; j++) {
      const c = s[j]
      if (inStr) {
        if (esc) esc = false
        else if (c === '\\') esc = true
        else if (c === '"') inStr = false
        continue
      }
      if (c === '"') inStr = true
      else if (c === '{' || c === '[') depth++
      else if (c === '}' || c === ']') { depth--; if (depth === 0) { end = j; break } }
    }
    if (end === -1) break
    const candidate = s.slice(start, end + 1)
    try { JSON.parse(candidate); docs.push(candidate) } catch { /* not a document: a stray bracket in prose */ }
    i = end + 1
  }
  return docs
}

/** The LAST document: a wait that printed its polls ends on the final state. */
function extractJson(stdout: string): string | null {
  const docs = extractJsonDocs(stdout)
  return docs.length ? docs[docs.length - 1] : null
}

/**
 * Generate an editorial shoot image of an outfit on Higgsfield via the locally
 * authenticated Higgsfield CLI (`node_modules/.bin/higgsfield`), then persist the
 * result to Cloudinary and attach it to the outfit's `additional_images`.
 *
 * The CLI is logged in to the user's own Higgsfield account (one-time
 * `higgsfield auth login`) — no API key required. Runs locally; not for serverless prod.
 *
 * @param outfitId       outfit to attach the result to
 * @param prompt         the editorial generation prompt (built client-side from the skill)
 * @param referenceUrls  outfit item photos + pose/lighting reference (hosted URLs)
 */
/** A shop shows a skirt on a model in a leopard bodice, a jumper with leather gloves: both came out on ours (3 WAYS, 2026-12-24). */
const SHOP_MODEL_NOTE = 'Several product photos show the piece on a shop\'s model who wears OTHER things with it: gloves, a bodice or corset, a belt, a hat, socks, tights, another top or skirt. None of those are hers. She wears only the listed pieces, each once: bare hands and wrists, and nothing over or under her top that is not listed.'

export async function generateHiggsfieldShoot(
  outfitId: string,
  prompt: string,
  referenceUrls: string[],
  run: { model?: string; params?: string[]; maxRefs?: number } = {},
): Promise<{ imageUrl?: string; error?: string }> {
  if (!outfitId) return { error: 'No outfit id' }
  const gen = await runHiggsfieldGeneration(prompt, referenceUrls, `shoot-${outfitId}-${Date.now()}`, run)
  if (!gen.imageUrl) return gen
  // Attach to the outfit's additional_images (non-destructive).
  try {
    const admin = createAdminClient()
    const { data: cur } = await admin
      .from('outfit')
      .select('additional_images')
      .eq('outfit_id', outfitId)
      .single()
    const imgs: string[] = Array.isArray((cur as any)?.additional_images) ? (cur as any).additional_images : []
    if (!imgs.includes(gen.imageUrl)) imgs.push(gen.imageUrl)
    await (admin.from('outfit') as any).update({ additional_images: imgs }).eq('outfit_id', outfitId)
  } catch {
    /* image still returned to the client even if the attach fails */
  }
  return gen
}

// The target-agnostic core: prompt + reference URLs → generated image persisted
// to Cloudinary. Used by the outfit shoot above and the private-stylist looks.
// Only pictures of one model, once, come back (lib/one-person); `retry: false`
// is for the quality worker, which accounts for every paid generation itself.
export async function runHiggsfieldGeneration(
  prompt: string,
  referenceUrls: string[],
  publicId: string,
  run: { model?: string; params?: string[]; maxRefs?: number; retry?: boolean; /** A still life: the picture must have nobody in it. */ nobody?: boolean } = {},
): Promise<Awaited<ReturnType<typeof generateOnce>>> {
  return onePersonOnly(
    (attempt) => attempt === 1
      ? generateOnce(prompt, referenceUrls, publicId, run)
      : generateOnce(prompt + (run.nobody ? NOBODY_CORRECTION : ONE_PERSON_CORRECTION), referenceUrls, `${publicId}-again`, run),
    { retry: run.retry, ...(run.nobody ? { check: checkNobody } : {}) },
  )
}

async function generateOnce(
  prompt: string,
  referenceUrls: string[],
  publicId: string,
  // imageUrl is the first frame — the default every existing caller uses.
  // imageUrls is the whole batch, because a generation returns several and
  // the second is often the better shot.
  //
  // SUBMISSION vs RETRIEVAL: `create` and the result wait are separate phases.
  // `providerJobIds` carries the accepted provider job ids, captured the moment
  // create returns and before any wait. `submitted` is true once the provider
  // ACCEPTED the create (even if the later wait failed); `retrievalFailed` is
  // true when it accepted but the wait/result retrieval then failed transiently
  // (e.g. a 403). An accepted-but-unretrieved job is recoverable read-only via
  // getHiggsfieldJob — never by another create.
  // run: another Higgsfield model and its params (the editorial shoot uses GPT
  // Image 2.6, lib/editorial/studio). References may then also be absolute FILE
  // paths (our own face and scene pictures), kept in the order given.
  run: { model?: string; params?: string[]; maxRefs?: number } = {},
): Promise<{ imageUrl?: string; imageUrls?: string[]; error?: string; providerJobIds?: string[]; submitted?: boolean; retrievalFailed?: boolean }> {
  if (!prompt?.trim()) return { error: 'No prompt provided' }
  const refs = (referenceUrls ?? []).filter((u) => typeof u === 'string' && (u.startsWith('http') || (!!run.model && path.isAbsolute(u)))).slice(0, run.maxRefs ?? 6)
  if (refs.length === 0) return { error: 'No reference images — add item photos first' }

  const bin = path.join(process.cwd(), 'node_modules', '.bin', 'higgsfield')

  // The CLI is a Node script with a `#!/usr/bin/env node` shebang. When the dev
  // server's PATH lacks node's dir (common for GUI-launched processes), spawning
  // the shebang fails with "env: node: No such file or directory" — which used
  // to be mislabelled as "not logged in". So invoke it via THIS process's node
  // binary and add node's dir to PATH for any subprocess the CLI itself spawns.
  const nodeBin = process.execPath
  const cliEnv = { ...process.env, PATH: `${path.dirname(nodeBin)}:${process.env.PATH ?? ''}` }
  const runCli = (args: string[], opts: Record<string, unknown> = {}) =>
    execFileP(nodeBin, [bin, ...args], { env: cliEnv, cwd: process.cwd(), ...opts })

  // 1. Confirm the CLI is authenticated, surfacing the REAL error if it's not.
  try {
    await runCli(['auth', 'token'], { timeout: 15_000 })
  } catch (err: any) {
    const detail = (err?.stderr || err?.message || '').toString().slice(0, 200)
    console.error('[higgsfield] auth check failed:', detail)
    return {
      error: `Higgsfield CLI is not logged in. In the project folder run:  ./node_modules/.bin/higgsfield auth login${detail ? `  (${detail})` : ''}`,
    }
  }

  // 2. Download each reference image to a temp file (CLI --image takes a path/upload-id, not a URL).
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hf-shoot-'))
  try {
    const imageArgs: string[] = []
    let i = 0
    for (const url of refs) {
      if (!url.startsWith('http')) { imageArgs.push('--image', url); continue }
      try {
        const r = await fetch(url)
        if (!r.ok) continue
        const ct = r.headers.get('content-type') ?? 'image/jpeg'
        const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg'
        const fp = path.join(dir, `ref-${i++}.${ext}`)
        await writeFile(fp, Buffer.from(await r.arrayBuffer()))
        imageArgs.push('--image', fp)
      } catch {
        /* skip a reference that won't download */
      }
    }
    if (imageArgs.length === 0) return { error: 'Could not download any reference images' }

    // 3a. CREATE (no --wait): submit and capture the accepted provider job ids
    //     IMMEDIATELY, before any wait. Splitting create from the result wait is
    //     what makes an accepted job durable: a later wait failure can no longer
    //     erase the fact that the provider accepted (and may have charged for)
    //     this generation.
    const createArgs = [
      'generate', 'create', run.model ?? HF_MODEL,
      '--prompt', prompt,
      ...imageArgs,
      ...(run.params ?? ['--aspect_ratio', '3:4', '--quality', 'high']),
      '--json',
    ]

    let createOut = ''
    try {
      const res = await runCli(createArgs, { timeout: 90_000, maxBuffer: 20 * 1024 * 1024 })
      createOut = res.stdout
    } catch (err: any) {
      // A create failure is a PRE-SUBMISSION failure — nothing was accepted.
      const msg = (err?.stderr || err?.stdout || err?.message || '').toString()
      if (/not authenticated/i.test(msg)) {
        return { error: 'Higgsfield CLI is not logged in. Run: ./node_modules/.bin/higgsfield auth login' }
      }
      return { error: `Higgsfield generation failed: ${msg.slice(0, 300)}` }
    }

    const createJson = extractJson(createOut)
    if (!createJson) return { error: 'Could not parse Higgsfield response' }
    let created: any
    try { created = JSON.parse(createJson) } catch { return { error: 'Higgsfield returned invalid JSON' } }
    // Higgsfield returns a JOB PER IMAGE — a generation is a small batch, not
    // one picture. Keep them all; the first is still the default so every
    // existing caller is unchanged.
    const createdList: any[] = Array.isArray(created) ? created : [created]
    // CLI 1.1.23 (2026-08) prints a bare array of job-id strings; older builds
    // printed job objects. Take either, or every shoot dies at "no provider job id".
    const idOf = (j: any): unknown => (typeof j === 'string' ? j : j?.id ?? j?.job_id ?? j?.jobId)
    const providerJobIds: string[] = createdList
      .map(idOf)
      .filter((u: unknown): u is string => typeof u === 'string' && !!u)
    if (!providerJobIds.length) {
      return { error: 'Higgsfield create returned no provider job id' }
    }

    // From here the submission is ACCEPTED. Any failure below is a RETRIEVAL
    // failure that MUST retain the provider job ids for read-only recovery — it
    // is never a reason to create again.
    // 3b. WAIT for each accepted job and collect its result URL. A job that
    //     already carries a result_url from create needs no wait.
    const resultUrls: string[] = []
    let retrievalError: string | null = null
    for (const job of createdList) {
      const jobId = idOf(job)
      if (typeof job?.result_url === 'string' && job.result_url) {
        resultUrls.push(job.result_url)
        continue
      }
      if (typeof jobId !== 'string' || !jobId) continue
      try {
        const res = await runCli(['generate', 'wait', jobId, '--timeout', '5m', '--json'], {
          timeout: 6 * 60_000,
          maxBuffer: 20 * 1024 * 1024,
        })
        const waited = extractJson(res.stdout)
        const parsed = waited ? JSON.parse(waited) : null
        const one = Array.isArray(parsed) ? parsed[0] : parsed
        if (typeof one?.result_url === 'string' && one.result_url) resultUrls.push(one.result_url)
      } catch (err: any) {
        retrievalError = (err?.stderr || err?.stdout || err?.message || '').toString().slice(0, 300)
      }
    }
    if (!resultUrls.length) {
      // Accepted but no result retrieved (transient 403/timeout, or still
      // processing). Retain the provider job ids so reconciliation can recover
      // the completed result read-only.
      return {
        providerJobIds,
        submitted: true,
        retrievalFailed: true,
        error: retrievalError ?? 'no result retrieved after acceptance — job accepted and recoverable',
      }
    }

    // 4. Persist to Cloudinary so they live in MYRA's asset pipeline (not the
    // ephemeral CDN). Dedicated folder so generated shoots are grouped, away
    // from product photos.
    const persisted = await Promise.all(resultUrls.map(async (raw, i) => {
      const cloudUrl = await persistImageToCloudinary(raw, {
        folder: 'higgsfield-shoots',
        publicId: i === 0 ? publicId : `${publicId}-${i + 1}`,
      })
      if (!cloudUrl) console.error('[runHiggsfieldGeneration] Cloudinary persist failed — storing ephemeral CDN URL for', publicId)
      return cloudUrl ?? raw
    }))
    return { imageUrl: persisted[0], imageUrls: persisted, providerJobIds, submitted: true }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/**
 * READ-ONLY get of one accepted Higgsfield provider job (`generate get <id>`).
 *
 * This is the recovery primitive for an accepted job whose result wasn't
 * retrieved at submission time (e.g. a transient 403 after acceptance). It
 * NEVER creates or re-generates anything — it only inspects the existing job
 * and returns its completed result URL so the caller can persist it durably.
 */
export async function getHiggsfieldJob(
  providerJobId: string,
): Promise<{ state: 'completed' | 'pending' | 'failed' | 'not_found' | 'error'; imageUrl?: string; error?: string }> {
  if (!providerJobId?.trim()) return { state: 'error', error: 'no provider job id' }

  const bin = path.join(process.cwd(), 'node_modules', '.bin', 'higgsfield')
  const nodeBin = process.execPath
  const cliEnv = { ...process.env, PATH: `${path.dirname(nodeBin)}:${process.env.PATH ?? ''}` }

  let stdout = ''
  try {
    const res = await execFileP(nodeBin, [bin, 'generate', 'get', providerJobId, '--json'], {
      env: cliEnv,
      cwd: process.cwd(),
      timeout: 30_000,
      maxBuffer: 20 * 1024 * 1024,
    })
    stdout = res.stdout
  } catch (err: any) {
    const msg = (err?.stderr || err?.stdout || err?.message || '').toString()
    if (/not found|404|no such/i.test(msg)) return { state: 'not_found', error: msg.slice(0, 200) }
    return { state: 'error', error: msg.slice(0, 200) }
  }

  const jsonStr = extractJson(stdout)
  if (!jsonStr) return { state: 'error', error: 'could not parse provider get response' }
  let parsed: any
  try { parsed = JSON.parse(jsonStr) } catch { return { state: 'error', error: 'provider get returned invalid JSON' } }
  const job = Array.isArray(parsed) ? parsed[0] : parsed
  const status = String(job?.status ?? '').toLowerCase()
  const resultUrl = typeof job?.result_url === 'string' && job.result_url ? job.result_url : undefined

  if (resultUrl && /^(completed|succeeded|success|done|ready)$/.test(status)) return { state: 'completed', imageUrl: resultUrl }
  if (/^(failed|error|cancelled|canceled|rejected)$/.test(status)) return { state: 'failed', error: `provider job status: ${status}` }
  if (resultUrl) return { state: 'completed', imageUrl: resultUrl }
  if (!status || /^(queued|in_progress|processing|running|pending|created)$/.test(status)) return { state: 'pending' }
  return { state: 'pending' }
}

/**
 * Generate a Higgsfield shoot for an existing outfit by id — builds the prompt
 * and reference URLs server-side from the outfit's own items (via the admin
 * client, so all items are visible regardless of status), then delegates to
 * generateHiggsfieldShoot. Used by the composer's auto-trigger on approve.
 *
 * @param poseKey  one of HIGGSFIELD_COMBOS keys; defaults to 'E5' (Refined).
 */
export async function generateHiggsfieldShootForOutfit(
  outfitId: string,
  poseKey = 'E5',
  /** `sheet`: one plain near-white set, still and front on, for outfits that are shown side by side. */
  opts: { sheet?: boolean; /** Something to put right from an earlier take. */ notes?: string } = {},
): Promise<{ imageUrl?: string; error?: string }> {
  const outfit = await getOutfit(outfitId)
  if (!outfit) return { error: 'Outfit not found' }

  const combo = HIGGSFIELD_COMBOS[poseKey] ?? HIGGSFIELD_COMBOS.E5

  const items: ShootItem[] = ((outfit.outfit_item ?? []) as any[])
    .filter((oi) => oi.item)
    .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))
    .map((oi) => ({
      product_name: oi.item.product_name,
      item_type: oi.item.item_type,
      material_primary: oi.item.material_primary,
      slot: oi.slot,
      image_url: oi.item.image_url,
      brand_name: oi.item.brand?.name ?? null,
    }))

  if (items.filter((i) => i.image_url).length === 0) {
    return { error: 'Outfit has no item photos to reference' }
  }

  // THE EDITORIAL SHOOT (Chloe, 2026-12-08): every shoot from the back end takes
  // the next model and scene from her library (lib/editorial), with the same
  // written brief the app's OpenAI route uses, rendered on her Higgsfield
  // subscription with GPT Image 2.6. The pose button pressed no longer picks
  // the pose; the rotation does. EDITORIAL_STUDIO=off restores the old recipe.
  let prompt = buildGenerationPrompt(combo, items)
  let refs = buildReferenceUrls(combo, items)
  let run: { model?: string; params?: string[]; maxRefs?: number } = {}
  if (studioEditorialOn()) {
    const cast = nextStudioCast(items, opts.sheet)
    const files = studioCastFiles(cast)
    const pictured = items.filter((i) => i.image_url).slice(0, 5)
    prompt = buildEditorialPrompt(cast, pictured, [opts.sheet ? SHOP_MODEL_NOTE : '', opts.notes ?? ''].filter(Boolean).join(' '))
    refs = [files.face, ...pictured.map((i) => toHiggsfieldJpg(i.image_url as string)), ...(files.scene ? [files.scene] : [])]
    run = STUDIO_EDITORIAL_MODEL
    console.log('[editorial studio]', outfitId, cast.scene.key, cast.model.key)
  }
  let res = await generateHiggsfieldShoot(outfitId, prompt, refs, run)

  // RENDER FIDELITY CHECK (mandatory before the render can become the display
  // image). Vision-compares the render against the source item photos — colour,
  // silhouette, cut, length. Fail → retry ONCE with corrective notes; second
  // failure → flag for review and keep the previous display image. A published
  // image that misrepresents the clothes is brand-damaging.
  if (res.imageUrl) {
    try {
      const { checkRenderFidelity, fidelityHolds, logRenderCheck } = await import('@/app/admin/ai/render-fidelity')
      // Look sheets are held to the same bar as members' pictures, not to a perfect score.
      const holds = (f: Parameters<typeof fidelityHolds>[0]) => (opts.sheet ? fidelityHolds(f) : f.passed)
      const fidelityItems = items
        .filter((i): i is typeof i & { image_url: string } => !!i.image_url)
        .map((i) => ({ label: [i.brand_name, i.product_name].filter(Boolean).join(' — ') || String(i.item_type), image_url: i.image_url }))
      const first = await checkRenderFidelity(res.imageUrl, fidelityItems)
      await logRenderCheck({ outfitId, imageUrl: res.imageUrl, attempt: 1, result: first })
      // A check that never ran is not a pass, and not worth paying for a second picture.
      if (first.error) return { error: `The pieces could not be checked (${first.error}), so the picture was not used` }
      if (!holds(first)) {
        const retryPrompt = first.correctiveNotes
          ? `${prompt}\n\nMANDATORY CORRECTIONS — the previous render misrepresented the clothes: ${first.correctiveNotes}`
          : prompt
        const retry = await generateHiggsfieldShoot(outfitId, retryPrompt, refs, run)
        if (retry.imageUrl) {
          const second = await checkRenderFidelity(retry.imageUrl, fidelityItems)
          await logRenderCheck({ outfitId, imageUrl: retry.imageUrl, attempt: 2, result: second, needsReview: !holds(second) })
          if (holds(second)) {
            res = retry
          } else {
            return { error: 'Render misrepresented the clothes twice — flagged for your review (previous display image kept)' }
          }
        } else {
          await logRenderCheck({ outfitId, imageUrl: res.imageUrl, attempt: 2, result: first, needsReview: true })
          return { error: 'Render failed the fidelity check and the retry did not generate — flagged for your review' }
        }
      }
    } catch (err) {
      console.error('[generateHiggsfieldShootForOutfit] fidelity check errored', err)
      return { error: 'The pieces could not be checked, so the picture was not used' }
    }
  }

  // Promote the generated shoot to the outfit's DISPLAY image. It's already saved
  // to Cloudinary (and appended to additional_images) by generateHiggsfieldShoot;
  // here we set it as image_url and move the previous display (the anchor flat-lay)
  // into additional_images so nothing is lost and the shoot URL isn't duplicated.
  if (res.imageUrl) {
    try {
      const admin = createAdminClient()
      const prevDisplay = (outfit as any).image_url as string | null
      const existingExtras = (((outfit as any).additional_images ?? []) as string[]).filter(Boolean)
      const nextExtras = existingExtras.filter((u) => u !== res.imageUrl)
      if (prevDisplay && prevDisplay !== res.imageUrl && !nextExtras.includes(prevDisplay)) {
        nextExtras.push(prevDisplay)
      }
      await (admin.from('outfit') as any)
        .update({ image_url: res.imageUrl, additional_images: nextExtras })
        .eq('outfit_id', outfitId)
    } catch (err) {
      console.error('[generateHiggsfieldShootForOutfit] set display failed', err)
    }

    // Image-score the freshly generated shoot so its taste vector is real
    // instead of the composer's default 3s. Scans the new display image.
    try {
      const { rescoreOutfitFromImage } = await import('@/app/admin/vectors/actions')
      await rescoreOutfitFromImage(outfitId)
    } catch (err) {
      console.error('[generateHiggsfieldShootForOutfit] auto-score failed', err)
    }
  }

  return res
}

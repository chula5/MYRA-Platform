// OUTFIT REVIEW PROJECTS — briefs MYRA composes in the background (migration 0119).
//
// Outfit Review composed one anchor at a time while Chloe watched. A project
// is a brief she hands over and walks away from: "fur coats", "midi skirts,
// three ways", "New Year's Eve party outfits", or one piece from a screenshot.
// MYRA reads the brief into asks the composer understands, picks ~20 anchors
// for it, composes looks for each (the same recipes Review uses: composeFromAsk
// for a brief, composeForReview for a piece) and KEEPS every look, so she can
// open the project later, pick the ones good enough for content, and send
// those to Higgsfield — while the next project composes.
//
// Queue: review_project.status is the state. A drain claims one queued
// project at a time and heartbeats per anchor; a run cut off by Vercel's 300s
// goes back to `queued` with anchors_tried kept, and continues from there.
// Shoots are a second queue on the looks (shoot_status), drained alongside.
// Kicked the moment a project or a pick is made (kickReviewProjectsDrain) and
// swept by /api/cron/review-projects.

import 'server-only'
import { waitUntil } from '@vercel/functions'
import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase-server'
import { getItem, getReadyAndLiveItems } from '@/lib/admin-queries'
import { composeFromAsk } from '@/app/admin/composer/ask-actions'
import { anchorPayload, composeForReview, type ReviewCandidate, type ReviewItem } from '@/app/admin/outfit-review/actions'
import { approveCandidate, recordSkipDecision, rescoreCandidate } from '@/app/admin/composer/actions'
import { generateHiggsfieldShootForOutfit } from '@/app/admin/projects/higgsfield-actions'
import { parseOutfitAsk } from '@/lib/outfit-ask'
import { reviewAnchorKind } from '@/lib/review-compose'
import { CLOTH_WORDS, TYPE_WORDS } from '@/lib/ask-words'
import { chooseByStyle, judgeByStyle, noteLine, noteOf, readableNotes, type StyleNote } from '@/lib/style-note'
import { bagAsks, isBagBrief, occasionAsks, pickBagAnchors, separateAsks } from '@/lib/review-brief'
import { slotForItemType, type Slot } from '@/lib/composer'
import { siteUrl } from '@/lib/studio/email'
import { askForLook, bySignature, strongestBySignature, spreadByColour, WAY_CLOSE, WAY_STYLE, type ProjectInspiration } from '@/lib/review-inspiration'
import { matchInspiration, composeInspirationLooks, colourFamilyOf } from '@/lib/review-inspiration-match'
import { readBrandBrief, planBrandBrief, newestFirst } from '@/lib/review-brand-brief'
import { oneOfEach } from '@/lib/review-project-picks'
import { familyKey } from '@/lib/brand-families'
import { autoPickGroup, groupKey, type PickGroup, type PickLogEntry } from '@/lib/review-autopick'
import type { LookCheckResult } from '@/lib/review-checks'
import { recordStyleDecision } from '@/lib/style-brain-store'
import { recordMaterialPairings } from '@/lib/house-style-store'
import { reviewFeature } from '@/lib/review-compose'
import { toHouseItem } from '@/lib/house-item'
import { WAYS_PLAIN, plainInstead } from '@/lib/instagram-studio/ways-themes'
import { GO_MS, styleWays } from '@/lib/ways-engine'
import { DAY_LIMIT_PENCE, WAIT_EYE, WAIT_LIMIT, penceToday } from '@/lib/ways-spend'

export type ProjectKind = 'looks' | 'three_ways' | 'inspiration'
export type ProjectStatus = 'queued' | 'running' | 'done' | 'failed' | 'paused'
export type LookDecision = 'pending' | 'picked' | 'skipped'
export type ShootStatus = 'queued' | 'running' | 'done' | 'failed'

/** The anchor as the Review card shows it (anchorPayload / piecePayload). */
export interface ProjectAnchor {
  item_id: string
  product_name: string
  brand_name: string | null
  image_url: string
  item_type: string
  price: string
  colour_family?: string | null
  stock_status?: string | null
  stock_sizes?: string[] | null
}

/** One planned anchor: the ask it came from (null = the piece itself) and the piece. */
interface PlanStep { anchorId: string; ask: string | null; occasion?: string | null; way?: string | null; /** THREE WAYS by occasion (instagram-studio/three-ways): an outfit for each, in order. With `mood` they are only WAY 1, 2, 3, all dressed for that one thing ('' = anything). */ occasions?: string[]; mood?: string; /** MYRA chose the occasions itself, so it may drop them. */ auto?: boolean; /** Chloe chose this piece herself (styleProjectPieces): its looks are not turned down for missing the style. */ hers?: boolean }

export interface ReviewProject {
  project_id: string
  title: string
  brief: string | null
  kind: ProjectKind
  anchor_item_id: string | null
  anchor: ProjectAnchor | null
  /** kind 'inspiration': the picture of a look the project is in the style of, as MYRA read it. */
  inspiration: ProjectInspiration | null
  target_anchors: number
  plan: PlanStep[] | null
  anchors_total: number
  anchors_tried: number
  looks_count: number
  status: ProjectStatus
  attempts: number
  error: string | null
  notes: string[]
  /** MYRA checks each anchor's looks, picks the best and shoots it (lib/review-autopick). */
  auto_pick: boolean
  /** What the auto-pick did for each anchor (or anchor|way). */
  pick_log: Record<string, PickLogEntry>
  admin_project_id: string | null
  created_at: string
  started_at: string | null
  heartbeat_at: string | null
  finished_at: string | null
}

export interface ReviewProjectLook {
  look_id: string
  project_id: string
  anchor_index: number
  anchor_item_id: string
  anchor: ProjectAnchor
  way_label: string | null
  items: ReviewItem[]
  score: number | null
  confidence: number | null
  lane: 'fast' | 'standard' | null
  reasons: string[]
  statement: string | null
  echoes: string[]
  decision: LookDecision
  outfit_id: string | null
  shoot_status: ShootStatus | null
  shoot_url: string | null
  shoot_error: string | null
  created_at: string
  picked_at: string | null
  /** The styling checks run on this look, when the auto-pick has judged it. */
  checks: LookCheckResult[] | null
  /** 'myra' when the auto-pick chose it; null when Chloe did. */
  picked_by: string | null
  /** When Chloe kept a look MYRA picked — the moment it counts as her yes. */
  confirmed_at: string | null
  /** Which composing pass the look came from (2+ = composed again after nothing passed). */
  attempt: number
}

/** A project in the list, with where its looks stand. */
export interface ReviewProjectSummary extends ReviewProject {
  picked: number
  pending: number
  shot: number
  shooting: number
  cover: string | null
}

const MIGRATION_HINT = 'Run migration 0119 (npm run migrate) first'
const migrationError = (msg: string | undefined | null) =>
  msg && /auto_pick|pick_log|picked_by|confirmed_at|checks/i.test(msg) ? 'Run migration 0132 (npm run migrate) first'
    : msg && /inspiration|kind_check/i.test(msg) ? 'Run migration 0122 (npm run migrate) first'
    : msg && /review_project|schema cache|does not exist/i.test(msg) ? MIGRATION_HINT : msg ?? 'Database error'

/** A look project: this many anchors in all, the first of them closest to the picture; this many looks kept of each. */
const INSPIRATION_ANCHORS = 8
const INSPIRATION_CLOSE_ANCHORS = 2
const INSPIRATION_LOOKS_PER_ANCHOR = 2

/** A running project that has not heartbeated in this long was killed with its function. */
const STALE_MS = 4 * 60_000
const MAX_ATTEMPTS = 3
/** A shoot still `running` after this is lost (the CLI waits ~3 minutes at most). */
const SHOOT_STALE_MS = 8 * 60_000
/** A shoot needs this much of the budget left to be started. */
const SHOOT_RESERVE_MS = 150_000
const KICK_THROTTLE_MS = 10_000
/** A brief's anchors are the newest of this many times as many matches as it needs. */
const NEWEST_OF = 3
let lastKickAt = 0

const nowIso = () => new Date().toISOString()

// ── Reading ────────────────────────────────────────────────────────────────

function rowToProject(r: any): ReviewProject {
  return {
    ...r,
    anchor: r.anchor ?? null,
    inspiration: r.inspiration ?? null,
    plan: Array.isArray(r.plan) ? r.plan : null,
    notes: Array.isArray(r.notes) ? r.notes : [],
    auto_pick: r.auto_pick === true,
    pick_log: r.pick_log && typeof r.pick_log === 'object' ? r.pick_log : {},
  }
}

function rowToLook(r: any): ReviewProjectLook {
  return {
    ...r,
    items: Array.isArray(r.items) ? r.items : [],
    reasons: Array.isArray(r.reasons) ? r.reasons : [],
    echoes: Array.isArray(r.echoes) ? r.echoes : [],
    score: r.score == null ? null : Number(r.score),
    confidence: r.confidence == null ? null : Number(r.confidence),
    checks: Array.isArray(r.checks) ? r.checks : null,
    picked_by: r.picked_by ?? null,
    confirmed_at: r.confirmed_at ?? null,
    attempt: Number(r.attempt ?? 1) || 1,
  }
}

export async function listReviewProjects(limit = 60): Promise<{ projects: ReviewProjectSummary[]; error?: string }> {
  const admin = createAdminClient() as any
  const { data, error } = await admin.from('review_project').select('*').order('created_at', { ascending: false }).limit(limit)
  if (error) return { projects: [], error: migrationError(error.message) }
  const projects = ((data ?? []) as any[]).map(rowToProject)
  const ids = projects.map((p) => p.project_id)
  const tally = new Map<string, { picked: number; pending: number; shot: number; shooting: number; cover: string | null }>()
  for (const id of ids) tally.set(id, { picked: 0, pending: 0, shot: 0, shooting: 0, cover: null })
  if (ids.length) {
    const { data: looks } = await admin.from('review_project_look')
      // Only what the tally needs: the anchor's picture, not the whole anchor (half a megabyte on every poll).
      .select('project_id, decision, shoot_status, shoot_url, cover:anchor->>image_url')
      .in('project_id', ids)
    for (const l of (looks ?? []) as any[]) {
      const t = tally.get(l.project_id)
      if (!t) continue
      if (l.decision === 'picked') t.picked++
      if (l.decision === 'pending') t.pending++
      if (l.shoot_status === 'done') t.shot++
      if (l.shoot_status === 'queued' || l.shoot_status === 'running') t.shooting++
      // The cover is the first shot, else the first anchor's picture.
      if (l.shoot_url && (!t.cover || !/shoot|hf_|higgs/i.test(t.cover))) t.cover = l.shoot_url
      else if (!t.cover && l.cover) t.cover = l.cover
    }
  }
  return {
    projects: projects.map((p) => ({ ...p, ...(tally.get(p.project_id) ?? { picked: 0, pending: 0, shot: 0, shooting: 0, cover: null }), cover: tally.get(p.project_id)?.cover ?? p.anchor?.image_url ?? p.inspiration?.image_url ?? null })),
  }
}

export async function getReviewProject(projectId: string): Promise<{ project?: ReviewProject; looks: ReviewProjectLook[]; error?: string }> {
  const admin = createAdminClient() as any
  const [{ data: p, error }, { data: looks, error: lErr }] = await Promise.all([
    admin.from('review_project').select('*').eq('project_id', projectId).maybeSingle(),
    admin.from('review_project_look').select('*').eq('project_id', projectId).order('anchor_index').order('created_at'),
  ])
  if (error || lErr) return { looks: [], error: migrationError((error ?? lErr)?.message) }
  if (!p) return { looks: [], error: 'Project not found' }
  const project = rowToProject(p)
  return { project: { ...project, notes: readableNotes(project.notes) }, looks: ((looks ?? []) as any[]).map(rowToLook) }
}

// ── Creating ───────────────────────────────────────────────────────────────

/** "fur coats" → "FUR COATS"; a screenshot project is named for its piece. */
export function titleFor(brief: string | null, anchor: ProjectAnchor | null, kind: ProjectKind): string {
  const base = (brief?.trim() || [anchor?.brand_name, anchor?.product_name].filter(Boolean).join(' ') || 'Untitled').replace(/\s+/g, ' ')
  const t = base.length > 60 ? `${base.slice(0, 57).trim()}…` : base
  return kind === 'three_ways' && !/three ways|3 ways/i.test(t) ? `${t} · three ways` : t
}

export async function createReviewProject(input: {
  brief?: string | null
  kind?: ProjectKind
  anchor?: ProjectAnchor | null
  /** A picture of a whole look, read (lib/review-inspiration): the project composes outfits in its style. */
  inspiration?: ProjectInspiration | null
  targetAnchors?: number
  title?: string | null
  /** Create it paused and unkicked, for a caller that composes it itself (runReviewProjectNow). */
  hold?: boolean
  /** What the project should look like (lib/style-note): chooses its pieces and judges its outfits. */
  style?: StyleNote | null
  /** MYRA checks every anchor's looks, picks the best and sends it to Higgsfield. */
  autoPick?: boolean
  /** The pieces already chosen, for a caller that plans the project itself. */
  plan?: PlanStep[]
}): Promise<{ project?: ReviewProject; error?: string }> {
  const brief = (input.brief ?? '').trim() || null
  const inspiration = input.inspiration ?? null
  const anchor = inspiration ? null : input.anchor ?? null
  const kind: ProjectKind = inspiration ? 'inspiration' : input.kind === 'three_ways' ? 'three_ways' : 'looks'
  if (!brief && !anchor && !inspiration) return { error: 'Say what the project is about, or hand MYRA a screenshot' }
  const target = inspiration ? INSPIRATION_ANCHORS : anchor ? 1 : Math.min(60, Math.max(3, Math.round(input.targetAnchors ?? 20)))
  const admin = createAdminClient() as any
  const { data, error } = await admin.from('review_project').insert({
    title: (input.title?.trim() || titleFor(brief ?? inspiration?.title ?? null, anchor, kind)).slice(0, 120),
    brief, kind,
    anchor_item_id: anchor?.item_id ?? null,
    anchor,
    target_anchors: target,
    status: input.hold ? 'paused' : 'queued',
    ...(input.style ? { notes: [noteLine(input.style)] } : {}),
    // Only named when there is one, so the other kinds work before migration 0122.
    ...(inspiration ? { inspiration } : {}),
    // Likewise only named when asked for, so projects work before migration 0132.
    ...(input.autoPick ? { auto_pick: true } : {}),
    ...(input.plan?.length ? { plan: input.plan, anchors_total: input.plan.length, target_anchors: input.plan.length } : {}),
  }).select('*').single()
  if (error) return { error: migrationError(error.message) }
  if (!input.hold) kickReviewProjectsDrain()
  return { project: rowToProject(data) }
}

export async function setReviewProjectStatus(projectId: string, status: 'paused' | 'queued'): Promise<{ error?: string }> {
  const admin = createAdminClient() as any
  const { error } = await admin.from('review_project').update({ status, error: null }).eq('project_id', projectId).in('status', status === 'paused' ? ['queued', 'running'] : ['paused', 'failed'])
  if (error) return { error: error.message }
  if (status === 'queued') kickReviewProjectsDrain()
  return {}
}

export async function deleteReviewProject(projectId: string): Promise<{ error?: string }> {
  const admin = createAdminClient() as any
  const { error } = await admin.from('review_project').delete().eq('project_id', projectId)
  return error ? { error: error.message } : {}
}

// ── Picks ──────────────────────────────────────────────────────────────────

/** The Outfit Project (admin_project) a review project's picks are filed under — made on the first pick. */
async function ensureAdminProject(admin: any, project: ReviewProject): Promise<string | null> {
  if (project.admin_project_id) return project.admin_project_id
  const { data, error } = await admin.from('admin_project').insert({
    title: project.title.toUpperCase(),
    status: 'draft',
    outfit_ids: [],
    notes: `Outfit Review project${project.brief ? ` — “${project.brief}”` : ''}. Picked looks land here as drafts; the Higgsfield shoot becomes each one's display image.`,
  }).select('project_id').single()
  if (error || !data) { console.error('[review-projects] admin project', error); return null }
  await admin.from('review_project').update({ admin_project_id: data.project_id }).eq('project_id', project.project_id)
  return data.project_id as string
}

/**
 * YES: the look becomes a draft outfit (approveCandidate — the same YES as the
 * Review card, so Style Brain learns it) filed under the project's Outfit
 * Project, and its Higgsfield shoot is queued for the drain.
 */
export async function pickReviewLook(lookId: string, by: 'chloe' | 'myra' = 'chloe'): Promise<{ look?: ReviewProjectLook; error?: string }> {
  const admin = createAdminClient() as any
  const { data: l, error } = await admin.from('review_project_look').select('*').eq('look_id', lookId).maybeSingle()
  if (error || !l) return { error: error?.message ?? 'Look not found' }
  const look = rowToLook(l)
  // Her pick of a look MYRA already picked is her keeping it.
  if (by === 'chloe' && look.decision === 'picked' && look.picked_by === 'myra' && !look.confirmed_at) return keepReviewPick(lookId)
  if (look.decision === 'picked' && look.outfit_id) return { look }
  const { data: p } = await admin.from('review_project').select('*').eq('project_id', look.project_id).maybeSingle()
  if (!p) return { error: 'Project not found' }
  const project = rowToProject(p)
  const adminProjectId = await ensureAdminProject(admin, project)
  const res = await approveCandidate(
    look.anchor_item_id,
    look.items.map((i) => i.item_id),
    look.items.map((i) => i.slot as Slot),
    // MYRA's pick is not Chloe's yes: no decision is recorded, nothing is
    // learned and no member receives it until she keeps it (keepReviewPick).
    { autoShoot: false, source: 'review', score: look.score ?? undefined, projectId: adminProjectId, recordDecision: by === 'chloe' },
  )
  if (res.error || !res.outfitId) return { error: res.error ?? 'Could not make the outfit' }
  const { data: updated, error: uErr } = await admin.from('review_project_look')
    .update({ decision: 'picked', outfit_id: res.outfitId, shoot_status: 'queued', shoot_error: null, picked_at: nowIso(), ...(by === 'myra' ? { picked_by: 'myra' } : {}) })
    .eq('look_id', lookId).select('*').single()
  if (uErr) return { error: uErr.message }
  kickReviewProjectsDrain()
  return { look: rowToLook(updated) }
}

export async function getReviewLook(lookId: string): Promise<ReviewProjectLook | null> {
  const { data } = await (createAdminClient() as any).from('review_project_look').select('*').eq('look_id', lookId).maybeSingle()
  return data ? rowToLook(data) : null
}

export async function skipReviewLook(lookId: string): Promise<{ look?: ReviewProjectLook; error?: string }> {
  const admin = createAdminClient() as any
  const { data: l } = await admin.from('review_project_look').select('*').eq('look_id', lookId).maybeSingle()
  if (!l) return { error: 'Look not found' }
  const look = rowToLook(l)
  // NOT THIS ONE on a look MYRA picked: the draft she never asked for is
  // retired, the shoot (if it has not run) is called off, and the skip is hers.
  const myraPick = look.decision === 'picked' && look.picked_by === 'myra' && !look.confirmed_at
  if (look.decision === 'picked' && !myraPick) return { error: 'Already picked — open the draft to archive it' }
  if (myraPick && look.outfit_id) await admin.from('outfit').update({ status: 'archived' }).eq('outfit_id', look.outfit_id)
  const { data, error } = await admin.from('review_project_look')
    .update({ decision: 'skipped', ...(myraPick && (look.shoot_status === 'queued') ? { shoot_status: null } : {}) })
    .eq('look_id', lookId).select('*').single()
  if (error) return { error: error.message }
  void recordSkipDecision(look.anchor_item_id, look.items.map((i) => i.item_id), 'review', look.score ?? undefined).catch(() => {})
  return { look: rowToLook(data) }
}

/**
 * KEEP on a look MYRA picked: now it is Chloe's yes. The Style Brain learns
 * the combination, the material pairings grow, and the look lands with the
 * members it suits — everything a pick of her own does, done when she says so.
 */
export async function keepReviewPick(lookId: string): Promise<{ look?: ReviewProjectLook; error?: string }> {
  const admin = createAdminClient() as any
  const { data: l } = await admin.from('review_project_look').select('*').eq('look_id', lookId).maybeSingle()
  if (!l) return { error: 'Look not found' }
  const look = rowToLook(l)
  if (look.decision !== 'picked' || !look.outfit_id) return { error: 'Only a picked look can be kept' }
  if (look.picked_by !== 'myra' || look.confirmed_at) return { look }
  const ids = [look.anchor_item_id, ...look.items.map((i) => i.item_id)]
  const rows = (await Promise.all(ids.map((id) => getItem(id)))).filter(Boolean) as any[]
  if (rows.length >= 2) {
    try {
      await recordStyleDecision({
        items: rows.map((r) => reviewFeature(r)), decision: 'approve', source: 'review',
        anchorItemId: look.anchor_item_id, itemIds: rows.map((r) => r.item_id), baseScore: look.score ?? null,
      })
      void recordMaterialPairings(rows.map((r) => toHouseItem(r, slotForItemType(r.item_type))), 'approve')
    } catch (err) { console.error('[review-projects] keep → style brain', err) }
  }
  const landing = import('@/lib/review-to-members')
    .then(({ landReviewOutfitForMembers }) => landReviewOutfitForMembers(admin, look.outfit_id!))
    .catch((err) => console.error('[review-projects] keep → members', err))
  try { waitUntil(landing) } catch { /* local dev: the promise simply runs */ }
  const { data, error } = await admin.from('review_project_look').update({ confirmed_at: nowIso() }).eq('look_id', lookId).select('*').single()
  if (error) return { error: migrationError(error.message) }
  return { look: rowToLook(data) }
}

/**
 * MYRA, PICK FOR ME on a project that is already composed: every anchor
 * without a pick is checked, the best look picked and shot.
 */
export async function requestAutoPick(projectId: string): Promise<{ error?: string }> {
  const admin = createAdminClient() as any
  const { data: p, error: pErr } = await admin.from('review_project').select('status, pick_log').eq('project_id', projectId).maybeSingle()
  if (pErr || !p) return { error: pErr ? migrationError(pErr.message) : 'Project not found' }
  // Anchors where nothing passed get another go; picks already made stand.
  const kept = Object.fromEntries(Object.entries((p.pick_log ?? {}) as Record<string, PickLogEntry>).filter(([, e]) => e?.status === 'picked'))
  const patch: Record<string, unknown> = { auto_pick: true, pick_log: kept, error: null }
  if (p.status === 'done' || p.status === 'paused' || p.status === 'failed') patch.status = 'queued'
  const { error } = await admin.from('review_project').update(patch).eq('project_id', projectId)
  if (error) return { error: migrationError(error.message) }
  kickReviewProjectsDrain()
  return {}
}

/**
 * Pieces Chloe chose from what else fits the brief (lib/review-project-suggest), styled in the
 * project beside the rest. They go next in its plan, ahead of any spare pieces it never needed.
 */
export async function styleProjectPieces(projectId: string, itemIds: string[]): Promise<{ error?: string }> {
  const admin = createAdminClient() as any
  const { data: p } = await admin.from('review_project').select('*').eq('project_id', projectId).maybeSingle()
  if (!p) return { error: 'Project not found' }
  const project = rowToProject(p)
  if (project.status !== 'done' && project.status !== 'failed') return { error: 'MYRA is still composing this project. Add them when it has finished' }
  const plan = project.plan ?? []
  const already = new Set(plan.slice(0, project.anchors_tried).map((s) => s.anchorId))
  const fresh = Array.from(new Set(itemIds)).filter((id) => /^[0-9a-f-]{36}$/i.test(id) && !already.has(id)).slice(0, 12)
  if (!fresh.length) return { error: 'Those pieces are already in the project' }
  const steps: PlanStep[] = fresh.map((anchorId) => ({ anchorId, ask: null, occasion: null, hers: true }))
  const next = [...plan.slice(0, project.anchors_tried), ...steps, ...plan.slice(project.anchors_tried).filter((s) => !fresh.includes(s.anchorId))]
  const { data: moved, error } = await admin.from('review_project').update({
    plan: next, anchors_total: next.length, target_anchors: (project.plan ? project.target_anchors : 0) + fresh.length,
    status: 'queued', error: null, finished_at: null, attempts: 0,
  }).eq('project_id', projectId).eq('status', project.status).select('project_id')
  if (error) return { error: migrationError(error.message) }
  if (!moved?.length) return { error: 'The project has just moved on. Try again' }
  kickReviewProjectsDrain()
  return {}
}

/** Undo a skip. */
export async function restoreReviewLook(lookId: string): Promise<{ look?: ReviewProjectLook; error?: string }> {
  const admin = createAdminClient() as any
  const { data, error } = await admin.from('review_project_look').update({ decision: 'pending' }).eq('look_id', lookId).eq('decision', 'skipped').select('*').maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'Only a skipped look can be restored' }
  return { look: rowToLook(data) }
}

/** A swap or a removal on a pending look: the pieces change, the score follows. */
export async function editReviewLook(lookId: string, items: ReviewItem[]): Promise<{ look?: ReviewProjectLook; error?: string }> {
  const admin = createAdminClient() as any
  const { data: l } = await admin.from('review_project_look').select('*').eq('look_id', lookId).maybeSingle()
  if (!l) return { error: 'Look not found' }
  if (l.decision === 'picked') return { error: 'Already picked — edit the draft outfit instead' }
  const clean: ReviewItem[] = items
    .filter((i) => i && typeof i.item_id === 'string' && typeof i.slot === 'string')
    .map((i) => ({
      slot: i.slot, item_id: i.item_id, product_name: String(i.product_name ?? ''), brand_name: i.brand_name ?? null,
      image_url: String(i.image_url ?? ''), price: String(i.price ?? ''), compat: Number(i.compat ?? 0),
      stock_status: i.stock_status ?? null, stock_sizes: i.stock_sizes ?? null,
    }))
  if (clean.length === 0) return { error: 'A look needs at least one piece beside the anchor' }
  const re = await rescoreCandidate(l.anchor_item_id, clean.map((i) => ({ itemId: i.item_id, slot: i.slot as Slot })))
  // Other pieces: what was checked no longer stands.
  const patch: Record<string, unknown> = { items: clean, ...(l.checks ? { checks: null } : {}) }
  if (typeof re.score === 'number') patch.score = re.score
  if (re.itemCompat) for (const it of clean) if (typeof re.itemCompat[it.item_id] === 'number') it.compat = Number(re.itemCompat[it.item_id].toFixed(3))
  const { data, error } = await admin.from('review_project_look').update(patch).eq('look_id', lookId).select('*').single()
  if (error) return { error: error.message }
  return { look: rowToLook(data) }
}

/** Shoot again (a failed shoot, or another take). */
export async function reshootReviewLook(lookId: string): Promise<{ error?: string }> {
  const admin = createAdminClient() as any
  const { error } = await admin.from('review_project_look').update({ shoot_status: 'queued', shoot_error: null })
    .eq('look_id', lookId).eq('decision', 'picked').not('outfit_id', 'is', null)
  if (error) return { error: error.message }
  kickReviewProjectsDrain()
  return {}
}

/**
 * A picked look, adjusted: other pieces, so another draft and another photograph. The new
 * draft is made the way a pick makes one (approveCandidate), filed under the same Outfit
 * Project; the draft it replaces is archived (unless it has been published since), so the look she
 * turned away from is not left standing. Her adjustment is her yes, as a pick of her own is; `by: 'myra'` makes it a
 * draft that teaches nothing until she keeps it.
 */
export async function restyleReviewLook(lookId: string, items: ReviewItem[], by: 'chloe' | 'myra' = 'chloe'): Promise<{ look?: ReviewProjectLook; error?: string }> {
  const admin = createAdminClient() as any
  const { data: l } = await admin.from('review_project_look').select('*').eq('look_id', lookId).maybeSingle()
  if (!l) return { error: 'That look has gone' }
  const look = rowToLook(l)
  if (look.decision !== 'picked' || !look.outfit_id) return { error: 'Only a look that has been picked can be adjusted here' }
  if (look.shoot_status === 'queued' || look.shoot_status === 'running') return { error: 'Its photograph is being taken. Adjust it once that has landed' }
  const seen = new Set<string>([look.anchor_item_id])
  const clean: ReviewItem[] = items
    .filter((i) => i && typeof i.item_id === 'string' && typeof i.slot === 'string' && !seen.has(i.item_id) && !!seen.add(i.item_id))
    .map((i) => ({
      slot: i.slot, item_id: i.item_id, product_name: String(i.product_name ?? ''), brand_name: i.brand_name ?? null,
      image_url: String(i.image_url ?? ''), price: String(i.price ?? ''), compat: Number(i.compat ?? 0),
      stock_status: i.stock_status ?? null, stock_sizes: i.stock_sizes ?? null,
    }))
  if (clean.length === 0) return { error: 'A look needs at least one piece beside the one it is built around' }
  const was = look.items.map((i) => i.item_id).sort().join(',')
  if (clean.map((i) => i.item_id).sort().join(',') === was) return { error: 'Nothing was changed. For another photograph of the same pieces, take it again' }
  const { data: p } = await admin.from('review_project').select('*').eq('project_id', look.project_id).maybeSingle()
  if (!p) return { error: 'Its project has gone' }
  const adminProjectId = await ensureAdminProject(admin, rowToProject(p))
  const re = await rescoreCandidate(look.anchor_item_id, clean.map((i) => ({ itemId: i.item_id, slot: i.slot as Slot })))
  if (re.itemCompat) for (const it of clean) if (typeof re.itemCompat[it.item_id] === 'number') it.compat = Number(re.itemCompat[it.item_id].toFixed(3))
  const score = typeof re.score === 'number' ? re.score : look.score
  const res = await approveCandidate(
    look.anchor_item_id, clean.map((i) => i.item_id), clean.map((i) => i.slot as Slot),
    { autoShoot: false, source: 'review', score: score ?? undefined, projectId: adminProjectId, recordDecision: by === 'chloe' },
  )
  if (res.error || !res.outfitId) return { error: res.error ?? 'Could not make the outfit' }
  const { data: updated, error } = await admin.from('review_project_look')
    .update({ items: clean, score, outfit_id: res.outfitId, shoot_status: 'queued', shoot_url: null, shoot_error: null, picked_at: nowIso(), picked_by: by === 'myra' ? 'myra' : null, confirmed_at: null })
    .eq('look_id', lookId).select('*').single()
  if (error) return { error: migrationError(error.message) }
  // Only now that the look points at its new draft is the old one retired, and only while it
  // is still a draft: an outfit that has since been published stays where members see it.
  // An outfit another project also holds (addOutfitToProject) stays for that one.
  const { count: elsewhere } = await admin.from('review_project_look').select('look_id', { count: 'exact', head: true }).eq('outfit_id', look.outfit_id)
  if (!elsewhere) await admin.from('outfit').update({ status: 'archived' }).eq('outfit_id', look.outfit_id).eq('status', 'draft')
  kickReviewProjectsDrain()
  return { look: rowToLook(updated) }
}

// ── The brief → asks ───────────────────────────────────────────────────────

// What the composer's sentence reader knows, for the brief reader's prompt.

/**
 * The asks a brief composes from. A brief that already names a piece ("fur
 * coats", "midi skirt with a shirt") is one ask. One that names only an
 * occasion ("New Year's Eve party outfits") is read by Claude into three or
 * four asks in the composer's vocabulary, with the occasion kept for the
 * constitution; without an API, the occasion table above. A brief may also
 * spell its asks out itself (semicolons, an occasion before a colon).
 */
export async function expandBrief(brief: string, knownBrands: string[], opts: { split?: boolean } = {}): Promise<{ asks: string[]; occasion: string | null; notes: string[] }> {
  const text = brief.trim()
  const parses = (s: string) => parseOutfitAsk(s, knownBrands).pieces.length > 0
  // A brief that spells its asks out: several separated by semicolons ("Paloma Wool dress;
  // Gimaguas knitwear"), each composed on its own; with an occasion in front of a colon
  // ("New Year's Day lunch: knitwear and a midi skirt; velvet blazer and jeans"), kept for the
  // constitution. The asks that cannot be read are left out.
  const colon = text.indexOf(':')
  const head = colon > 2 ? text.slice(0, colon).trim() : null
  const list = (head ? text.slice(colon + 1) : text).split(/\s*;\s*/).map((p) => p.trim()).filter(Boolean)
  if (head || list.length > 1) {
    const asks = list.filter(parses).slice(0, 6)
    if (asks.length) return { asks, occasion: head ? head.slice(0, 40) : null, notes: asks.length < list.length ? [`Left out what could not be read: ${list.filter((p) => !parses(p)).join(' · ')}`] : [] }
  }
  // `split`: the brief read as one outfit found nothing ("satin and silk coats"
  // is two kinds of coat, not a satin piece worn with a silk coat), so it is
  // read again as a list of things to feature.
  if (!opts.split && parses(text)) {
    // "purple dresses and knitwear" is two sorts of outfit, not one that cannot be worn.
    const asks = separateAsks(text, parseOutfitAsk(text, knownBrands).pieces)
    return { asks, occasion: null, notes: asks.length > 1 ? [`Read “${text}” as: ${asks.join(' · ')}`] : [] }
  }
  const notes: string[] = []
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (apiKey) {
    try {
      const client = new Anthropic({ apiKey })
      const response = await client.messages.create({
        model: 'claude-haiku-5-5',
        // Thinking off and room to spare: with thinking on, the 400 tokens this
        // call once had were spent before the answer began, and every occasion
        // brief fell back to the table below ("could not read the brief").
        max_tokens: 1000,
        thinking: { type: 'disabled' },
        system: `You turn a fashion content brief into three or four short outfit asks a deterministic composer can read. Each ask names one or two garments from this list — ${TYPE_WORDS} — optionally with a colour or one of these cloths: ${CLOTH_WORDS}. Plain words, no brands, no adjectives the list does not have. When the brief itself names garments, every ask leads with one of those garments and no other; otherwise different asks should lead with different garments so the content has range. Dress the exact occasion, its time of day and its weather in Britain: New Year's Day is 1 January, a daytime lunch or a walk (knitwear, coats, boots, jeans, tailored trousers), never the party the night before; après-ski is knitwear, shearling and boots; theatre is an evening indoors. Sequins and party dresses only for a party. Reply with JSON only: {"asks": ["…", "…", "…"], "occasion": "two or three words for the occasion, or null"}.`,
        messages: [{ role: 'user', content: `Brief: ${text}` }],
      })
      const raw = response.content.filter((b) => b.type === 'text').map((b: any) => b.text).join('\n')
      const first = raw.indexOf('{'); const last = raw.lastIndexOf('}')
      if (first !== -1 && last > first) {
        const parsed = JSON.parse(raw.slice(first, last + 1))
        const asks = (Array.isArray(parsed.asks) ? parsed.asks : []).filter((a: unknown): a is string => typeof a === 'string' && parses(a)).slice(0, 4)
        if (asks.length) {
          const occasion = typeof parsed.occasion === 'string' && parsed.occasion.trim() ? parsed.occasion.trim().slice(0, 40) : null
          notes.push(`Read “${text}” as: ${asks.join(' · ')}`)
          return { asks, occasion, notes }
        }
      }
      notes.push('Claude could not read the brief into pieces; using MYRA’s own occasion notes')
    } catch (err) {
      console.error('[review-projects] expand brief', err)
      notes.push('Brief reader unavailable; using MYRA’s own occasion notes')
    }
  }
  const table = occasionAsks(text)
  if (table) {
    notes.push(`Read “${text}” as: ${table.asks.join(' · ')}`)
    return { asks: table.asks, occasion: table.occasion, notes }
  }
  return { asks: [], occasion: null, notes: [`Couldn’t find a piece in “${text}” — name a garment, a colour, a cloth, a brand or an occasion`] }
}

// ── Three ways ─────────────────────────────────────────────────────────────

interface Way { label: string; keep: (it: any) => boolean }
const typeOf = (it: any) => String(it.item_type ?? '')
const nameOf = (it: any) => String(it.product_name ?? '').toLowerCase()
const CAMI = /\b(cami|camisole|vest|tank|strappy)\b/

/** The three companions a hero is worn with: the garment that changes the look, everything else free. */
export function waysFor(itemType: string): Way[] {
  const kind = reviewAnchorKind(itemType)
  const topIs = (types: string[], extra?: RegExp) => (it: any) =>
    slotForItemType(it.item_type) !== 'top' || types.includes(typeOf(it)) || (!!extra && extra.test(nameOf(it)))
  const bottomIs = (types: string[]) => (it: any) => {
    const s = slotForItemType(it.item_type)
    if (s === 'dress') return false
    return s !== 'bottom' || types.includes(typeOf(it))
  }
  const shoeIs = (types: string[]) => (it: any) => slotForItemType(it.item_type) !== 'shoe' || types.includes(typeOf(it))
  if (kind === 'bottom') return [
    { label: 'WITH A SHIRT', keep: topIs(['shirt', 'blouse']) },
    { label: 'WITH A KNIT', keep: topIs(['knitwear']) },
    { label: 'WITH A CAMI OR TEE', keep: topIs(['t-shirt', 'bodysuit', 'corset'], CAMI) },
  ]
  if (kind === 'top') return [
    { label: 'WITH TROUSERS', keep: bottomIs(['trousers']) },
    { label: 'WITH JEANS', keep: bottomIs(['jeans']) },
    { label: 'WITH A SKIRT', keep: bottomIs(['skirt']) },
  ]
  if (kind === 'dress') return [
    { label: 'WITH HEELS', keep: shoeIs(['heel', 'sandal']) },
    { label: 'WITH BOOTS', keep: shoeIs(['boot']) },
    { label: 'WITH FLATS', keep: shoeIs(['flat', 'mule', 'sneaker']) },
  ]
  // Outerwear: what it goes over.
  return [
    { label: 'OVER A DRESS', keep: (it) => { const s = slotForItemType(it.item_type); return s !== 'top' && s !== 'bottom' } },
    { label: 'WITH JEANS', keep: bottomIs(['jeans']) },
    { label: 'WITH TAILORING', keep: bottomIs(['trousers']) },
  ]
}

// ── Composing ──────────────────────────────────────────────────────────────

type LookInsert = Omit<ReviewProjectLook, 'look_id' | 'created_at' | 'picked_at' | 'outfit_id' | 'shoot_status' | 'shoot_url' | 'shoot_error' | 'decision' | 'checks' | 'picked_by' | 'confirmed_at' | 'attempt'> & { attempt?: number }

function toInsert(project: ReviewProject, index: number, anchor: ProjectAnchor, c: ReviewCandidate, way: string | null): LookInsert {
  return {
    project_id: project.project_id,
    anchor_index: index,
    anchor_item_id: anchor.item_id,
    anchor,
    way_label: way,
    items: c.items,
    score: c.score,
    confidence: c.confidence,
    lane: c.lane,
    reasons: c.reasons ?? [],
    statement: c.statement ?? null,
    echoes: c.echoes ?? [],
  }
}

const asAnchor = (a: any): ProjectAnchor => ({
  item_id: a.item_id, product_name: a.product_name, brand_name: a.brand_name ?? null, image_url: a.image_url,
  item_type: String(a.item_type), price: a.price ?? '', colour_family: a.colour_family ?? null,
  stock_status: a.stock_status ?? null, stock_sizes: a.stock_sizes ?? null,
})

/** The anchors a project works through, chosen from its brief or its piece. */
async function planProject(project: ReviewProject): Promise<{ plan: PlanStep[]; notes: string[]; error?: string }> {
  if (project.kind === 'inspiration') return planInspiration(project)
  if (project.anchor_item_id) {
    const brief = project.brief
    let occasion: string | null = null
    let ask: string | null = null
    if (brief) {
      const library = await getReadyAndLiveItems({ allowStale: true })
      const brands = Array.from(new Set(library.map((i) => i.brand?.name).filter(Boolean) as string[]))
      if (parseOutfitAsk(brief, brands).pieces.length > 0) ask = brief
      else occasion = (await expandBrief(brief, brands)).occasion ?? brief
    }
    return { plan: [{ anchorId: project.anchor_item_id, ask, occasion }], notes: [] }
  }
  const library = await getReadyAndLiveItems({ allowStale: true })
  if (library.length === 0) return { plan: [], notes: [], error: 'The library didn’t load — the database is busy. Try again in a moment' }
  // A WORLD OF BRANDS (lib/review-brand-brief): labels named with no pieces
  // ("minimalists like Tove, Kallmeyer, Toteme, Khaite etc"), or a world
  // tapped in the strip. The labels are where the anchors come from, never
  // pieces of one outfit; each anchor composes with the Review recipe.
  const brandBrief = readBrandBrief(project.brief ?? '', library as any)
  if (brandBrief) {
    const planned = planBrandBrief(brandBrief, library as any, project.target_anchors)
    return { plan: planned.anchorIds.map((anchorId) => ({ anchorId, ask: null, occasion: null })), notes: planned.notes, error: planned.error }
  }
  const brands = Array.from(new Set(library.map((i) => i.brand?.name).filter(Boolean) as string[]))
  // A STYLE NOTE (lib/style-note): the pieces are chosen by looking at them beside what the
  // theme really is. More than twice as many as are needed, since outfits that miss it are dropped.
  const style = noteOf(project.notes)
  if (style?.asks.length) {
    const picked = await chooseByStyle(style, library as any, brands, Math.ceil(project.target_anchors * 2.5), project.brief ?? '')
    if (picked.steps.length >= 3) return { plan: picked.steps.map((s) => ({ ...s, occasion: null })), notes: picked.notes }
    if (picked.notes.length) console.log('[review-projects] style', picked.notes.join(' · '))
  }
  // BAGS: the outfit is built around the bag, and the bag is worth a post: beads,
  // velvet, fur, a print, before a plain black one (lib/review-brief).
  const bagPiece = isBagBrief(project.brief ?? '', brands)
  if (bagPiece) {
    const bags = pickBagAnchors(library as any, bagPiece, project.target_anchors)
    if (bags.length) {
      const wear = bagAsks(project.brief ?? '')
      return { plan: bags.map((b, i) => ({ anchorId: b.item_id, ask: wear[i % wear.length], occasion: null })), notes: [`“${project.brief}” → ${bags.length} bags, the most characterful first, each from its own label where there are enough`] }
    }
  }
  const brief = (project.brief ?? '').trim()
  const read = await expandBrief(brief, brands)
  const notes = read.notes
  if (read.asks.length === 0) return { plan: [], notes, error: notes[0] ?? 'Nothing to compose' }
  const rowOf = new Map(library.map((i) => [i.item_id, i]))
  let plan = await anchorsForAsks(read.asks, read.occasion, project.target_anchors, rowOf, notes)
  if (plan.length === 0 && read.asks.length === 1 && read.asks[0] === brief) {
    const again = await expandBrief(brief, brands, { split: true })
    const fresh = again.asks.filter((a) => a !== brief)
    if (fresh.length) {
      notes.push(...again.notes)
      plan = await anchorsForAsks(fresh, again.occasion, project.target_anchors, rowOf, notes)
    }
  }
  if (plan.length === 0) return { plan, notes, error: 'Nothing in the library matches that brief' }
  notes.push('Newest arrivals first; marked-down and archive pieces last')
  return { plan: plan.slice(0, project.target_anchors), notes }
}

/** The anchors each ask finds, shared evenly between the asks, the newest matches leading. */
async function anchorsForAsks(asks: string[], occasion: string | null, target: number, rowOf: Map<string, unknown>, notes: string[]): Promise<PlanStep[]> {
  const perAsk = Math.max(1, Math.ceil(target / asks.length))
  const plan: PlanStep[] = []
  const seen = new Set<string>()
  for (const ask of asks) {
    // Three times as many matches as are needed, so the newest of them can lead.
    const res = await composeFromAsk(ask, null, { surface: 'review', alternatives: perAsk * NEWEST_OF - 1 })
    if (res.error || !res.anchor) { notes.push(`“${ask}”: ${res.error ?? 'nothing found'}`); continue }
    const matches = [res.anchor.item_id, ...(res.anchorAlternatives ?? []).map((a) => a.item_id)]
    const ids = oneOfEach(newestFirst(matches.map((id) => ({ ...(rowOf.get(id) as any), item_id: id })))).map((m) => m.item_id)
    let added = 0
    for (const id of ids) {
      if (seen.has(id) || added >= perAsk) continue
      seen.add(id); added++
      plan.push({ anchorId: id, ask, occasion })
    }
    notes.push(`“${ask}” → ${added} anchor${added === 1 ? '' : 's'}`)
  }
  return plan
}

/**
 * A look project's anchors. Two that sit closest to the picture, its colours
 * named; then the same pieces, cloths and proportions with no colour named,
 * the anchors spread across the colours the library answers in. A tonal
 * picture stays tonal: each of those anchors' other garments are asked for in
 * the anchor's own colour.
 */
async function planInspiration(project: ReviewProject): Promise<{ plan: PlanStep[]; notes: string[]; error?: string }> {
  const insp = project.inspiration
  if (!insp) return { plan: [], notes: [], error: 'The picture this project was built from is missing' }
  const library = await getReadyAndLiveItems({ allowStale: true })
  if (library.length === 0) return { plan: [], notes: [], error: 'The library didn’t load — the database is busy. Try again in a moment' }
  const notes: string[] = []
  if (insp.summary) notes.push(`Read the picture as: ${insp.summary}`)
  const plan: PlanStep[] = []
  const seen = new Set<string>()
  // PIECE BY PIECE (lib/review-inspiration-match): every key piece of the
  // picture matched on its own and checked by eye against the picture. The
  // anchors come in turn from the look's two key garments, so a project built
  // on a jacket-and-skirt picture is anchored on the skirt as often as on the
  // jacket; of each, the one in the picture's colour leads as CLOSEST.
  const matched = await matchInspiration(insp)
  notes.push(...matched.notes)
  const keys = matched.matches
    .filter((m) => m.slot === 'dress' || m.slot === 'top' || m.slot === 'bottom' || m.slot === 'outerwear')
    .sort((a, b) => Number(b.hero) - Number(a.hero))
    .slice(0, 2)
  if (keys.length) {
    insp.matches = matched.matches
    await (createAdminClient() as any).from('review_project').update({ inspiration: insp }).eq('project_id', project.project_id)
    const colourOf = new Map(library.map((i) => [i.item_id, String((i as any).colour_family ?? '').toLowerCase()]))
    const per = Math.ceil(project.target_anchors / keys.length)
    const queues = keys.map((k) => {
      const want = colourFamilyOf(insp.pieces.find((p) => p.slot === k.slot)?.colour)
      const closest = want ? k.picks.find((p) => colourOf.get(p.id) === want) : undefined
      const order = closest ? [closest, ...k.picks.filter((p) => p !== closest)] : k.picks
      return order.slice(0, per).map((p) => ({ anchorId: p.id, ask: null, way: p === closest ? WAY_CLOSE : WAY_STYLE }))
    })
    const plan: PlanStep[] = []
    const taken = new Set<string>()
    for (let i = 0; i < per; i++) for (const q of queues) {
      const step = q[i]
      if (!step || taken.has(step.anchorId) || plan.length >= project.target_anchors) continue
      taken.add(step.anchorId)
      plan.push(step)
    }
    if (plan.length) return { plan, notes }
  }
  // Nothing matched by eye: the first version — anchors for the lead piece, the sentence composer for the rest.
  const anchorsOf = (res: Awaited<ReturnType<typeof composeFromAsk>>) => (res.anchor ? [res.anchor, ...(res.anchorAlternatives ?? [])] : [])
  // The piece the look is built around: the first garment, which the composer leads with too.
  const lead = insp.pieces.find((p) => p.slot === 'dress' || p.slot === 'top' || p.slot === 'bottom' || p.slot === 'outerwear')

  const closeN = Math.min(INSPIRATION_CLOSE_ANCHORS, project.target_anchors)
  if (insp.close_ask && insp.close_ask !== insp.style_ask) {
    const res = await composeFromAsk(insp.close_ask, null, { surface: 'review', alternatives: 400 })
    const close = bySignature(anchorsOf(res), lead).slice(0, closeN)
    for (const a of close) { seen.add(a.item_id); plan.push({ anchorId: a.item_id, ask: insp.close_ask, way: WAY_CLOSE }) }
    notes.push(close.length ? `Closest to the picture — “${insp.close_ask}” → ${close.length} anchor${close.length === 1 ? '' : 's'}` : `Closest to the picture — “${insp.close_ask}”: ${res.error ?? 'nothing found'}`)
  }

  const styleN = Math.max(1, project.target_anchors - plan.length)
  // Every match for the lead piece, the ones that carry its character first
  // (the beaded jacket before the plain cropped one), then the strongest of
  // those spread across colours.
  const res = await composeFromAsk(insp.style_ask, null, { surface: 'review', alternatives: 4000 })
  const strongest = strongestBySignature(anchorsOf(res).filter((a) => !seen.has(a.item_id)), lead, styleN)
  const style = spreadByColour(strongest, styleN)
  for (const a of style) {
    const tonal = insp.palette === 'tonal' ? askForLook(insp.pieces, (a.colour_family ?? '').toLowerCase()) : ''
    plan.push({ anchorId: a.item_id, ask: tonal || insp.style_ask, way: WAY_STYLE })
  }
  notes.push(style.length
    ? `In this style — “${insp.style_ask}”${insp.palette === 'tonal' ? ', each kept tonal in its anchor’s colour' : ''} → ${style.length} anchor${style.length === 1 ? '' : 's'}`
    : `In this style — “${insp.style_ask}”: ${res.error ?? 'nothing found'}`)
  if (plan.length === 0) return { plan, notes, error: 'Nothing in the library is in the style of that picture' }
  return { plan, notes }
}

/** What a redo asks of the composer: leave these pieces out, hold every look to the styling checks. */
interface Redo { exclude: Set<string>; strictGate?: (all: any[]) => boolean; way: string | null; attempt: number }
/** A soft "avoid" strong enough to keep a piece out of the sentence composer's looks, which has no hard exclude. */
const AVOID_HARD = 20
/** How far a labels project leans to its own labels for shoes and bags (pairCompat units). */
const OWN_LABEL_PULL = 0.1

/**
 * Whether a piece is from one of the project's own labels — the ones a labels
 * brief names, and the world they sit in. A project for "minimalists like
 * Tove, Kallmeyer, Toteme, Khaite" took 111 of its 225 pairs of shoes from one
 * evening-shoe house; The Row, Toteme, Khaite and Lemaire make shoes and bags
 * too, and those should lead. Null when the project is not a labels project.
 */
async function ownLabelTest(project: ReviewProject): Promise<((item: any) => boolean) | null> {
  if (project.anchor_item_id || project.kind === 'inspiration' || !project.brief) return null
  const library = await getReadyAndLiveItems({ allowStale: true })
  const bb = readBrandBrief(project.brief, library as any)
  if (!bb) return null
  const keys = new Set<string>(bb.named.map((n) => n.key))
  for (const w of bb.worlds) for (const b of [...w.brands, ...(w.more ?? [])]) keys.add(familyKey(b))
  return (item: any) => [item?.brand?.name, ...(item?.brand?.aliases ?? [])].filter(Boolean).some((n) => keys.has(familyKey(String(n))))
}

/** How far THREE WAYS leans from a label for each time it has been worn there lately, and the most it does. */
const LABEL_WORN_STEP = 0.01, LABEL_WORN_MOST = 0.15
/**
 * How often each label is already in the 3 WAYS outfits. The recipe rewards labels that sit well
 * together, so left alone the same few lead every post ("you seem to keep pushing Cinq à Sept").
 */
async function labelsWorn(): Promise<Map<string, number>> {
  const admin = createAdminClient() as any
  const { data: runs } = await admin.from('review_project').select('project_id').eq('kind', 'three_ways').order('created_at', { ascending: false }).limit(12)
  const worn = new Map<string, number>()
  if (!runs?.length) return worn
  const { data } = await admin.from('review_project_look').select('items').in('project_id', runs.map((r: any) => r.project_id)).neq('decision', 'skipped').limit(1000)
  for (const l of (data ?? []) as any[]) for (const i of Array.isArray(l.items) ? l.items : []) { const k = String(i?.brand_name ?? '').toLowerCase(); if (k) worn.set(k, (worn.get(k) ?? 0) + 1) }
  return worn
}

/** Pence spent today on checking 3 WAYS outfits, over every run touched since yesterday. */
export async function waysSpentToday(): Promise<number> {
  const { data } = await (createAdminClient() as any).from('review_project').select('pick_log').eq('kind', 'three_ways').gte('heartbeat_at', new Date(Date.now() - 25 * 3_600_000).toISOString()).limit(500)
  return penceToday(((data ?? []) as any[]).map((p) => p.pick_log))
}

/** Write one entry on a run's log over what is there now, so a regenerate and the run itself never lose each other's. */
async function logWays(admin: any, projectId: string, key: string, entry: PickLogEntry): Promise<void> {
  const { data } = await admin.from('review_project').select('pick_log').eq('project_id', projectId).maybeSingle()
  await admin.from('review_project').update({ heartbeat_at: nowIso(), pick_log: { ...(data?.pick_log ?? {}), [key]: entry } }).eq('project_id', projectId)
}

/** 3 WAYS by occasion: one piece through the engine (lib/ways-engine). Only outfits that passed come back. */
async function composeWays(project: ReviewProject, step: PlanStep, index: number, opts: { way?: string | null; exclude?: Set<string>; beside?: ReviewItem[]; attempt?: number; deadline?: number; spent: number; logKey: string }): Promise<{ looks: LookInsert[]; blind: boolean }> {
  const admin = createAdminClient() as any
  const anchor: any = await getItem(step.anchorId)
  const name = [anchor?.brand?.name, String(anchor?.product_name ?? 'That piece').replace(/<[^>]*>/g, '')].filter(Boolean).join(' ')
  const lately = await labelsWorn()
  const r = anchor ? await styleWays({
    anchorId: step.anchorId, occasions: step.occasions ?? [], mood: step.mood, way: opts.way, exclude: opts.exclude, beside: opts.beside, deadline: opts.deadline, penceLeft: DAY_LIMIT_PENCE - opts.spent,
    lean: (it) => -Math.min(LABEL_WORN_MOST, LABEL_WORN_STEP * (lately.get(String(it.brand?.name ?? '').toLowerCase()) ?? 0)),
  }) : null
  const asked = (step.occasions ?? []).filter((w) => !opts.way || w === opts.way)
  // Three that are all for the same thing can be any three; occasions each need their own.
  const enough = !!r && (step.mood !== undefined || step.auto || opts.way ? r.looks.length >= asked.length : asked.every((w) => r.looks.some((l) => l.way === w)))
  const good = r?.looks.length ?? 0
  const note = enough ? `${good} good outfits from ${r!.tried}` : `${name}: MYRA built ${r?.tried ?? 0} outfits and ${good === 0 ? 'none were' : good === 1 ? 'only 1 was' : `only ${good} were`} good enough${r?.why ? `. Most often it missed on: ${r.why.toLowerCase()}` : ''}`
  if (!r?.blind || r.pence) await logWays(admin, project.project_id, opts.logKey, { status: enough ? 'picked' : 'none', attempts: 1, note, at: nowIso(), pence: Number((r?.pence ?? 0).toFixed(2)) })
  return {
    blind: !!r?.blind,
    looks: anchor ? (r?.looks ?? []).map((l) => ({ ...toInsert(project, index, asAnchor({ ...anchorPayload(anchor), colour_family: anchor.colour_family }), l.candidate, l.way), checks: l.checks, attempt: opts.attempt ?? 1 })) : [],
  }
}

/** The looks for one planned anchor, the way the Review card would show them. */
async function composeStep(project: ReviewProject, step: PlanStep, index: number, avoid: string[], own: ((item: any) => boolean) | null = null, redo: Redo | null = null): Promise<LookInsert[]> {
  const stamp = (l: LookInsert): LookInsert => (redo ? { ...l, attempt: redo.attempt } : l)
  // The sentence and picture composers lean away from a piece rather than leave it out.
  const leanAway = redo ? [...avoid, ...Array.from(redo.exclude).flatMap((id) => Array(AVOID_HARD).fill(id) as string[])] : avoid
  const prefer = own ? (it: any) => ((slotForItemType(it.item_type) === 'shoe' || slotForItemType(it.item_type) === 'bag') && own(it) ? OWN_LABEL_PULL : 0) : undefined
  if (project.kind === 'inspiration' && project.inspiration?.matches?.length && !step.ask) {
    // Every piece from its own matches, at the anchor's price point.
    const res = await composeInspirationLooks(project.inspiration, step.anchorId, step.way ?? null, leanAway, INSPIRATION_LOOKS_PER_ANCHOR)
    if (!res) return []
    return res.candidates.map((c) => stamp(toInsert(project, index, asAnchor(res.anchor), c, step.way ?? null)))
  }
  if (project.kind === 'inspiration') {
    // Only what the ask builds: the plain recipe around this anchor would not be in the picture's style.
    if (!step.ask) return []
    const res = await composeFromAsk(step.ask, step.anchorId, { surface: 'review', anchorFromAsk: true, avoid: leanAway })
    if (res.error || !res.anchor) return []
    return (res.candidates ?? []).slice(0, INSPIRATION_LOOKS_PER_ANCHOR).map((c) => stamp(toInsert(project, index, asAnchor(res.anchor), c as ReviewCandidate, step.way ?? null)))
  }
  if (project.kind === 'three_ways') {
    const anchorRow: any = await getItem(step.anchorId)
    if (!anchorRow) return []
    const out: LookInsert[] = []
    for (const way of waysFor(String(anchorRow.item_type))) {
      if (redo?.way && way.label !== redo.way) continue
      const res = await composeForReview(step.anchorId, { libraryFilter: way.keep, count: 2, occasion: step.occasion ?? null, prefer, exclude: redo?.exclude, strictGate: redo?.strictGate })
      if (res.error || !res.anchor) continue
      for (const c of (res.candidates ?? []).slice(0, 2)) out.push(stamp(toInsert(project, index, asAnchor(res.anchor), c, way.label)))
    }
    return out
  }
  if (step.ask) {
    const res = await composeFromAsk(step.ask, step.anchorId, { surface: 'review', anchorFromAsk: true, avoid: leanAway })
    if (!res.error && res.anchor && (res.candidates ?? []).length) {
      return (res.candidates ?? []).map((c) => stamp(toInsert(project, index, asAnchor(res.anchor), c as ReviewCandidate, null)))
    }
    // The ask said more than the anchor can carry ("a shirt" when the anchor is one): the recipe alone.
  }
  const res = await composeForReview(step.anchorId, { occasion: step.occasion ?? null, prefer, exclude: redo?.exclude, strictGate: redo?.strictGate })
  if (res.error || !res.anchor) return []
  return (res.candidates ?? []).map((c) => stamp(toInsert(project, index, asAnchor(res.anchor), c, null)))
}

/**
 * REGENERATE on the 3 WAYS tab: other outfits for one way of a piece, or for all three. What it
 * has already been offered in is left out. The outfits they replace are set aside (not learned
 * from, as a skip of hers is) and come back with an undo; one already photographed stays.
 */
export async function regenerateWays(projectId: string, index: number, way: string | null): Promise<{ fresh: { lookId: string; way: string }[]; aside: string[]; error?: string }> {
  const none = (error: string) => ({ fresh: [], aside: [], error })
  const admin = createAdminClient() as any
  const [{ data: p }, { data: rows }] = await Promise.all([
    admin.from('review_project').select('*').eq('project_id', projectId).maybeSingle(),
    admin.from('review_project_look').select('*').eq('project_id', projectId).eq('anchor_index', index),
  ])
  const project = p ? rowToProject(p) : null
  const step = project?.plan?.[index]
  if (!project || !step?.occasions?.length) return none('Those outfits are no longer there')
  if (way && !step.occasions.includes(way)) return none('That is not one of its three outfits')
  const looks = ((rows ?? []) as any[]).map(rowToLook)
  const shown = looks.filter((l) => l.decision !== 'skipped')
  const redoing = (l: ReviewProjectLook) => !way || l.way_label === way
  const beside = shown.filter((l) => !redoing(l)).flatMap((l) => l.items)
  const ids = (from: ReviewProjectLook[]) => new Set(from.filter(redoing).flatMap((l) => l.items.map((i) => i.item_id)))
  const attempt = Math.max(1, ...looks.map((l) => l.attempt)) + 1
  const spent = await waysSpentToday()
  if (spent >= DAY_LIMIT_PENCE) return none('Today’s £2 for checking outfits is used. Try again tomorrow, or swap a piece')
  const { looks: made, blind } = await composeWays(project, step, index, { exclude: ids(looks), way, attempt, beside, spent, logKey: `${index}|again|${Date.now()}` })
  if (blind) return none('MYRA could not look at the photos just now. Try again in a moment')
  if (!made.length) return none(`MYRA found no other outfit good enough ${way && !/^WAY \d$/.test(way) ? `for ${way.toLowerCase()}` : 'for it'}. Swap a piece instead`)
  const { data: put, error } = await admin.from('review_project_look').insert(made).select('look_id, way_label, score')
  if (error) return none('The new outfits could not be saved. Try again')
  const fresh = ((put ?? []) as any[]).sort((a, b) => Number(b.score ?? 0) - Number(a.score ?? 0)).map((l) => ({ lookId: String(l.look_id), way: String(l.way_label) }))
  const done = new Set(fresh.map((f) => f.way))
  const old = shown.filter((l) => l.decision === 'pending' && l.way_label && done.has(l.way_label)).map((l) => l.look_id)
  return { fresh, aside: await setAsideLooks(old), error: undefined }
}

/** Take looks nobody picked off the page, or put them back, teaching nothing either way. Answers with the ones moved. */
export async function setAsideLooks(lookIds: string[], back = false): Promise<string[]> {
  if (!lookIds.length) return []
  const { data } = await (createAdminClient() as any).from('review_project_look').update({ decision: back ? 'pending' : 'skipped' }).in('look_id', lookIds).eq('decision', back ? 'skipped' : 'pending').select('look_id')
  return ((data ?? []) as any[]).map((l) => String(l.look_id))
}

/** A second copy of a look, not picked: a photographed outfit is changed on its copy, so the photograph keeps its outfit. */
export async function copyReviewLook(lookId: string): Promise<{ look?: ReviewProjectLook; error?: string }> {
  const admin = createAdminClient() as any
  const { data: l } = await admin.from('review_project_look').select('*').eq('look_id', lookId).maybeSingle()
  if (!l) return { error: 'That outfit is no longer there' }
  const { data, error } = await admin.from('review_project_look').insert({
    project_id: l.project_id, anchor_index: l.anchor_index, anchor_item_id: l.anchor_item_id, anchor: l.anchor, way_label: l.way_label,
    items: l.items, score: l.score, confidence: l.confidence, lane: l.lane, reasons: l.reasons, statement: l.statement, echoes: l.echoes, attempt: l.attempt,
  }).select('*').single()
  return error ? { error: 'The change could not be saved. Try again' } : { look: rowToLook(data) }
}

/** Pieces already in the project's looks, so the next anchors lean elsewhere (as the Review run does). */
async function avoidListFor(admin: any, projectId: string): Promise<string[]> {
  const { data } = await admin.from('review_project_look').select('items').eq('project_id', projectId)
  const out: string[] = []
  for (const l of (data ?? []) as any[]) for (const it of (Array.isArray(l.items) ? l.items : [])) if (it?.item_id) out.push(String(it.item_id))
  return out
}

/** Compose one project until it is done, paused, deleted, or the budget runs out ('later'). */
async function runProject(admin: any, project: ReviewProject, deadline: number): Promise<'done' | 'later' | 'stopped' | 'failed'> {
  const beat = (patch: Record<string, unknown> = {}) =>
    admin.from('review_project').update({ heartbeat_at: nowIso(), ...patch }).eq('project_id', project.project_id)
  let plan = project.plan
  let notes = project.notes
  if (!plan) {
    const planned = await planProject(project)
    // Nothing is composed before there is a plan, so earlier notes are only a
    // failed read of the brief: a resumed project starts its notes again.
    // (its style note stays: it is what was asked for, not something found).
    const style = noteOf(project.notes)
    notes = [...(style ? [noteLine(style)] : []), ...planned.notes]
    if (planned.error || planned.plan.length === 0) {
      await beat({ status: 'failed', error: planned.error ?? 'Nothing to compose', notes, finished_at: nowIso() })
      return 'failed'
    }
    plan = planned.plan
    await beat({ plan, notes, anchors_total: plan.length, anchors_tried: 0 })
  }
  const steps = plan
  const avoid = await avoidListFor(admin, project.project_id)
  const own = await ownLabelTest(project).catch(() => null)
  let tried = project.anchors_tried
  let count = project.looks_count
  const style = project.kind === 'looks' && !project.anchor_item_id ? noteOf(notes) : null
  let missed = 0
  const kept = new Set<number>()
  if (style && tried > 0) {
    const { data } = await admin.from('review_project_look').select('anchor_index').eq('project_id', project.project_id)
    for (const l of (data ?? []) as any[]) kept.add(Number(l.anchor_index))
  }
  const stillRunning = async () => {
    const { data: cur } = await admin.from('review_project').select('status').eq('project_id', project.project_id).maybeSingle()
    return !!cur && cur.status === 'running'
  }

  // MYRA PICKS (lib/review-autopick): each anchor's looks are checked as soon
  // as they are composed, the best is picked and its shoot queued, and an
  // anchor where nothing passes is composed again. One group per anchor — per
  // way of an anchor for THREE WAYS.
  const pickLog: Record<string, PickLogEntry> = { ...project.pick_log }
  const pickAnchor = async (index: number): Promise<'ok' | 'later'> => {
    const step = steps[index]
    if (!step) return 'ok'
    let groups: PickGroup[] = [{ anchorIndex: index, way: null }]
    if (project.kind === 'three_ways') {
      const { data } = await admin.from('review_project_look').select('way_label').eq('project_id', project.project_id).eq('anchor_index', index)
      const ways = Array.from(new Set(((data ?? []) as any[]).map((l) => l.way_label).filter(Boolean))) as string[]
      groups = ways.map((way) => ({ anchorIndex: index, way }))
    }
    for (const group of groups) {
      if (pickLog[groupKey(group)]) continue
      const outcome = await autoPickGroup(admin, project, group, {
        deadline,
        ownLabel: own ?? undefined,
        log: (line) => console.log('[review-projects] pick', project.project_id.slice(0, 8), line),
        pick: async (lookId) => ({ error: (await pickReviewLook(lookId, 'myra')).error }),
        recompose: async (exclude, strictGate, attempt) => {
          const redone = await composeStep(project, step, index, avoid, own, { exclude, strictGate, way: group.way, attempt })
          // A redo is held to the project's style as the first looks were.
          const fresh = style && redone.length ? (await judgeByStyle(style, redone)).slice(0, 4) : redone
          if (fresh.length === 0) return 0
          let gone = admin.from('review_project_look').delete().eq('project_id', project.project_id).eq('anchor_index', index).eq('decision', 'pending')
          if (group.way) gone = gone.eq('way_label', group.way)
          const { data: removed } = await gone.select('look_id')
          const { error } = await admin.from('review_project_look').insert(fresh)
          if (error) { console.error('[review-projects] insert redo', error); return 0 }
          count += fresh.length - ((removed ?? []) as any[]).length
          for (const l of fresh) for (const it of l.items) avoid.push(it.item_id)
          return fresh.length
        },
      })
      if (outcome === 'later') return 'later'
      pickLog[groupKey(group)] = outcome
      await beat({ pick_log: pickLog, looks_count: count })
    }
    return 'ok'
  }

  for (let i = tried; i < steps.length; i++) {
    // Spare pieces are only used when outfits were dropped for missing the style.
    if (style && !steps[i].hers && kept.size >= project.target_anchors) { await beat({ anchors_total: i }); break }
    // Her say first: paused or deleted while composing stops the run.
    if (!(await stillRunning())) return 'stopped'
    if (Date.now() > deadline - 5_000) {
      await beat({ status: 'queued' })
      return 'later'
    }
    let looks: LookInsert[] = []
    if (steps[i].occasions?.length) {
      // Paused, not queued: a run waiting for tomorrow must not hold up the projects behind it.
      const spent = await waysSpentToday()
      if (spent >= DAY_LIMIT_PENCE) { await beat({ status: 'paused', error: WAIT_LIMIT }); return 'stopped' }
      if (Date.now() > deadline - GO_MS * 2) { await beat({ status: 'queued' }); return 'later' }
      try {
        const r = await composeWays(project, steps[i], i, { deadline, spent, logKey: String(i) })
        if (r.blind) { await beat({ status: 'paused', error: WAIT_EYE }); return 'stopped' }
        looks = r.looks
        const plain = steps[i].auto ? plainInstead(looks, steps[i].occasions ?? []) : null
        if (plain) { looks = plain; steps[i] = { ...steps[i], occasions: WAYS_PLAIN, mood: '' }; await beat({ plan: steps }) }
      } catch (err) { console.error('[review-projects] ways', project.project_id, i, err) }
    } else try { looks = await composeStep(project, steps[i], i, avoid, own) } catch (err) { console.error('[review-projects] compose', project.project_id, i, err) }
    if (style && steps[i].hers) { if (looks.length) kept.add(i) }
    else if (style && looks.length) {
      const right = await judgeByStyle(style, looks)
      missed += looks.length - right.length
      looks = right.slice(0, 4)
      if (looks.length) kept.add(i)
    }
    if (looks.length) {
      const { error } = await admin.from('review_project_look').insert(looks)
      if (error) console.error('[review-projects] insert looks', error)
      else { count += looks.length; for (const l of looks) for (const it of l.items) avoid.push(it.item_id) }
    }
    tried = i + 1
    await beat({ anchors_tried: tried, looks_count: count })
    if (project.auto_pick) {
      let picked: 'ok' | 'later' = 'ok'
      try { picked = await pickAnchor(i) } catch (err) { console.error('[review-projects] pick', project.project_id, i, err) }
      if (picked === 'later') { await beat({ status: 'queued' }); return 'later' }
    }
  }
  // Anchors composed before the picking was asked for (MYRA, PICK FOR ME on a
  // finished project), or left over from a run that ran out of time.
  if (project.auto_pick) {
    for (let i = 0; i < steps.length; i++) {
      if (!(await stillRunning())) return 'stopped'
      let picked: 'ok' | 'later' = 'ok'
      try { picked = await pickAnchor(i) } catch (err) { console.error('[review-projects] pick', project.project_id, i, err) }
      if (picked === 'later') { await beat({ status: 'queued' }); return 'later' }
    }
  }
  if (missed) notes = [...notes, `${missed} outfit${missed === 1 ? '' : 's'} left out for missing the style`]
  await beat({ status: 'done', finished_at: nowIso(), anchors_tried: tried, looks_count: count, notes, error: count === 0 ? (steps[0]?.occasions ? 'No outfit for these pieces was good enough' : style ? 'None of the outfits were right for this style' : 'No brand-coherent looks for these anchors') : null })
  return 'done'
}

/** One shoot: the picked look's outfit through the Refined · Light Higgsfield set-up, the result kept on the look. */
async function runShoot(admin: any, look: { look_id: string; outfit_id: string }): Promise<void> {
  try {
    // A 3 WAYS post shows its three photographs on one slide.
    const { data: of } = await admin.from('review_project_look').select('review_project(kind)').eq('look_id', look.look_id).maybeSingle()
    const shot = await generateHiggsfieldShootForOutfit(look.outfit_id, 'F6', { sheet: of?.review_project?.kind === 'three_ways' })
    if (shot.imageUrl) {
      await admin.from('review_project_look').update({ shoot_status: 'done', shoot_url: shot.imageUrl, shoot_error: null }).eq('look_id', look.look_id)
      return
    }
    // The fidelity check can refuse a render that is still worth her eye for
    // content: every take is kept on the outfit's additional_images, so the
    // latest one is shown beside the failure for her to judge herself.
    const url = await latestRenderFor(admin, look.outfit_id)
    await admin.from('review_project_look').update({ shoot_status: 'failed', shoot_url: url, shoot_error: (shot.error ?? 'No image came back').slice(0, 300) }).eq('look_id', look.look_id)
  } catch (err) {
    await admin.from('review_project_look').update({ shoot_status: 'failed', shoot_error: (err instanceof Error ? err.message : String(err)).slice(0, 300) }).eq('look_id', look.look_id)
  }
}

/** The most recent Higgsfield take kept on an outfit (generateHiggsfieldShoot appends every one). */
async function latestRenderFor(admin: any, outfitId: string): Promise<string | null> {
  try {
    const { data } = await admin.from('outfit').select('additional_images').eq('outfit_id', outfitId).maybeSingle()
    const imgs: string[] = Array.isArray(data?.additional_images) ? data.additional_images.filter((u: unknown) => typeof u === 'string') : []
    const renders = imgs.filter((u) => /res\.cloudinary\.com/.test(u) && !/outfit-saves\/anchor-/.test(u))
    return renders.length ? renders[renders.length - 1] : null
  } catch { return null }
}

/** 3 WAYS runs that stopped by themselves go on: a new day has its own £2, and the eye may be back. */
async function wakeWaiting(admin: any): Promise<number> {
  const { data } = await admin.from('review_project').select('project_id').eq('status', 'paused').in('error', [WAIT_LIMIT, WAIT_EYE])
  if (!data?.length || await waysSpentToday() >= DAY_LIMIT_PENCE) return 0
  await admin.from('review_project').update({ status: 'queued', error: null }).in('project_id', (data as any[]).map((p) => p.project_id)).eq('status', 'paused')
  return data.length
}

async function recoverStale(admin: any): Promise<number> {
  let n = 0
  const staleAt = new Date(Date.now() - STALE_MS).toISOString()
  const { data: stale } = await admin.from('review_project').select('project_id, attempts, started_at, heartbeat_at').eq('status', 'running')
  for (const p of (stale ?? []) as any[]) {
    const alive = p.heartbeat_at ?? p.started_at
    if (alive && alive > staleAt) continue
    const attempts = (p.attempts ?? 0) + 1
    await admin.from('review_project').update(
      attempts >= MAX_ATTEMPTS
        ? { status: 'failed', attempts, error: 'Stopped three times without finishing', finished_at: nowIso() }
        : { status: 'queued', attempts },
    ).eq('project_id', p.project_id)
    n++
  }
  const shootStale = new Date(Date.now() - SHOOT_STALE_MS).toISOString()
  const { data: shoots } = await admin.from('review_project_look').update({ shoot_status: 'failed', shoot_error: 'The shoot was cut off — shoot again' })
    .eq('shoot_status', 'running').lt('shoot_started_at', shootStale).select('look_id')
  n += (shoots ?? []).length
  return n
}

/**
 * Whether this machine can make a Higgsfield picture. The shoot runs through
 * the Higgsfield CLI, which is installed and logged in on Chloe's Mac only: on
 * Vercel a shoot can only fail (2026-12-20, the quarter-hour cron claimed two
 * queued shoots and failed both with "Cannot find module …/.bin/higgsfield" —
 * and would have emptied a queue of forty the same way). There the shoots stay
 * queued for a drain that can make them, as the Mirror's model shots do.
 */
export const canShootHere = (): boolean => !process.env.VERCEL

let lastNudgeAt = 0
/**
 * On a machine that can shoot: start the queue when pictures are waiting and
 * nothing is making one. Cheap enough for the routes the project pages poll,
 * so MYRA's picks made on the live site start shooting the moment a project
 * page is open on the Mac.
 */
export async function nudgeShootQueue(): Promise<void> {
  if (!canShootHere() || Date.now() - lastNudgeAt < 15_000) return
  lastNudgeAt = Date.now()
  try {
    const admin = createAdminClient() as any
    const [{ count: queued }, { count: running }] = await Promise.all([
      admin.from('review_project_look').select('look_id', { count: 'exact', head: true }).eq('shoot_status', 'queued').not('outfit_id', 'is', null),
      admin.from('review_project_look').select('look_id', { count: 'exact', head: true }).eq('shoot_status', 'running'),
    ])
    if ((queued ?? 0) > 0 && (running ?? 0) === 0) kickReviewProjectsDrain()
  } catch (err) { console.error('[review-projects] nudge', err) }
}

/**
 * Work the queues for up to `budgetMs`: projects one at a time, shoots one at
 * a time beside them (a shoot is the CLI waiting, not CPU).
 */
export async function drainReviewProjects(budgetMs: number): Promise<{ projects: number; shoots: number; requeued: number; moreQueued: boolean }> {
  const admin = createAdminClient() as any
  const deadline = Date.now() + budgetMs
  const requeued = await recoverStale(admin) + await wakeWaiting(admin)
  let projects = 0
  let shoots = 0

  const composeLoop = async () => {
    while (Date.now() < deadline - 10_000) {
      const { data: next } = await admin.from('review_project').select('*').eq('status', 'queued').order('created_at').limit(1)
      const row = next?.[0]
      if (!row) return
      const { data: claimed } = await admin.from('review_project')
        .update({ status: 'running', started_at: row.started_at ?? nowIso(), heartbeat_at: nowIso(), error: null })
        .eq('project_id', row.project_id).eq('status', 'queued').select('*').maybeSingle()
      if (!claimed) continue
      projects++
      const outcome = await runProject(admin, rowToProject(claimed), deadline)
      if (outcome === 'later') return
    }
  }
  const shootLoop = async () => {
    while (Date.now() < deadline - SHOOT_RESERVE_MS) {
      const { data: next } = await admin.from('review_project_look').select('look_id, outfit_id').eq('shoot_status', 'queued').not('outfit_id', 'is', null).order('picked_at').limit(1)
      const row = next?.[0]
      if (!row) return
      const { data: claimed } = await admin.from('review_project_look').update({ shoot_status: 'running', shoot_started_at: nowIso() })
        .eq('look_id', row.look_id).eq('shoot_status', 'queued').select('look_id').maybeSingle()
      if (!claimed) continue
      shoots++
      await runShoot(admin, row)
    }
  }
  // Shoots only where a picture can be made; elsewhere they wait.
  const shootsHere = canShootHere()
  await Promise.all([composeLoop(), shootsHere ? shootLoop() : Promise.resolve()])

  const [{ count: q }, { count: s }] = await Promise.all([
    admin.from('review_project').select('project_id', { count: 'exact', head: true }).eq('status', 'queued'),
    admin.from('review_project_look').select('look_id', { count: 'exact', head: true }).eq('shoot_status', 'queued'),
  ])
  return { projects, shoots, requeued, moreQueued: (q ?? 0) + (shootsHere ? (s ?? 0) : 0) > 0 }
}

/**
 * Compose ONE held (paused) or queued project in this process, start to
 * finish — for a script that makes projects and wants them composed before it
 * returns, without the drain picking up anything else.
 */
export async function runReviewProjectNow(projectId: string, budgetMs = 20 * 60_000): Promise<'done' | 'later' | 'stopped' | 'failed' | 'missing'> {
  const admin = createAdminClient() as any
  const { data: claimed } = await admin.from('review_project')
    .update({ status: 'running', started_at: nowIso(), heartbeat_at: nowIso(), error: null })
    .eq('project_id', projectId).in('status', ['paused', 'queued']).select('*').maybeSingle()
  if (!claimed) return 'missing'
  return runProject(admin, rowToProject(claimed), Date.now() + budgetMs)
}

/**
 * Start a drain without waiting for it. On Vercel the work goes to the cron
 * function's 300s (the page's own function has 60); locally the promise
 * simply runs in the dev server, for as long as it needs.
 */
export function kickReviewProjectsDrain(): void {
  if (Date.now() - lastKickAt < KICK_THROTTLE_MS) return
  lastKickAt = Date.now()
  const secret = process.env.CRON_SECRET
  if (secret && process.env.VERCEL) {
    const req = fetch(siteUrl('/api/cron/review-projects?kick=1'), { headers: { authorization: `Bearer ${secret}` }, cache: 'no-store' })
      .then((r) => { if (!r.ok) console.error('[review-projects] kick', r.status) })
      .catch((e) => console.error('[review-projects] kick', e))
    try { waitUntil(Promise.race([req, new Promise((r) => setTimeout(r, 3_000))])) } catch { /* local */ }
    return
  }
  const work = drainReviewProjects(45 * 60_000)
    .then((r) => { if (r.moreQueued) { lastKickAt = 0; kickReviewProjectsDrain() } })
    .catch((e) => console.error('[review-projects] drain', e))
  try { waitUntil(work) } catch { /* local dev: the promise simply runs */ }
}

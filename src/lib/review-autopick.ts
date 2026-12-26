// MYRA PICKS — the first pass over a project's looks, done before Chloe sits down.
//
// For one anchor (or one way of a THREE WAYS anchor):
//
//   1. Every look is put through the styling checks (lib/review-checks): is it
//      a whole outfit that can be bought, do the colours work, do the shoes
//      and bag go with the clothes, is it close to looks she has said yes to.
//      What was asked and answered is kept on the look for the card to show.
//   2. The looks that pass are ranked — closest to her yeses first — and the
//      best is looked at: its unscored pieces are scored, and MYRA's eye
//      (lib/review-eye) judges the photos side by side. First one through is
//      the pick: a draft outfit, shot on Higgsfield, waiting for her.
//   3. Nothing passes → the anchor is composed again without the pieces the
//      checks blamed, held to the checks as it is built, and judged again. Up
//      to three passes; after that the anchor is left for her with the reason.
//
// A pick is MYRA's, not Chloe's: no yes is recorded and nothing is learned
// until she keeps it. An eye that cannot run picks nothing (fails closed).

import 'server-only'
import { getItem, getReadyAndLiveItems } from '@/lib/admin-queries'
import { loadAskContext } from '@/app/admin/composer/ask-actions'
import { slotForItemType, deriveSlotScores, deriveOutfitLevelScores } from '@/lib/composer'
import { confidenceGate, deriveOccasionScores, formalityBand, hardSkipPairs, violatedSkipPairs } from '@/lib/pipeline'
import { vectorForCandidate, ensureItemsScored } from '@/lib/pipeline-store'
import { reviewFeature } from '@/lib/review-compose'
import { evaluateHouseStyle } from '@/lib/house-style'
import { toHouseItem } from '@/lib/house-item'
import {
  stylingChecks, tasteChecks, projectChecks, checksPass, blamedPieces, failedChecks, pickScore,
  type LookCheckResult, type LookPiece,
} from '@/lib/review-checks'
import { eyeChecks } from '@/lib/review-eye'
import type { ReviewProject, ReviewProjectLook } from '@/lib/review-projects'

/** One anchor's looks are composed at most this many times before it is left for Chloe. */
export const MAX_PICK_ATTEMPTS = 3
/** How many passing looks MYRA's eye is asked about on each pass (~2p each). */
const EYE_TRIES_PER_PASS = 3
/** Not started with less than this left: an eye check and a draft take ~20s. */
const PICK_RESERVE_MS = 45_000

export interface PickLogEntry {
  status: 'picked' | 'none'
  attempts: number
  look_id?: string | null
  /** Why nothing was picked, or what the pick passed. */
  note?: string
  at: string
  /** What looking cost (3 WAYS, held to a daily limit: lib/ways-spend). */
  pence?: number
}

export interface PickGroup { anchorIndex: number; way: string | null }
export const groupKey = (g: PickGroup) => (g.way ? `${g.anchorIndex}|${g.way}` : String(g.anchorIndex))

export interface AutoPickDeps {
  /**
   * Compose the group again without `exclude`, every look held to `strictGate`
   * as it is built; the group's pending looks are replaced. Returns how many
   * looks came back (0 = nothing could be composed).
   */
  recompose: (exclude: Set<string>, strictGate: (all: any[]) => boolean, attempt: number) => Promise<number>
  /** Make the look a draft and queue its shoot, as MYRA's pick. */
  pick: (lookId: string) => Promise<{ error?: string }>
  /** Whether a piece is from one of the project's own labels (a labels project), for the ranking. */
  ownLabel?: (item: any) => boolean
  /** Judge and report only: nothing is written, picked, scored or composed again. */
  dryRun?: boolean
  /** Skip MYRA's eye in a dry run (no API spend). */
  noEye?: boolean
  deadline?: number
  log?: (line: string) => void
}

interface Judged {
  look: ReviewProjectLook
  pieces: LookPiece[] | null
  checks: LookCheckResult[]
  similarity: number | null
  rank: number
}

const pretty = (k: string) => k.slice(k.indexOf(':') + 1).split('|').join(' + ').replace(/_/g, ' ')

/** Judge one group. 'later' = out of time before it could be finished; ask again on the next run. */
export async function autoPickGroup(admin: any, project: ReviewProject, group: PickGroup, deps: AutoPickDeps): Promise<PickLogEntry | 'later'> {
  const log = deps.log ?? (() => {})
  const now = () => new Date().toISOString()
  const timeLeft = () => (deps.deadline == null ? Infinity : deps.deadline - Date.now())
  const [[styleModel, constraints, approvedVectors], library] = await Promise.all([
    loadAskContext(),
    getReadyAndLiveItems({ allowStale: true }),
  ])
  const rows = new Map<string, any>(library.map((i) => [i.item_id, i]))
  const rowOf = async (id: string) => {
    if (!rows.has(id)) rows.set(id, (await getItem(id)) ?? null)
    return rows.get(id) ?? null
  }
  const skipPairs = hardSkipPairs(styleModel)

  const loadLooks = async (): Promise<ReviewProjectLook[]> => {
    const { data } = await admin.from('review_project_look').select('*')
      .eq('project_id', project.project_id).eq('anchor_index', group.anchorIndex).order('created_at')
    return ((data ?? []) as any[])
      .filter((l) => !group.way || l.way_label === group.way)
      .map((l) => ({ ...l, items: Array.isArray(l.items) ? l.items : [], reasons: Array.isArray(l.reasons) ? l.reasons : [], echoes: Array.isArray(l.echoes) ? l.echoes : [] }))
  }
  /** Every other pick in the project, for variety across it. */
  const loadPicks = async (): Promise<{ itemIds: string[] }[]> => {
    const { data } = await admin.from('review_project_look').select('anchor_index, way_label, anchor_item_id, items')
      .eq('project_id', project.project_id).eq('decision', 'picked')
    return ((data ?? []) as any[])
      .filter((l) => !(l.anchor_index === group.anchorIndex && (!group.way || l.way_label === group.way)))
      .map((l) => ({ itemIds: [String(l.anchor_item_id), ...(Array.isArray(l.items) ? l.items : []).map((i: any) => String(i.item_id))] }))
  }

  const judge = async (look: ReviewProjectLook, picks: { itemIds: string[] }[]): Promise<Judged> => {
    const anchor = await rowOf(look.anchor_item_id)
    const others = await Promise.all(look.items.map(async (i) => ({ item: await rowOf(i.item_id), slot: i.slot })))
    if (!anchor || others.some((o) => !o.item)) {
      return { look, pieces: null, similarity: null, rank: -1, checks: [{ key: 'ready.stock', group: 'ready', label: 'Every piece can be bought today', status: 'fail', note: 'A piece of this look is no longer in the library' }] }
    }
    const pieces: LookPiece[] = [{ item: anchor, slot: slotForItemType(anchor.item_type) }, ...others]
    const entries = pieces.map((p) => ({ item: p.item, slot: slotForItemType(p.item.item_type) }))
    // How close it sits to her yeses: the same vector and gate the Review card shows.
    const vector = vectorForCandidate(entries, deriveOccasionScores(entries), deriveOutfitLevelScores(anchor, entries.slice(1)), deriveSlotScores(entries))
    const features = entries.map((e) => reviewFeature(e.item))
    const gate = confidenceGate({
      vector, approvedVectors, items: features,
      itemIds: entries.map((e) => e.item.item_id),
      itemLabels: entries.map((e) => [e.item.brand?.name, e.item.product_name].filter(Boolean).join(' ')),
      slotByItemId: Object.fromEntries(entries.map((e) => [e.item.item_id, e.slot])),
      band: formalityBand(entries.map((e) => e.item)), constraints, model: styleModel,
    })
    const similarity = approvedVectors.length ? gate.similarity : null
    const house = evaluateHouseStyle(pieces.map((p) => toHouseItem(p.item, p.slot)), { softSkipPairs: skipPairs })
    const houseNotes = [...house.violations, ...house.penalties.filter((p) => p.code !== 'colour.learned_skip')].map((h) => h.message)
    const ejected = pieces.slice(1)
      .filter((p) => (constraints.counts.get(p.item.item_id) ?? 0) >= 1)
      .map((p) => ({ item_id: String(p.item.item_id), label: [p.item.brand?.name, p.item.product_name].filter(Boolean).join(' ') }))
    const checks = [
      ...stylingChecks(pieces),
      ...tasteChecks({ similarity, skippedPairs: violatedSkipPairs(features, skipPairs).map(pretty), ejected, houseNotes }),
      ...projectChecks(pieces, picks),
    ]
    const finish = pieces.filter((p) => p.slot === 'shoe' || p.slot === 'bag')
    const own = deps.ownLabel && finish.length ? finish.filter((p) => deps.ownLabel!(p.item)).length / finish.length : 0
    return { look, pieces, checks, similarity, rank: pickScore({ similarity, coherence: look.score, checks, fromProjectLabels: own }) }
  }
  const save = async (j: Judged) => {
    if (deps.dryRun) return
    await admin.from('review_project_look').update({ checks: j.checks }).eq('look_id', j.look.look_id)
  }

  const exclude = new Set<string>()
  // Pieces the eye has turned a look down for: the next look with the same
  // bag would be turned down the same way, so it is not asked about.
  const eyeBlamed = new Set<string>()
  let scoredAny = false
  let attempts = 0
  let lastWhy = 'No looks to judge'
  for (let attempt = 1; attempt <= MAX_PICK_ATTEMPTS; attempt++) {
    const [all, picks] = await Promise.all([loadLooks(), loadPicks()])
    const already = all.find((l) => l.decision === 'picked')
    if (already) return { status: 'picked', attempts, look_id: already.look_id, note: already.picked_by === 'myra' ? 'MYRA’s pick' : 'You picked one', at: now() }
    const looks = all.filter((l) => l.decision === 'pending')
    if (looks.length === 0) return { status: 'none', attempts, note: all.length ? 'Every look here was skipped' : 'No looks were composed for this anchor', at: now() }
    attempts = attempt

    const judged = await Promise.all(looks.map((l) => judge(l, picks)))
    await Promise.all(judged.map(save))
    const passing = judged.filter((j) => j.pieces && checksPass(j.checks)).sort((a, b) => b.rank - a.rank)
    log(`anchor ${groupKey(group)} · pass ${attempt}: ${passing.length} of ${judged.length} looks through the styling checks`)

    let asked = 0
    for (const cand of passing) {
      if (asked >= EYE_TRIES_PER_PASS) break
      if (cand.pieces!.slice(1).some((p) => eyeBlamed.has(String(p.item.item_id)))) continue
      if (timeLeft() < PICK_RESERVE_MS) return 'later'
      asked++
      // Score what has never been scored, then ask the checks again with real answers.
      if (!deps.dryRun) {
        const scored = await ensureItemsScored(cand.pieces!.map((p) => p.item))
        if (scored.scored.length) scoredAny = true
        // Once anything has been scored, every later look is read again: it
        // may share the piece, and its first reading was of the unscored one.
        if (scoredAny) {
          const again = await judge(cand.look, picks)
          cand.checks = again.checks; cand.rank = again.rank
          if (!checksPass(cand.checks)) { await save(cand); log(`  ${cand.look.look_id.slice(0, 8)} failed once its pieces were scored: ${failedChecks(cand.checks).map((c) => c.note).join('; ')}`); continue }
        }
      }
      if (deps.noEye) { log(`  would ask MYRA’s eye about ${cand.look.look_id.slice(0, 8)} (rank ${cand.rank.toFixed(3)})`); return { status: 'picked', attempts, look_id: cand.look.look_id, note: 'Dry run: passed the styling checks; the eye was not asked', at: now() } }
      const eye = await eyeChecks(cand.pieces!, project.brief)
      cand.checks = [...cand.checks.filter((c) => c.group !== 'eye' && c.key !== 'ready.photo'), ...eye.checks]
      await save(cand)
      if (!eye.ran) return { status: 'none', attempts, note: 'MYRA’s eye could not look at the photos just now, so nothing was picked unchecked', at: now() }
      if (!checksPass(cand.checks)) {
        for (const id of blamedPieces(cand.checks)) if (id !== String(cand.look.anchor_item_id)) eyeBlamed.add(id)
        log(`  eye turned down ${cand.look.look_id.slice(0, 8)}: ${failedChecks(cand.checks).map((c) => c.note).join('; ')}`)
        continue
      }
      const passed = cand.checks.filter((c) => c.status === 'pass').length
      if (deps.dryRun) return { status: 'picked', attempts, look_id: cand.look.look_id, note: `Dry run: passed ${passed} checks`, at: now() }
      const res = await deps.pick(cand.look.look_id)
      // The look passed; making its draft did not. That is not a styling
      // failure, so nothing is composed again and no second draft is tried.
      if (res.error) { log(`  could not make the draft: ${res.error}`); return { status: 'none', attempts, look_id: cand.look.look_id, note: `A look passed every check, but its draft could not be made: ${res.error}`, at: now() } }
      return { status: 'picked', attempts, look_id: cand.look.look_id, note: `Passed ${passed} checks${attempt > 1 ? ` on pass ${attempt}` : ''}`, at: now() }
    }

    // Nothing through: what went wrong most, and which pieces to leave out next time.
    const fails = judged.flatMap((j) => failedChecks(j.checks))
    const tally = new Map<string, { n: number; c: LookCheckResult }>()
    for (const c of fails) tally.set(c.key, { n: (tally.get(c.key)?.n ?? 0) + 1, c })
    const worst = Array.from(tally.values()).sort((a, b) => b.n - a.n)[0]
    if (worst) lastWhy = `${worst.c.label}: ${worst.c.note ?? 'failed'}`
    for (const j of judged) for (const id of blamedPieces(j.checks)) if (id !== String(j.look.anchor_item_id)) exclude.add(id)

    if (attempt >= MAX_PICK_ATTEMPTS || deps.dryRun) break
    if (timeLeft() < PICK_RESERVE_MS * 2) return 'later'
    const strictGate = (allItems: any[]) => {
      const pieces = allItems.map((item) => ({ item, slot: slotForItemType(item.item_type) }))
      // A pairing she usually skips is not composed a second time either.
      if (violatedSkipPairs(pieces.map((p) => reviewFeature(p.item)), skipPairs).length) return false
      return checksPass(stylingChecks(pieces)) && checksPass(projectChecks(pieces, picks))
    }
    const n = await deps.recompose(exclude, strictGate, attempt + 1)
    log(`  nothing passed (${lastWhy}) — composed again without ${exclude.size} piece${exclude.size === 1 ? '' : 's'}: ${n} new look${n === 1 ? '' : 's'}`)
    if (n === 0) { lastWhy = `${lastWhy} — and nothing else could be composed for this anchor`; break }
  }
  return { status: 'none', attempts, note: lastWhy, at: now() }
}

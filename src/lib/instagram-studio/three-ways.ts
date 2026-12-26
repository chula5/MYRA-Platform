// INSTAGRAM STUDIO — 3 WAYS: one piece, three occasions, one post; several at a time.
//
// Chloe, 2026-12-24: "have like themes and maybe just create outfits for this theme like on a
// tab and create the posts and then I can like bulk schedule them throughout days… also have an
// option as like the occasions for each outfit".
//
// A run is an Outfit Review project (kind three_ways) whose plan already names its hero pieces
// and their occasions, so the composing, the photographs and the outfit pages are the ones that
// exist. Each hero is a post: three outfits, one an occasion, photographed on Higgsfield, laid
// out on the look sheet. An outfit chosen here is a draft, not a yes: it teaches nothing and
// reaches no member (pickReviewLook as 'myra').

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { getReadyAndLiveItems } from '@/lib/admin-queries'
import { composeFromAsk } from '@/app/admin/composer/ask-actions'
import { newestFirst } from '@/lib/review-brand-brief'
import { reviewAnchorKind } from '@/lib/review-compose'
import { sellable } from '@/lib/stock-sellable'
import { canShootHere, copyReviewLook, createReviewProject, editReviewLook, getReviewLook, pickReviewLook, restoreReviewLook, skipReviewLook, regenerateWays, reshootReviewLook, setAsideLooks, type ReviewProject } from '@/lib/review-projects'
import type { ReviewItem } from '@/app/admin/outfit-review/actions'
import { misfiled, occasionLabel, stylingFor } from '@/lib/occasion-styling'
import { isSecondHand } from '@/lib/second-hand'
import type { PhotoPiece } from '@/lib/review-photos'
import { createLayoutPost, deletePost } from './store'
import type { PostImage } from './types'
import { waysTitle } from './layouts'
import { findPieces } from './ways-search'
import { recordStyleDecision } from '@/lib/style-brain-store'
import { getItem } from '@/lib/admin-queries'
import { reviewFeature } from '@/lib/review-compose'
import { DAY_LIMIT_PENCE, penceToday } from '@/lib/ways-spend'
import { WALL_MOST, WAYS_LAYOUTS, WAYS_MOST, WAYS_PLAIN, occasionsFor, ofKind, wallOrder, byLabel, chosenLook, madeInstead, madeWith, type WaysFound, type WaysLayout, type WaysLook, type WaysPost, type WaysUndo, type WaysRun, type WaysState } from './ways-themes'

const db = () => createAdminClient() as any
const RUNS = 30

/** A piece three outfits can be built around: clothes, in the shops, with a price, not a pre-loved one-off. */
const heroable = (i: any) => Number(i.price_gbp) > 0 && sellable(i) && !isSecondHand(i) && !misfiled(i) && !!reviewAnchorKind(i.item_type)

/** Every piece already styled three ways here. */
async function styledBefore(): Promise<Set<string>> {
  const { data } = await db().from('review_project').select('plan').eq('kind', 'three_ways').order('created_at', { ascending: false }).limit(60)
  return new Set(((data ?? []) as any[]).flatMap((p) => (Array.isArray(p.plan) ? p.plan : [])).filter((s: any) => s?.occasions).map((s: any) => String(s.anchorId)))
}

const notABag = (i: any) => !/\b(?:clutch|bag|handbag|tote|purse)s?\b/i.test(String(i.product_name ?? ''))
const asFound = (i: any, before: Set<string>): WaysFound => ({ item_id: String(i.item_id), image_url: String(i.image_url ?? ''), name: String(i.product_name ?? '').replace(/<[^>]*>/g, '').trim(), brand: i.brand?.name ?? null, price: `£${Math.round(Number(i.price_gbp)).toLocaleString('en-GB')}`, slot: String(i.item_type), styled: before.has(String(i.item_id)) })

/** The wall: pieces to tap, newest first, her labels every other one, nothing that has had its post. */
export async function wallWays(kind: string, from: number, most = 120): Promise<{ found: WaysFound[]; more: boolean; note?: string }> {
  const [library, before] = await Promise.all([getReadyAndLiveItems({ allowStale: true }), styledBefore()])
  if (!library.length) return { found: [], more: false, note: 'The library did not load. Try again in a moment' }
  const names = new Set<string>()
  const right = (library as any[]).filter((i) => i.image_url && ofKind(String(i.item_type), kind) && !before.has(String(i.item_id)) && heroable(i) && notABag(i))
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    // The same piece in five colours is one tile.
    .filter((i) => { const k = `${i.brand?.name}|${String(i.product_name).toLowerCase().split(/ - | in /)[0].trim()}`; if (names.has(k)) return false; names.add(k); return true })
  const row = new Map((library as any[]).map((i) => [String(i.item_id), i]))
  const featured = new Set(Array.from(before).map((id) => String(row.get(id)?.brand?.name ?? '').toLowerCase()).filter(Boolean))
  const order = wallOrder(right, featured)
  return { found: order.slice(from, from + most).map((i) => asFound(i, before)), more: order.length > from + most }
}

/** What she typed, as pieces to choose from. */
export async function searchWays(q: string, most = 24): Promise<{ found: WaysFound[]; note?: string }> {
  const [library, before] = await Promise.all([getReadyAndLiveItems({ allowStale: true }), styledBefore()])
  if (!library.length) return { found: [], note: 'The library did not load. Try again in a moment' }
  const { items, label } = findPieces(library.filter((i: any) => heroable(i) && notABag(i)) as any[], q, most)
  if (items.length) return { note: label ? `MYRA has nothing like that from ${label} to build around. These are its other pieces` : undefined, found: items.map((i) => asFound(i, before)) }
  const other = findPieces(library as any[], q, 1).items[0]
  return { found: [], note: !other ? `Nothing in MYRA matches “${q}”` : reviewAnchorKind(other.item_type) ? `MYRA has “${q}”, but none that can be bought new right now` : 'MYRA builds three outfits around clothes, not a bag, shoes or jewellery' }
}

/** The pieces the posts are about: in the shops (not a pre-loved one-off a follower cannot buy), newest first, a brand once where there is choice, none used before. */
async function heroesFor(ask: string, count: number): Promise<{ ids: string[]; error?: string }> {
  const [res, library, used] = await Promise.all([
    composeFromAsk(ask, null, { surface: 'review', alternatives: 80 }),
    getReadyAndLiveItems({ allowStale: true }),
    styledBefore(),
  ])
  if (!library.length) return { ids: [], error: 'The library did not load. Try again in a moment' }
  if (res.error || !res.anchor) return { ids: [], error: `MYRA found no “${ask}” in the library` }
  const row = new Map(library.map((i: any) => [i.item_id, i]))
  const found = [res.anchor.item_id, ...(res.anchorAlternatives ?? []).map((a) => a.item_id)]
    .map((id) => row.get(id) as any)
    .filter((i) => i && heroable(i) && !used.has(i.item_id))
  const featured = new Set(Array.from(used).map((id) => String((row.get(id) as any)?.brand?.name ?? '').toLowerCase()).filter(Boolean))
  const order = byLabel(newestFirst(found), featured)
  const brands = new Set<string>(), first: any[] = [], rest: any[] = []
  for (const i of order) { const b = String(i.brand?.name ?? i.item_id); (brands.has(b) ? rest : first).push(i); brands.add(b) }
  const ids = [...first, ...rest].slice(0, count).map((i) => String(i.item_id))
  return ids.length ? { ids } : { ids, error: `Every “${ask}” in the library has had its post, or cannot be bought` }
}

/** Start a run: `count` pieces, each to be styled for the three occasions. */
export async function startWays(input: { title: string; ask: string; occasions: string[]; mood?: string | null; count: number; /** The pieces she chose herself. */ itemIds?: string[]; hold?: boolean }): Promise<{ projectId?: string; error?: string }> {
  const ask = input.ask.replace(/\s+/g, ' ').trim().slice(0, 80)
  // Three looks for the same sort of day carry no occasions (she, of three party looks: "it does
  // not really make sense to have the occasions").
  const mood = typeof input.mood === 'string' ? occasionLabel(input.mood) : null
  const occasions = mood !== null ? WAYS_PLAIN : input.occasions.map(occasionLabel).filter(Boolean)
  // Left to MYRA: each piece for what it can honestly do.
  const each = !occasions.length && !!input.itemIds?.length
  if (!ask) return { error: 'Say which piece' }
  if (!each && (occasions.length !== 3 || new Set(occasions).size !== 3)) return { error: 'Choose three different occasions' }
  const unknown = (mood !== null ? [mood].filter(Boolean) : occasions).find((o) => !stylingFor(o))
  if (unknown) return { error: `MYRA does not know how to dress for “${unknown.toLowerCase()}” yet. Choose one from the list` }
  const chosen = Array.from(new Set(input.itemIds ?? [])).slice(0, WALL_MOST)
  let title = input.title.trim() || ask
  let ids: string[]
  const own = new Map<string, string[]>()
  if (chosen.length) {
    const row = new Map((await getReadyAndLiveItems({ allowStale: true })).map((i: any) => [String(i.item_id), i]))
    ids = chosen.filter((id) => { const i = row.get(id); return i && heroable(i) })
    if (ids.length < chosen.length) return { error: 'One of those pieces can no longer be bought. Search again' }
    if (each) for (const id of ids) own.set(id, occasionsFor(row.get(id) as any).map(occasionLabel))
    const one = ids.length === 1 ? row.get(ids[0]) as any : null
    if (one) title = `${one.brand?.name ?? ''} ${String(one.product_name).replace(/<[^>]*>/g, '')}`.trim().slice(0, 70)
  } else {
    const found = await heroesFor(ask, Math.min(WAYS_MOST, Math.max(1, Math.round(input.count) || 1)))
    if (found.error) return { error: found.error }
    ids = found.ids
  }
  const made = await createReviewProject({
    brief: ask, kind: 'three_ways', title: `${title} · 3 ways`, hold: input.hold,
    plan: ids.map((anchorId) => ({ anchorId, ask: null, occasions: own.get(anchorId) ?? occasions, ...(mood !== null ? { mood } : {}), ...(each ? { auto: true } : {}) })),
  })
  return made.project ? { projectId: made.project.project_id } : { error: made.error }
}

const piece = (p: any, slot: string): PhotoPiece | null => (p?.image_url ? { item_id: String(p.item_id ?? ''), image_url: String(p.image_url), name: String(p.product_name ?? '').replace(/<[^>]*>/g, '').trim(), brand: p.brand_name ?? null, price: String(p.price ?? ''), slot } : null)
const occasionsOf = (p: Pick<ReviewProject, 'plan'>, index = 0): string[] => (Array.isArray(p.plan) ? p.plan[index]?.occasions ?? [] : [])

export async function listWays(only?: string): Promise<WaysState> {
  const shootsHere = canShootHere()
  let q = db().from('review_project').select('project_id, title, status, error, plan, anchors_total, anchors_tried, created_at, pick_log').eq('kind', 'three_ways')
  q = only ? q.eq('project_id', only) : q.order('created_at', { ascending: false }).limit(60)
  const { data: projects, error } = await q
  if (error) return { runs: [], shootsHere, error: error.message }
  const runs = ((projects ?? []) as any[]).filter((p) => occasionsOf(p).length === 3).slice(0, RUNS)
  if (!runs.length) return { runs: [], shootsHere }
  const ids = runs.map((p) => p.project_id)
  const [{ data: looks, error: lookError }, { data: posts }] = await Promise.all([
    db().from('review_project_look').select('look_id, project_id, anchor_index, anchor, way_label, items, decision, shoot_status, shoot_url, shoot_error, picked_at, score, checks').in('project_id', ids).neq('decision', 'skipped').order('score', { ascending: false }).limit(1000),
    db().from('instagram_post').select('post_id, project_id, images, status').in('project_id', ids),
  ])
  if (lookError) return { runs: [], shootsHere, error: lookError.message }
  const madeOf = ((posts ?? []) as any[]).map((p) => ({ postId: String(p.post_id), posted: p.status === 'posted' || p.status === 'posting', layout: String((p.images ?? []).find((i: any) => i?.layout?.photos?.length)?.layout?.layout ?? ''), photos: ((p.images ?? []) as any[]).flatMap((i) => (i?.layout?.photos ?? []) as string[]) }))
  return {
    shootsHere,
    spent: { pence: penceToday(((projects ?? []) as any[]).map((p) => p.pick_log)), limit: DAY_LIMIT_PENCE },
    runs: runs.map((p): WaysRun => {
      const mine = ((looks ?? []) as any[]).filter((l) => l.project_id === p.project_id)
      const cards: WaysPost[] = []
      const posted = new Set(((posts ?? []) as any[]).filter((x) => x.project_id === p.project_id).flatMap((x) => ((x.images ?? []) as any[]).flatMap((i) => (i?.layout?.photos ?? []) as string[])))
      for (const index of Array.from(new Set(mine.map((l) => Number(l.anchor_index)))).sort((a, b) => a - b)) {
        const rows = mine.filter((l) => Number(l.anchor_index) === index)
        const hero = piece(rows[0].anchor, 'anchor')
        if (!hero) continue
        const occasions = occasionsOf(p, index)
        if (occasions.length !== 3) continue
        const ways = occasions.map((occasion) => ({
          occasion,
          looks: rows.filter((l) => l.way_label === occasion)
            // The outfit in the post leads, then the one chosen last, then the others as MYRA ranked them.
            .sort((a, b) => Number(posted.has(b.shoot_url)) - Number(posted.has(a.shoot_url)) || String(b.picked_at ?? '').localeCompare(String(a.picked_at ?? '')))
            .map((l): WaysLook => ({
              lookId: String(l.look_id), chosen: l.decision === 'picked', photo: l.shoot_url ?? null,
              shooting: l.shoot_status === 'queued' || l.shoot_status === 'running', shootError: l.shoot_status === 'failed' ? String(l.shoot_error ?? 'No photograph came back') : null, checked: Array.isArray(l.checks) && l.checks.length > 0 && l.checks.every((c: any) => c?.status !== 'fail'),
              pieces: [hero, ...(Array.isArray(l.items) ? l.items : []).map((i: any) => piece(i, String(i?.slot ?? '')))].filter((x): x is PhotoPiece => !!x),
            })),
        }))
        // With no occasions any outfit can be any way, so each flicks through them all, its own first.
        if (occasions.every((o) => WAYS_PLAIN.includes(o))) {
          const own = ways.map((w) => w.looks)
          ways.forEach((w, i) => { w.looks = [...own[i], ...own.filter((_, n) => n !== i).flat()] })
        }
        const project = String(p.title).replace(/ · 3 ways$/i, '').toUpperCase()
        // A name given to the one piece ("The red velvet jacket") is its name on the post too.
        const named = (Array.isArray(p.plan) ? p.plan.length : 0) === 1 && /^THE /.test(project) ? project : waysTitle(hero)
        cards.push({
          key: `${p.project_id}:${index}`, projectId: String(p.project_id), index, piece: hero, ways,
          // "THE SKIRT" says less than the theme it was found for.
          title: named === 'ONE PIECE' || !/ .* /.test(named) ? project : named,
          made: madeOf.filter((m) => ways.every((w) => w.looks.some((l) => l.photo && m.photos.includes(l.photo)))),
        })
      }
      return { projectId: String(p.project_id), title: String(p.title).replace(/ · 3 ways$/i, '').toUpperCase(), status: String(p.status), error: p.error ?? null, createdAt: String(p.created_at), planned: Number(p.anchors_total ?? 0), tried: Number(p.anchors_tried ?? 0), notes: Object.entries((p.pick_log ?? {}) as Record<string, any>).filter(([k, e]) => /^\d+$/.test(k) && e?.status === 'none' && e?.note).map(([, e]) => String(e.note)), posts: cards }
    }),
  }
}

/** Ask for the photographs of these outfits; one that failed is taken again. */
export async function photographWays(lookIds: string[]): Promise<{ asked: number; error?: string }> {
  const ids = Array.from(new Set(lookIds)).slice(0, WAYS_MOST * 6)
  const { data } = await db().from('review_project_look').select('look_id, decision, shoot_status, shoot_url').in('look_id', ids)
  let asked = 0
  let error: string | undefined
  for (const id of ids) {
    const l = ((data ?? []) as any[]).find((x) => x.look_id === id)
    if (!l) { error = 'One of those outfits is no longer there'; continue }
    if (l.shoot_status === 'queued' || l.shoot_status === 'running') continue
    if (l.decision === 'picked' && l.shoot_status === 'done' && l.shoot_url) continue
    const r = l.decision === 'picked' ? await reshootReviewLook(id) : await pickReviewLook(id, 'myra')
    if (r.error) error = r.error
    else asked++
  }
  return { asked, error }
}

/** Swap, add or take out a piece. An outfit already photographed keeps its pieces and its photograph: the change is a new outfit beside it. */
export async function changeWaysLook(lookId: string, change: { out?: string; in?: ReviewItem }): Promise<{ lookId?: string; undo?: WaysUndo; error?: string }> {
  const look = await getReviewLook(lookId)
  if (!look) return { error: 'That outfit is no longer there' }
  const at = change.out ? look.items.findIndex((i) => i.item_id === change.out) : -1
  if (change.out && at < 0) return { error: 'That piece is no longer in the outfit' }
  if (change.in && [look.anchor_item_id, ...look.items.map((i) => i.item_id)].includes(change.in.item_id)) return { error: 'That piece is already in the outfit' }
  const items = change.in ? (at >= 0 ? look.items.map((i, n) => (n === at ? change.in! : i)) : [...look.items, change.in]) : look.items.filter((_, n) => n !== at)
  if (!change.in && at < 0) return { error: 'Nothing was changed' }
  if (!items.length) return { error: 'An outfit needs at least one piece beside the one the post is about' }
  let id = lookId
  if (look.decision === 'picked') {
    const copy = await copyReviewLook(lookId)
    if (!copy.look) return { error: copy.error }
    id = copy.look.look_id
  }
  const { error } = await editReviewLook(id, items)
  if (error) { if (id !== lookId) await setAsideLooks([id]); return { error } }
  return { lookId: id, undo: id === lookId ? { lookId, items: look.items } : { drop: [id] } }
}

/** Other outfits for one way of a piece, or for all three. */
export async function regenerate(projectId: string, index: number, way: string | null): Promise<{ show?: Record<string, string>; undo?: WaysUndo; error?: string }> {
  const r = await regenerateWays(projectId, index, way)
  if (r.error) return { error: r.error }
  const show: Record<string, string> = {}
  for (const f of r.fresh) show[f.way] ??= f.lookId
  return { show, undo: { drop: r.fresh.map((f) => f.lookId), bring: r.aside } }
}

/** NOT THIS ONE: the outfit goes, and what MYRA learns from it shapes the next ones (as SKIP does in Outfit Review). */
export async function refuseWaysLook(lookId: string): Promise<{ undo?: WaysUndo; error?: string }> {
  const look = await getReviewLook(lookId)
  if (!look) return { error: 'That outfit is no longer there' }
  if (look.shoot_url) {
    const { data } = await db().from('instagram_post').select('images').eq('project_id', look.project_id)
    if (((data ?? []) as any[]).some((p) => ((p.images ?? []) as any[]).some((i) => (i?.layout?.photos ?? []).includes(look.shoot_url)))) return { error: 'That outfit is in a post. Put another in the post first' }
  }
  const r = await skipReviewLook(lookId)
  if (r.error) return { error: r.error }
  // One already sent to be photographed has lost its draft, so it cannot come back as it was.
  return { undo: look.decision === 'pending' ? { restore: lookId } : undefined }
}

/** The outfits of a post she made are her yes: the Style Brain learns them, and no member is sent anything. */
async function learnFromPost(lookIds: string[]): Promise<void> {
  for (const id of lookIds) {
    const look = await getReviewLook(id)
    if (!look || look.confirmed_at) continue
    const rows = (await Promise.all([look.anchor_item_id, ...look.items.map((i) => i.item_id)].map((x) => getItem(x)))).filter(Boolean) as any[]
    if (rows.length > 1) await recordStyleDecision({ items: rows.map((r) => reviewFeature(r)), decision: 'approve', source: 'review', anchorItemId: look.anchor_item_id, itemIds: rows.map((r) => r.item_id), baseScore: look.score ?? null })
  }
}

export async function undoWays(undo: WaysUndo): Promise<{ error?: string }> {
  if (undo.restore) return { error: (await restoreReviewLook(undo.restore)).error }
  if (undo.lookId && undo.items?.length) return { error: (await editReviewLook(undo.lookId, undo.items)).error }
  // One photographed since is kept: only outfits nobody chose are taken away.
  if (undo.bring?.length) await setAsideLooks(undo.bring, true)
  if (undo.drop?.length) await setAsideLooks(undo.drop)
  return {}
}

/** The post: a piece's three photographed outfits in the template chosen; the look sheet carries the occasions. */
export async function makeWaysPost(projectId: string, index: number, lookIds: string[] = [], template = 'ways-sheet', instead?: string): Promise<{ postId?: string; error?: string }> {
  const run = (await listWays(projectId)).runs[0]
  const card = run?.posts.find((p) => p.index === index)
  if (!card) return { error: 'Those outfits are no longer there' }
  const layout: WaysLayout = WAYS_LAYOUTS.find((l) => l === template) ?? 'ways-sheet'
  // The outfits come in the order of the ways.
  const shot = card.ways.map((w, i) => chosenLook(w.looks, w.looks.find((l) => l.lookId === lookIds[i])?.lookId))
  if (shot.some((l) => !l?.photo)) return { error: 'One of the three is not photographed yet' }
  const already = madeWith(card, shot.map((l) => l!.photo), layout)
  if (already) return { postId: already }
  const old = instead && madeInstead(card, shot.map((l) => l!.photo), layout) === instead ? instead : null
  const was = old ? (await db().from('instagram_post').select('images').eq('post_id', old).maybeSingle()).data?.images as PostImage[] | undefined : undefined
  const isWays = (s: PostImage) => WAYS_LAYOUTS.some((l) => l === s.layout?.layout)
  const made = await createLayoutPost({
    layout: { layout, title: was?.find(isWays)?.layout?.title || card.title, captions: layout !== 'ways-sheet' ? [] : card.ways.map((w) => (WAYS_PLAIN.includes(w.occasion) ? '' : w.occasion)) },
    photos: shot.map((l) => ({ lookId: l!.lookId, url: l!.photo! })),
  })
  const inPost = new Set(card.made.flatMap((m) => m.photos))
  if (made.postId) await learnFromPost(shot.filter((l) => !inPost.has(l!.photo!)).map((l) => l!.lookId)).catch((err) => console.error('[three-ways] learn', err))
  if (!old || !was || !made.postId) return made
  // Other outfits in a post she already has: that post changes, keeping its place, its time and its other slides.
  const { data: fresh } = await db().from('instagram_post').select('images, pieces, caption, photo_url').eq('post_id', made.postId).maybeSingle()
  const images = fresh ? was.map((s) => (isWays(s) ? fresh.images[0] : s)) : null
  const { data: put } = images
    ? await db().from('instagram_post').update({ images, pieces: fresh.pieces, caption: fresh.caption, photo_url: fresh.photo_url, error: null, updated_at: new Date().toISOString() })
      .eq('post_id', old).not('status', 'in', '(posted,posting)').select('post_id')
    : { data: null }
  if (!put?.length) return { ...made, error: 'The post could not be changed, so a new one was made beside it' }
  await deletePost(made.postId)
  return { postId: old }
}

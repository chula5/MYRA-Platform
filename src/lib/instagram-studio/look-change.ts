// INSTAGRAM STUDIO — one outfit inside a post, changed.
//
// Chloe, 2026-12-23, of a post made from eleven outfit photographs: "this post is so nearly
// there, I just don't like this outfit, it is badly made… enable the ability to adjust one
// outfit and reshoot."
//
// A ready template's slide keeps the photographs it was drawn from (PostLayout.photos). Each
// is a take of an Outfit Review look. For one of them she can:
//   SWAP     put another photograph in its place (store.setLayoutPhoto), drawn again at once
//   RETAKE   another photograph of the same pieces (review-projects.reshootReviewLook)
//   ADJUST   other pieces, then a new photograph (review-projects.restyleReviewLook)
// A new photograph is taken by the shoot queue, which runs only on a machine that has the
// Higgsfield CLI (her Mac); the page waits for it and offers it for the slide when it lands.
// This file reads a photograph's look; the changes themselves live with the looks and the posts.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import type { ReviewItem } from '@/app/admin/outfit-review/actions'

const db = () => createAdminClient() as any
/** Higgsfield takes are kept under the higgsfield-shoots folder on Cloudinary. */
const isShoot = (u: unknown): u is string => typeof u === 'string' && /\/higgsfield-shoots\//.test(u)
const plain = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
/** A take is named for the outfit it is of: shoot-<outfit id>-<when>. */
const outfitInPhoto = (url: string): string | null => url.match(/\/shoot-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-\d+\.[a-z]+$/i)?.[1] ?? null
const LOOK_COLS = 'look_id, project_id, anchor_item_id, anchor, items, decision, outfit_id, shoot_status, shoot_url, shoot_error'

export interface SlideLookPiece { item_id: string; slot: string; brand: string | null; name: string; image: string; price: string }
export interface SlideLook {
  lookId: string
  projectId: string
  /** The piece the look is built around: it stays. */
  anchor: SlideLookPiece
  /** The others, as Outfit Review keeps them, so a change can be sent straight back. */
  items: ReviewItem[]
  /** A photograph is queued or being taken. */
  shooting: boolean
  /** MYRA's check turned the last take down; it is still shown for her own eye. */
  refused: string | null
  /** The newest take, when one has landed. */
  latest: string | null
  /** Every take there is of this look, newest first. */
  takes: string[]
}

async function shape(row: any): Promise<SlideLook> {
  const { data: outfit } = row.outfit_id ? await db().from('outfit').select('image_url, additional_images').eq('outfit_id', row.outfit_id).maybeSingle() : { data: null }
  const kept: string[] = [outfit?.image_url, ...(Array.isArray(outfit?.additional_images) ? outfit.additional_images : [])].filter(isShoot)
  const shooting = row.shoot_status === 'queued' || row.shoot_status === 'running'
  const latest = !shooting && isShoot(row.shoot_url) ? row.shoot_url : null
  const takes = Array.from(new Set([...(latest ? [latest] : []), ...kept.slice().reverse()]))
  const a = row.anchor ?? {}
  return {
    lookId: String(row.look_id), projectId: String(row.project_id),
    anchor: { item_id: String(row.anchor_item_id ?? a.item_id ?? ''), slot: 'anchor', brand: a.brand_name ?? null, name: plain(a.product_name), image: String(a.image_url ?? ''), price: String(a.price ?? '') },
    items: (Array.isArray(row.items) ? row.items : []).map((i: any) => ({ ...i, product_name: plain(i?.product_name) })),
    shooting, refused: row.shoot_status === 'failed' ? String(row.shoot_error ?? 'MYRA\u2019s check turned the photograph down') : null, latest, takes,
  }
}

/**
 * Before a look is photographed again or adjusted, the photograph it has now is put with its
 * outfit's takes if it is not there already (early takes were kept on the look alone), so a
 * post still showing it can find its way back to the look.
 */
export async function keepTake(lookId: string): Promise<void> {
  const admin = db()
  const { data: l } = await admin.from('review_project_look').select('outfit_id, shoot_url').eq('look_id', lookId).maybeSingle()
  if (!l?.outfit_id || !isShoot(l.shoot_url)) return
  const { data: o } = await admin.from('outfit').select('image_url, additional_images').eq('outfit_id', l.outfit_id).maybeSingle()
  if (!o) return
  const kept: string[] = Array.isArray(o.additional_images) ? o.additional_images : []
  if (o.image_url === l.shoot_url || kept.includes(l.shoot_url)) return
  // Before the newest, which stays last: the last take is the one shown when a check refuses.
  await admin.from('outfit').update({ additional_images: [...kept.slice(0, -1), l.shoot_url, ...kept.slice(-1)] }).eq('outfit_id', l.outfit_id)
}

export async function lookNow(lookId: string): Promise<SlideLook | null> {
  if (!lookId) return null
  const { data } = await db().from('review_project_look').select(LOOK_COLS).eq('look_id', lookId).maybeSingle()
  return data ? shape(data) : null
}

/**
 * The pieces each photograph shows, by the outfit it was taken of: what a post should stop
 * naming when a photograph leaves it. (Not the look's pieces now: an adjusted look has others.)
 * A photograph whose address names no outfit is left out.
 */
export async function piecesInPhotos(urls: string[]): Promise<Map<string, string[]>> {
  const of = new Map<string, string>()
  for (const u of urls) { const id = outfitInPhoto(u); if (id) of.set(u, id) }
  const out = new Map<string, string[]>()
  if (!of.size) return out
  // A hundred outfits at a time: a month of posts is past the thousand rows one answer holds.
  const ids = Array.from(new Set(of.values()))
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, n) => db().from('outfit_item').select('outfit_id, item_id').in('outfit_id', ids.slice(n * 100, (n + 1) * 100))))
  const data = parts.flatMap((p: any) => p.data ?? [])
  of.forEach((id, u) => out.set(u, data.filter((r: any) => r.outfit_id === id).map((r: any) => String(r.item_id))))
  return out
}

/** The look a photograph is a take of; null when it is not one of a project's photographs. */
export async function lookOfPhoto(url: string): Promise<SlideLook | null> {
  if (!isShoot(url)) return null
  const admin = db()
  const { data: direct } = await admin.from('review_project_look').select(LOOK_COLS).eq('shoot_url', url).eq('decision', 'picked').limit(1)
  if (direct?.[0]) return shape(direct[0])
  // An earlier take. A take is named for the outfit it is of (shoot-<outfit id>-<when>);
  // failing that, it is looked for among the takes the outfits keep.
  let outfitId = outfitInPhoto(url)
  if (!outfitId) {
    const [{ data: shown }, { data: kept }] = await Promise.all([
      admin.from('outfit').select('outfit_id').eq('image_url', url).limit(1),
      admin.from('outfit').select('outfit_id').contains('additional_images', [url]).limit(1),
    ])
    outfitId = shown?.[0]?.outfit_id ?? kept?.[0]?.outfit_id ?? null
  }
  if (!outfitId) return null
  const { data: byOutfit } = await admin.from('review_project_look').select(LOOK_COLS).eq('outfit_id', outfitId).eq('decision', 'picked').limit(1)
  if (byOutfit?.[0]) return shape(byOutfit[0])
  // The look has been adjusted since: this photograph is of the draft it had before. The
  // old draft still says which Outfit Project it was filed under and which pieces it held.
  // A project can hold several picked looks built around the same piece, so the look is
  // the one that still shares the most of the others with the old draft; when that does not
  // single one out (every piece was changed), the page's own memory of it is the fallback.
  const [{ data: old }, { data: held }] = await Promise.all([
    admin.from('outfit').select('project_id').eq('outfit_id', outfitId).maybeSingle(),
    admin.from('outfit_item').select('item_id, sort_order').eq('outfit_id', outfitId).order('sort_order'),
  ])
  const pieces: string[] = (held ?? []).map((r: any) => r.item_id).filter(Boolean)
  if (!old?.project_id || pieces.length < 2) return null
  const { data: homes } = await admin.from('review_project').select('project_id').eq('admin_project_id', old.project_id)
  const projects = (homes ?? []).map((r: any) => r.project_id)
  if (!projects.length) return null
  const { data: since } = await admin.from('review_project_look').select(LOOK_COLS).in('project_id', projects).eq('anchor_item_id', pieces[0]).eq('decision', 'picked').limit(20)
  const others = new Set(pieces.slice(1))
  const shared = (since ?? [])
    .map((row: any) => ({ row, n: (Array.isArray(row.items) ? row.items : []).filter((i: any) => others.has(i?.item_id)).length }))
    .sort((a: any, b: any) => b.n - a.n)
  if (!shared.length || shared[0].n === 0 || (shared[1] && shared[1].n === shared[0].n)) return null
  return shape(shared[0].row)
}

// WAYS TO WEAR IT — the memory (migration 0094).
//
// Every look MYRA builds around a piece for a member and passes through its
// eye is kept here, so the second tap on that piece anywhere in the app is
// instant and costs nothing. Rows die when a piece in them stops being
// sellable: the stock sentinel marks them, and a read drops any it finds on
// sight. Nothing in here resolves a session — the server actions do that and
// hand in the member id.

import 'server-only'
import {
  WAYS, idsOf, signatureOf, sellableWays, orderWays, toStyledLook,
  type StyledWayRow, type StyledWayLook, type WayMode, type WaySource, type WayVerdict,
} from '@/lib/styled-ways-core'
import type { LookItem } from '@/lib/pilot-stylist'

export type { StyledWayLook, WayMode } from '@/lib/styled-ways-core'
export { WAYS } from '@/lib/styled-ways-core'

const COLS = 'styled_way_id, member_id, hero_item_id, mode, items, item_ids, items_signature, verdict, confidence, why, occasion_id, occasion_label, source, judged_at, stale, image_url, reaction, saved_look_id'

export interface WayToSave {
  items: LookItem[]
  why: string
  verdict: WayVerdict
  confidence?: number | null
  occasion_id?: string | null
  occasion_label?: string | null
}

/**
 * The fresh ways around one piece, best first, at most WAYS. Any whose pieces
 * can no longer be bought are retired as they are found, so a sold-out look
 * is never shown even before the sentinel's next pass.
 */
export async function getStyledWays(
  admin: any,
  memberId: string,
  heroId: string,
  mode: WayMode = 'blend',
  opts: { limit?: number } = {},
): Promise<StyledWayLook[]> {
  const { data, error } = await admin.from('styled_way').select(COLS)
    .eq('member_id', memberId).eq('hero_item_id', heroId).eq('mode', mode).eq('stale', false)
    .order('judged_at', { ascending: false }).limit(24)
  if (error) {
    if (/styled_way/.test(error.message)) throw new Error('Run migration 0094 in Supabase first')
    throw new Error(error.message)
  }
  const rows = (data ?? []) as StyledWayRow[]
  if (!rows.length) return []

  const ids = Array.from(new Set(rows.flatMap((r) => r.item_ids)))
  const { data: items } = await admin.from('item').select('item_id, stock_status, status').in('item_id', ids)
  const stock = new Map<string, { stock_status: string | null; status: string | null }>(
    ((items ?? []) as any[]).map((i) => [i.item_id, { stock_status: i.stock_status ?? null, status: i.status ?? null }]),
  )
  const { keep, dead } = sellableWays(rows, stock)
  if (dead.length) {
    // Retire what died, by row — the reason names the piece that killed it.
    await Promise.all(dead.map((d) =>
      admin.from('styled_way').update({ stale: true, stale_reason: `${d.reason}:${d.itemId}` }).eq('styled_way_id', d.row.styled_way_id),
    )).catch(() => { /* a failed retire only means the next read tries again */ })
  }
  return orderWays(keep).slice(0, opts.limit ?? WAYS).map(toStyledLook)
}

/**
 * SHARED WAYS (Chloe, 2026-12-04: "as more users are on the site the app will
 * benefit from model images having already been styled"). When she has fewer
 * than WAYS outfits of her own for a piece, outfits MYRA already judged AND
 * shot on the model for the same piece, for another member, are copied onto
 * her shelf as her own rows — so she can react, save and teach with them, and
 * never waits on a composer for a piece someone has already been styled in.
 * Never a way that holds anyone's owned piece (their wardrobe is theirs), and
 * only while every piece can still be bought. Returns how many were added.
 */
export async function adoptSharedWays(admin: any, memberId: string, heroId: string, mode: WayMode = 'blend', want: number = WAYS): Promise<number> {
  if (want <= 0) return 0
  const { data } = await admin.from('styled_way').select(COLS)
    .eq('hero_item_id', heroId).eq('mode', mode).eq('stale', false).neq('member_id', memberId)
    .not('image_url', 'is', null).order('judged_at', { ascending: false }).limit(16)
  const rows = ((data ?? []) as StyledWayRow[]).filter((r) => !(r.items ?? []).some((i: any) => i?.owned))
  if (!rows.length) return 0
  const ids = Array.from(new Set(rows.flatMap((r) => r.item_ids)))
  const { data: items } = await admin.from('item').select('item_id, stock_status, status, ownership').in('item_id', ids)
  const facts = ((items ?? []) as any[])
  const owned = new Set(facts.filter((i) => i.ownership === 'owned').map((i) => i.item_id))
  const stock = new Map<string, { stock_status: string | null; status: string | null }>(
    facts.map((i) => [i.item_id, { stock_status: i.stock_status ?? null, status: i.status ?? null }]),
  )
  const { keep } = sellableWays(rows.filter((r) => !r.item_ids.some((id) => owned.has(id))), stock)
  const seen = new Set<string>()
  const pick = orderWays(keep).filter((r) => (seen.has(r.items_signature) ? false : (seen.add(r.items_signature), true))).slice(0, want)
  if (!pick.length) return 0
  const { error } = await admin.from('styled_way').upsert(pick.map((r: any) => ({
    member_id: memberId, hero_item_id: heroId, mode, items: r.items, item_ids: r.item_ids, items_signature: r.items_signature,
    verdict: r.verdict, confidence: r.confidence ?? null, why: r.why ?? '', occasion_id: r.occasion_id ?? null,
    occasion_label: r.occasion_label ?? null, source: 'warmup', image_url: r.image_url,
  })), { onConflict: 'member_id,hero_item_id,mode,items_signature', ignoreDuplicates: true })
  if (error) { console.error('[adoptSharedWays]', error.message); return 0 }
  return pick.length
}

/** Can the piece itself still be bought? Read the way a kept way is judged (sellableWays). */
export async function heroSoldOut(admin: any, heroId: string): Promise<boolean> {
  const { data } = await admin.from('item').select('item_id, stock_status, status').eq('item_id', heroId).maybeSingle()
  if (!data) return true
  const stock = new Map([[heroId, { stock_status: data.stock_status ?? null, status: data.status ?? null }]])
  return sellableWays([{ item_ids: [heroId], items: [] }], stock).keep.length === 0
}

/**
 * The piece itself has sold out. Every way around it was retired for that
 * alone, and styling it again only spends MYRA's eye on something she cannot
 * buy (Chloe, 2026-10-20: tapping the sold-out Twinset belt started a fresh
 * styling). What she was last shown is still worth seeing: the ways whose
 * only fault is the hero, as long as everything else in them can be bought.
 */
export async function waysForSoldOutHero(admin: any, memberId: string, heroId: string, mode: WayMode = 'blend'): Promise<StyledWayLook[]> {
  const { data } = await admin.from('styled_way').select(COLS)
    .eq('member_id', memberId).eq('hero_item_id', heroId).eq('mode', mode).eq('stale', true)
    .like('stale_reason', `%:${heroId}`)
    .order('judged_at', { ascending: false }).limit(24)
  const rows = ((data ?? []) as StyledWayRow[]).filter((r) => r.reaction !== 'dislike')
  if (!rows.length) return []
  const ids = Array.from(new Set(rows.flatMap((r) => r.item_ids)))
  const { data: items } = await admin.from('item').select('item_id, stock_status, status').in('item_id', ids)
  const stock = new Map<string, { stock_status: string | null; status: string | null }>(
    ((items ?? []) as any[]).map((i) => [i.item_id, { stock_status: i.stock_status ?? null, status: i.status ?? null }]),
  )
  // The hero is forgiven — it is the reason these were retired, not a fault in them.
  stock.set(heroId, { stock_status: 'in_stock', status: 'live' })
  return orderWays(sellableWays(rows, stock).keep).slice(0, WAYS).map(toStyledLook)
}

/** How many fresh ways a piece already has — the cheap question warm-ups ask first. */
export async function countFreshWays(admin: any, memberId: string, heroIds: string[], mode: WayMode = 'blend'): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (!heroIds.length) return out
  const { data } = await admin.from('styled_way').select('hero_item_id')
    .eq('member_id', memberId).eq('mode', mode).eq('stale', false).in('hero_item_id', heroIds)
  for (const r of (data ?? []) as { hero_item_id: string }[]) out.set(r.hero_item_id, (out.get(r.hero_item_id) ?? 0) + 1)
  return out
}

/** Keep judged looks. The same look (same pieces) refreshes its row rather than doubling. */
export async function saveStyledWays(
  admin: any,
  memberId: string,
  heroId: string,
  mode: WayMode,
  looks: WayToSave[],
  source: WaySource,
): Promise<StyledWayLook[]> {
  const now = new Date().toISOString()
  const rows = looks
    .filter((l) => l.items.length && (l.verdict === 'works' || l.verdict === 'borderline'))
    .map((l) => ({
      member_id: memberId,
      hero_item_id: heroId,
      mode,
      items: l.items,
      item_ids: idsOf(l.items),
      items_signature: signatureOf(l.items),
      verdict: l.verdict,
      confidence: l.confidence ?? null,
      why: l.why ?? '',
      occasion_id: l.occasion_id ?? null,
      occasion_label: l.occasion_label ?? null,
      source,
      judged_at: now,
      stale: false,
      stale_reason: null,
    }))
  if (!rows.length) return []
  const { data, error } = await admin.from('styled_way')
    .upsert(rows, { onConflict: 'member_id,hero_item_id,mode,items_signature' })
    .select(COLS)
  if (error) {
    if (/styled_way/.test(error.message)) throw new Error('Run migration 0094 in Supabase first')
    throw new Error(error.message)
  }
  return ((data ?? []) as StyledWayRow[]).map(toStyledLook)
}

/**
 * How often each supporting piece has already been styled for her, across
 * every hero and every pool, stale ways included — shown is shown.
 *
 * The composer's variety nudge reads the delivery history only, so what the
 * Mirror styled never counted: the same flat, tote and bracelet won the slot
 * for every piece she looked at. Folded into ComposeHistory.seenCounts before
 * composing, so each new piece is answered with pieces she has not just seen.
 */
export async function shownPieceCounts(admin: any, memberId: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  const { data, error } = await admin.from('styled_way').select('hero_item_id, item_ids')
    .eq('member_id', memberId).order('judged_at', { ascending: false }).limit(600)
  if (error) return counts
  for (const r of (data ?? []) as { hero_item_id: string; item_ids: string[] }[]) {
    for (const id of r.item_ids ?? []) {
      if (id === r.hero_item_id) continue
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  return counts
}

/** A piece can no longer be bought: every kept way holding it is retired. */
export async function markStyledWaysStale(admin: any, itemId: string, reason: string): Promise<number> {
  const { data, error } = await admin.from('styled_way')
    .update({ stale: true, stale_reason: `${reason}:${itemId}` })
    .contains('item_ids', [itemId]).eq('stale', false)
    .select('styled_way_id')
  if (error) return 0
  return (data ?? []).length
}

/** The signatures already kept for a piece — so "more ways" never repeats one. */
export async function keptSignatures(admin: any, memberId: string, heroId: string, mode: WayMode): Promise<Set<string>> {
  const { data } = await admin.from('styled_way').select('items_signature, item_ids')
    .eq('member_id', memberId).eq('hero_item_id', heroId).eq('mode', mode)
  return new Set(((data ?? []) as { items_signature: string }[]).map((r) => r.items_signature))
}

export async function keptItemIds(admin: any, memberId: string, heroId: string, mode: WayMode): Promise<string[][]> {
  const { data } = await admin.from('styled_way').select('item_ids')
    .eq('member_id', memberId).eq('hero_item_id', heroId).eq('mode', mode).eq('stale', false)
  return ((data ?? []) as { item_ids: string[] }[]).map((r) => r.item_ids)
}

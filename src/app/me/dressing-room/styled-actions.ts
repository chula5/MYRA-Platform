'use server'

// STYLED — outfits MYRA built from what she already owns (Chloe, 2026-12-02:
// "styled outfits that MYRA has generated from the wardrobe … click on them
// and see the outfit on your avatar").
//
// No new composer and no new table: these are the styled ways MYRA keeps per
// piece in WARDROBE mode (lib/styled-ways-compose — the pool is her owned
// pieces only), read across every piece she owns. When fewer than SHELF are
// kept, the tab asks for ways around a few of her pieces that have none yet —
// once, on opening the tab; what comes back is kept for her and read next
// time for free. A whole look on her avatar is made only when she taps it
// (lib/avatar/try-on: a layer per piece on her base, then the finish pass).

import { createAdminClient } from '@/lib/supabase-server'
import { resolveClientMember } from '@/lib/client-member'
import { listOwnedItems } from '@/lib/wardrobe/store'
import { ownerRefsForMember } from '@/lib/wardrobe/owned-items'
import { requestStyledWays, kickStyledWaysDrain } from '@/lib/styled-ways-queue'
import { tryOnLook, type TryOn } from '@/lib/avatar/try-on'
import type { LookItem } from '@/lib/pilot-stylist'

const SHELF = 6
/** Pieces asked for at once when the shelf is short: three ways each. */
const ASK_FOR = 3
/** The kinds of piece an outfit is built around (not a belt or a pair of earrings). */
const ANCHORS = new Set(['dress', 'maxi_dress', 'midi_dress', 'mini_dress', 'shirt_dress', 'jumpsuit', 'top', 'shirt', 'blouse', 'knitwear', 'jumper', 'cardigan', 'skirt', 'trousers', 'jeans', 'shorts', 'jacket', 'coat', 'blazer'])

export interface StyledOutfit {
  styled_way_id: string
  hero_item_id: string
  items: LookItem[]
  why: string
}

export interface StyledShelf {
  outfits: StyledOutfit[]
  /** MYRA is building more right now. */
  working: boolean
  /** Too few pieces imported to build anything yet. */
  needsWardrobe: boolean
  error?: string
}

export async function loadWardrobeStyled(asMemberId?: string, opts: { ask?: boolean } = {}): Promise<StyledShelf> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { outfits: [], working: false, needsWardrobe: false, error: 'Sign in first' }
  const admin = createAdminClient() as any
  try {
    const { data: member } = await admin.from('pilot_member').select('member_id, auth_user_id').eq('member_id', me.memberId).maybeSingle()
    if (!member) return { outfits: [], working: false, needsWardrobe: false }
    const owned = await listOwnedItems(ownerRefsForMember({ member_id: member.member_id, auth_user_id: member.auth_user_id })).catch(() => [])
    const ownedIds = (owned as any[]).map((i) => i.item_id as string)
    if (ownedIds.length < 4) return { outfits: [], working: false, needsWardrobe: true }

    const [{ data: rows }, { data: jobs }] = await Promise.all([
      admin.from('styled_way').select('styled_way_id, hero_item_id, items, why, reaction')
        .eq('member_id', me.memberId).eq('mode', 'wardrobe').eq('stale', false)
        .in('hero_item_id', ownedIds).order('judged_at', { ascending: false }).limit(48),
      admin.from('styled_way_job').select('hero_item_id')
        .eq('member_id', me.memberId).eq('mode', 'wardrobe').in('status', ['queued', 'running']),
    ])
    // One outfit per piece set, every piece pictured, nothing she said no to.
    const seen = new Set<string>()
    const outfits: StyledOutfit[] = []
    for (const r of (rows ?? []) as any[]) {
      if (r.reaction === 'dislike') continue
      const items = (Array.isArray(r.items) ? r.items : []) as LookItem[]
      if (items.length < 2 || items.some((i) => !i.image_url || !i.item_id)) continue
      const sig = items.map((i) => i.item_id).sort().join('|')
      if (seen.has(sig)) continue
      seen.add(sig)
      outfits.push({ styled_way_id: r.styled_way_id, hero_item_id: r.hero_item_id, items, why: r.why ?? '' })
    }
    let working = ((jobs ?? []) as any[]).length > 0

    // Short shelf, nothing already on it: ask once, around pieces with no ways yet.
    if (opts.ask && !me.test && outfits.length < SHELF && !working) {
      const styled = new Set(((rows ?? []) as any[]).map((r) => r.hero_item_id as string))
      const heroes = (owned as any[])
        .filter((i) => i.image_url && ANCHORS.has(String(i.item_type ?? '').toLowerCase()) && !styled.has(i.item_id))
        .slice(0, ASK_FOR)
      for (const h of heroes) {
        const r = await requestStyledWays(admin, me.memberId, h.item_id, { mode: 'wardrobe', reason: 'wardrobe', priority: 2 })
        if (!r.error) working = true
      }
      if (working) kickStyledWaysDrain()
    }
    return { outfits: outfits.slice(0, 24), working, needsWardrobe: false }
  } catch (err) {
    console.error('[styled shelf]', err)
    return { outfits: [], working: false, needsWardrobe: false, error: 'MYRA could not read your styled outfits just now' }
  }
}

/** A styled outfit on her avatar: `start` is her tap; without it, only what is there. */
export async function tryOnMyOutfit(itemIds: string[], start = false): Promise<TryOn> {
  const me = await resolveClientMember()
  if (!me) return { state: 'failed', message: 'Sign in to try this on' }
  const ids = (Array.isArray(itemIds) ? itemIds : []).filter((x) => typeof x === 'string').slice(0, 12)
  try {
    return await tryOnLook(me.memberId, ids, { start: start === true })
  } catch (e) {
    console.error('[avatar] styled outfit', e)
    return { state: 'failed', message: 'That did not work — try again' }
  }
}

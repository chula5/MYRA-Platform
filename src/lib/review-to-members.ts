// FROM THE STUDIO — an outfit Chloe says YES to in Outfit Review lands in the
// Looks of every member it suits.
//
// Chloe, 2026-10-25: she built ME+EM outfits in Outfit Review ("an ME+EM anchor
// with similar brands around it") and wanted them in Fiona's Looks to like,
// pass on or save — and, from then on, every Review outfit to reach whoever it
// is relevant to, without sending it by hand.
//
// Relevant means all of:
//   the anchor's label is in her taste graph (named, or next to what she named)
//   every piece can be bought (lib/stock-sellable) and none is from a label she turned away
//   every piece clears her own gates: avoided colours/shapes/types, hidden and
//     input-only labels, her price ceiling
//   the whole look clears her rule layer and her stylist's nevers (memberGate)
//   no piece is from a label far younger than her (lib/member-style-gate —
//     Anne, 60, was sent a Reformation slip dress on 2026-11-11)
//   nothing is known to be out of her size (unconfirmed sizes are shown honestly)
//   no piece is someone's own wardrobe, and nothing pre-loved unless she switched it on
// A member with no taste graph yet gets nothing: "everything is hers" is right
// for Browse, wrong for putting a look in front of her.
//
// Chloe made the look, so it never lands back in her own member Looks.

import 'server-only'
import type { ItemWithBrand } from '@/lib/admin-queries'
import { memberGate, itemPriceVerdict, toLookItem, type MemberTaste } from '@/lib/pilot-composer'
import { avoidReasons } from '@/lib/pilot-stylist'
import { slotForItemType, type Slot } from '@/lib/composer'
import { sellable } from '@/lib/stock-sellable'
import { loadTasteGraph, blockedForHer, type TasteGraph } from '@/lib/taste-graph'
import { checkSizesForMember } from '@/lib/look-size-check'
import { lookVectorFromItems } from '@/lib/taste-vector'
import { REAL_MEMBER_IDS } from '@/lib/outfit-quality/identities'
import { withinMemberAgeReach, loadMemberAgeRanges } from '@/lib/brand-affinity'
import { loadAgeRegisters } from '@/lib/member-style-gate'
import { isOwnedItem } from '@/lib/wardrobe/owned-items'
import { isSecondHand } from '@/lib/second-hand'
import { waitUntil } from '@vercel/functions'

/** Every studio delivery's request_text starts with this — one delivery per member per day. */
export const STUDIO_PREFIX = 'From the studio'

export interface MemberLanding {
  memberId: string
  name: string
  landed: boolean
  /** Why it did not land, in words — empty when it did. */
  reason: string | null
}

const isoDay = (d = new Date()) => d.toISOString().slice(0, 10)

/** Why this look is not for her, or null when it is. Pure: no reads. */
export function whyNotForHer(
  taste: MemberTaste,
  graph: TasteGraph,
  anchor: ItemWithBrand,
  rest: { item: ItemWithBrand; slot: Slot }[],
  age?: { range: string | null; registerOf: (brandId: string | null | undefined) => number | null },
  opts: { acceptsSecondHand?: boolean; allBrands?: boolean } = {},
): string | null {
  // allBrands: any label may lead (her first looks only). Labels she turned away still never show.
  if (!opts.allBrands && !graph.weights.size) return 'no taste graph yet'
  if (!opts.allBrands && !graph.weights.has(String(anchor.brand_id ?? ''))) return `${anchor.brand?.name ?? 'the anchor label'} is not in her graph`
  for (const it of [anchor, ...rest.map((r) => r.item)]) {
    const label = `${it.brand?.name ?? ''} ${it.product_name}`.trim()
    // A look built around someone's own wardrobe piece is theirs alone: no one else can buy it.
    if (isOwnedItem(it as any)) return `${it.product_name} is from someone's own wardrobe`
    if (isSecondHand(it as any) && !opts.acceptsSecondHand) return `${label} is pre-loved and she has not switched that on`
    if (!sellable(it)) return `${label} cannot be bought`
    if (blockedForHer(graph, it)) return `${it.brand?.name} is a label she turned away`
    const avoided = avoidReasons(taste.prefs, it as any)
    if (avoided.length) return `${label}: ${avoided[0]}`
    if (itemPriceVerdict(taste, it) === 'over') return `${label} is over her budget`
    if (age && !withinMemberAgeReach(age.range, { customer_age_register: age.registerOf(it.brand_id) })) return `${it.brand?.name} is a younger label than her`
  }
  if (!memberGate(taste, anchor, rest)) return 'her rules or her stylist\'s nevers'
  return null
}

/**
 * Land one Review outfit with every member it suits. Safe to run twice: a
 * member who already has these exact pieces as a look is skipped.
 */
export async function landReviewOutfitForMembers(admin: any, outfitId: string): Promise<MemberLanding[]> {
  const { data: links } = await admin
    .from('outfit_item').select('item_id, slot, sort_order').eq('outfit_id', outfitId).order('sort_order')
  const ids = ((links ?? []) as any[]).map((l) => l.item_id as string)
  if (ids.length < 2) return []
  const { data: rows } = await admin.from('item').select('*, brand(*)').in('item_id', ids)
  const byId = new Map(((rows ?? []) as ItemWithBrand[]).map((r) => [r.item_id, r]))
  const pieces = ids.map((id) => byId.get(id)).filter(Boolean) as ItemWithBrand[]
  if (pieces.length !== ids.length) return []

  // The anchor is the outfit's first piece (approveCandidate writes it at sort_order 0).
  const [anchor, ...others] = pieces
  const rest = others.map((item) => ({ item, slot: slotForItemType(item.item_type) as Slot }))
  const lookItems = pieces.map(toLookItem)
  const itemSet = new Set(ids)
  const vector = lookVectorFromItems(pieces as any[])

  const { data: members } = await admin
    .from('pilot_member').select('member_id, name').eq('is_synthetic', false).neq('member_id', REAL_MEMBER_IDS.chloe)
  const { loadMemberTasteFor } = await import('@/app/admin/private-stylist/actions')
  const memberIds = ((members ?? []) as { member_id: string }[]).map((m) => m.member_id)
  const [ages, registers] = await Promise.all([loadMemberAgeRanges(admin, memberIds), loadAgeRegisters(admin)])
  const registerOf = (id: string | null | undefined) => (id ? registers.get(String(id)) ?? null : null)

  const out: MemberLanding[] = []
  for (const m of (members ?? []) as { member_id: string; name: string }[]) {
    const res = (reason: string | null): MemberLanding => ({ memberId: m.member_id, name: m.name, landed: !reason, reason })
    try {
      const [taste, graph] = await Promise.all([loadMemberTasteFor(m.member_id), loadTasteGraph(admin, m.member_id)])
      if (!taste) { out.push(res('no taste profile')); continue }
      const why = whyNotForHer(taste, graph, anchor, rest, { range: ages.get(m.member_id) ?? null, registerOf })
      if (why) { out.push(res(why)); continue }

      const sizes = await checkSizesForMember(admin, m.member_id, lookItems, 'unknown')
      const tooSmall = lookItems.find((p) => p.item_id && sizes.get(p.item_id)?.verdict === 'not_in_size')
      if (tooSmall) { out.push(res(`${tooSmall.brand} ${tooSmall.product_name} is not in her size`)); continue }

      if (await alreadyHers(admin, m.member_id, itemSet)) { out.push(res('she already has this look')); continue }
      await landLook(admin, m.member_id, lookItems.map((p) => ({ ...p, size: (p.item_id && sizes.get(p.item_id)?.label) || p.size })), vector)
      out.push(res(null))
    } catch (err) {
      console.error('[review-to-members]', m.member_id, err)
      out.push(res(err instanceof Error ? err.message : 'failed'))
    }
  }
  return out
}

async function alreadyHers(admin: any, memberId: string, itemSet: Set<string>): Promise<boolean> {
  const { data } = await admin
    .from('pilot_look').select('items, delivery:delivery_id!inner(member_id)').eq('delivery.member_id', memberId)
  return ((data ?? []) as any[]).some((l) => {
    const got = ((l.items ?? []) as any[]).map((i) => i?.item_id).filter(Boolean) as string[]
    return got.length === itemSet.size && got.every((id) => itemSet.has(id))
  })
}

/** Today's studio delivery for her (made on first use, with one note), then the look on the end of it. */
async function landLook(admin: any, memberId: string, items: ReturnType<typeof toLookItem>[], vector: number[] | null, imageUrl: string | null = null): Promise<void> {
  const label = `${STUDIO_PREFIX} · ${isoDay()}`
  const now = new Date().toISOString()
  let { data: delivery } = await admin
    .from('pilot_delivery').select('delivery_id').eq('member_id', memberId).eq('request_text', label).maybeSingle()
  if (!delivery) {
    const made = await admin.from('pilot_delivery').insert({
      member_id: memberId,
      // MYRA's own initiative, not her ask — it shows with her FOR YOU looks.
      trigger: 'anticipation',
      request_text: label,
      occasion: null,
      status: 'sent',
      sent_at: now,
    }).select('delivery_id').single()
    if (made.error) throw new Error(made.error.message)
    delivery = made.data
    await admin.from('pilot_notification').insert({
      member_id: memberId, kind: 'looks_ready', body: 'New looks from your stylist.',
    })
  }
  const { data: last } = await admin
    .from('pilot_look').select('position').eq('delivery_id', delivery.delivery_id)
    .order('position', { ascending: false }).limit(1).maybeSingle()
  const { error } = await admin.from('pilot_look').insert({
    delivery_id: delivery.delivery_id,
    position: (last?.position ?? 0) + 1,
    taste_vector: vector,
    items,
    // The outfit's own model photo, where the look it came from had one: her
    // Looks page shows only looks with a photo, so one without never appears.
    ...(imageUrl ? { image_url: imageUrl } : {}),
    notes: null,
    approved_at: now,
    visible_to_client: true,
    published_at: now,
  })
  if (error) throw new Error(error.message)
}

/**
 * A NEW MEMBER ARRIVES TO LOOKS ALREADY WAITING. Chloe, 2026-11-19, after
 * Sarah Gasparro joined to 4 looks: "she likes quite similar brands to other
 * people, so there should be outfits waiting for her" — for every new member,
 * when she likes the brands in the looks.
 *
 * The pool is every look MYRA approved and showed another real member in the
 * last CATCH_UP_DAYS (studio looks, overnight styling, her asks — whoever it
 * was made for; Chloe's own member and synthetic members left out). A look is
 * hers when:
 *   it is led by a label she NAMED (graph weight ≥ NAMED_WEIGHT), and at least
 *     half its pieces are from labels in her graph — "she likes the brands"
 *   whyNotForHer passes (buyable, no one's own wardrobe, pre-loved only if she
 *     opted in, her avoids, budget, age reach, her rules + stylist nevers)
 *   nothing is known to be out of her size, and she doesn't already have it.
 * Looks that already have their model photo come first and bring it with
 * them (her Looks page shows only photographed looks: until 2026-12-13 every
 * caught-up look landed without one, so a new member opened an empty page).
 * Then ranked by how many pieces are from her named labels, then newest; no two
 * share more than one piece; at most CATCH_UP_MAX land, so a first open is a
 * shelf, not a flood. Stock and price are read fresh. Safe to run again.
 */
export const CATCH_UP_DAYS = 60
export const CATCH_UP_MAX = 12

/**
 * How many first looks she gets: every photographed outfit her labels relate
 * to (led by a label she named, or a neighbour of one), so the shelf feels
 * full (Chloe, 2026-12-21: "have as many outfits as the brands relate to").
 * FIRST_LOOKS_FULL only keeps one run inside the time a request is given.
 * With no labels named, every label is hers ("just assume all brands"), so
 * her shelf fills the same way from any label. For a member who did name
 * labels, any-label looks only make up the first twelve (anyLabelTo).
 */
export const FIRST_LOOKS_FULL = 60
const firstShelf = (brandCount: number, have: number) => ({
  first: true, have, max: FIRST_LOOKS_FULL - have, anyLabelTo: brandCount > 0 ? CATCH_UP_MAX : FIRST_LOOKS_FULL,
})
const NAMED_WEIGHT = 0.8

/** A studio shoot on a model. Never a picture of a member's own avatar, which is hers alone. */
const isModelPhoto = (url: unknown): url is string => typeof url === 'string' && /\/(higgsfield-shoots|editorial-shoots)\//.test(url)

export async function catchUpStudioLooks(
  admin: any, memberId: string, opts: { days?: number; max?: number; dryRun?: boolean; first?: boolean; have?: number; anyLabelTo?: number } = {},
): Promise<{ landed: number; checked: number; suits: number; reason?: string }> {
  const days = opts.days ?? CATCH_UP_DAYS
  const max = opts.max ?? CATCH_UP_MAX
  if (memberId === REAL_MEMBER_IDS.chloe) return { landed: 0, checked: 0, suits: 0, reason: 'Chloe made them' }
  const { data: m } = await admin
    .from('pilot_member').select('member_id, is_synthetic, accepts_second_hand').eq('member_id', memberId).maybeSingle()
  if (!m || m.is_synthetic) return { landed: 0, checked: 0, suits: 0, reason: 'not a real member' }
  const { loadMemberTasteFor } = await import('@/app/admin/private-stylist/actions')
  const [taste, graph, ages, registers] = await Promise.all([
    loadMemberTasteFor(memberId), loadTasteGraph(admin, memberId),
    loadMemberAgeRanges(admin, [memberId]), loadAgeRegisters(admin),
  ])
  if (!taste) return { landed: 0, checked: 0, suits: 0, reason: 'no taste profile' }
  // No labels named: nothing, except for her first looks, when every label is hers.
  if (!graph.weights.size && !opts.first) return { landed: 0, checked: 0, suits: 0, reason: 'no taste graph yet' }
  const age = { range: ages.get(memberId) ?? null, registerOf: (id: string | null | undefined) => (id ? registers.get(String(id)) ?? null : null) }
  const named = (it: { brand_id?: string | null }) => (graph.weights.get(String(it.brand_id ?? '')) ?? 0) >= NAMED_WEIGHT
  const inGraph = (it: { brand_id?: string | null }) => graph.weights.has(String(it.brand_id ?? ''))

  const { data: realOthers } = await admin.from('pilot_member').select('member_id')
    .eq('is_synthetic', false).neq('member_id', memberId).neq('member_id', REAL_MEMBER_IDS.chloe)
  const otherIds = ((realOthers ?? []) as any[]).map((r) => r.member_id as string)
  if (!otherIds.length) return { landed: 0, checked: 0, suits: 0 }
  const since = new Date(Date.now() - days * 864e5).toISOString()
  let pool = admin
    .from('pilot_look').select('items, image_url, created_at, delivery:delivery_id!inner(member_id)')
    .in('delivery.member_id', otherIds).eq('visible_to_client', true).not('approved_at', 'is', null)
    .gte('created_at', since).order('created_at', { ascending: false }).limit(3000)
  // Her first looks have to be seen, so only photographed ones are read.
  if (opts.first) pool = pool.not('image_url', 'is', null)
  const [{ data: looks, error: poolError }, { data: hers, error: hersError }] = await Promise.all([
    pool,
    admin.from('pilot_look').select('look_id, image_url, items, delivery:delivery_id!inner(member_id)').eq('delivery.member_id', memberId),
  ])
  if (poolError || hersError) throw new Error((poolError ?? hersError).message)
  const keyOf = (l: any) => ((l.items ?? []) as any[]).map((i) => i?.item_id).filter(Boolean).sort().join(',')
  const herLooks = new Map<string, { look_id: string; image_url: string | null }>(((hers ?? []) as any[]).map((l) => [keyOf(l), l]))
  const sets = new Map<string, string[]>()
  // The same pieces shown to two members are one outfit: any copy's photo is its photo.
  const photos = new Map<string, string>()
  for (const l of (looks ?? []) as any[]) {
    const ids = ((l.items ?? []) as any[]).map((i) => i?.item_id).filter(Boolean) as string[]
    const key = [...ids].sort().join(',')
    if (ids.length < 2) continue
    if (!sets.has(key)) sets.set(key, ids)
    if (isModelPhoto(l.image_url) && !photos.has(key)) photos.set(key, l.image_url as string)
  }

  // Every piece in one read, then each look judged in memory.
  const allIds = Array.from(new Set(Array.from(sets.values()).flat()))
  const byId = new Map<string, ItemWithBrand>()
  for (let i = 0; i < allIds.length; i += 300) {
    const { data: rows } = await admin.from('item').select('*, brand(*)').in('item_id', allIds.slice(i, i + 300))
    for (const r of (rows ?? []) as ItemWithBrand[]) byId.set(r.item_id, r)
  }

  const suits: { ids: string[]; pieces: ItemWithBrand[]; score: number; tier: number; photo: string | null }[] = []
  for (const [key, ids] of Array.from(sets.entries())) {
    const pieces = ids.map((id) => byId.get(id)).filter(Boolean) as ItemWithBrand[]
    if (pieces.length !== ids.length) continue
    const photo = photos.get(key) ?? null
    if (opts.first && !photo) continue
    // 0: led by a label she named, half the look in her graph. 1: led by a
    // neighbour of hers. 2: any label. Only first looks go past 0, and only to
    // fill what is left of the shelf: a new member never opens an empty page.
    let lead = pieces.findIndex(named)
    let tier = 0
    if (lead < 0 || pieces.filter(inGraph).length * 2 < pieces.length) {
      if (!opts.first) continue
      lead = pieces.findIndex(inGraph)
      tier = lead < 0 ? 2 : 1
      if (lead < 0) lead = 0
    }
    const anchor = pieces[lead]
    const rest = pieces.filter((_, i) => i !== lead).map((item) => ({ item, slot: slotForItemType(item.item_type) as Slot }))
    if (whyNotForHer(taste, graph, anchor, rest, age, { acceptsSecondHand: !!m.accepts_second_hand, allBrands: tier === 2 })) continue
    suits.push({ ids, pieces: [anchor, ...rest.map((r) => r.item)], score: pieces.filter(named).length, tier, photo })
  }
  // Photographed looks first (the ones she can see), then her named labels; stable: newest first within those.
  suits.sort((a, b) => Number(!!b.photo) - Number(!!a.photo) || a.tier - b.tier || b.score - a.score)

  let landed = 0
  const picked: string[][] = []
  for (const s of suits) {
    if (landed >= max) break
    // Any-label looks only fill the first twelve; the rest of a bigger shelf is her own labels.
    if (s.tier === 2 && (opts.have ?? 0) + landed >= (opts.anyLabelTo ?? CATCH_UP_MAX)) continue
    if (picked.some((p) => p.filter((id) => s.ids.includes(id)).length > 1)) continue
    const lookItems = s.pieces.map(toLookItem)
    const sizes = await checkSizesForMember(admin, memberId, lookItems, 'unknown')
    if (lookItems.some((p) => p.item_id && sizes.get(p.item_id)?.verdict === 'not_in_size')) continue
    const mine = herLooks.get([...s.ids].sort().join(','))
    if (mine) {
      // She has it without its photo, so she has never seen it: hang the photo.
      if (mine.image_url || !s.photo) continue
      picked.push(s.ids)
      if (!opts.dryRun) await admin.from('pilot_look').update({ image_url: s.photo }).eq('look_id', mine.look_id).is('image_url', null)
      landed++
      continue
    }
    picked.push(s.ids)
    if (!opts.dryRun) {
      await landLook(admin, memberId, lookItems.map((p) => ({ ...p, size: (p.item_id && sizes.get(p.item_id)?.label) || p.size })), lookVectorFromItems(s.pieces as any[]), s.photo)
    }
    landed++
  }
  return { landed, checked: sets.size, suits: suits.length }
}

/**
 * EVERY NEW MEMBER ARRIVES TO LOOKS (Chloe, 2026-12-17: Beatrice joined from
 * TRY MYRA and her Looks were empty).
 *
 * The runs at "new member" and "first welcome" both fire before the open door
 * has asked for her brands, so they found nothing and nothing ran again. This
 * runs at Enter MYRA, and again from her Looks room if the shelf is still
 * empty. Only photographed looks count, because only those show. Her named
 * labels come first; what they cannot fill, and everything when she picked no
 * brands, comes from every label (Chloe: "just assume all brands"), still
 * inside her budget, size, age and nevers.
 *
 * One run at a time: a stamp on her login (and in this process) holds repeats
 * back, and a run that found nothing may try again a few minutes later.
 */
export const FIRST_LOOKS_MIN = 6
const FIRST_LOOKS_RETRY_MS = 5 * 60_000
const firstLooksRuns = new Map<string, number>()

export async function ensureFirstLooks(
  admin: any, memberId: string, why: string, opts: { min?: number } = {},
): Promise<{ state: 'has looks' | 'running' | 'started'; run?: Promise<void> }> {
  if (memberId === REAL_MEMBER_IDS.chloe) return { state: 'has looks' }
  const [{ data: m, error }, { count, error: countError }] = await Promise.all([
    admin.from('pilot_member').select('auth_user_id, is_synthetic, brands').eq('member_id', memberId).maybeSingle(),
    admin.from('pilot_look').select('look_id, delivery:delivery_id!inner(member_id)', { count: 'exact', head: true })
      .eq('delivery.member_id', memberId).eq('visible_to_client', true).not('image_url', 'is', null),
  ])
  if (error || countError) throw new Error((error ?? countError).message)
  if (!m || m.is_synthetic || (count ?? 0) >= (opts.min ?? 1)) return { state: 'has looks' }

  const recent = (at: number | undefined) => !!at && Date.now() - at < FIRST_LOOKS_RETRY_MS
  if (recent(firstLooksRuns.get(memberId))) return { state: 'running' }
  firstLooksRuns.set(memberId, Date.now())
  if (m.auth_user_id) {
    const { data } = await admin.auth.admin.getUserById(m.auth_user_id)
    if (recent(Date.parse(String(data?.user?.user_metadata?.first_looks_at ?? '')))) return { state: 'running' }
    // Only this key: the server merges it, so a welcome being recorded at the same moment is not undone.
    await admin.auth.admin.updateUserById(m.auth_user_id, { user_metadata: { first_looks_at: new Date().toISOString() } })
  }
  return { state: 'started', run: catchUpStudioLooksLater(admin, memberId, why, firstShelf(Array.isArray(m.brands) ? m.brands.length : 0, count ?? 0)) }
}

/**
 * Bring one member's shelf up to her cap (FIRST_LOOKS_FULL), waiting for it.
 * For the admin route that fills shelves after the fact; safe to run again.
 */
export async function topUpFirstLooks(
  admin: any, memberId: string, opts: { dryRun?: boolean } = {},
): Promise<{ before: number; cap: number; landed: number; reason?: string }> {
  const [{ data: m }, { count }] = await Promise.all([
    admin.from('pilot_member').select('brands, is_synthetic').eq('member_id', memberId).maybeSingle(),
    admin.from('pilot_look').select('look_id, delivery:delivery_id!inner(member_id)', { count: 'exact', head: true })
      .eq('delivery.member_id', memberId).eq('visible_to_client', true).not('image_url', 'is', null),
  ])
  const before = count ?? 0
  const cap = FIRST_LOOKS_FULL
  if (!m || m.is_synthetic || before >= cap) return { before, cap, landed: 0 }
  const r = await catchUpStudioLooks(admin, memberId, { ...firstShelf(Array.isArray(m.brands) ? m.brands.length : 0, before), dryRun: opts.dryRun })
  return { before, cap, landed: r.landed, reason: r.reason }
}

/** catchUpStudioLooks in the background, so the save that triggered it returns at once. */
export function catchUpStudioLooksLater(admin: any, memberId: string, why: string, opts: { first?: boolean; max?: number; have?: number; anyLabelTo?: number } = {}): Promise<void> {
  const run = catchUpStudioLooks(admin, memberId, opts)
    .then((r) => console.log(`[new-member looks ${why}]`, memberId, r))
    .catch((err) => console.error(`[new-member looks ${why}]`, memberId, err))
  try { waitUntil(run) } catch { /* outside a request: the promise simply runs */ }
  return run
}

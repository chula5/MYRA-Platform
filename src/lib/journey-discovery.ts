// DID MYRA SHOW HER SOMETHING SHE WAS NOT LOOKING FOR — the JOURNEY's discovery half.
//
// journey-usage.ts answers what she did. This answers the question the whole
// service is sold on: did a look put a brand, a category or a kind of piece in
// front of her that she would not have gone looking for herself — and was it
// any good once it did.
//
// THE RULE (Chloe, 2026-12-14): a new brand is DISCOVERED when she clicks a
// piece from it INSIDE A LOOK — she tapped the piece open in the look, or
// clicked through to the retailer from it. A yes to a look that merely
// contains the brand is not discovery; a click from Browse or the Mirror is
// her own find, counted beside it, never as it.
//
// "New" is a proxy and the tab says so: a brand she had not named, does not
// own and had not ruled out at the moment she clicked. Not naming a brand is
// not proof she did not know it.
//
// SERVER ONLY. The JOURNEY tab imports the shapes with `import type`.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { readSince } from '@/lib/metrics-core'
import { brandKey } from '@/lib/brand-affinity'
import { cosine, lookVectorFromItems } from '@/lib/taste-vector'
import { lookSourceOf } from '@/lib/emailed-looks'

export type DiscoveryGroup = 'myra' | 'asked' | 'her'

/** One thing she did to a piece, as journey-usage saw it. */
export interface DiscoveryAct {
  memberId: string
  at: string
  itemId: string
  /** tap = opened the piece; click = left for the retailer; save = kept it. */
  kind: 'tap' | 'click' | 'save'
  /** She did it to a piece inside a look. */
  inLook: boolean
  group: DiscoveryGroup
  why: string
  /** The piece she came into the look (or its ways to wear) for, when known. */
  cameFor?: string | null
}

export interface Ratio { total: number; fresh: number }

export interface NewBrandRow {
  key: string
  brand: string
  member: string
  /** The first click on one of its pieces inside a look. */
  first: string
  why: string
  group: DiscoveryGroup
  taps: number
  clicks: number
  saves: number
  orders: number
  /** named = since added to her brands · returned = acted on it another day · ruled_out = since marked not for her. */
  state: 'named' | 'returned' | 'ruled_out' | 'once'
}

export interface DiscoveryLine { at: string; member: string; label: string; detail: string; group?: DiscoveryGroup }

export interface DiscoverySheet { name: string; rows: (string | number | null)[][] }

export interface JourneyDiscovery {
  // ── New brands ──
  /** Members who discovered a brand, of those who clicked a piece in a look, of those who did anything. */
  rate: { found: number; clickedInLook: number; acted: number }
  brandCount: number
  /** How much of what she did went to brands she had not named. */
  share: { lookClicks: Ratio; clicks: Ratio; saves: Ratio; commissionGbp: Ratio }
  adoption: { named: number; returned: number; ruledOut: number; once: number }
  orders: { total: number; fresh: number; rows: DiscoveryLine[] }
  brands: NewBrandRow[]
  // ── Things she was not looking for ──
  sources: { kind: 'tap' | 'click' | 'save'; myra: number; asked: number; her: number }[]
  pullThrough: { total: number; of: number; rows: DiscoveryLine[] }
  stretch: { category: number; colour: number; price: number; fromLook: number; rows: DiscoveryLine[] }
  /** 0 = exactly her taste, 1 = nothing like it. Measured against her taste today. */
  distance: { rows: { label: string; n: number; avg: number | null }[]; measured: number }
  // ── Whether the discovery is good ──
  looks: { fresh: { yes: number; no: number }; familiar: { yes: number; no: number } }
  email: { sent: number; clicks: number; clickedMembers: number; followed: number }
  /** Every row behind the numbers, for the Excel download. Only when asked for. */
  sheets?: DiscoverySheet[]
}

interface MemberIn {
  member_id: string
  name: string
  auth_user_id: string | null
  brands: unknown
  brands_input_only: string[] | null
  brands_never: string[] | null
  taste_vector?: unknown
}

interface LookIn {
  look_id: string
  response: string | null
  responded_at: string | null
  published_at: string | null
  items: any[] | null
}
interface DeliveryIn {
  member_id: string
  trigger: string | null
  request_text: string | null
  created_at: string
  pilot_look: LookIn[] | null
}

export interface DiscoveryInput {
  days: number
  since: Date
  members: MemberIn[]
  /** Everything she did to a piece in the window. */
  acts: DiscoveryAct[]
  deliveries: DeliveryIn[]
  /** The BRANDS TO DISCOVER email: how many went out, and each real click. */
  email: { sent: number; clicks: { member_id: string; at: string }[] }
  withSheets?: boolean
}

const DAY = 86_400_000
const NO_ONE = ['00000000-0000-0000-0000-000000000000']
/** She needs this much history before "never before" means anything. */
const HISTORY_FLOOR = 5
const PRICE_BANDS: [number, string][] = [[50, 'UNDER £50'], [100, '£50–100'], [200, '£100–200'], [400, '£200–400'], [800, '£400–800'], [Infinity, 'OVER £800']]
const bandOf = (price: number | null) => (price && price > 0 ? PRICE_BANDS.find(([top]) => price < top)![1] : null)
const GROUP_WORD: Record<DiscoveryGroup, string> = { myra: 'MYRA, UNASKED', asked: 'MYRA, ON HER ASK', her: 'HERSELF' }
const KIND_WORD = { tap: 'OPENED THE PIECE', click: 'CLICKED THROUGH', save: 'SAVED' } as const

function vectorOf(raw: unknown): number[] | null {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!Array.isArray(v) || !v.length) return null
    const n = v.map(Number)
    // A taste pushed mostly below zero (far more no than yes) points away from
    // every piece alike, so a distance from it says nothing about the piece.
    // Those members are left out of the measure rather than read as "far".
    if (n.filter((x) => x < 0).length > n.filter((x) => x > 0).length) return null
    return n.some((x) => x !== 0) ? n : null
  } catch { return null }
}

async function itemRows(ids: string[]): Promise<Map<string, any>> {
  const out = new Map<string, any>()
  const unique = Array.from(new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id))))
  const admin = createAdminClient() as any
  for (let i = 0; i < unique.length; i += 100) {
    const { data } = await admin.from('item').select('*, brand(name)').in('item_id', unique.slice(i, i + 100))
    for (const r of (data ?? []) as any[]) out.set(r.item_id, r)
  }
  return out
}

export async function buildDiscovery(input: DiscoveryInput): Promise<JourneyDiscovery> {
  const { members, since } = input
  const sinceMs = since.getTime()
  const ids = members.map((m) => m.member_id)
  const authIds = members.map((m) => m.auth_user_id).filter(Boolean) as string[]
  const nameById = new Map(members.map((m) => [m.member_id, m.name]))
  const memberOfAuth = new Map(members.filter((m) => m.auth_user_id).map((m) => [m.auth_user_id as string, m.member_id]))
  const inIds = (col: string) => (q: any) => q.in(col, ids.length ? ids : NO_ONE)
  const inAuth = (q: any) => q.in('user_id', authIds.length ? authIds : NO_ONE)
  const epoch = new Date(0)

  const [namedEvents, ownedPieces, allClicks, allSavedA, allSavedB, commissions] = await Promise.all([
    // When she named each brand — all time: a brand named last spring is still hers.
    readSince<{ user_id: string; brand_id: string; created_at: string }>('brand_affinity_event', 'created_at', epoch,
      'user_id, brand_id, created_at', { refine: (q) => inIds('user_id')(q).eq('source', 'onboarded') }),
    readSince<{ owner_user_id: string; brand_id: string | null; item_type: string | null; colour_family: string | null; price_gbp: number | null; estimated_value: number | null }>('item', 'created_at', epoch,
      'owner_user_id, brand_id, item_type, colour_family, price_gbp, estimated_value', { refine: (q) => inIds('owner_user_id')(q).eq('ownership', 'owned') }),
    // Her whole history, so "never before" is measured against all of it.
    readSince<{ click_id: string; user_id: string; item_id: string; created_at: string }>('click', 'created_at', epoch, 'click_id, user_id, item_id, created_at', { refine: (q) => inAuth(q).eq('is_bot', false) }),
    readSince<{ user_id: string; item_id: string; created_at: string }>('saved_item', 'created_at', epoch, 'user_id, item_id, created_at', { refine: inAuth }),
    readSince<{ member_id: string; item_id: string; saved_at: string }>('member_saved_item', 'saved_at', epoch, 'member_id, item_id, saved_at', { refine: inIds('member_id') }),
    readSince<{ click_id: string | null; item_id: string | null; advertiser_name: string | null; sale_amount_gbp: number; commission_gbp: number; status: string; occurred_at: string }>('commission_transaction', 'occurred_at', since,
      'click_id, item_id, advertiser_name, sale_amount_gbp, commission_gbp, status, occurred_at', { refine: (q) => q.not('click_id', 'is', null) }),
  ])

  const acts = [...input.acts].sort((a, b) => a.at.localeCompare(b.at))
  const before: { memberId: string; itemId: string }[] = [
    ...allClicks.rows.filter((c) => Date.parse(c.created_at) < sinceMs).map((c) => ({ memberId: memberOfAuth.get(c.user_id) ?? '', itemId: c.item_id })),
    ...allSavedA.rows.filter((s) => Date.parse(s.created_at) < sinceMs).map((s) => ({ memberId: memberOfAuth.get(s.user_id) ?? '', itemId: s.item_id })),
    ...allSavedB.rows.filter((s) => Date.parse(s.saved_at) < sinceMs).map((s) => ({ memberId: s.member_id, itemId: s.item_id })),
  ].filter((p) => p.memberId)
  const clickById = new Map(allClicks.rows.map((c) => [c.click_id, c]))
  const items = await itemRows([
    ...acts.map((a) => a.itemId), ...before.map((p) => p.itemId),
    ...commissions.rows.map((c) => (c.click_id ? clickById.get(c.click_id)?.item_id : null) ?? c.item_id ?? ''),
  ])
  const brandOf = (itemId: string) => {
    const it = items.get(itemId)
    return it?.brand?.name ? { id: (it.brand_id ?? null) as string | null, name: it.brand.name as string } : null
  }
  const priceOf = (it: any): number | null => Number(it?.price_gbp ?? it?.estimated_value ?? 0) || null
  const pieceName = (itemId: string) => {
    const it = items.get(itemId)
    return it ? [it.brand?.name, it.product_name].filter(Boolean).join(' — ') : 'A PIECE NO LONGER IN THE LIBRARY'
  }

  // ── What she already knew, and since when ─────────────────────────────────
  const namedAt = new Map<string, number>()
  for (const e of namedEvents.rows) {
    const k = `${e.user_id}:${e.brand_id}`
    const t = Date.parse(e.created_at)
    if (!namedAt.has(k) || t < (namedAt.get(k) as number)) namedAt.set(k, t)
  }
  const owned = new Set(ownedPieces.rows.filter((o) => o.brand_id).map((o) => `${o.owner_user_id}:${o.brand_id}`))
  const listed = new Map(members.map((m) => [m.member_id, {
    named: new Set(((m.brands ?? []) as any[]).map((b) => (typeof b === 'string' ? b : b?.name)).filter(Boolean).map((n: string) => brandKey(n))),
    inputOnly: new Set((m.brands_input_only ?? []).map((n) => brandKey(n))),
    never: new Set((m.brands_never ?? []).map((n) => brandKey(n))),
  }]))
  const knew = (memberId: string, brand: { id: string | null; name: string }, at: number): boolean => {
    const lists = listed.get(memberId)
    const key = brandKey(brand.name)
    // Input-only (she wears it) is known. A NEVER is not proof she knew it
    // before — she may have ruled it out because MYRA showed it — so it is
    // judged below like any other brand and reported as "ruled out".
    if (lists?.inputOnly.has(key)) return true
    if (brand.id && owned.has(`${memberId}:${brand.id}`)) return true
    const when = brand.id ? namedAt.get(`${memberId}:${brand.id}`) : undefined
    if (when !== undefined) return when <= at
    // Named, with no dated record of when: hers from the start.
    return !!lists?.named.has(key)
  }

  // ── Category stretch: what she had touched before the window ──────────────
  const seen = new Map<string, { category: Set<string>; colour: Set<string>; price: Set<string>; pieces: number; done: Set<string> }>()
  const seenFor = (memberId: string) => {
    let s = seen.get(memberId)
    if (!s) { s = { category: new Set(), colour: new Set(), price: new Set(), pieces: 0, done: new Set() }; seen.set(memberId, s) }
    return s
  }
  const note = (memberId: string, it: any) => {
    const s = seenFor(memberId)
    if (it?.item_type) s.category.add(String(it.item_type))
    if (it?.colour_family) s.colour.add(String(it.colour_family))
    const band = bandOf(priceOf(it))
    if (band) s.price.add(band)
    s.pieces++
  }
  for (const o of ownedPieces.rows) note(o.owner_user_id, o)
  for (const p of before) { const it = items.get(p.itemId); if (it) { note(p.memberId, it); seenFor(p.memberId).done.add(p.itemId) } }

  // ── One pass over what she did ────────────────────────────────────────────
  const tasteOf = new Map(members.map((m) => [m.member_id, vectorOf(m.taste_vector)]))
  const share = { lookClicks: { total: 0, fresh: 0 }, clicks: { total: 0, fresh: 0 }, saves: { total: 0, fresh: 0 }, commissionGbp: { total: 0, fresh: 0 } }
  const sources = (['tap', 'click', 'save'] as const).map((kind) => ({ kind, myra: 0, asked: 0, her: 0 }))
  const found = new Map<string, NewBrandRow & { memberId: string; brandId: string | null; days: Set<string> }>()
  const actedMembers = new Set<string>()
  const lookClickMembers = new Set<string>()
  const freshActs: { memberId: string; at: number }[] = []
  const pull: DiscoveryLine[] = []
  let pullOf = 0
  const stretchRows: DiscoveryLine[] = []
  const stretch = { category: 0, colour: 0, price: 0, fromLook: 0 }
  const distances: { group: DiscoveryGroup; fresh: boolean; d: number }[] = []
  const actSheet: (string | number | null)[][] = [[
    'WHEN', 'MEMBER', 'WHAT SHE DID', 'PIECE', 'BRAND', 'CATEGORY', 'COLOUR', 'PRICE £', 'IN A LOOK', 'WHO PUT IT IN FRONT OF HER', 'WHAT STARTED IT',
    'NEW BRAND', 'BRAND DISCOVERED (CLICK IN A LOOK)', 'CAME FOR A DIFFERENT PIECE', 'NEW CATEGORY', 'NEW COLOUR', 'NEW PRICE BAND', 'TASTE DISTANCE (0–1)',
  ]]

  for (const a of acts) {
    const it = items.get(a.itemId)
    if (!it) continue
    const who = nameById.get(a.memberId) ?? ''
    const at = Date.parse(a.at)
    actedMembers.add(a.memberId)
    const brand = brandOf(a.itemId)
    const fresh = brand ? !knew(a.memberId, brand, at) : false
    const lookClick = a.inLook && a.kind !== 'save'
    sources.find((s) => s.kind === a.kind)![a.group]++
    if (lookClick) { lookClickMembers.add(a.memberId); share.lookClicks.total++; if (fresh) share.lookClicks.fresh++ }
    if (a.kind === 'click') { share.clicks.total++; if (fresh) share.clicks.fresh++ }
    if (a.kind === 'save') { share.saves.total++; if (fresh) share.saves.fresh++ }
    if (fresh) freshActs.push({ memberId: a.memberId, at })

    // The discovery itself: a click on a new brand's piece inside a look.
    const k = brand ? `${a.memberId}:${brandKey(brand.name)}` : ''
    let row = k ? found.get(k) : undefined
    if (brand && fresh && lookClick && !row) {
      row = { key: k, brand: brand.name, member: who, first: a.at, why: a.why, group: a.group, taps: 0, clicks: 0, saves: 0, orders: 0, state: 'once', memberId: a.memberId, brandId: brand.id, days: new Set() }
      found.set(k, row)
    }
    // Everything she does to that brand from then on is whether it stuck.
    if (row) {
      row[a.kind === 'tap' ? 'taps' : a.kind === 'click' ? 'clicks' : 'saves']++
      row.days.add(a.at.slice(0, 10))
    }

    // Pull-through: she came for one piece and acted on another.
    const pulled = a.inLook && !!a.cameFor && a.cameFor !== a.itemId
    if (a.inLook && a.cameFor) pullOf++
    if (pulled) pull.push({ at: a.at, member: who, label: pieceName(a.itemId), detail: `${KIND_WORD[a.kind]} · CAME FOR ${pieceName(a.cameFor as string).toUpperCase()}`, group: a.group })

    // Stretch and distance are about the piece, so once per piece.
    const s = seenFor(a.memberId)
    let newCategory = false, newColour = false, newPrice = false
    let distance: number | null = null
    if (!s.done.has(a.itemId)) {
      s.done.add(a.itemId)
      const band = bandOf(priceOf(it))
      if (s.pieces >= HISTORY_FLOOR) {
        newCategory = !!it.item_type && !s.category.has(String(it.item_type))
        newColour = !!it.colour_family && !s.colour.has(String(it.colour_family))
        newPrice = !!band && !s.price.has(band)
        const what = [newCategory && `FIRST ${String(it.item_type).replace(/_/g, ' ').toUpperCase()}`, newColour && `FIRST IN ${String(it.colour_family).replace(/_/g, ' ').toUpperCase()}`, newPrice && `FIRST AT ${band}`].filter(Boolean) as string[]
        if (what.length) {
          if (newCategory) stretch.category++
          if (newColour) stretch.colour++
          if (newPrice) stretch.price++
          if (a.inLook) stretch.fromLook++
          stretchRows.push({ at: a.at, member: who, label: pieceName(a.itemId), detail: `${what.join(' · ')} · ${a.inLook ? 'A LOOK INTRODUCED IT' : 'SHE FOUND IT HERSELF'}`, group: a.group })
        }
      }
      note(a.memberId, it)
      const taste = tasteOf.get(a.memberId)
      if (taste) {
        try {
          const v = lookVectorFromItems([it])
          // A piece nothing has scored yet has an empty vector — no distance, not "far".
          if (v.length === taste.length && v.some((x) => x !== 0)) { distance = Math.round((1 - cosine(v, taste)) * 1000) / 1000; distances.push({ group: a.group, fresh, d: distance }) }
        } catch { /* a piece with nothing to score has no distance */ }
      }
    }

    if (input.withSheets) actSheet.push([
      a.at, who, KIND_WORD[a.kind], it.product_name ?? null, brand?.name ?? null, it.item_type ?? null, it.colour_family ?? null, priceOf(it),
      a.inLook ? 'YES' : 'NO', GROUP_WORD[a.group], a.why, brand ? (fresh ? 'YES' : 'NO') : null, brand && fresh && lookClick ? 'YES' : 'NO',
      pulled ? 'YES' : a.inLook && a.cameFor ? 'NO' : null, newCategory ? 'YES' : 'NO', newColour ? 'YES' : 'NO', newPrice ? 'YES' : 'NO', distance,
    ])
  }

  // ── Orders: a commission whose click was hers ─────────────────────────────
  const orderRows: DiscoveryLine[] = []
  const orderSheet: (string | number | null)[][] = [['WHEN', 'MEMBER', 'BRAND', 'ADVERTISER', 'SALE £', 'COMMISSION £', 'STATUS', 'NEW BRAND WHEN SHE CLICKED']]
  let ordersFresh = 0
  for (const c of commissions.rows) {
    const click = c.click_id ? clickById.get(c.click_id) : undefined
    const memberId = click ? memberOfAuth.get(click.user_id) : undefined
    if (!click || !memberId) continue
    const brand = brandOf(click.item_id)
    const fresh = brand ? !knew(memberId, brand, Date.parse(click.created_at)) : false
    const earned = c.status === 'declined' ? 0 : Number(c.commission_gbp) || 0
    share.commissionGbp.total += earned
    if (fresh) { share.commissionGbp.fresh += earned; ordersFresh++ }
    const row = brand ? found.get(`${memberId}:${brandKey(brand.name)}`) : undefined
    if (row) row.orders++
    const who = nameById.get(memberId) ?? ''
    orderRows.push({ at: c.occurred_at, member: who, label: brand?.name ?? c.advertiser_name ?? 'A RETAILER', detail: `£${Number(c.sale_amount_gbp).toFixed(0)} ORDER · ${c.status.toUpperCase()}${fresh ? ' · A BRAND SHE HAD NOT NAMED' : ''}` })
    orderSheet.push([c.occurred_at, who, brand?.name ?? null, c.advertiser_name, Number(c.sale_amount_gbp), Number(c.commission_gbp), c.status, fresh ? 'YES' : 'NO'])
  }

  // ── New brands: did they stick ────────────────────────────────────────────
  const brands: NewBrandRow[] = Array.from(found.values()).map(({ memberId, brandId, days, ...row }) => {
    const sinceNamed = brandId ? namedAt.has(`${memberId}:${brandId}`) : false
    const ruledOut = !!listed.get(memberId)?.never.has(brandKey(row.brand))
    return { ...row, state: ruledOut ? 'ruled_out' as const : sinceNamed ? 'named' as const : days.size >= 2 ? 'returned' as const : 'once' as const }
  }).sort((a, b) => b.first.localeCompare(a.first))
  const count = (state: NewBrandRow['state']) => brands.filter((b) => b.state === state).length

  // ── Looks: with a new brand against familiar ones ─────────────────────────
  const looks = { fresh: { yes: 0, no: 0 }, familiar: { yes: 0, no: 0 } }
  const lookSheet: (string | number | null)[][] = [['WHEN SHE ANSWERED', 'MEMBER', 'WHERE THE LOOK CAME FROM', 'HER ASK', 'HER ANSWER', 'HAS A NEW BRAND', 'NEW BRANDS IN IT', 'ALL BRANDS IN IT']]
  const LOOK_FROM: Record<string, string> = { for_you: 'SENT BY MYRA', emailed: 'EMAILED BY MYRA', asked: 'SHE ASKED', saved: 'SAVED FROM WAYS TO WEAR', inspiration: 'FROM HER INSPIRATION' }
  for (const d of input.deliveries) {
    for (const l of d.pilot_look ?? []) {
      if ((l.response !== 'yes' && l.response !== 'no') || !l.responded_at || Date.parse(l.responded_at) < sinceMs) continue
      const shown = Date.parse(l.published_at ?? d.created_at)
      const all = new Map<string, boolean>()
      for (const it of l.items ?? []) {
        if (!it?.brand || it.owned) continue
        if (!all.has(it.brand)) all.set(it.brand, !knew(d.member_id, { id: it.brand_id ?? null, name: it.brand }, shown))
      }
      const fresh = Array.from(all.entries()).filter(([, isNew]) => isNew).map(([name]) => name)
      looks[fresh.length ? 'fresh' : 'familiar'][l.response]++
      if (input.withSheets) lookSheet.push([
        l.responded_at, nameById.get(d.member_id) ?? '', LOOK_FROM[lookSourceOf(d)] ?? 'A LOOK', d.request_text, l.response.toUpperCase(),
        fresh.length ? 'YES' : 'NO', fresh.join(', ') || null, Array.from(all.keys()).join(', ') || null,
      ])
    }
  }

  // ── The BRANDS TO DISCOVER email: clicked, then acted on a new brand ──────
  const firstEmailClick = new Map<string, number>()
  for (const c of input.email.clicks) {
    const t = Date.parse(c.at)
    if (!firstEmailClick.has(c.member_id) || t < (firstEmailClick.get(c.member_id) as number)) firstEmailClick.set(c.member_id, t)
  }
  const followed = Array.from(firstEmailClick.entries())
    .filter(([memberId, t]) => freshActs.some((f) => f.memberId === memberId && f.at >= t && f.at - t <= 28 * DAY)).length

  // ── Taste distance ────────────────────────────────────────────────────────
  const avg = (rows: { d: number }[]) => (rows.length ? Math.round((rows.reduce((s, r) => s + r.d, 0) / rows.length) * 100) / 100 : null)
  const dist = (label: string, rows: { d: number }[]) => ({ label, n: rows.length, avg: avg(rows) })

  const out: JourneyDiscovery = {
    rate: { found: new Set(Array.from(found.values()).map((r) => r.memberId)).size, clickedInLook: lookClickMembers.size, acted: actedMembers.size },
    brandCount: new Set(brands.map((b) => brandKey(b.brand))).size,
    share,
    adoption: { named: count('named'), returned: count('returned'), ruledOut: count('ruled_out'), once: count('once') },
    orders: { total: orderRows.length, fresh: ordersFresh, rows: orderRows.slice(0, 50) },
    brands: brands.slice(0, 100),
    sources,
    pullThrough: { total: pull.length, of: pullOf, rows: pull.reverse().slice(0, 50) },
    stretch: { ...stretch, rows: stretchRows.reverse().slice(0, 50) },
    distance: {
      measured: distances.length,
      rows: [
        dist('A BRAND SHE HAD NOT NAMED', distances.filter((x) => x.fresh)),
        dist('A BRAND SHE ALREADY KNEW', distances.filter((x) => !x.fresh)),
        dist('MYRA REACHED OUT FIRST', distances.filter((x) => x.group === 'myra')),
        dist('MYRA’S PICK, ON HER ASK', distances.filter((x) => x.group === 'asked')),
        dist('SHE FOUND IT HERSELF', distances.filter((x) => x.group === 'her')),
      ],
    },
    looks,
    email: { sent: input.email.sent, clicks: input.email.clicks.length, clickedMembers: firstEmailClick.size, followed },
  }

  if (input.withSheets) {
    const pct = (r: Ratio) => (r.total ? Math.round((r.fresh / r.total) * 1000) / 10 : null)
    const rate = (r: { yes: number; no: number }) => (r.yes + r.no ? Math.round((r.yes / (r.yes + r.no)) * 1000) / 10 : null)
    out.sheets = [
      { name: 'Summary', rows: [
        ['MYRA — DISCOVERY', `LAST ${input.days} DAYS`, `${members.length === 1 ? members[0].name : `${members.length} MEMBERS`}`, `DOWNLOADED ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`],
        ['A NEW BRAND = ONE SHE HAD NOT NAMED, DOES NOT OWN AND HAD NOT RULED OUT WHEN SHE CLICKED. DISCOVERED = SHE CLICKED ONE OF ITS PIECES INSIDE A LOOK.'],
        [],
        ['MEASURE', 'NUMBER', 'OUT OF', '%', 'WHAT IT COUNTS'],
        ['Discovery rate', out.rate.found, out.rate.clickedInLook, out.rate.clickedInLook ? Math.round((out.rate.found / out.rate.clickedInLook) * 1000) / 10 : null, 'Members who discovered a new brand, of members who clicked a piece in a look'],
        ['Members who did anything', out.rate.acted, members.length, null, 'Opened a piece in a look, clicked through or saved'],
        ['New brands discovered', out.brandCount, null, null, 'Distinct brands'],
        ['Discovery share — clicks on a piece in a look', share.lookClicks.fresh, share.lookClicks.total, pct(share.lookClicks), 'Clicks in a look that were on a brand she had not named'],
        ['Discovery share — all click-throughs', share.clicks.fresh, share.clicks.total, pct(share.clicks), 'Click-throughs to a retailer, from anywhere'],
        ['Discovery share — saves', share.saves.fresh, share.saves.total, pct(share.saves), 'Saved pieces'],
        ['Discovery share — commission £', Math.round(share.commissionGbp.fresh * 100) / 100, Math.round(share.commissionGbp.total * 100) / 100, pct(share.commissionGbp), 'Commission from orders traced to her click'],
        ['Brand adoption — since added to her brands', out.adoption.named, brands.length, null, 'Of member–brand discoveries'],
        ['Brand adoption — came back another day', out.adoption.returned, brands.length, null, null],
        ['Brand adoption — since ruled out (not for me)', out.adoption.ruledOut, brands.length, null, 'The counterweight'],
        ['Brand adoption — once so far', out.adoption.once, brands.length, null, null],
        ['First orders at a new brand', out.orders.fresh, out.orders.total, null, 'Orders traced to her click'],
        ...sources.map((s) => [`Who put it in front of her — ${KIND_WORD[s.kind].toLowerCase()}`, s.myra, s.myra + s.asked + s.her, null, `MYRA unasked ${s.myra} · MYRA on her ask ${s.asked} · herself ${s.her}`] as (string | number | null)[]),
        ['Outfit pull-through', out.pullThrough.total, out.pullThrough.of, null, 'Came into a look for one piece, acted on another (of acts where the piece she came for is known)'],
        ['Category stretch — first in a category', stretch.category, null, null, `Only counted once she has ${HISTORY_FLOOR}+ pieces of history`],
        ['Category stretch — first in a colour', stretch.colour, null, null, null],
        ['Category stretch — first in a price band', stretch.price, null, null, null],
        ['Category stretch — introduced by a look', stretch.fromLook, stretch.category + stretch.colour + stretch.price ? stretchRows.length : null, null, 'Pieces'],
        ...out.distance.rows.map((r) => [`Taste distance — ${r.label.toLowerCase()}`, r.avg, r.n, null, '0 = exactly her taste, 1 = nothing like it; against her taste today'] as (string | number | null)[]),
        ['Looks with a new brand — said yes', looks.fresh.yes, looks.fresh.yes + looks.fresh.no, rate(looks.fresh), 'Like rate'],
        ['Looks of brands she knew — said yes', looks.familiar.yes, looks.familiar.yes + looks.familiar.no, rate(looks.familiar), 'Like rate'],
        ['Looks with a new brand — said no', looks.fresh.no, looks.fresh.yes + looks.fresh.no, null, 'Not for me'],
        ['Brands to discover email — sent', out.email.sent, null, null, null],
        ['Brands to discover email — members who clicked', out.email.clickedMembers, out.email.sent, null, `${out.email.clicks} clicks`],
        ['Brands to discover email — then acted on a new brand', out.email.followed, out.email.clickedMembers, null, 'Within 28 days of her click'],
      ] },
      { name: 'New brands', rows: [
        ['MEMBER', 'BRAND', 'FIRST CLICKED IN A LOOK', 'WHO PUT IT IN FRONT OF HER', 'WHAT STARTED IT', 'PIECES OPENED', 'CLICK-THROUGHS', 'SAVES', 'ORDERS', 'WHAT HAPPENED NEXT'],
        ...brands.map((b) => [b.member, b.brand, b.first, GROUP_WORD[b.group], b.why, b.taps, b.clicks, b.saves, b.orders, b.state.replace('_', ' ').toUpperCase()] as (string | number | null)[]),
      ] },
      { name: 'Everything she did', rows: actSheet },
      { name: 'Looks answered', rows: lookSheet },
      { name: 'Orders', rows: orderSheet },
      { name: 'Pull-through', rows: [['WHEN', 'MEMBER', 'PIECE', 'DETAIL'], ...pull.map((r) => [r.at, r.member, r.label, r.detail])] },
      { name: 'Stretch', rows: [['WHEN', 'MEMBER', 'PIECE', 'DETAIL'], ...stretchRows.map((r) => [r.at, r.member, r.label, r.detail])] },
    ]
  }
  return out
}

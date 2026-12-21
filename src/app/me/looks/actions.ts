'use server'

// HER LOOKS — the client side of the private stylist.
//
// Everything here is scoped by the signed-in user, resolved to her pilot
// member record through pilot_member.auth_user_id. A client can only ever see
// looks flagged visible_to_client: composing for her happens live, and until
// the confidence gate proves itself on her own history, "visible" means it was
// sent by hand.
//
// Her reactions write through the SAME path the admin review uses, so there is
// one feedback trail and the scorecard cannot disagree with what she said.

import { createServerClient, createAdminClient } from '@/lib/supabase-server'
import { resolveClientMember } from '@/lib/client-member'
import { waitUntil } from '@vercel/functions'
import { revalidatePath } from 'next/cache'
import { recordMemberLookFeedback } from '@/app/admin/private-stylist/actions'
import { CLIENT_OCCASIONS, OCCASION_LABEL, askTitle, occasionsForMember } from '@/lib/client-occasions'
import { styleExternalPiece } from '@/lib/mirror/style'
import type { MirrorMember } from '@/lib/mirror/auth'
import type { StyledLook } from '@/app/admin/private-stylist/actions'
import type { StudioLook } from '@/lib/studio-looks'
import { lookSourceOf, type LookSource } from '@/lib/emailed-looks'
import { tidiedDeliveries, tidiedInspirations } from '@/lib/tidied'

export interface ClientLookItem {
  item_id: string | null
  brand: string
  product_name: string
  item_type: string | null
  /** Where it sits on the body — drives the Style Item hotspot position. */
  slot: string | null
  price_gbp: number | null
  image_url: string | null
  url: string | null
  owned: boolean
}

export type { LookSource } from '@/lib/emailed-looks'

export interface ClientLook {
  look_id: string
  delivery_id?: string
  source?: LookSource
  position: number
  image_url: string | null
  occasion_id: string | null
  occasion_label: string
  request_text: string | null
  items: ClientLookItem[]
  response: 'yes' | 'no' | null
  published_at: string | null
  /** She removed the occasion or inspiration it came from: kept only as a saved look or for the learning. */
  tidied?: boolean
}

export interface ClientView {
  memberId: string | null
  name: string
  looks: ClientLook[]
  unread: number
  /** Occasion ids to offer her, most often first — from her occasion profile. */
  occasions?: string[]
  /** Pictures she dropped into INSPO TO OUTFIT, newest first. */
  inspirations?: ClientInspiration[]
  /** Her first looks are being styled right now: say so, and look again shortly. */
  firstLooks?: boolean
  error?: string
}

/** One picture she dropped in, and how far MYRA has got with it. */
export interface ClientInspiration {
  id: string
  image_url: string | null
  title: string
  status: 'queued' | 'running' | 'done' | 'failed' | string
  looks_count: number
  /** The delivery holding its outfits, once some were kept. */
  delivery_id: string | null
  created_at: string
}


/** The member record behind the signed-in client, or null if she has none. */
export async function memberForCurrentUser(): Promise<{ memberId: string; name: string } | null> {
  // The same per-request answer the layout already fetched.
  const me = await resolveClientMember()
  return me && !me.test ? { memberId: me.memberId, name: me.name } : null
}

/** Whose looks to show: her, or Chloe testing as her from HER VIEW. Reads
 *  only; anything that records what she did stays on memberForCurrentUser.
 *  (memberForCurrentUser here left HER VIEW's Looks reading "still setting
 *  things up" for every member.) */
async function memberToShow(): Promise<{ memberId: string; name: string; test: boolean } | null> {
  const me = await resolveClientMember()
  return me ? { memberId: me.memberId, name: me.name, test: me.test } : null
}

export async function loadMyLooks(): Promise<ClientView> {
  const me = await memberToShow()
  if (!me) return { memberId: null, name: '', looks: [], unread: 0 }
  const view = await loadLooksFor(me.memberId)
  // An empty shelf with brands chosen: her first looks start now (once; see
  // ensureFirstLooks). The page tells her they are on their way and refreshes.
  if (!view.error && !view.looks.length) {
    try {
      const { ensureFirstLooks } = await import('@/lib/review-to-members')
      const state = await ensureFirstLooks(createAdminClient(), me.memberId, me.test ? 'her view' : 'empty looks', { allBrandsIfNone: true })
      view.firstLooks = state === 'started' || state === 'running'
    } catch (err) { console.error('[first looks]', me.memberId, err) }
  }
  return view
}

async function loadLooksFor(memberId: string): Promise<ClientView> {
  const empty: ClientView = { memberId: null, name: '', looks: [], unread: 0 }
  try {
    const admin = createAdminClient() as any
    // One round of reads, side by side (Chloe, 2026-11-15: "takes ages to
    // load"). The looks come with their delivery joined, so they no longer
    // wait on a separate list of her deliveries first.
    const [{ data: member }, { data: looks }, { count: unread }, { data: pictures }, goneDeliveries, gonePictures] = await Promise.all([
      admin.from('pilot_member').select('member_id, name, occasions').eq('member_id', memberId).maybeSingle(),
      admin
        .from('pilot_look')
        .select('look_id, delivery_id, position, image_url, items, response, published_at, delivery:delivery_id!inner(member_id, occasion, request_text, trigger)')
        .eq('delivery.member_id', memberId)
        .eq('visible_to_client', true)
        .order('published_at', { ascending: false }),
      admin.from('pilot_notification').select('notification_id', { count: 'exact', head: true })
        .eq('member_id', memberId).is('read_at', null),
      // The pictures she dropped in, newest first — the INSPIRATION row.
      admin.from('member_inspiration')
        .select('inspiration_id, image_url, title, status, looks_count, delivery_id, created_at')
        .eq('member_id', memberId)
        .order('created_at', { ascending: false })
        .limit(48),
      tidiedDeliveries(admin, memberId),
      tidiedInspirations(admin, memberId),
    ])
    if (!member) return empty
    const me = { memberId: member.member_id as string, name: ((member.name as string | null) ?? '') }
    const byDelivery = new Map((looks ?? []).map((l: any) => [l.delivery_id, l.delivery]))

    return {
      memberId: me.memberId,
      name: me.name,
      unread: unread ?? 0,
      occasions: occasionsForMember(member.occasions),
      inspirations: ((pictures ?? []) as any[]).filter((p) => !gonePictures.has(p.inspiration_id)).slice(0, 24).map((p) => ({
        id: p.inspiration_id,
        image_url: p.image_url ?? null,
        title: p.title ?? '',
        status: p.status,
        looks_count: p.looks_count ?? 0,
        delivery_id: p.delivery_id ?? null,
        created_at: p.created_at,
      })),
      // What she tidied away goes, except a look she saved or answered.
      looks: (looks ?? []).filter((l: any) => !goneDeliveries.has(l.delivery_id) || l.response || lookSourceOf(byDelivery.get(l.delivery_id) as any) === 'saved').map((l: any) => {
        const d: any = byDelivery.get(l.delivery_id)
        return {
          look_id: l.look_id,
          delivery_id: l.delivery_id,
          source: lookSourceOf(d),
          position: l.position,
          image_url: l.image_url,
          occasion_id: d?.occasion ?? null,
          // An ask is named in her own words ("40th birthday celebration"),
          // never the generic kind ("Occasions").
          occasion_label: d?.trigger === 'request' && askTitle(d?.request_text) ? askTitle(d.request_text)!
            : d?.occasion ? (OCCASION_LABEL[d.occasion] ?? d.occasion) : 'For you',
          request_text: d?.request_text ?? null,
          response: l.response ?? null,
          tidied: goneDeliveries.has(l.delivery_id),
          published_at: l.published_at,
          items: ((l.items ?? []) as any[]).map((it) => ({
            item_id: it.item_id ?? null,
            brand: it.brand ?? '',
            product_name: it.product_name ?? '',
            item_type: it.item_type ?? it.slot ?? null,
            slot: it.slot ?? null,
            price_gbp: typeof it.price_gbp === 'number' ? it.price_gbp : null,
            image_url: it.image_url ?? null,
            url: it.url ?? null,
            owned: !!it.owned,
          })),
        }
      }),
    }
  } catch (err) {
    return { ...empty, error: err instanceof Error ? err.message : 'Could not load your looks' }
  }
}

/**
 * Her verdict on a look, in her own words.
 *
 * Routed through the admin review path rather than writing its own rows: that
 * path already feeds the taste vector, the brand affinities and the persona
 * fade, and a second feedback trail would let the scorecard and the client
 * disagree about what she said.
 */
export async function reactToLook(
  lookId: string,
  verdict: 'yes' | 'no',
  reason: string | null,
  words: string,
): Promise<{ error?: string }> {
  const me = await memberForCurrentUser()
  if (!me) return { error: 'Not signed in' }

  // She can only react to a look that is hers and that she can actually see.
  const admin = createAdminClient() as any
  const { data: look } = await admin
    .from('pilot_look')
    .select('look_id, visible_to_client, delivery:delivery_id!inner(member_id)')
    .eq('look_id', lookId).maybeSingle()
  if (!look || (look.delivery as any)?.member_id !== me.memberId || !look.visible_to_client) {
    return { error: 'That look is not yours' }
  }

  const r = await recordMemberLookFeedback(lookId, verdict, (reason as any) ?? null, words)
  if (r?.error) return { error: r.error }
  revalidatePath('/me/looks')
  return {}
}

/**
 * The same view, for one member, readable by admin.
 *
 * Deliberately the same function shape feeding the same component: a mirror
 * that is rebuilt separately drifts, and then what Chloe checks stops being
 * what Alison sees.
 */
export async function loadLooksForMember(memberId: string): Promise<ClientView> {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.id !== process.env.ADMIN_USER_ID) {
    return { memberId: null, name: '', looks: [], unread: 0, error: 'Not authorised' }
  }
  return loadLooksFor(memberId)
}

/** Mark her notifications read once she has seen the page. */
export async function markNotificationsRead(): Promise<void> {
  const me = await memberForCurrentUser()
  if (!me) return
  const admin = createAdminClient() as any
  await admin.from('pilot_notification')
    .update({ read_at: new Date().toISOString() })
    .eq('member_id', me.memberId).is('read_at', null)
}

// ── Asking for something ────────────────────────────────────────────────────


/**
 * She asks; MYRA composes.
 *
 * Since 2026-10-19 (Chloe: "stop the outfits being held back for review — I
 * want to see how it is working now") the looks go straight to her once
 * composed: every look has already been through MYRA's eye and the size check
 * inside composeDeliveryLooks, and what clashes never reaches the draft. Set
 * ASKS_LAND_AT_ONCE to false to go back to the stylist's queue, where the
 * looks wait unseen until they are sent by hand.
 */
const ASKS_LAND_AT_ONCE = true

/** Everything composed into this ask that she cannot see yet, shown to her now, with a note. */
async function publishRequestedLooks(admin: any, deliveryId: string, memberId: string): Promise<string[]> {
  const { data: looks } = await admin.from('pilot_look').select('look_id').eq('delivery_id', deliveryId).eq('visible_to_client', false)
  const ids = ((looks ?? []) as any[]).map((l) => l.look_id)
  if (!ids.length) return []
  const now = new Date().toISOString()
  await admin.from('pilot_look').update({ visible_to_client: true, published_at: now }).in('look_id', ids)
  await admin.from('pilot_delivery').update({ status: 'sent', sent_at: now }).eq('delivery_id', deliveryId)
  await admin.from('pilot_notification').insert({
    member_id: memberId, kind: 'looks_ready',
    body: ids.length === 1 ? 'A new look is waiting for you.' : `${ids.length} looks are waiting for you.`,
    look_ids: ids,
  })
  return ids
}

export async function requestLooks(
  occasion: string,
  climate: string | null,
  words: string,
): Promise<{ ok?: boolean; error?: string }> {
  const me = await memberForCurrentUser()
  if (!me) return { error: 'Not signed in' }
  if (!CLIENT_OCCASIONS.some((o) => o.id === occasion)) return { error: 'Pick what it is for' }

  try {
    const admin = createAdminClient() as any
    const { data: member } = await admin
      .from('pilot_member').select('is_synthetic').eq('member_id', me.memberId).single()

    const row: Record<string, unknown> = {
      member_id: me.memberId,
      trigger: 'request',
      request_text: words.trim() || CLIENT_OCCASIONS.find((o) => o.id === occasion)?.label || '',
      occasion,
      is_synthetic: !!member?.is_synthetic,
    }
    if (climate) row.climate = climate

    const { data: created, error } = await admin
      .from('pilot_delivery').insert(row).select('delivery_id').single()
    if (error) return { error: error.message }

    await admin.from('pilot_chat_message').insert({
      member_id: me.memberId,
      role: 'client',
      body: words.trim() || `Something for ${CLIENT_OCCASIONS.find((o) => o.id === occasion)?.label?.toLowerCase()}`,
      intent: { occasion, climate },
    })

    // Composing takes a while and must not block her page — and must not die
    // with it either. Without waitUntil the function is frozen the moment the
    // response lands, and her delivery sits empty until the stylist composes
    // it by hand.
    landAsk(admin, created.delivery_id, me.memberId)

    revalidatePath('/me/looks')
    return { ok: true }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not send that' }
  }
}

/** Looks per ask, and per "5 more" (Chloe, 2026-12-04: "load 5 looks per
 *  occasion and then there should be a button to trigger 5 more looks"). */
const LOOKS_PER_ASK = 5

/** Compose an ask and land it on her page — in the background, so her page
 *  never waits. Each look shows at once; its shoot on the model follows. */
function landAsk(admin: any, deliveryId: string, memberId: string): void {
  const work = import('@/app/admin/private-stylist/actions')
    .then(({ composeDeliveryLooks }) => composeDeliveryLooks(deliveryId, { count: LOOKS_PER_ASK }))
    .then(async (r) => {
      if (r.error) { console.error('[requestLooks] compose', r.error); return }
      if (!ASKS_LAND_AT_ONCE) return
      const published = await publishRequestedLooks(admin, deliveryId, memberId)
      const { kickAskedLooksShoot } = await import('@/lib/look-shoot')
      kickAskedLooksShoot(published)
    })
    .catch((e) => console.error('[requestLooks] compose', e))
  try { waitUntil(work) } catch { /* local dev: the promise simply runs */ }
}

/** FIVE MORE for the occasion a look answered: the same ask again, as a fresh
 *  delivery, composed and landed the same way (the composer steers clear of
 *  what she has already been shown). */
export async function moreLooks(lookId: string): Promise<{ ok?: boolean; error?: string }> {
  const me = await memberForCurrentUser()
  if (!me) return { error: 'Not signed in' }
  try {
    const admin = createAdminClient() as any
    const { data: look } = await admin.from('pilot_look')
      .select('delivery:delivery_id!inner(member_id, occasion, climate, request_text, is_synthetic)')
      .eq('look_id', lookId).maybeSingle()
    const d: any = look?.delivery
    if (!d || d.member_id !== me.memberId) return { error: 'That look is not yours' }
    const row: Record<string, unknown> = {
      member_id: me.memberId, trigger: 'request', request_text: d.request_text ?? '',
      occasion: d.occasion, is_synthetic: !!d.is_synthetic,
    }
    if (d.climate) row.climate = d.climate
    const { data: created, error } = await admin.from('pilot_delivery').insert(row).select('delivery_id').single()
    if (error) return { error: error.message }
    landAsk(admin, created.delivery_id, me.memberId)
    return { ok: true }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not ask for more' }
  }
}

/** What she has asked for, and whether anything from it has reached her yet. */
export async function myRequests(): Promise<{ delivery_id: string; body: string; when: string; answered: boolean; occasion: string | null; occasion_label: string }[]> {
  const me = await memberForCurrentUser()
  if (!me) return []
  const admin = createAdminClient() as any
  const gone = await tidiedDeliveries(admin, me.memberId)
  const { data: recent } = await admin
    .from('pilot_delivery')
    .select('delivery_id, request_text, occasion, created_at')
    .eq('member_id', me.memberId)
    .eq('trigger', 'request')
    .order('created_at', { ascending: false })
    .limit(12)
  const dels = ((recent ?? []) as any[]).filter((d) => !gone.has(d.delivery_id)).slice(0, 3)
  const ids = (dels ?? []).map((d: any) => d.delivery_id)
  const { data: looks } = ids.length
    ? await admin.from('pilot_look').select('delivery_id').in('delivery_id', ids).eq('visible_to_client', true)
    : { data: [] as any[] }
  const sentIds = new Set(((looks ?? []) as any[]).map((l: any) => l.delivery_id))
  return (dels ?? []).map((d: any) => ({
    delivery_id: d.delivery_id,
    body: String(d.request_text ?? '').trim() || 'Something new',
    when: d.created_at,
    answered: sentIds.has(d.delivery_id),
    occasion: d.occasion ?? null,
    occasion_label: askTitle(d.request_text) ?? (d.occasion ? (OCCASION_LABEL[d.occasion] ?? d.occasion) : 'For you'),
  }))
}

// ── TIDYING UP ──────────────────────────────────────────────────────────────

/**
 * Remove occasions or inspirations from her Looks, or put them back (Undo).
 * Scoped to her own rows by member_id, whatever ids the browser sends.
 */
export async function tidyLooks(
  what: { deliveryIds?: string[]; inspirationIds?: string[] },
  restore = false,
): Promise<{ error?: string }> {
  const me = await memberForCurrentUser()
  if (!me) return { error: 'Not signed in' }
  const uuids = (v: unknown) => (Array.isArray(v) ? v : []).filter((s): s is string => typeof s === 'string' && /^[0-9a-f-]{36}$/i.test(s)).slice(0, 200)
  const deliveryIds = uuids(what?.deliveryIds), inspirationIds = uuids(what?.inspirationIds)
  const admin = createAdminClient() as any
  const hidden_at = restore ? null : new Date().toISOString()
  try {
    if (inspirationIds.length) {
      const { error } = await admin.from('member_inspiration').update({ hidden_at }).eq('member_id', me.memberId).in('inspiration_id', inspirationIds)
      if (error) throw new Error(error.message)
    }
    if (deliveryIds.length) {
      const { error } = await admin.from('pilot_delivery').update({ hidden_at }).eq('member_id', me.memberId).in('delivery_id', deliveryIds)
      if (error) throw new Error(error.message)
    }
    revalidatePath('/me/looks')
    return {}
  } catch (err) {
    console.error('[tidyLooks]', err)
    return { error: restore ? 'That did not come back. Try again.' : 'That did not work. Try again.' }
  }
}

// ── WHAT SHE KEPT WHILE BROWSING ────────────────────────────────────────────
// The pieces she hearted on other people's sites through MYRA Mirror. They are
// ordinary item rows (source 'mirror'), so the only new thing here is the list
// and the fact that it is hers: the member is resolved from her session, never
// passed in from the browser.

export interface BrowsedPiece {
  item_id: string
  product_name: string
  brand: string | null
  image_url: string | null
  price_gbp: number | null
  url: string | null
  /** The shop she found it on — "net-a-porter.com". */
  host: string | null
  saved_at: string
  sold: boolean
}

export async function savedWhileBrowsing(limit = 14): Promise<BrowsedPiece[]> {
  const me = await memberForCurrentUser()
  if (!me) return []
  const admin = createAdminClient() as any
  const { data, error } = await admin
    .from('member_saved_item')
    .select('saved_at, source_host, item:item_id(item_id, product_name, image_url, price_gbp, retailer_url, status, brand:brand_id(name))')
    .eq('member_id', me.memberId)
    .order('saved_at', { ascending: false })
    .limit(Math.min(40, Math.max(1, limit)))
  // Pre-0060 the table is not there yet: an empty rail, never an error page.
  if (error) return []
  return (data ?? []).filter((r: any) => r.item).map((r: any) => ({
    item_id: r.item.item_id,
    product_name: r.item.product_name ?? '',
    brand: r.item.brand?.name ?? null,
    image_url: r.item.image_url ?? null,
    price_gbp: r.item.price_gbp != null ? Number(r.item.price_gbp) : null,
    url: r.item.retailer_url ?? null,
    host: r.source_host ?? null,
    saved_at: r.saved_at,
    sold: r.item.status === 'sold',
  }))
}

/**
 * Outfits around one piece she saved while browsing — the same composer the
 * Mirror's panel uses, so what she saw on the shop's site is what she sees
 * here. Only her own saved pieces can be styled: the id is checked against
 * her list before anything is composed.
 */
export async function styleSavedPiece(itemId: string): Promise<{ looks: StyledLook[]; error?: string }> {
  const me = await memberForCurrentUser()
  if (!me) return { looks: [], error: 'Not signed in' }
  const admin = createAdminClient() as any
  const { data: mine } = await admin
    .from('member_saved_item').select('item_id')
    .eq('member_id', me.memberId).eq('item_id', itemId).maybeSingle()
  if (!mine) return { looks: [], error: 'Not one of your saved pieces' }
  const { data: item } = await admin.from('item').select('*').eq('item_id', itemId).maybeSingle()
  if (!item) return { looks: [], error: 'That piece is no longer here' }
  const { data: row } = await admin
    .from('pilot_member').select('member_id, name, auth_user_id, brands, brands_input_only, sizes')
    .eq('member_id', me.memberId).maybeSingle()
  if (!row) return { looks: [], error: 'Not signed in' }
  const member: MirrorMember = {
    member_id: row.member_id,
    name: row.name,
    auth_user_id: row.auth_user_id ?? null,
    brands: Array.isArray(row.brands) ? row.brands : [],
    brands_input_only: row.brands_input_only ?? [],
    sizes: row.sizes ?? {},
    actingAdmin: false,
    actorUserId: null,
  }
  const res = await styleExternalPiece(item, 'wardrobe', member, admin, { check: false })
  return { looks: res.looks ?? [], error: res.error }
}

/**
 * SEARCH A LOOK reaches past her own looks into the studio: the live outfits
 * whose pieces carry her words ("16arlington", "feather skirt"). Chloe,
 * 2026-11-03: searching a label in Looks found 0 while the studio had outfits
 * with that very skirt.
 */
export async function searchStudioLooks(query: string): Promise<StudioLook[]> {
  const me = await resolveClientMember()
  if (!me) return []
  const q = query.trim()
  if (q.length < 2) return []
  const { studioLooksMatching } = await import('@/lib/studio-looks')
  try { return await studioLooksMatching(createAdminClient() as any, q) } catch { return [] }
}

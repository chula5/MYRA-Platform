import { askBriefForEye, stylingForAsk } from '@/lib/occasion-styling'
import 'server-only'

// WHAT MYRA CAN ANSWER FROM SOMEWHERE ELSE.
//
// The tools an assistant (Claude, ChatGPT) may call on a member's behalf. Each
// one reads or composes exactly what her own rooms do — the same composer, the
// same gates, the same look check — and answers in words, because that is what
// a chat can use. Nothing here writes a decision: an assistant may ask MYRA to
// style something, never to say she liked it.

import { createAdminClient } from '@/lib/supabase-server'
import { memberMemory } from '@/lib/member-memory'
import { listOwnedItems } from '@/lib/wardrobe/store'
import { ownerRefsForMember } from '@/lib/wardrobe/owned-items'
import { readStylePrefs } from '@/lib/pilot-stylist'
import { composeMemberLooks, composeMemberVariants, personaFitScore, toLookItem, type OccasionContext } from '@/lib/pilot-composer'
import type { LookItem } from '@/lib/pilot-stylist'
import { outfitToText, pictureLine, type OutfitPiece } from '@/lib/mcp/outfit-text'
import { judgeAgainstBrief, briefAffinity, parseBrief, briefIsEmpty } from '@/lib/stylist-brief'
import { judgeLooksForMember, lookPasses, checkDidNotRun, CHECK_DOWN_ERROR } from '@/lib/look-check'
import { whyThisSuitsHer } from '@/lib/look-why'
import { CLIENT_OCCASIONS, ASK_KINDS, askKindForEvent } from '@/lib/client-occasions'
import {
  loadComposableLibrary, loadComposeHistory, loadMemberTaste, loadPersonaLens,
} from '@/app/admin/private-stylist/actions'

const LOOKS = 3

export interface OutfitAnswer {
  pieces: OutfitPiece[]
  why: string
  /** The same pieces with their pictures, for a surface that draws the look. */
  items?: LookItem[]
}

/** Which stylist's eye and nevers to style through — her assigned one by default. */
export interface ThroughStylist { stylistId?: string | null }

/**
 * A composed look as an answer. A piece's picture comes off the look item, or
 * off the library row it was composed from when the item arrived without one.
 */
const answerFor = (items: LookItem[], why: string, pictures?: Map<string, any>): OutfitAnswer => ({
  pieces: items.map((it) => ({
    name: it.product_name, brand: it.brand, price_gbp: it.price_gbp ?? null, owned: !!it.owned, url: it.url ?? null, item_id: it.item_id ?? null,
    image_url: it.image_url ?? pictures?.get(it.item_id ?? '')?.image_url ?? null,
  })),
  why,
  items,
})

/** The occasion an assistant's words are asking for, in MYRA's own vocabulary. */
export function occasionFromWords(words: string): { occasion: string; label: string } {
  const t = (words ?? '').toLowerCase()
  // What she actually said, first: "dinner" is dinner, not "an occasion".
  const plain: [RegExp, string][] = [
    [/dinner|drinks|supper|restaurant|date night|bar\b|cocktail/, 'dinner_drinks'],
    [/wedding|christening|funeral|party|ball|gala|black tie|races|graduation|christmas do/, 'event'],
    [/interview|presentation|pitch|client|conference|board/, 'work_elevated'],
    [/work|office|desk/, 'work_standard'],
    [/holiday|trip|travel|flight|weekend away|city break|beach|ski/, 'travel'],
    [/school run|errand|everyday|day out|weekend|lunch|coffee|casual/, 'casual_day'],
  ]
  const hit = plain.find(([re]) => re.test(t))?.[1]
  const occasion = hit ?? ASK_KINDS.find((k) => k.id === askKindForEvent(words, null))?.occasion ?? 'dinner_drinks'
  const label = CLIENT_OCCASIONS.find((o) => o.id === occasion)?.label ?? 'Dinner or drinks'
  return { occasion, label }
}

/**
 * OUTFITS FOR SOMETHING — the delivery composer, run for a member without
 * saving anything. Checked by MYRA's eye before it is returned, exactly as a
 * look on her own page is.
 */
export async function outfitsFor(
  memberId: string,
  opts: { occasion?: string | null; words?: string | null; count?: number } & ThroughStylist = {},
): Promise<{ looks: OutfitAnswer[]; occasionLabel: string; error?: string }> {
  const admin = createAdminClient() as any
  const { data: member } = await admin.from('pilot_member').select('*').eq('member_id', memberId).maybeSingle()
  if (!member) return { looks: [], occasionLabel: '', error: 'No MYRA account behind this link' }

  const asked = opts.occasion
    ? { occasion: opts.occasion, label: CLIENT_OCCASIONS.find((o) => o.id === opts.occasion)?.label ?? opts.occasion }
    : occasionFromWords(opts.words ?? '')

  const [taste, library, lens, history] = await Promise.all([
    loadMemberTaste(admin, member, { personaId: opts.stylistId }),
    loadComposableLibrary(member),
    loadPersonaLens(admin, memberId, opts.stylistId),
    loadComposeHistory(admin, memberId),
  ])
  const styling = stylingForAsk(opts.words)
  const occ: OccasionContext = { id: asked.occasion, climate: styling ? 'hot' : null, workDressCode: member.work_dress_code ?? null, styling }
  const want = Math.max(1, Math.min(opts.count ?? LOOKS, 5))
  const composed = composeMemberLooks(taste, library as any, want + 2, occ, lens, history, { ownedMode: 'blend' })
  if (!composed.length) return { looks: [], occasionLabel: asked.label, error: 'Nothing in her size goes together for that right now' }

  const judged = await judgeLooksForMember(admin, memberId, composed, 'none', askBriefForEye(styling))
  const rank = (i: number) => (judged[i].check?.verdict === 'works' ? 0 : judged[i].check ? 1 : 2)
  const passing = composed.map((_, i) => i)
    .filter((i) => lookPasses(judged[i]))
    .sort((a, b) => rank(a) - rank(b) || a - b)
  const dims = new Map<string, any>((library as any[]).map((i) => [i.item_id, i]))
  const prefs = readStylePrefs(member)
  // Only checked looks are offered — an unchecked one is never spoken either.
  if (!passing.length) return { looks: [], occasionLabel: asked.label, error: checkDidNotRun(judged) ? CHECK_DOWN_ERROR : 'Nothing in her size passed the check for that right now' }
  const chosen = passing.slice(0, want)

  return {
    occasionLabel: asked.label,
    looks: chosen.map((i) => answerFor(
      composed[i].items,
      whyThisSuitsHer(
        composed[i].items.map((it) => ({ ...(dims.get(it.item_id ?? '') ?? {}), product_name: it.product_name, owned: !!it.owned })),
        prefs,
      ),
      dims,
    )),
  }
}

/** Outfits around one piece she owns or has saved, found by name. */
export async function outfitsAroundPiece(memberId: string, query: string, opts: ThroughStylist & { itemId?: string | null } = {}): Promise<{ piece?: string; looks: OutfitAnswer[]; error?: string }> {
  const admin = createAdminClient() as any
  const { data: member } = await admin.from('pilot_member').select('*').eq('member_id', memberId).maybeSingle()
  if (!member) return { looks: [], error: 'No MYRA account behind this link' }

  const owners = ownerRefsForMember({ member_id: memberId, auth_user_id: member.auth_user_id })
  const owned = await listOwnedItems(owners).catch(() => [])
  const { data: saved } = await admin.from('member_saved_item')
    .select('item:item_id(item_id, product_name, image_url, brand:brand_id(name))').eq('member_id', memberId).limit(60)
  const savedRows = ((saved ?? []) as any[]).map((r) => r.item).filter(Boolean)

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const score = (name: string) => words.filter((w) => name.toLowerCase().includes(w)).length
  const candidates = [...owned, ...savedRows].map((i: any) => ({ i, s: score(String(i.product_name ?? '')) }))
    .sort((a, b) => b.s - a.s)
  // A piece named by id (the one she is looking at in the chat) wins over words.
  const byId = opts.itemId
    ? (await admin.from('item').select('*, brand:brand_id(name)').eq('item_id', opts.itemId).maybeSingle()).data
    : null
  const hit = byId ?? (candidates[0]?.s ? candidates[0].i : null)
  if (!hit) return { looks: [], error: `Nothing in her wardrobe or saved pieces matches “${query}”` }

  // Judged once, answered every time (lib/styled-ways).
  const { getStyledWays, saveStyledWays } = await import('@/lib/styled-ways')
  const kept = await getStyledWays(admin, memberId, hit.item_id, 'blend').catch(() => [])
  if (kept.length >= LOOKS) {
    return { piece: hit.product_name, looks: kept.slice(0, LOOKS).map((l) => answerFor(l.items, l.why)) }
  }

  const [taste, library, lens, history] = await Promise.all([
    loadMemberTaste(admin, member, { personaId: opts.stylistId }),
    loadComposableLibrary(member),
    loadPersonaLens(admin, memberId, opts.stylistId),
    loadComposeHistory(admin, memberId),
  ])
  const pool = (library as any[]).some((i) => i.item_id === hit.item_id) ? library : [...(library as any[]), hit]
  const composed = composeMemberVariants(taste, pool as any, hit.item_id, LOOKS + 2, undefined, lens, history, { ownedMode: 'blend' })
  if (!composed.length) return { piece: hit.product_name, looks: [], error: 'Nothing goes with it in her size right now' }
  const judged = await judgeLooksForMember(admin, memberId, composed, 'none')
  const passing = composed.map((_, i) => i).filter((i) => lookPasses(judged[i]))
  if (!passing.length) return { piece: hit.product_name, looks: [], error: checkDidNotRun(judged) ? CHECK_DOWN_ERROR : 'Nothing with it passed the check right now' }
  const dims = new Map<string, any>((pool as any[]).map((i) => [i.item_id, i]))
  const prefs = readStylePrefs(member)
  const whyOf = (i: number) => whyThisSuitsHer(composed[i].items.map((it) => ({ ...(dims.get(it.item_id ?? '') ?? {}), product_name: it.product_name, owned: !!it.owned })), prefs)
  // Only what passed is kept, and only what passed is offered.
  saveStyledWays(admin, memberId, hit.item_id, 'blend', passing.slice(0, LOOKS).map((i) => ({
    items: composed[i].items.map((it: any) => ({ ...it, image_url: it.image_url ?? dims.get(it.item_id ?? '')?.image_url ?? null })),
    why: whyOf(i),
    verdict: judged[i].check?.verdict === 'works' ? 'works' : 'borderline',
    confidence: judged[i].check?.confidence ?? null,
  })), 'mcp').catch((err) => console.error('[styled-ways] mcp keep', err))
  return {
    piece: hit.product_name,
    looks: passing.slice(0, LOOKS).map((i) => answerFor(composed[i].items, whyOf(i), dims)),
  }
}

/** A piece found for her, with its picture. */
export interface ItemAnswer {
  item_id: string
  name: string
  brand: string
  price_gbp: number | null
  url: string | null
  image_url: string | null
  owned: boolean
  item_type: string | null
}

/**
 * PIECES IN HER SIZE that match some words — a brand, a kind of piece, a
 * colour, a material — seen through a stylist: her nevers remove pieces, her
 * brands and signature pieces lift them, her eye orders the rest.
 */
export async function findItems(
  memberId: string,
  opts: { words: string; brand?: string | null; type?: string | null; count?: number } & ThroughStylist,
): Promise<{ items: ItemAnswer[]; removed: number; error?: string }> {
  const admin = createAdminClient() as any
  const { data: member } = await admin.from('pilot_member').select('*').eq('member_id', memberId).maybeSingle()
  if (!member) return { items: [], removed: 0, error: 'No MYRA account behind this link' }

  const [library, lens, stylistRow] = await Promise.all([
    loadComposableLibrary(member),
    loadPersonaLens(admin, memberId, opts.stylistId),
    opts.stylistId ? admin.from('stylist').select('name, brief').eq('stylist_id', opts.stylistId).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const parsed = stylistRow?.data ? parseBrief(stylistRow.data.brief, stylistRow.data.name ?? '') : null
  const brief = parsed && !briefIsEmpty(parsed) ? parsed : null

  const words = (opts.words ?? '').toLowerCase().split(/[^a-z0-9&+é]+/).filter((w) => w.length > 1)
  const brand = opts.brand?.toLowerCase() ?? null
  const type = opts.type?.toLowerCase() ?? null
  const textOf = (it: any) => [it.product_name, it.item_type, it.colour_family, it.material_primary, it.material_category, it.brand?.name]
    .filter(Boolean).join(' ').toLowerCase().replace(/_/g, ' ')
  const piece = (it: any) => ({
    product_name: it.product_name, item_type: it.item_type, material_primary: it.material_primary, material_category: it.material_category,
    colour_family: it.colour_family, print_flag: it.print_flag, brand_name: it.brand?.name ?? null,
  })

  let removed = 0
  const scored = (library as any[]).map((it) => {
    const text = textOf(it)
    if (brand && !(it.brand?.name ?? '').toLowerCase().includes(brand)) return null
    if (type && !text.includes(type)) return null
    const wordHits = words.filter((w) => text.includes(w)).length
    if (words.length && !wordHits && !brand && !type) return null
    if (brief) {
      const j = judgeAgainstBrief([piece(it)], brief)
      if (j.blocked && !it.owned) { removed++; return null }
    }
    const fit = lens ? personaFitScore(lens, it) : 0
    const lift = brief ? briefAffinity(piece(it), brief) : 0
    return { it, s: wordHits * 2 + lift + fit }
  }).filter(Boolean) as { it: any; s: number }[]
  scored.sort((a, b) => b.s - a.s)

  const want = Math.max(1, Math.min(opts.count ?? 8, 12))
  return {
    removed,
    items: scored.slice(0, want).map(({ it }) => {
      const li = toLookItem(it)
      return {
        item_id: it.item_id, name: li.product_name, brand: li.brand, price_gbp: li.price_gbp ?? null,
        url: li.url ?? null, image_url: li.image_url ?? null, owned: li.owned, item_type: it.item_type ?? null,
      }
    }),
  }
}

/** Her wardrobe, in a line each. */
export async function wardrobeFor(memberId: string): Promise<string> {
  const admin = createAdminClient() as any
  const { data: member } = await admin.from('pilot_member').select('auth_user_id, name').eq('member_id', memberId).maybeSingle()
  const owners = ownerRefsForMember({ member_id: memberId, auth_user_id: member?.auth_user_id })
  const owned = await listOwnedItems(owners).catch(() => [])
  if (!owned.length) return 'Her wardrobe is empty in MYRA — nothing has been added yet.'
  return [`${owned.length} pieces of her own:`, ...owned.slice(0, 80).map((i: any) => `· ${i.brand?.name ?? 'her own'} — ${i.product_name}${i.colour_family ? ` (${i.colour_family})` : ''}`)].join('\n')
}

/** The brands she wears, and the ones MYRA never recommends. */
export async function brandsFor(memberId: string): Promise<string> {
  const admin = createAdminClient() as any
  const { data: member } = await admin.from('pilot_member').select('brands, brands_input_only').eq('member_id', memberId).maybeSingle()
  const named = ((member?.brands ?? []) as any[]).map((b) => (typeof b === 'string' ? b : b?.name)).filter(Boolean)
  const inputOnly = (member?.brands_input_only ?? []) as string[]
  if (!named.length) return 'She has not named any brands in MYRA yet.'
  return [
    `Brands she wears, her order: ${named.join(', ')}.`,
    inputOnly.length ? `Worn but never recommended back to her: ${inputOnly.join(', ')}.` : '',
  ].filter(Boolean).join('\n')
}

/** The pieces she saved while shopping, as rows — for a surface that draws them. */
export async function savedPiecesFor(memberId: string): Promise<(OutfitPiece & { gone: boolean })[]> {
  const admin = createAdminClient() as any
  const { data } = await admin.from('member_saved_item')
    .select('saved_at, source_host, item:item_id(item_id, product_name, price_gbp, retailer_url, stock_status, image_url, brand:brand_id(name))')
    .eq('member_id', memberId).order('saved_at', { ascending: false }).limit(40)
  return ((data ?? []) as any[]).filter((r) => r.item).map((r) => ({
    name: r.item.product_name, brand: r.item.brand?.name ?? r.source_host ?? '',
    price_gbp: r.item.price_gbp != null ? Number(r.item.price_gbp) : null, owned: false,
    url: r.item.retailer_url ?? null, image_url: r.item.image_url ?? null, gone: r.item.stock_status === 'out_of_stock', item_id: r.item.item_id ?? null,
  }))
}

/** The pieces she saved while shopping. */
export async function savedFor(memberId: string): Promise<string> {
  const admin = createAdminClient() as any
  const { data } = await admin.from('member_saved_item')
    .select('saved_at, source_host, item:item_id(product_name, price_gbp, retailer_url, stock_status, image_url, brand:brand_id(name))')
    .eq('member_id', memberId).order('saved_at', { ascending: false }).limit(40)
  const rows = ((data ?? []) as any[]).filter((r) => r.item)
  if (!rows.length) return 'She has not saved anything from the shops yet.'
  return [`${rows.length} pieces saved from the shops:`, ...rows.flatMap((r) => {
    const i = r.item
    const brand = i.brand?.name ?? r.source_host ?? ''
    const picture = pictureLine({ brand, name: i.product_name, image_url: i.image_url ?? null })
    return [
      `· ${brand} — ${i.product_name}${i.price_gbp ? ` · £${Math.round(Number(i.price_gbp))}` : ''}${i.stock_status === 'out_of_stock' ? ' (gone)' : ''}${i.retailer_url ? ` · ${i.retailer_url}` : ''}`,
      picture ? `  ${picture}` : '',
    ].filter(Boolean)
  })].join('\n')
}

/** Everything MYRA knows about her, in words. */
export async function styleFor(memberId: string): Promise<string> {
  const m = await memberMemory(memberId)
  return m.text || 'MYRA has not learned anything about her yet.'
}

/** An outfit, written out — each piece with its picture under it. */
export { outfitToText }

/** Which of these pieces she has already saved — so a heart opens filled. */
export async function savedIdsFor(memberId: string, itemIds: string[]): Promise<Set<string>> {
  const ids = Array.from(new Set(itemIds.filter(Boolean)))
  if (!ids.length) return new Set()
  const admin = createAdminClient() as any
  const { data } = await admin.from('member_saved_item').select('item_id').eq('member_id', memberId).in('item_id', ids)
  return new Set(((data ?? []) as any[]).map((r) => r.item_id))
}

/**
 * A HEART from inside an assistant: the one thing an assistant may write.
 * Saves (or unsaves) a piece MYRA holds, exactly as the heart on her own
 * pages does — her saved shelf, her size alerts, her ways to wear it.
 */
export async function setPieceSaved(memberId: string, itemId: string, saved: boolean): Promise<{ saved: boolean; error?: string }> {
  const admin = createAdminClient() as any
  const { data } = await admin.from('pilot_member').select('member_id, name, auth_user_id, brands, brands_input_only, sizes').eq('member_id', memberId).maybeSingle()
  if (!data) return { saved: false, error: 'No MYRA account behind this link' }
  const member = {
    member_id: data.member_id, name: data.name, auth_user_id: data.auth_user_id ?? null,
    brands: Array.isArray(data.brands) ? data.brands : [], brands_input_only: data.brands_input_only ?? [], sizes: data.sizes ?? {},
    actingAdmin: false, actorUserId: null,
  }
  const { saveItemForMember, unsaveItemForMember } = await import('@/lib/mirror/save')
  const r = saved ? await saveItemForMember(member, itemId) : await unsaveItemForMember(member, itemId)
  return { saved: !!r.saved, error: r.error }
}

/**
 * The pieces among these already shot on a model (Mirror's SEE ON A MODEL,
 * mirror_model_shot): item_id → picture. A look drawn in an assistant leads
 * with the first of its pieces that has one.
 */
export async function modelShotsFor(itemIds: string[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(itemIds.filter(Boolean)))
  if (!ids.length) return new Map()
  const admin = createAdminClient() as any
  const { data } = await admin.from('mirror_model_shot').select('item_id, image_url').eq('status', 'done').in('item_id', ids)
  return new Map(((data ?? []) as any[]).filter((r) => r.image_url).map((r) => [r.item_id, r.image_url as string]))
}

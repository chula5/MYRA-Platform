// MYRA Mirror — style a piece from someone else's site.
//
// Two asks on a brand site's product: WITH MY WARDROBE (looks around it from
// what she owns) and STYLE INSPIRATION (looks around it from MYRA's own
// pieces). Same composer, same look check, same "why" as the Dressing Room's
// STYLE THIS — see styleOwnedPiece in private-stylist/actions.ts. The only
// new work is letting the hero be a product MYRA has never seen: it becomes a
// draft item row (never in the feed), scored inline, then composed around.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { classifyExternalProduct } from '@/lib/brand-watch'
import { insertItemTolerantly } from '@/lib/wardrobe/store'
import { isOwnedItem } from '@/lib/wardrobe/owned-items'
import { analyseProductImage } from '@/app/admin/items/analyse-image'
import { scoreUpdateFor } from '@/lib/item-scoring'
import { loadBrandGraph, resolveBrandNames } from '@/lib/brand-affinity'
import { composeMemberVariants, tooSimilarVariant } from '@/lib/pilot-composer'
import { slotForItemType } from '@/lib/composer'
import { judgeLooksForMember, lookPasses, checkDidNotRun, CHECK_DOWN_ERROR } from '@/lib/look-check'
import { whyThisSuitsHer } from '@/lib/look-why'
import { readStylePrefs } from '@/lib/pilot-stylist'
import { occasionsForMember, OCCASION_LABEL } from '@/lib/client-occasions'
import {
  loadComposableLibrary, loadMemberTaste, loadPersonaLens, loadComposeHistory, type StyledLook,
} from '@/app/admin/private-stylist/actions'
import { shoeKind } from '@/lib/review-checks'
import type { MirrorMember } from './auth'
import { getStyledWays, saveStyledWays, shownPieceCounts } from '@/lib/styled-ways'

/**
 * wardrobe    — only what she owns goes around the piece.
 * inspiration — only MYRA's brands go around it.
 * blend       — both, competing for every slot. What the Mirror's picks use:
 *               a look she can half-wear today is the one worth showing, and
 *               splitting the pool forced a choice she never asked for.
 */
export type StyleMode = 'wardrobe' | 'inspiration' | 'blend'
export interface SiteProduct {
  url: string
  title: string
  brand?: string | null
  type?: string | null
  price?: number | null
  image?: string | null
  available?: boolean | null
  sizes?: { label: string; available: boolean }[] | null
}
export interface StyleResult {
  looks: StyledLook[]
  hidden?: number
  error?: string
  hero?: { item_id: string; product_name: string; image_url: string | null }
  /** False when the looks have not been through MYRA's eye yet (the quick pass). */
  checked?: boolean
}

const LOOKS = 3
const MIN_WARDROBE = 6

/** The kind of shoe a look is finished with: heel, tall boot, ankle boot, flat… */
const shoeKindOf = (items: any[]) => items.map((it) => shoeKind(it)).find(Boolean) ?? null

/**
 * The kept looks to show again, a different kind of shoe in each where there
 * is one. Null means build afresh: too few are kept, or every one wears the
 * same kind of shoe (what was kept before 2026-12-27, when boots never reached
 * her). Twice as many as the panel shows, all one kind, is a real answer, a
 * wardrobe of loafers say, and is not paid for again.
 */
export function keptWithVariety<T extends { items: any[] }>(kept: T[], want: number): T[] | null {
  if (kept.length < want) return null
  const seen = new Set<string>()
  const fresh = kept.filter((k) => {
    const kind = shoeKindOf(k.items)
    if (!kind || seen.has(kind)) return false
    seen.add(kind)
    return true
  })
  if (seen.size < 2 && kept.length < want * 2) return null
  return [...fresh, ...kept.filter((k) => !fresh.includes(k))].slice(0, want)
}

/** The site's URL without query/hash — how we recognise the same piece next time. */
function baseUrl(url: string): string {
  try { const u = new URL(url); return `${u.origin}${u.pathname}` } catch { return url.split(/[?#]/)[0] }
}

// An article, a newsletter or a video is never a piece, whatever its headline
// says: "I'm A Fashion Data Analyst, But Still Can't Get Dressed" (Substack) was
// read as a midi dress and styled three ways (2026-10-20). The extension has its
// own fashion check; this one holds on the server for any page that reaches it.
const PUBLISHING_HOST_RE = /(^|\.)(substack\.com|medium\.com|beehiiv\.com|ghost\.io|wordpress\.com|blogspot\.com|tumblr\.com|youtube\.com)$/i
const EDITORIAL_PATH_RE = /\/(blogs?|journal|editorial|news|stories|story|articles?|magazine)\//i

/** True for a page that is writing, not a product: a publishing platform, or an editorial page with no price. */
export function notAProductPage(p: Pick<SiteProduct, 'url' | 'price'>): boolean {
  let u: URL
  try { u = new URL(p.url) } catch { return false }
  if (PUBLISHING_HOST_RE.test(u.hostname)) return true
  return p.price == null && EDITORIAL_PATH_RE.test(`${u.pathname}/`)
}

/**
 * The item row for a site product — found by URL, or created and scored. A
 * mirror item is `draft` with `source = 'mirror'`: it can be composed around
 * for her, and it never enters the feed or the library.
 */
export async function ensureMirrorItem(p: SiteProduct, member: MirrorMember, adminIn?: any, opts: { score?: boolean } = {}): Promise<{ item?: any; error?: string }> {
  if (notAProductPage(p)) return { error: 'Not a piece MYRA styles' }
  const admin = adminIn ?? (createAdminClient() as any)
  const base = baseUrl(p.url)
  // Oldest first, so a piece that was written more than once (two requests
  // racing on different servers) always resolves to the SAME row — the looks
  // MYRA keeps are filed under the row's id, and a different copy each time
  // meant building and checking them again.
  const { data: existing } = await admin.from('item').select('*, brand(*)').like('retailer_url', `${base}%`).neq('status', 'archived').order('created_at', { ascending: true }).limit(1)
  let item = existing?.[0] ?? null

  if (!item) {
    if (!p.image) return { error: 'No picture of this piece to work from' }
    const scanned = classifyExternalProduct({
      url: p.url, title: p.title, description: '', category: p.type ?? '', brand: p.brand ?? null,
      price: p.price ?? null, currency: null, images: [p.image], available: p.available !== false,
    })
    if (!scanned.itemType) return { error: "MYRA can't tell what kind of piece this is yet" }
    if (scanned.nonFashion) return { error: 'Not a piece MYRA styles' }
    const graph = await loadBrandGraph(admin)
    const brand = p.brand ? resolveBrandNames(graph, [p.brand]).matched[0] : undefined
    const host = (() => { try { return new URL(p.url).host } catch { return '' } })()
    const ins = await insertItemTolerantly(admin, {
      brand_id: brand?.brand_id ?? null,
      item_type: scanned.itemType,
      product_name: p.title.slice(0, 200),
      retailer_url: base,
      image_url: p.image,
      price: p.price ?? null,
      currency: 'GBP',
      price_gbp: p.price ?? null,
      colour_family: scanned.colourFamily,
      material_category: scanned.materialCategory,
      material_primary: scanned.materialPrimary,
      stock_status: p.available === false ? 'out_of_stock' : 'in_stock',
      available: p.available !== false,
      status: 'draft',
      source: 'retailer_api', // item_source_enum has no 'mirror' — discovery_source + admin_notes carry the provenance
      in_inventory: false,
      discovery_source: 'mirror',
      admin_notes: `MYRA Mirror — ${member.name} asked to style this on ${host}${brand ? '' : p.brand ? ` (brand "${p.brand}" not in MYRA)` : ''}`,
    })
    // Two asks for a new piece reach here at once on different servers. The
    // unique index (migration 0124) refuses the second write, and whichever
    // row is oldest for the page is the piece from now on — so reselect rather
    // than trust our own insert, and if ours was a second copy, fold it.
    const { data: oldest } = await admin.from('item').select('*, brand(*)').like('retailer_url', `${base}%`).neq('status', 'archived').order('created_at', { ascending: true }).limit(1)
    item = oldest?.[0] ?? null
    if (!item) return { error: ins.error ?? 'Could not keep a note of this piece' }
    if (ins.itemId && item.item_id !== ins.itemId) {
      await admin.from('item').update({ status: 'archived', admin_notes: `Merged into ${item.item_id} (same page written twice)` }).eq('item_id', ins.itemId)
    }
  }

  // Score it so the composer can read its shape, structure and colour depth.
  // A save skips this (it must be instant); the first take or style scores it.
  if (opts.score !== false && item && item.structure == null && item.image_url) {
    const read = await analyseProductImage(String(item.image_url))
    if (read.data) {
      const update = scoreUpdateFor(item, read.data as any)
      if (Object.keys(update).length) {
        await admin.from('item').update({ ...update, scored_at: new Date().toISOString() }).eq('item_id', item.item_id)
        item = { ...item, ...update }
      }
    }
  }
  return { item }
}

/** Looks around a mirror item, in her wardrobe or in MYRA's pieces — the STYLE THIS pipeline with a foreign hero. */
export async function styleExternalPiece(
  hero: any,
  mode: StyleMode,
  member: MirrorMember,
  adminIn?: any,
  opts: { check?: boolean } = {},
): Promise<StyleResult> {
  const admin = adminIn ?? (createAdminClient() as any)
  const { data: row } = await admin.from('pilot_member').select('*').eq('member_id', member.member_id).single()
  if (!row) return { looks: [], error: 'Member not found' }
  const heroView = { item_id: hero.item_id, product_name: hero.product_name, image_url: hero.image_url ?? null }

  // What MYRA already keeps around this piece, in this pool, is the answer
  // when it is complete — judged once, shown every time (lib/styled-ways).
  if (opts.check !== false) {
    const kept = await getStyledWays(admin, member.member_id, hero.item_id, mode, { limit: 24 }).catch(() => [])
    // A pair of shoes is the same kind of shoe in every look: nothing to vary.
    const show = shoeKind(hero) ? (kept.length >= LOOKS ? kept.slice(0, LOOKS) : null) : keptWithVariety(kept, LOOKS)
    if (show) return { hero: heroView, checked: true, looks: show }
  }

  const library = await loadComposableLibrary(row)
  let pool: any[]
  if (mode === 'wardrobe') {
    const owned = library.filter((i) => isOwnedItem(i as any))
    if (owned.length < MIN_WARDROBE) return { looks: [], hero: heroView, error: 'Import your wardrobe in MYRA to style with it' }
    pool = [...owned, hero]
  } else if (mode === 'blend') {
    // loadComposableLibrary already returns her owned pieces alongside the
    // retail ones in her size, so the whole library IS the blend.
    pool = [...library, hero]
  } else {
    pool = [...library.filter((i) => !isOwnedItem(i as any)), hero]
  }

  const [taste, lens, history, shown] = await Promise.all([
    loadMemberTaste(admin, row),
    loadPersonaLens(admin, member.member_id),
    loadComposeHistory(admin, member.member_id),
    shownPieceCounts(admin, member.member_id).catch(() => new Map<string, number>()),
  ])
  // What the Mirror has already put around her other pieces counts as shown.
  // The delivery history alone never saw it, so the same flat, tote and
  // bracelet took their slots for every piece she looked at (7 of 15 looks
  // wore one pair of ME+EM flats). Shown pieces step back; her kept ones
  // still step forward.
  shown.forEach((n, id) => { if (id !== hero.item_id) history.seenCounts.set(id, (history.seenCounts.get(id) ?? 0) + n) })
  // Near-ties break differently for each piece: the rotation is seeded by the
  // hero as well as the occasion, so two pieces with the same history do not
  // shortlist the same eight shoes in the same order.
  const heroShuffle = Array.from(hero.item_id as string).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7)
  // ONE PIECE, THREE LIVES. A blazer she is looking at is worth having only if
  // she can see where she would wear it, so the panel answers in her own
  // occasions — the ones she actually dresses for, most often first — rather
  // than three variations on the same afternoon.
  const occasionIds = occasionsForMember(row.occasions).filter((id) => id !== 'kids').slice(0, LOOKS)
  const ownedMode = mode === 'inspiration' ? 'retail_only' : 'blend'
  const perOccasion: { id: string | null; label: string; look: any }[] = []
  // Each occasion composes on its own, so they all start from the same rotation
  // and the same best bag and best earrings win every time — three looks that
  // finished identically. Shifting the rotation per occasion asks for a
  // different answer each time, the way Reshuffle does in the Dressing Room.
  ;(occasionIds.length ? occasionIds : [null]).forEach((id, oi) => {
    const occ = id
      ? { id: id as any, climate: null, workDressCode: row.work_dress_code ?? null }
      : undefined
    // Three occasions compose a pair each; a member who dresses for none
    // gets one composition, so it has to carry the full set on its own.
    const perPass = occasionIds.length ? 2 : LOOKS
    for (const look of composeMemberVariants(taste, pool as any, hero.item_id, perPass, occ, lens, history, { ownedMode, shuffle: oi + heroShuffle, shoeVariety: true })) {
      perOccasion.push({ id, label: id ? (OCCASION_LABEL[id] ?? id) : '', look })
    }
  })
  const composed = perOccasion.map((p) => p.look)
  if (!composed.length) {
    return {
      looks: [], hero: heroView,
      error: mode === 'wardrobe'
        ? 'Nothing in your wardrobe goes with this piece yet'
        : 'Nothing in MYRA goes with this piece in your size right now',
    }
  }
  const dimsAll = new Map<string, any>((pool as any[]).map((i) => [i.item_id, i]))
  /**
   * One look per occasion, best first — each occasion composes a pair, so the
   * second is its reserve. Two occasions that would show her the same outfit
   * are not two answers: the later one takes its reserve instead.
   *
   * Distinctness is judged HERE, across occasions, not inside the composer.
   * The composer only keeps its own pair apart, so three occasions each took
   * the single best bag and the single best earrings and the panel showed one
   * outfit three times with a coat added to one of them. Same test the
   * composer uses on its siblings: the supporting pieces have to differ, and
   * no two looks may finish on the same bag or the same jewellery.
   */
  const sigOf = (i: number) => composed[i].items.map((x: any) => x.item_id).sort().join('|')
  const idsOf = (i: number): (string | null | undefined)[] =>
    (composed[i].items as any[]).map((x) => x.item_id as string | null | undefined)
  const finishOf = (i: number) => new Set(
    idsOf(i).filter((id): id is string => {
      if (!id || id === hero.item_id) return false
      const slot = slotForItemType(dimsAll.get(id)?.item_type)
      return slot === 'bag' || slot === 'jewellery'
    }),
  )
  const oneEach = (order: number[]) => {
    const takenOcc = new Set<string>()
    const takenLook = new Set<string>()
    const out: number[] = []
    const sharesFinish = (i: number) => {
      const f = finishOf(i)
      return out.some((j) => Array.from(finishOf(j)).some((id) => f.has(id)))
    }
    const sameShoes = (i: number) => {
      const kind = shoeKindOf((composed[i].items as any[]).filter((x) => x.item_id !== hero.item_id))
      return !!kind && out.some((j) => shoeKindOf(composed[j].items) === kind)
    }
    const tooSimilar = (i: number) => out.some((j) => tooSimilarVariant(idsOf(i), idsOf(j), hero.item_id))
    const take = (i: number, ok: (i: number) => boolean) => {
      if (out.includes(i) || takenLook.has(sigOf(i)) || !ok(i)) return false
      takenLook.add(sigOf(i))
      out.push(i)
      return true
    }
    // One look per occasion, best first, each a different outfit finished
    // differently — then loosen only as far as her library forces: a repeated
    // bag or earring, and finally rank order, so this never returns fewer
    // looks than it did before.
    // A new kind of shoe each time first, then any.
    for (const ok of [(x: number) => !sameShoes(x), () => true]) {
      for (const i of order) {
        if (out.length >= LOOKS) break
        const occ = perOccasion[i].id ?? ''
        if (takenOcc.has(occ)) continue
        if (take(i, (x) => ok(x) && !tooSimilar(x) && !sharesFinish(x))) takenOcc.add(occ)
      }
    }
    // Room left over (she dresses for fewer occasions than we show): fill it
    // with the reserves rather than showing her two looks when three passed.
    for (const i of order) { if (out.length >= LOOKS) break; take(i, (x) => !tooSimilar(x)) }
    for (const i of order) { if (out.length >= LOOKS) break; take(i, () => true) }
    return out
  }
  const prefsAll = readStylePrefs(row)
  const withImages = (items: any[]) => items.map((it) => ({ ...it, image_url: dimsAll.get(it.item_id ?? '')?.image_url ?? null }))
  // The quick pass: what MYRA composed, before its eye has been over it. The
  // panel shows these in a few seconds and replaces them with the checked set.
  if (opts.check === false) {
    return {
      hero: heroView,
      checked: false,
      looks: oneEach(composed.map((_, i) => i)).slice(0, LOOKS).map((i) => ({
        look_id: null,
        image_url: null,
        occasion_id: perOccasion[i].id,
        occasion_label: perOccasion[i].label,
        items: withImages(composed[i].items),
        why: whyThisSuitsHer(composed[i].items.map((it) => ({ ...(dimsAll.get(it.item_id ?? '') ?? {}), product_name: it.product_name, owned: !!it.owned })), prefsAll),
      })),
    }
  }
  const judged = await judgeLooksForMember(admin, member.member_id, composed, 'none')
  const rank = (i: number) => (judged[i].check?.verdict === 'works' ? 0 : judged[i].check ? 1 : 2)
  const survived = composed.map((_, i) => i)
    .filter((i) => lookPasses(judged[i]))
    .sort((a, b) => rank(a) - rank(b) || a - b)
  const passing = oneEach(survived)
  const dims = new Map<string, any>(pool.map((i) => [i.item_id, i]))
  const prefs = readStylePrefs(row)
  const looks: StyledLook[] = passing.slice(0, LOOKS).map((i) => ({
    look_id: null,
    image_url: null,
    occasion_id: perOccasion[i].id,
    occasion_label: perOccasion[i].label,
    // Each piece carries its picture: the pop-out and the extension's panel
    // both show the look, and a composed LookItem has no image of its own.
    items: composed[i].items.map((it: any) => ({ ...it, image_url: dims.get(it.item_id ?? '')?.image_url ?? null })),
    why: whyThisSuitsHer(composed[i].items.map((it: any) => ({ ...(dims.get(it.item_id ?? '') ?? {}), product_name: it.product_name, owned: !!it.owned })), prefs),
  }))
  // Kept for next time — never in the way of this answer.
  saveStyledWays(admin, member.member_id, hero.item_id, mode, passing.slice(0, LOOKS).map((i, k) => ({
    items: looks[k].items,
    why: looks[k].why,
    verdict: judged[i].check?.verdict === 'works' ? 'works' : 'borderline',
    confidence: judged[i].check?.confidence ?? null,
    occasion_id: perOccasion[i].id,
    occasion_label: perOccasion[i].label || null,
  })), 'mirror').catch((err) => console.error('[styled-ways] mirror keep', err))
  return {
    hero: heroView,
    checked: true,
    hidden: composed.length - survived.length,
    looks,
    ...(passing.length ? {} : { error: checkDidNotRun(judged) ? CHECK_DOWN_ERROR : 'Nothing passed the check for this piece right now' }),
  }
}

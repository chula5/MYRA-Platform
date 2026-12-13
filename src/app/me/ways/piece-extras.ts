'use server'

// THE PIECE SHEET'S EXTRAS (redesign 2026-12-02, Chloe's Product mockup):
// what the sheet shows around the picture, fetched after it has drawn —
// the brand's logo and site, a line of details, the sizes the shop has with
// hers marked, how many of her own pieces sit in the same world, and SIMILAR
// PIECES: the library pieces of the same kind closest to it, so a tap on one
// opens the same sheet again (a recurring way of looking).
//
// Nothing here holds the sheet up: every part fails quietly to empty.

import { createAdminClient } from '@/lib/supabase-server'
import { resolveClientMember } from '@/lib/client-member'
import { itemPseudoVector } from '@/lib/brand-affinity'
import { cosine } from '@/lib/taste-vector'
import { loadMemberSizeProfile, loadSizeRowsFor } from '@/lib/size-availability'
import { sizeCategoryFor } from '@/lib/size-canonical'
import { slotForItemType } from '@/lib/composer'
import type { ItemWithBrand } from '@/lib/admin-queries'
import { rankSimilar, coloursNear, colourOf, nameWordsOf, PRICE_WINDOW } from '@/lib/similar-pieces'
import { loadTasteGraph, blockedForHer } from '@/lib/taste-graph'
import type { WaysPiece } from './actions'

export interface PieceExtras {
  brand_logo: string | null
  /** The brand's own shop: the home page of the site the piece is sold on. */
  brand_site: string | null
  /** "Cotton · blue" — material and colour, when the library knows them. */
  details: string | null
  sizes: { label: string; in_stock: boolean }[]
  /** Her size in this piece's sizing, when she has told MYRA. */
  her_size: string | null
  /** Her own pieces of other kinds that sit in the same world as this one. */
  matches_owned: number
  /** Those pieces themselves, closest first, so a tap on the pill shows them. */
  owned_matches: WaysPiece[]
  similar: WaysPiece[]
}

const EMPTY: PieceExtras = { brand_logo: null, brand_site: null, details: null, sizes: [], her_size: null, matches_owned: 0, owned_matches: [], similar: [] }
const SIMILAR = 12
/** What likeness is read from: the card, the tags and the scored dimensions. */
const SIMILAR_COLS = 'item_id, product_name, item_type, image_url, retailer_url, price_gbp, colour_family, colour_hex, material_category, material_primary, material_weight, material_formality, pattern, sheen, surface, fit, length, rise, structure, shoulder, waist_definition, leg_opening, neckline, sleeve, ownership, stock_status, brand_id, brand(name)'
/** How close one of her own pieces must sit to count as going with it. */
const OWNED_CLOSE = 0.82

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ')

function siteOf(url: string | null | undefined): string | null {
  if (!url) return null
  try { const u = new URL(url); return `${u.protocol}//${u.host}/` } catch { return null }
}

/**
 * SIMILAR PIECES. Candidates are pulled the way they will be judged — the same
 * kind of piece at about the same money, by its colour, by the words in its
 * name (fur, kilt, pleated) — rather than whichever 700 the database hands
 * over first, then ranked on everything MYRA knows (lib/similar-pieces).
 */
async function similarTo(admin: any, it: any, memberId: string, itemId: string): Promise<WaysPiece[]> {
  try {
    if (!it.item_type) return []
    const price = Number(it.price_gbp) > 0 ? Number(it.price_gbp) : null
    const base = (windowed = true) => {
      let q = admin.from('item').select(SIMILAR_COLS)
        .eq('item_type', it.item_type).in('status', ['ready', 'live']).not('image_url', 'is', null)
        .neq('item_id', itemId).neq('stock_status', 'out_of_stock').neq('ownership', 'owned')
      if (windowed && price) q = q.gte('price_gbp', Math.floor(price * PRICE_WINDOW.below)).lte('price_gbp', Math.ceil(price * PRICE_WINDOW.above))
      return q
    }
    const colours = coloursNear(colourOf(it))
    const words = nameWordsOf(it)
    const [graph, ...pools] = await Promise.all([
      loadTasteGraph(admin, memberId).catch(() => null),
      base().limit(400),
      colours.length ? base().in('colour_family', colours).limit(300) : null,
      words.length ? base().or(words.map((w) => `product_name.ilike.%${w}%`).join(',')).limit(300) : null,
      // The same thing at other money, for when little sits at hers.
      words.length ? base(false).or(words.map((w) => `product_name.ilike.%${w}%`).join(',')).limit(200) : base(false).limit(200),
    ])
    const rows = pools.flatMap((r: any) => (r?.data ?? []) as any[])
      .filter((r) => r.ownership !== 'owned' && !(graph && blockedForHer(graph, r)))
    return rankSimilar(it, rows, { count: SIMILAR, herBrands: graph?.weights })
      .map(({ it: r }): WaysPiece => ({
        item_id: r.item_id, product_name: r.product_name ?? 'Piece', brand: r.brand?.name ?? null,
        image_url: r.image_url ?? null, url: r.retailer_url ?? null, price_gbp: r.price_gbp ?? null,
      }))
  } catch (e) { console.error('[piece extras] similar', e); return [] }
}

export async function pieceExtrasFor(itemId: string, asMemberId?: string): Promise<PieceExtras> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return EMPTY
  const admin = createAdminClient() as any
  const { data: it } = await admin.from('item').select('*, brand(name, logo_url)').eq('item_id', itemId).maybeSingle()
  if (!it) return EMPTY

  const details = [it.material_primary, it.colour_family].filter(Boolean).map((s: string) => cap(String(s).toLowerCase())).join(' · ') || null
  const vector = itemPseudoVector(it as ItemWithBrand)

  const [sizes, similar, owned] = await Promise.all([
    // The shop's sizes, hers marked.
    (async () => {
      try {
        const [rows, ctx] = await Promise.all([loadSizeRowsFor([itemId]), loadMemberSizeProfile(me.memberId)])
        const list = rows.get(itemId) ?? []
        const cat = sizeCategoryFor(it.item_type)
        const want = cat ? ctx.profile[cat]?.value ?? null : null
        const hers = want == null ? null
          : list.find((r) => r.canonical_value === want || (r.canonical_values ?? []).includes(want))?.size_label ?? null
        // Smallest first: numbers by value (UK 4 before UK 10), letter sizes XXS→XXL.
        const LETTERS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL']
        const rank = (l: string) => { const n = l.match(/\d+(\.\d+)?/); if (n) return parseFloat(n[0]); const i = LETTERS.indexOf(l.trim().toUpperCase()); return i >= 0 ? i - 100 : 1e6 }
        const ordered = [...list].sort((x, y) => rank(x.size_label) - rank(y.size_label))
        return { sizes: ordered.map((r) => ({ label: r.size_label, in_stock: !!r.in_stock })), her_size: hers }
      } catch { return { sizes: [], her_size: null } }
    })(),
    // Pieces of the same kind that are really like it (lib/similar-pieces).
    similarTo(admin, it, me.memberId, itemId),
    // Her own pieces of other kinds that sit in its world.
    (async () => {
      try {
        if (!me.authUserId) return [] as WaysPiece[]
        const { data } = await admin.from('item').select('*, brand(name)')
          .eq('ownership', 'owned').eq('owner_user_id', me.authUserId).neq('status', 'archived').limit(300)
        const slot = slotForItemType(it.item_type)
        return ((data ?? []) as any[])
          .filter((r) => r.item_id !== itemId && r.image_url && slotForItemType(r.item_type) !== slot)
          .map((r) => ({ r, c: cosine(itemPseudoVector(r as ItemWithBrand), vector) }))
          .filter((x) => x.c >= OWNED_CLOSE)
          .sort((a, b) => b.c - a.c)
          .map(({ r }): WaysPiece => ({
            item_id: r.item_id, product_name: r.product_name ?? 'Piece', brand: r.brand?.name ?? null,
            image_url: r.image_url ?? null, url: r.retailer_url ?? null, price_gbp: r.price_gbp ?? null,
          }))
      } catch { return [] as WaysPiece[] }
    })(),
  ])

  return {
    brand_logo: it.brand?.logo_url ?? null,
    brand_site: siteOf(it.retailer_url),
    details,
    sizes: sizes.sizes,
    her_size: sizes.her_size,
    matches_owned: owned.length,
    owned_matches: owned,
    similar,
  }
}

/** Just the brand's face for a piece — logo and site — for the piece view inside a look. */
export async function brandFaceFor(itemId: string): Promise<{ logo: string | null; site: string | null }> {
  try {
    const admin = createAdminClient() as any
    const { data } = await admin.from('item').select('retailer_url, brand(logo_url)').eq('item_id', itemId).maybeSingle()
    return { logo: data?.brand?.logo_url ?? null, site: siteOf(data?.retailer_url) }
  } catch { return { logo: null, site: null } }
}

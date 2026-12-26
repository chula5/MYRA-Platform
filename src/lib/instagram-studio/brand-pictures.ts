// INSTAGRAM STUDIO — a brand's own pictures, for the slides about brands.
//
// Read from the brand's own shop while she chooses: the pictures on its front page (the
// campaign) and its pieces. Most of the brands MYRA carries are on Shopify, which gives both
// openly and keeps every picture at one address (cdn.shopify.com), so that is the only place a
// picture is taken from. A brand sold only through a department store has no front page of its
// own here: what MYRA holds of its pieces is offered instead.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { readShopProduct } from '@/lib/brand-watch'
import { labelRows } from './brand-lists'

/** `held`: a piece already in MYRA and in stock; `sold`: one the shop has none left of. */
export interface BrandPicture { url: string; name: string; held?: boolean; sold?: boolean }
export interface BrandPictures { brand: string; campaign: BrandPicture[]; pieces: BrandPicture[] }

const db = () => createAdminClient() as any
const CDN = /^https:\/\/cdn\.shopify\.com\//
const UA = { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36' }
const NOT_A_PICTURE = /logo|icon|favicon|payment|klarna|badge|sprite|placeholder|size[-_ ]?(guide|chart|advice)/i

/** Brands by name, those with pieces first; for the ADD A BRAND box. */
export async function findBrands(q: string): Promise<{ brand_id: string; name: string }[]> {
  const like = q.trim().replace(/[%_,()\\]/g, ' ').slice(0, 40)
  if (like.length < 2) return []
  const { data } = await db().from('brand').select('brand_id, name, vector_item_count').ilike('name', `%${like}%`).order('vector_item_count', { ascending: false, nullsFirst: false }).limit(8)
  return ((data ?? []) as { brand_id: string; name: string }[]).map(({ brand_id, name }) => ({ brand_id, name }))
}

const read = async (url: string): Promise<string> => {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(12_000) })
  return res.ok ? res.text() : ''
}

/** The pictures on a shop's front page, as addresses on Shopify's own store. */
export function frontPictures(html: string, base: string): string[] {
  const found: string[] = []
  const at = /(?:https?:)?\/\/[^"'\s)<>]*?\/(?:cdn\/shop\/|s\/files\/1\/[\d/]+)(files\/[^"'\s?)<>,&\\]+\.(?:jpe?g|png|webp))/gi
  const page = html.replace(/\\\//g, '/')
  for (let m = at.exec(page); m; m = at.exec(page)) found.push(base + m[1].replace(/_(?:\d+x\d*|\{width\}x?)(?=\.\w+$)/, ''))
  return Array.from(new Set(found)).filter((u) => !NOT_A_PICTURE.test(u))
}

export async function brandPictures(input: { brandId?: string; name?: string }): Promise<BrandPictures | null> {
  const named = (input.name ?? '').replace(/[%_,()\\]/g, ' ').trim()
  if (!input.brandId && !named) return null
  // A label can be on more than one row (its name, and a second row a shop's address made:
  // "heirlome.com"), or under another spelling ("THE POSSE"): labelRows finds them all.
  const { data: rows } = await db().from('brand').select('brand_id, name, aliases').order('vector_item_count', { ascending: false, nullsFirst: false }).limit(2000)
  const every = (rows ?? []) as { brand_id: string; name: string; aliases: string[] | null }[]
  const all = input.brandId ? every.filter((r) => r.brand_id === input.brandId) : labelRows(every, named).slice(0, 4)
  const brand = all.find((r) => r.name.toLowerCase() === named.toLowerCase()) ?? all[0]
  if (!brand) return null
  const ids = all.map((r) => r.brand_id)
  // Never a member's own clothes: only what the shops sell.
  const { data } = await db().from('item').select('product_name, image_url, retailer_url').in('brand_id', ids).eq('ownership', 'retail').eq('status', 'ready').neq('stock_status', 'out_of_stock').limit(200)
  const items = (data ?? []) as { product_name: string; image_url: string | null; retailer_url: string | null }[]
  const held = items.filter((i) => CDN.test(i.image_url ?? '')).map((i) => ({ url: i.image_url!.split('?')[0], name: i.product_name, held: true }))

  const hosts = new Map<string, number>()
  for (const i of items) { try { const h = new URL(i.retailer_url ?? '').hostname; hosts.set(h, (hosts.get(h) ?? 0) + 1) } catch { /* no address */ } }
  const host = Array.from(hosts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0]
  let campaign: BrandPicture[] = [], pieces: BrandPicture[] = []
  if (host) {
    // A shop that sells other brands too is not this brand's own: its front page is not theirs.
    const { data: others } = await db().from('item').select('brand_id').ilike('retailer_url', `%//${host}/%`).not('brand_id', 'in', `(${ids.join(',')})`).limit(5)
    if (!((others ?? []) as unknown[]).length) {
      const [front, list] = await Promise.all([read(`https://${host}/`).catch(() => ''), read(`https://${host}/products.json?limit=60`).catch(() => '')])
      let products: { title: string; images: { src: string; width?: number }[]; variants?: { available?: boolean }[] }[] = []
      try { products = JSON.parse(list).products ?? [] } catch { /* not a Shopify shop */ }
      // MYRA has no menswear, and a gift card is not a piece.
      products = products.filter((p) => { const r = readShopProduct(`https://${host}`, p); return !r.menswear && !r.nonFashion })
      // Where the shop keeps its pictures: from its list of pieces, or, when the shop will not
      // give the list just now (it turns away a busy address), from the pictures MYRA holds.
      const base = [...products.flatMap((p) => p.images).map((i) => i.src), ...held.map((h) => h.url)].map((u) => u.match(/^https:\/\/cdn\.shopify\.com\/s\/files\/1\/[\d/]+?\/(?=files|products)/)?.[0]).find(Boolean)
      if (base) campaign = frontPictures(front, base).slice(0, 60).map((url) => ({ url, name: '' }))
      // The first and the last picture of each: one is usually worn, the other the piece alone.
      pieces = products.flatMap((p) => [p.images[0], p.images[p.images.length - 1]].filter((i) => i && CDN.test(i.src) && (i.width ?? 1000) >= 700 && !NOT_A_PICTURE.test(i.src)).map((i) => ({ url: i.src.split('?')[0], name: p.title, sold: !(p.variants ?? []).some((v) => v.available) })))
    }
  }
  const once = (list: BrandPicture[]) => list.filter((p, i) => list.findIndex((x) => x.url === p.url) === i)
  return { brand: brand.name, campaign: once(campaign), pieces: once([...pieces, ...held]).slice(0, 120) }
}

// INSTAGRAM STUDIO — every piece in a brand post can be bought from MYRA.
//
// The pictures on a brand slide come from the brand's own shop, so a piece chosen there may not be
// in the library yet. Before the post is drawn each one is found in MYRA, or added to it the way
// Brand Watch keeps a piece: its price in pounds, its sizes, its stock and its link, read from the
// shop today. One that is sold out, or that cannot be added, does not go in a post.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { detectStoreCurrency, foldBrandName, readShopProduct } from '@/lib/brand-watch'
import { keepQueueRows, type KeepReport } from '@/lib/brand-watch-keep'
import { toGbpAmount } from '@/lib/currency'
import type { PostLayout } from './layouts'
import { matchHeld, sameName, sameShopPicture, type HeldPiece } from './brand-piece-match'

const db = () => createAdminClient() as any
const COLS = 'item_id, brand_id, product_name, image_url, retailer_url, price, currency, price_gbp, item_type, status, stock_status'
const sellable = (i: HeldPiece) => ['ready', 'live'].includes(i.status) && i.stock_status !== 'out_of_stock'

interface Shop { brandIds: string[]; origin: string | null; held: HeldPiece[] }

/** The brand's rows, its pieces, and the shop that is its own (not a store that sells others too). */
async function shopOf(name: string): Promise<Shop> {
  const { data: rows } = await db().from('brand').select('brand_id, name')
  const key = foldBrandName(name)
  const all = (rows ?? []) as { brand_id: string; name: string }[]
  let mine = all.filter((r) => foldBrandName(r.name) === key)
  // "Tove" is TOVE Studio in the library.
  if (!mine.length && key.length > 3) mine = all.filter((r) => foldBrandName(r.name).startsWith(key))
  const brandIds = mine.map((r) => r.brand_id)
  if (!brandIds.length) return { brandIds, origin: null, held: [] }
  const held: HeldPiece[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('item').select(COLS).in('brand_id', brandIds).eq('ownership', 'retail').order('item_id').range(from, from + 999)
    if (error) throw new Error(error.message)
    held.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  const count = new Map<string, number>()
  for (const i of held) { try { const o = new URL(i.retailer_url ?? '').origin; count.set(o, (count.get(o) ?? 0) + 1) } catch { /* no address */ } }
  const origin = Array.from(count.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  if (!origin) return { brandIds, origin, held }
  const { data: others } = await db().from('item').select('item_id').ilike('retailer_url', `${origin}/%`).not('brand_id', 'in', `(${brandIds.join(',')})`).limit(1)
  return { brandIds, origin: (others ?? []).length ? null : origin, held }
}

/** The shop's product that shows this picture, looked for page by page. */
async function productsShowing(origin: string, wanted: { image: string; name: string }[]): Promise<Map<string, any>> {
  const found = new Map<string, any>()
  for (let page = 1; page <= 4 && found.size < wanted.length; page++) {
    const res = await fetch(`${origin}/products.json?limit=250&page=${page}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) MYRA-BrandWatch/1.0', Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(20_000) })
    if (!res.ok) { if (page === 1) throw new Error(`${origin} answered ${res.status}`); break }
    const batch: any[] = (await res.json().catch(() => null))?.products ?? []
    for (const w of wanted) {
      if (found.has(w.image)) continue
      const p = batch.find((x) => (x.images ?? []).some((i: any) => sameShopPicture(i?.src, w.image))) ?? (w.name ? batch.find((x) => sameName(x.title, w.name)) : null)
      if (p) found.set(w.image, p)
    }
    if (batch.length < 250) break
  }
  return found
}

/** Through the Brand Watch queue and its KEEP, so a piece added here is a piece like any other. */
async function addToLibrary(shop: Shop, product: any, currency: string | null): Promise<{ itemId: string | null; soldOut: boolean }> {
  const p = readShopProduct(shop.origin!, product)
  if (p.menswear || p.nonFashion) return { itemId: null, soldOut: false }
  const { data: before } = await db().from('brand_watch_queue').select('queue_id').eq('retailer_url', p.url).limit(1)
  let queueId = before?.[0]?.queue_id as string | undefined
  const row = {
    product_name: p.title, image_url: p.images[0] ?? '', price: p.price != null ? String(p.price) : null, currency,
    price_gbp: toGbpAmount(p.price, currency), stock_status: p.stockStatus, stock_sizes: p.sizesInStock, status: 'queued',
    admin_notes: 'Added for an Instagram brand post.',
  }
  if (queueId) await db().from('brand_watch_queue').update(row).eq('queue_id', queueId)
  else {
    const { data: watched } = await db().from('watched_brand').select('watched_brand_id').in('brand_id', shop.brandIds).limit(1)
    const { data, error } = await db().from('brand_watch_queue').insert([{
      ...row, watched_brand_id: watched?.[0]?.watched_brand_id ?? null, brand_id: shop.held.find((h) => h.retailer_url?.startsWith(shop.origin!))?.brand_id ?? shop.brandIds[0],
      shopify_product_id: p.shopifyProductId, shopify_handle: p.handle, retailer_url: p.url, item_type: p.itemType, colour_family: p.colourFamily,
      material_category: p.materialCategory, material_primary: p.materialPrimary, discovery_score: p.score, discovered_at: new Date().toISOString(),
    }]).select('queue_id').single()
    if (error) throw new Error(error.message)
    queueId = data.queue_id
  }
  const report: KeepReport = { outOfStock: [], lowStock: [], untyped: [] }
  // `auto`: a piece added for a post is not one of her taste decisions, so it teaches nothing.
  await keepQueueRows(db(), [queueId!], { auto: true, liveStock: true, report })
  const { data: kept } = await db().from('brand_watch_queue').select('item_id').eq('queue_id', queueId).maybeSingle()
  return { itemId: kept?.item_id ?? null, soldOut: report.outOfStock.length > 0 }
}

export interface PostPieces { items: HeldPiece[]; added: number; error?: string }

/**
 * The library's piece for everything the slides show. The pieces laid on a slide must all be in
 * MYRA and in stock, or the post is not made. A photograph that is a shop's product picture brings
 * its piece in too; one that is a campaign picture names nothing, and passes.
 */
export async function piecesForBrandPost(slides: PostLayout[]): Promise<PostPieces> {
  const byBrand = new Map<string, { image: string; name: string; must: boolean }[]>()
  const want = (brand: string, w: { image: string; name: string; must: boolean }) => { if (brand) byBrand.set(brand, [...(byBrand.get(brand) ?? []).filter((x) => x.image !== w.image || x.must), w]) }
  for (const s of slides) {
    s.photos.forEach((image, i) => want(s.captions[i] || s.title, { image, name: '', must: false }))
    for (const p of s.pieces) want(p.brand || s.title, { image: p.image, name: p.name, must: true })
  }
  const items: HeldPiece[] = [], problems: string[] = []
  let added = 0
  await Promise.all(Array.from(byBrand.entries()).map(async ([brand, wanted]) => {
    const shop = await shopOf(brand)
    const missing: typeof wanted = []
    for (const w of wanted) {
      const has = matchHeld(shop.held, w)
      if (has && sellable(has)) items.push(has)
      else if (has && w.must) problems.push(`${brand}: ${has.product_name} is ${has.status === 'archived' ? 'not in MYRA any more' : 'sold out'}`)
      else if (!has) missing.push(w)
    }
    if (!missing.length) return
    const must = missing.filter((w) => w.must)
    if (!shop.origin) { must.forEach((w) => problems.push(`${brand}: ${w.name || 'a piece'} is not in MYRA`)); return }
    let found: Map<string, any>
    try { found = await productsShowing(shop.origin, missing) } catch (err) {
      console.error('[brand-pieces]', brand, err)
      if (must.length) problems.push(`${brand}: their shop would not open just now, so ${must.map((w) => w.name || 'a piece').join(' and ')} could not be added`)
      return
    }
    const currency = found.size ? await detectStoreCurrency(shop.origin) : null
    const done = new Map<string, string | null>()
    for (const w of missing) {
      const product = found.get(w.image)
      if (!product) { if (w.must) problems.push(`${brand}: ${w.name || 'a piece'} is no longer in their shop`); continue }
      // Two pictures of one piece are one piece; a piece held under another name is not added twice.
      const known = shop.held.find((h) => (h.retailer_url ?? '').split('?')[0].endsWith(`/products/${product.handle}`))
      if (known && sellable(known)) { items.push(known); continue }
      if (known || done.has(product.handle)) { if (w.must && (known || !done.get(product.handle))) problems.push(`${brand}: ${product.title} is sold out`); continue }
      // A sold-out picture is only a picture: nothing to add for it.
      if (!w.must && !(product.variants ?? []).some((v: any) => v.available)) continue
      const made = await addToLibrary(shop, product, currency).catch((err) => { console.error('[brand-pieces] add', brand, err); return { itemId: null, soldOut: false } })
      done.set(product.handle, made.soldOut ? null : made.itemId)
      if (!made.itemId || made.soldOut) { if (w.must) problems.push(`${brand}: ${product.title} ${made.soldOut ? 'is sold out' : 'could not be added to MYRA'}`); continue }
      const { data } = await db().from('item').select(COLS).eq('item_id', made.itemId).single()
      if (data) { items.push(data); added++ }
    }
  }))
  const once = items.filter((p, i) => items.findIndex((x) => x.item_id === p.item_id) === i)
  return { items: once, added, error: problems.length ? `${problems.join('. ')}. Choose another piece with CHANGE PICTURES` : undefined }
}

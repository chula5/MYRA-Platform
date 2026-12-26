// INSTAGRAM STUDIO — every brand she can make a post about, for the lists on the BRANDS tab:
// the labels MYRA stocks whose pictures can go in a post (brand-pictures.ts says why only those).

import 'server-only'
import { unstable_cache } from 'next/cache'
import { createAdminClient } from '@/lib/supabase-server'
import { shelfOf, type BrandRow, type ShelfBrand } from './brand-lists'

const db = () => createAdminClient() as any

async function read(): Promise<ShelfBrand[]> {
  const { data, error } = await db().from('brand').select('brand_id, name, aliases, picker_group, core_category, median_price_overall, vector_item_count, created_at').eq('status', 'stocked').limit(2000)
  if (error) throw new Error(error.message)
  const brands = shelfOf((data ?? []) as BrandRow[])
  const out: ShelfBrand[] = []
  // A small question for each brand, a few at a time: reading every piece at once is 27,000 rows.
  let next = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < brands.length) {
      const { ids, ...b } = brands[next++]
      const { data: items, error: failed } = await db().from('item').select('image_url').in('brand_id', ids).eq('ownership', 'retail').eq('status', 'ready').neq('stock_status', 'out_of_stock').like('image_url', 'https://cdn.shopify.com/%').limit(4)
      if (failed) throw new Error(failed.message)
      const pictures = Array.from(new Set(((items ?? []) as { image_url: string }[]).map((i) => i.image_url.split('?')[0])))
      if (pictures.length >= 3) out.push({ ...b, pictures: pictures.slice(0, 3) })
    }
  }))
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** Read once and remembered for six hours: a brand joins MYRA a few times a week. */
export const brandShelf = unstable_cache(read, ['instagram-brand-shelf-1'], { revalidate: 6 * 3600 })

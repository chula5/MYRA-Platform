// The matching half of brand-pieces.ts, with no imports, so it can be tested on its own.

export interface HeldPiece {
  item_id: string; brand_id: string; product_name: string; image_url: string | null; retailer_url: string | null
  price: string | null; currency: string | null; price_gbp: number | null; item_type: string; status: string; stock_status: string | null
}

const file = (url: unknown) => String(url ?? '').split('?')[0].split('/').pop()!.toLowerCase().replace(/_(?:\d+x\d*|x\d+)(?=\.\w+$)/, '')
const plain = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** One picture in a shop, whatever size it was asked for in. */
export const sameShopPicture = (a: unknown, b: unknown) => !!file(a) && file(a) === file(b)
export const sameName = (a: unknown, b: unknown) => !!plain(a) && plain(a) === plain(b)

/** The piece MYRA already holds: by its picture, else by its whole name; one that can be bought first. */
export function matchHeld(held: HeldPiece[], w: { image: string; name: string }): HeldPiece | null {
  const hits = held.filter((h) => sameShopPicture(h.image_url, w.image) || sameName(h.product_name, w.name))
  const buyable = (h: HeldPiece) => (['ready', 'live'].includes(h.status) && h.stock_status !== 'out_of_stock' ? 0 : 1)
  return hits.sort((a, b) => buyable(a) - buyable(b))[0] ?? null
}

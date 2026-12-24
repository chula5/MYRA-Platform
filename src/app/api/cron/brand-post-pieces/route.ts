// The ready-made brand collections (BRANDS tab) stay shoppable: every piece laid on their slides is
// in MYRA, added from the brand's own shop if it is not. Once they are all in, this reads the
// library and opens no shop. A piece that is sold out or gone is named in the answer.

import { NextRequest, NextResponse } from 'next/server'
import { BRAND_COLLECTIONS } from '@/lib/instagram-studio/brand-collections'
import { piecesForBrandPost } from '@/lib/instagram-studio/brand-pieces'
import { cleanLayout } from '@/lib/instagram-studio/layouts'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return new NextResponse('Unauthorized', { status: 401 })
  // The pieces only: a campaign picture has nothing to look up.
  const slides = BRAND_COLLECTIONS.flatMap((c) => c.slides).filter((s) => s.pieces?.length)
    .map((s) => cleanLayout({ layout: s.layout, title: s.brand, photos: [], pieces: s.pieces!.map((p) => ({ ...p, brand: s.brand, price: '' })) }))
  const got = await piecesForBrandPost(slides)
  if (got.error) console.warn('[brand-post-pieces]', got.error)
  return NextResponse.json({ held: got.items.length, added: got.added, missing: got.error ?? null })
}

// INSTAGRAM STUDIO — a ready template as she is choosing it: the picture itself, drawn from the
// choices in the address, before anything is put on a post.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { isCloudinaryUrl } from '@/lib/cloudinary-persist'
import { composeLayout } from '@/lib/instagram-studio/layout-draw'
import { cleanLayout, isBrandLayout, isPictureAddress } from '@/lib/instagram-studio/layouts'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  try {
    const layout = cleanLayout(JSON.parse(req.nextUrl.searchParams.get('l') ?? '{}'))
    // Only MYRA's own pictures are ever fetched for a post.
    // (a brand slide may also use the brand's own shop pictures).
    const brand = isBrandLayout(layout.layout)
    if (brand && !layout.pieces.every((p) => isPictureAddress(p.image))) return NextResponse.json({ error: 'Choose one of the brand\u2019s own pictures' }, { status: 400 })
    if (!layout.photos.every((u) => isCloudinaryUrl(u) || (brand && isPictureAddress(u)))) return NextResponse.json({ error: 'Choose one of the project photos' }, { status: 400 })
    const jpeg = await composeLayout(layout)
    return new NextResponse(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=600' } })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'The picture could not be drawn' }, { status: 500 })
  }
}

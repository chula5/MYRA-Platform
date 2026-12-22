// INSTAGRAM STUDIO — the BRANDS tab's reading: brands by name (?q=), or one brand's pictures
// (?brand=<id> or ?name=<name>).

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { brandPictures, findBrands } from '@/lib/instagram-studio/brand-pictures'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  const p = req.nextUrl.searchParams
  try {
    if (p.has('q')) return NextResponse.json({ brands: await findBrands(p.get('q') ?? '') })
    const found = await brandPictures({ brandId: p.get('brand') ?? undefined, name: p.get('name') ?? undefined })
    return found ? NextResponse.json(found, { headers: { 'cache-control': 'private, max-age=900' } }) : NextResponse.json({ error: 'That brand is not in the library' }, { status: 404 })
  } catch (err) {
    console.error('[instagram-studio] brand pictures', err)
    return NextResponse.json({ error: 'Their pictures could not be read. Try again' }, { status: 500 })
  }
}

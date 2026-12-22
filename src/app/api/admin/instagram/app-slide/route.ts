// INSTAGRAM STUDIO — an app slide as she is choosing it: the picture itself, drawn from the
// choices in the address, so the page can show it before anything is added to a post.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { composeAppSlide } from '@/lib/instagram-studio/app-slide'
import { appSlideFromQuery } from '@/lib/instagram-studio/app-views'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  try {
    const jpeg = await composeAppSlide(appSlideFromQuery(req.nextUrl.searchParams))
    return new NextResponse(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=300' } })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'The slide could not be drawn' }, { status: 500 })
  }
}

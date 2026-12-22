// Instagram themes cron — every morning (see vercel.json). Reads the magazines' and
// newsletters' feeds and adds the day's new post themes to /admin/instagram → THEMES, so there
// is always a fresh list waiting. Adds suggestions only: nothing is composed or posted.
//
// Also callable manually:
//   curl -H "Authorization: Bearer $CRON_SECRET" https://…/api/cron/instagram-themes

import { NextRequest, NextResponse } from 'next/server'
import { pullThemes } from '@/lib/instagram-studio/themes'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return true // no secret configured — allow (matches Vercel default)
  return req.headers.get('authorization') === `Bearer ${secret}`
}

export async function GET(req: NextRequest) {
  if (!authorised(req)) return new NextResponse('Unauthorized', { status: 401 })
  return NextResponse.json(await pullThemes())
}

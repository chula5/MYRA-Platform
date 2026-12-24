// Every quarter of an hour: the Instagram posts whose time has come (lib/instagram-studio/schedule).
// This one publishes, so with no secret set it does nothing rather than run for anyone, and a
// server on the Mac never posts beside the live one.

import { NextRequest, NextResponse } from 'next/server'
import { publishDue } from '@/lib/instagram-studio/schedule'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new NextResponse('Unauthorized', { status: 401 })
  if (!process.env.VERCEL) return NextResponse.json({ skipped: 'only the live site posts' })
  const result = await publishDue()
  if (result.posted || result.missed || result.failed || result.error) console.log('[instagram-schedule]', JSON.stringify(result))
  return NextResponse.json(result)
}

// INSTAGRAM STUDIO — one outfit inside a post (look-change.ts), behind the admin gate.
//   GET ?photo=<url>     the look that photograph is a take of
//   GET ?look=<id>       how that look stands now: polled while its photograph is taken
//   POST reshoot         another photograph of the same pieces
//   POST restyle         other pieces, a new draft and a new photograph
// Putting a photograph on the slide is the main route's setLayoutPhoto.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { keepTake, lookNow, lookOfPhoto } from '@/lib/instagram-studio/look-change'
import { canShootHere, nudgeShootQueue, reshootReviewLook, restyleReviewLook } from '@/lib/review-projects'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  const q = req.nextUrl.searchParams
  const lookId = q.get('look')
  // On a machine that can take photographs, a waiting one starts now.
  if (lookId) void nudgeShootQueue()
  const look = lookId ? await lookNow(lookId) : await lookOfPhoto(q.get('photo') ?? '')
  return NextResponse.json({ look, shootsHere: canShootHere() })
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const lookId = typeof body?.lookId === 'string' ? body.lookId : ''
  let error: string | undefined
  if (body?.action === 'reshoot' || body?.action === 'restyle') await keepTake(lookId).catch(() => {})
  if (body?.action === 'reshoot') error = (await reshootReviewLook(lookId)).error
  else if (body?.action === 'restyle') error = (await restyleReviewLook(lookId, Array.isArray(body?.items) ? body.items : [])).error
  else return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  return NextResponse.json({ look: await lookNow(lookId), shootsHere: canShootHere(), error })
}

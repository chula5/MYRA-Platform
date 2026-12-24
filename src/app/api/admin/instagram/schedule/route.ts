// INSTAGRAM STUDIO — when posts go up (lib/instagram-studio/schedule), behind the admin gate.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { loadSchedule, schedulePosts, unschedulePosts } from '@/lib/instagram-studio/schedule'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  return NextResponse.json(await loadSchedule())
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  let error: string | undefined
  if (body?.action === 'set') error = (await schedulePosts((Array.isArray(body?.items) ? body.items : []).map((i: any) => ({ postId: str(i?.postId), at: str(i?.at) })))).error
  else if (body?.action === 'clear') error = (await unschedulePosts((Array.isArray(body?.postIds) ? body.postIds : []).map(str).filter(Boolean))).error
  else return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  return NextResponse.json({ ...(await loadSchedule()), error })
}

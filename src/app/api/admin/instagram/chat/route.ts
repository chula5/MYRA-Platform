// INSTAGRAM STUDIO — talking to a post (lib/instagram-studio/post-chat), behind the admin gate.
// Answers with the studio's fresh state, like the main route.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { chatAboutPost, type ChatTurn } from '@/lib/instagram-studio/post-chat'
import { loadState } from '@/lib/instagram-studio/store'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const history: ChatTurn[] = (Array.isArray(body?.history) ? body.history : [])
    .filter((t: any) => (t?.from === 'her' || t?.from === 'myra') && typeof t?.text === 'string').slice(-8)
  const chat = await chatAboutPost(String(body?.postId ?? ''), String(body?.message ?? ''), history)
  return NextResponse.json({ ...(await loadState()), chat })
}

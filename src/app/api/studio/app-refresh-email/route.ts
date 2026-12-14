// "MYRA has a new look" — a preview copy, as MYRA, through Resend. Admin-gated.
//
//   /api/studio/app-refresh-email?to=you@example.com&name=Chloe
//       one copy to one address, for a final look in a real inbox
//
// There is no send-to-everyone yet: that comes once the draft is approved.

import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { sendAppRefreshEmail } from '@/lib/studio/app-refresh-email'

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET(req: NextRequest) {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.id !== process.env.ADMIN_USER_ID) return new NextResponse('Not found', { status: 404 })

  const q = req.nextUrl.searchParams
  const to = q.get('to')?.trim() ?? ''
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: `Not a valid address: ${to || '(none)'} — add ?to=` }, 400)
  const result = await sendAppRefreshEmail(to, q.get('name')?.trim() || '', { sample: true })
  return json({ ...result, note: result.sent ? 'Resend accepted it — check the inbox.' : 'Not sent — the error above says why.' })
}

// FIRST LOOKS, AFTER THE FACT — fill a shelf and tell her on her phone.
//
// Chloe, 2026-12-21: members who joined before first looks worked were filled
// by hand, and she asked that they be told their looks are ready, and that a
// member who named more brands gets a fuller shelf (FIRST_LOOKS_FULL). Looks
// landed from a script cannot reach a phone: only this server holds the push
// key. So this route does both, for the members named.
//
// Not on a schedule. Chloe (signed in as admin) or the cron secret may call it.
//
//   ?members=<id>,<id>   required: who (real members with a login only)
//   ?dry=1               count and word it; land nothing, send nothing
//   ?tell=0              top up only, no phone alert

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-server'
import { isAdminRequest } from '@/lib/admin-request'
import { topUpFirstLooks } from '@/lib/review-to-members'
import { pushToMember } from '@/lib/push/notify'
import { MEMBER_HOME } from '@/lib/member-home'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

async function authorised(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') === `Bearer ${secret}`) return true
  return isAdminRequest()
}

export async function GET(req: NextRequest) {
  if (!(await authorised(req))) return new NextResponse('Unauthorized', { status: 401 })
  const q = req.nextUrl.searchParams
  const ids = (q.get('members') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!ids.length) return NextResponse.json({ error: 'members=<id>,<id> is required' }, { status: 400 })
  const dry = q.get('dry') === '1'
  const tell = q.get('tell') !== '0'
  const admin = createAdminClient() as any

  const { data: members } = await admin.from('pilot_member')
    .select('member_id, name').in('member_id', ids).eq('is_synthetic', false).not('auth_user_id', 'is', null)
  const out: Record<string, unknown>[] = []
  for (const m of (members ?? []) as { member_id: string; name: string }[]) {
    try {
      const top = await topUpFirstLooks(admin, m.member_id, { dryRun: dry })
      const looks = top.before + top.landed
      const body = `Your first ${looks} looks are ready to view.`
      const push = !tell || !looks ? 'not asked' : dry ? 'dry run' : await pushToMember(admin, m.member_id, {
        title: 'MYRA', body, url: MEMBER_HOME, collapseId: 'first-looks',
      })
      out.push({ name: m.name, ...top, looks, body, push })
    } catch (err) {
      out.push({ name: m.name, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return NextResponse.json({ dry, members: out })
}

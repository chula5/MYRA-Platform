// What else could go in a project (lib/review-project-suggest). Asked for once when the page
// opens, apart from the poll: it reads the library and every outfit made.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { suggestForProject } from '@/lib/review-project-suggest'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  try {
    return NextResponse.json(await suggestForProject((await ctx.params).id))
  } catch (err) {
    console.error('[api/admin/review-projects] suggest', err)
    return NextResponse.json({ outfits: [], pieces: [], error: 'The suggestions did not load. Try again' }, { status: 500 })
  }
}

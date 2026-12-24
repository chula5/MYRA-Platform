// INSTAGRAM STUDIO — "a post around silk coats" (lib/instagram-studio/post-ask), behind the admin gate.
//   POST ask          the outfits already made about it, and post options drawn from them
//   POST photograph   the ones with no photograph join the shoot queue
//   POST compose      new outfits on the subject, as an Outfit Review project

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { askForPost } from '@/lib/instagram-studio/post-ask'
import { adoptOutfit } from '@/lib/instagram-studio/made-outfits'
import { writeStyleNote } from '@/lib/style-note'
import { canShootHere, createReviewProject, reshootReviewLook } from '@/lib/review-projects'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  switch (body?.action) {
    case 'ask': return NextResponse.json({ ...(await askForPost(String(body?.text ?? ''))), shootsHere: canShootHere() })
    case 'photograph': {
      const ids = (Array.isArray(body?.lookIds) ? body.lookIds : []).filter((x: unknown): x is string => typeof x === 'string').slice(0, 20)
      let queued = 0
      for (const id of ids) {
        const lookId = await adoptOutfit(id)
        if (lookId && !(await reshootReviewLook(lookId)).error) queued++
      }
      return NextResponse.json({ queued, shootsHere: canShootHere(), error: ids.length && !queued ? 'Those outfits could not be sent to be photographed' : undefined })
    }
    case 'compose': {
      const subject = String(body?.subject ?? '').trim().slice(0, 140)
      const made = await createReviewProject({ brief: subject, targetAnchors: 8, style: await writeStyleNote({ title: subject, brief: subject }) })
      return NextResponse.json({ projectId: made.project?.project_id ?? null, error: made.error })
    }
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
}

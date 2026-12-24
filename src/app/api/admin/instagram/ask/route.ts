// INSTAGRAM STUDIO — "a post around silk coats" (lib/instagram-studio/post-ask), behind the admin gate.
//   POST ask          the outfits already made about it, and post options drawn from them
//   POST photograph   the ones with no photograph join the shoot queue
//   POST find         the outfits already made about it, and nothing else (choosing some to add to a post)
//   POST project      the outfits made from a picture she dropped in, as they stand
//   POST options      post options drawn from the outfits she ticked
//   POST compose      new outfits on the subject, as an Outfit Review project

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { askForPost } from '@/lib/instagram-studio/post-ask'
import { findMadeOutfits, type MadeOutfit } from '@/lib/instagram-studio/made-outfits'
import { dropState, optionsFrom, photographOutfit } from '@/lib/instagram-studio/drop-in'
import { plainSubject } from '@/lib/instagram-studio/subject'
import { writeStyleNote } from '@/lib/style-note'
import { canShootHere, createReviewProject } from '@/lib/review-projects'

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
        if (await photographOutfit(id)) queued++
      }
      return NextResponse.json({ queued, shootsHere: canShootHere(), error: ids.length && !queued ? 'Those outfits could not be sent to be photographed' : undefined })
    }
    case 'find': {
      const said = String(body?.text ?? '').trim().slice(0, 200)
      if (said.length < 3) return NextResponse.json({ outfits: [] })
      try { return NextResponse.json({ outfits: (await findMadeOutfits(plainSubject(said) || said)).slice(0, 80), shootsHere: canShootHere() }) } catch (err) {
        console.error('[instagram-studio] find', err)
        return NextResponse.json({ outfits: [], error: 'The outfits could not be read just now. Try again' })
      }
    }
    case 'project': return NextResponse.json({ ...(await dropState(String(body?.projectId ?? ''))), shootsHere: canShootHere() })
    case 'options': {
      const outfits = (Array.isArray(body?.outfits) ? body.outfits : []).filter((o: any) => typeof o?.lookId === 'string' && typeof o?.photo === 'string' && Array.isArray(o?.pieces)).slice(0, 20) as MadeOutfit[]
      const options = await optionsFrom(String(body?.about ?? '').slice(0, 300) || 'The edit', outfits)
      return NextResponse.json({ options, error: options.length ? undefined : 'Choose outfits that have been photographed' })
    }
    case 'compose': {
      const subject = String(body?.subject ?? '').trim().slice(0, 140)
      const made = await createReviewProject({ brief: subject, targetAnchors: 8, style: await writeStyleNote({ title: subject, brief: subject }) })
      return NextResponse.json({ projectId: made.project?.project_id ?? null, error: made.error })
    }
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
}

// INSTAGRAM STUDIO — a picture dropped in: the outfits made from it, and posts drawn from them.
//
// Chloe, 2026-12-24: "dropping in an image and making outfits should also sit on the Instagram
// post area, so I can drop in reference items to create outfits around, or inspiration, and write
// something with it, like how the Outfit Review works."
//
// The picture makes an Outfit Review project (api/admin/review-projects): one engine, so a look
// made here is in Outfit Review too. This file only reads that project the way the studio shows
// outfits, and turns the photographed ones into post options.

import 'server-only'
import { getReviewLook, getReviewProject, pickReviewLook, reshootReviewLook } from '@/lib/review-projects'
import { adoptOutfit, lookAsOutfit, type MadeOutfit } from './made-outfits'
import { postOptions, readAsk, type PostOption } from './post-ask'

export interface DropState {
  project: { id: string; title: string; status: string; done: number; of: number; error: string | null; picture: string | null } | null
  outfits: MadeOutfit[]
  error?: string
}

const RANK = { ready: 0, waiting: 1, none: 2, refused: 3 }

export async function dropState(projectId: string): Promise<DropState> {
  const { project, looks, error } = await getReviewProject(projectId)
  if (!project) return { project: null, outfits: [], error: error ?? 'Those outfits are no longer there' }
  return {
    project: { id: project.project_id, title: project.title, status: project.status, done: project.anchors_tried, of: project.anchors_total, error: project.error, picture: project.inspiration?.image_url ?? project.anchor?.image_url ?? null },
    outfits: looks.filter((l) => l.decision !== 'skipped').map(lookAsOutfit).sort((a, b) => RANK[a.state] - RANK[b.state]),
  }
}

/** Post options from the photographed outfits she ticked. */
export async function optionsFrom(about: string, outfits: MadeOutfit[]): Promise<PostOption[]> {
  if (!outfits.some((o) => o.photo)) return []
  const { titles, kicker } = await readAsk(about)
  return postOptions(outfits, titles, kicker)
}

/** An outfit sent for its photograph: a look nobody has said yes to yet is picked, which queues it. */
export async function photographOutfit(id: string): Promise<boolean> {
  const lookId = await adoptOutfit(id)
  const look = lookId ? await getReviewLook(lookId) : null
  if (!look) return false
  if (look.shoot_status === 'queued' || look.shoot_status === 'running') return true
  return !(look.decision === 'picked' ? await reshootReviewLook(look.look_id) : await pickReviewLook(look.look_id)).error
}

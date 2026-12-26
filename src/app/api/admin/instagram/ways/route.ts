// INSTAGRAM STUDIO — 3 WAYS (lib/instagram-studio/three-ways), behind the admin gate. Every
// answer carries the runs as they stand.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { changeWaysLook, listWays, makeWaysPost, photographWays, refuseWaysLook, regenerate, searchWays, startWays, undoWays, wallWays } from '@/lib/instagram-studio/three-ways'
import { deleteReviewProject, nudgeShootQueue } from '@/lib/review-projects'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80)
  const wall = req.nextUrl.searchParams.get('wall')
  if (q) return NextResponse.json(await searchWays(q, wall !== null ? 120 : 24))
  if (wall !== null) return NextResponse.json(await wallWays(wall.slice(0, 20), Math.max(0, Math.round(Number(req.nextUrl.searchParams.get('from')) || 0))))
  // On a machine that can take photographs, waiting ones start now.
  void nudgeShootQueue()
  return NextResponse.json(await listWays())
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const list = (v: unknown) => (Array.isArray(v) ? v : []).map(str).filter(Boolean)
  let error: string | undefined
  let postId: string | undefined
  let done: Record<string, unknown> = {}
  switch (str(body?.action)) {
    case 'start': error = (await startWays({ title: str(body?.title), ask: str(body?.ask), occasions: list(body?.occasions), mood: typeof body?.mood === 'string' ? body.mood : null, count: Number(body?.count) || 1, itemIds: list(body?.itemIds) })).error; break
    case 'photograph': error = (await photographWays(list(body?.lookIds))).error; break
    case 'post': { const r = await makeWaysPost(str(body?.projectId), Number(body?.index), list(body?.lookIds), str(body?.layout), str(body?.instead) || undefined); error = r.error; postId = r.postId; break }
    case 'change': { const { error: e, ...r } = await changeWaysLook(str(body?.lookId), { out: str(body?.out) || undefined, in: body?.in && typeof body.in === 'object' ? body.in : undefined }); error = e; done = r; break }
    case 'regenerate': { const { error: e, ...r } = await regenerate(str(body?.projectId), Number(body?.index), str(body?.way) || null); error = e; done = r; break }
    case 'refuse': { const r = await refuseWaysLook(str(body?.lookId)); error = r.error; done = { undo: r.undo }; break }
    case 'undo': error = (await undoWays({ restore: str(body?.undo?.restore) || undefined, lookId: str(body?.undo?.lookId), items: Array.isArray(body?.undo?.items) ? body.undo.items : [], drop: list(body?.undo?.drop), bring: list(body?.undo?.bring) })).error; break
    case 'remove': {
      // Only a run no photograph was asked for: the rest belong to Outfit Review.
      const run = (await listWays(str(body?.projectId))).runs[0]
      error = !run ? 'That is no longer there' : run.posts.some((p) => p.ways.some((w) => w.looks.some((l) => l.chosen))) ? 'It has photographs, so it is kept. Delete it in Outfit Review' : (await deleteReviewProject(run.projectId)).error
      break
    }
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
  return NextResponse.json({ ...(await listWays()), ...done, error, postId })
}

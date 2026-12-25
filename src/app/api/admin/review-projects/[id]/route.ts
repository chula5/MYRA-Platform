// One Outfit Review project: its looks (polled while it composes and shoots),
// and the decisions on them — pick (→ draft outfit + Higgsfield shoot), skip,
// restore, edit (swap / remove), reshoot; keep or turn down a look MYRA picked;
// ask MYRA to pick; pause, resume, delete the project.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import {
  getReviewProject, pickReviewLook, skipReviewLook, restoreReviewLook, editReviewLook, reshootReviewLook,
  setReviewProjectStatus, deleteReviewProject, keepReviewPick, requestAutoPick, nudgeShootQueue, styleProjectPieces } from '@/lib/review-projects'
import { addOutfitToProject, takeOutOfProject } from '@/lib/instagram-studio/made-outfits'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest())) return NextResponse.json({ looks: [], error: 'Not authorised' }, { status: 401 })
  const { id } = await ctx.params
  void nudgeShootQueue()
  return NextResponse.json(await getReviewProject(id))
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  const { id } = await ctx.params
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const action = String(body?.action ?? '')
  const lookId = typeof body?.lookId === 'string' ? body.lookId : ''
  switch (action) {
    case 'pick': return NextResponse.json(await pickReviewLook(lookId))
    case 'skip': return NextResponse.json(await skipReviewLook(lookId))
    case 'restore': return NextResponse.json(await restoreReviewLook(lookId))
    case 'edit': return NextResponse.json(await editReviewLook(lookId, Array.isArray(body?.items) ? body.items : []))
    case 'reshoot': return NextResponse.json(await reshootReviewLook(lookId))
    // A look MYRA picked: KEEP makes it Chloe's yes (skip turns it down).
    case 'keep': return NextResponse.json(await keepReviewPick(lookId))
    // MYRA, PICK FOR ME: check every anchor's looks, pick the best, shoot it.
    case 'autopick': return NextResponse.json(await requestAutoPick(id))
    // What else could go in (./suggest): an outfit already made, or pieces to style here.
    case 'add-outfit': return NextResponse.json(await addOutfitToProject(id, String(body?.outfitId ?? '')))
    case 'take-out': return NextResponse.json(await takeOutOfProject(id, String(body?.outfitId ?? '')))
    case 'style-pieces': return NextResponse.json(await styleProjectPieces(id, Array.isArray(body?.itemIds) ? body.itemIds.map(String) : []))
    case 'pause': return NextResponse.json(await setReviewProjectStatus(id, 'paused'))
    case 'resume': return NextResponse.json(await setReviewProjectStatus(id, 'queued'))
    case 'delete': return NextResponse.json(await deleteReviewProject(id))
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
}

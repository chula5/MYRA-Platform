// INSTAGRAM STUDIO, VIDEOS — themes, their frames, ideas, cut-outs, and keeping a made video.
// Admin only. The film is drawn and encoded in the browser; this route never sees the file, only signs
// its upload and, once it is up, keeps it as a draft post.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { loadState } from '@/lib/instagram-studio/store'
import { createReelPost, cutPiece, cutShoot, getReelFrames, listReelThemes, pickForReel, signReelUpload, startTheme } from '@/lib/instagram-studio/reels'
import { loadIdeas } from '@/lib/instagram-studio/ideas'
import { addIconPictureFromLink, addIconPictureUploaded, createIconPost, getIconFrames, isIconTheme, listIcons, signIconUpload, startIcon } from '@/lib/instagram-studio/icons'
import { readPoses } from '@/lib/instagram-studio/poses'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

/** `?theme=<id>` → that theme's pieces and looks. Otherwise the themes; with `?ideas=1`, the ideas too. */
export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  const theme = req.nextUrl.searchParams.get('theme')
  if (theme) return NextResponse.json(isIconTheme(theme) ? await getIconFrames(theme) : await getReelFrames(theme))
  if (req.nextUrl.searchParams.get('icons')) return NextResponse.json(await listIcons())
  const [themes, ideas] = await Promise.all([listReelThemes(), req.nextUrl.searchParams.get('ideas') ? loadIdeas() : Promise.resolve(null)])
  return NextResponse.json({ ...themes, ...(ideas ? { ideas } : {}) })
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  switch (str(body?.action)) {
    case 'theme': {
      const made = await startTheme(str(body?.brief), str(body?.title) || null)
      return NextResponse.json({ ...made, ...(await listReelThemes()) }, { status: made.error ? 400 : 200 })
    }
    case 'pick': {
      const picked = await pickForReel(str(body?.lookId))
      return NextResponse.json(picked, { status: picked.error ? 400 : 200 })
    }
    case 'cut': {
      const cut = str(body?.shootUrl) ? await cutShoot(str(body?.shootUrl)) : await cutPiece(str(body?.itemId))
      return NextResponse.json(cut, { status: cut.error ? 400 : 200 })
    }
    case 'poses': {
      return NextResponse.json({ poses: await readPoses(Array.isArray(body?.urls) ? body.urls.filter((x: unknown): x is string => typeof x === 'string') : []) })
    }
    case 'icon': {
      const made = await startIcon(str(body?.name))
      return NextResponse.json({ ...made, ...(await listIcons()), error: made.error }, { status: made.error ? 400 : 200 })
    }
    case 'icon-picture': {
      const added = str(body?.uploadedUrl) ? await addIconPictureUploaded(str(body?.themeId), str(body?.uploadedUrl)) : await addIconPictureFromLink(str(body?.themeId), str(body?.link))
      return NextResponse.json(added, { status: added.error ? 400 : 200 })
    }
    case 'sign': {
      if (str(body?.themeId)) {
        const forIcon = signIconUpload(str(body?.themeId))
        return NextResponse.json(forIcon, { status: 'error' in forIcon ? 400 : 200 })
      }
      const signed = signReelUpload()
      return NextResponse.json(signed, { status: 'error' in signed ? 500 : 200 })
    }
    case 'keep': {
      const ids = Array.isArray(body?.lookIds) ? body.lookIds.filter((x: unknown): x is string => typeof x === 'string') : []
      if (isIconTheme(str(body?.projectId))) {
        const keptIcon = await createIconPost({ themeId: str(body?.projectId), imageIds: ids, uploadedUrl: str(body?.uploadedUrl), templateId: str(body?.templateId), words: str(body?.words) || null })
        return NextResponse.json({ ...(await loadState()), error: keptIcon.error }, { status: keptIcon.error ? 400 : 200 })
      }
      const kept = await createReelPost({
        projectId: str(body?.projectId), lookIds: Array.isArray(body?.lookIds) ? body.lookIds.filter((x: unknown): x is string => typeof x === 'string') : [],
        uploadedUrl: str(body?.uploadedUrl), templateId: str(body?.templateId), words: str(body?.words) || null,
      })
      return NextResponse.json({ ...(await loadState()), error: kept.error }, { status: kept.error ? 400 : 200 })
    }
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
}

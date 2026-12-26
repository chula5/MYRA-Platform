// INSTAGRAM STUDIO — everything the admin page does, behind the admin gate. A picture takes a
// minute or two to make and is made inside the request, so the page reads the state again
// (GET) while it waits. Every answer carries the fresh state.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import {
  addAppSlide, addSlide, createBrandPost, createLayoutPost, createPost, deletePost, deleteTemplate, joinPosts, loadState, moveSlide, publishPost, redesignSlide, removeSlide, retakeSlide, rewriteCaption, saveCaption, setAppSlide, setBrandCover, setLayoutPhoto, setLayoutSlide, setTag, updateTemplate,
} from '@/lib/instagram-studio/store'
import { disconnectHouseAccount } from '@/lib/instagram-studio/publish'
import { cleanAppSlide } from '@/lib/instagram-studio/app-views'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  return NextResponse.json(await loadState())
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const postId = str(body?.postId)
  const templateId = str(body?.templateId)
  const index = Number.isInteger(body?.index) ? Number(body.index) : -1
  const text = str(body?.text) || null

  let result: { error?: string }
  switch (str(body?.action)) {
    case 'create': result = await createPost({ templateId, lookId: str(body?.lookId), photoUrl: str(body?.photoUrl), text, endWithApp: body?.endWithApp === true }); break
    case 'addSlide': result = await addSlide(postId, templateId, text); break
    case 'addApp': result = await addAppSlide(postId, cleanAppSlide(body?.app)); break
    case 'setApp': result = await setAppSlide(postId, index, cleanAppSlide(body?.app)); break
    case 'createLayout': {
      const photos = (Array.isArray(body?.photos) ? body.photos : []).map((p: any) => ({ lookId: str(p?.lookId), url: str(p?.url) })).filter((p: { lookId: string; url: string }) => p.lookId && p.url)
      result = await createLayoutPost({ layout: body?.layout, photos, pieceIds: (Array.isArray(body?.pieceIds) ? body.pieceIds : []).map(str).filter(Boolean), endWithApp: body?.endWithApp === true, eachWay: body?.eachWay === true })
      break
    }
    case 'createBrands': result = await createBrandPost({ title: str(body?.title), slides: Array.isArray(body?.slides) ? body.slides : [], endWithApp: body?.endWithApp === true, addTo: str(body?.addTo) || undefined }); break
    case 'joinPosts': result = await joinPosts(postId, str(body?.toId), (Array.isArray(body?.indexes) ? body.indexes : []).filter(Number.isInteger)); break
    case 'setLayout': result = await setLayoutSlide(postId, index, body?.layout); break
    case 'setBrandCover': result = await setBrandCover(postId, index, str(body?.url) || null); break
    case 'setLayoutPhoto': result = await setLayoutPhoto(postId, index, Number.isInteger(body?.at) ? Number(body.at) : -1, { lookId: str(body?.lookId), url: str(body?.url) }); break
    case 'redesignSlide': {
      const photos = (Array.isArray(body?.photos) ? body.photos : []).map((p: any) => ({ lookId: str(p?.lookId), url: str(p?.url) })).filter((p: { url: string }) => p.url)
      result = await redesignSlide(postId, index, { was: str(body?.was), layout: body?.layout, photos, pieceIds: (Array.isArray(body?.pieceIds) ? body.pieceIds : []).map(str).filter(Boolean) })
      break
    }
    case 'retake': result = await retakeSlide(postId, index); break
    case 'removeSlide': result = await removeSlide(postId, index); break
    case 'moveSlide': result = await moveSlide(postId, index, body?.by === -1 ? -1 : 1); break
    case 'setTag': result = await setTag(postId, index, str(body?.brand), { ...(typeof body?.off === 'boolean' ? { off: body.off } : {}), ...(typeof body?.handle === 'string' ? { handle: body.handle } : {}) }); break
    case 'caption': result = await saveCaption(postId, str(body?.caption)); break
    case 'rewrite': result = await rewriteCaption(postId, text); break
    case 'publish': result = await publishPost(postId); break
    case 'deletePost': result = await deletePost(postId); break
    case 'updateTemplate': result = await updateTemplate(templateId, { name: str(body?.name) || undefined, notes: typeof body?.notes === 'string' ? body.notes : undefined, usePieces: typeof body?.usePieces === 'boolean' ? body.usePieces : undefined }); break
    case 'deleteTemplate': result = await deleteTemplate(templateId); break
    case 'disconnect': await disconnectHouseAccount(); result = {}; break
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
  return NextResponse.json({ ...(await loadState()), error: result.error })
}

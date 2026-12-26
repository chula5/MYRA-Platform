// INSTAGRAM STUDIO — phone pages. GET ?p= draws the page as she is choosing it; GET alone is the
// saved pictures and screens; POST a form adds one; POST json takes one off the list, writes caption ideas or makes posts.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { addPhoneAsset, hidePhoneAsset, phoneLibrary } from '@/lib/instagram-studio/phone-library'
import { phoneIdeas } from '@/lib/instagram-studio/phone-ideas'
import { composePhone } from '@/lib/instagram-studio/phone-draw'
import { cleanPhone } from '@/lib/instagram-studio/phone-slide'
import { addPhoneSlide, createPhonePost, loadState, setPhoneSlide } from '@/lib/instagram-studio/store'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

const refused = () => NextResponse.json({ error: 'Not authorised' }, { status: 401 })
const said = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again')

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return refused()
  try {
    const p = req.nextUrl.searchParams.get('p')
    if (!p) return NextResponse.json(await phoneLibrary())
    return new NextResponse(new Uint8Array(await composePhone(cleanPhone(JSON.parse(p)))), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=600' } })
  } catch (err) {
    return NextResponse.json({ error: said(err) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return refused()
  try {
    if (req.headers.get('content-type')?.includes('multipart/form-data')) {
      const form = await req.formData()
      const file = form.get('file')
      if (!(file instanceof File) || !file.type.startsWith('image/')) return NextResponse.json({ error: 'Choose a picture' }, { status: 400 })
      const kind = form.get('kind') === 'screens' ? 'screens' : form.get('kind') === 'art' ? 'art' : 'pictures'
      const asset = await addPhoneAsset(kind, { data: Buffer.from(await file.arrayBuffer()), contentType: file.type, group: String(form.get('group') || (kind === 'screens' ? 'Other' : 'Pictures')), label: String(form.get('label') ?? '') })
      return asset ? NextResponse.json({ asset }) : NextResponse.json({ error: 'That picture could not be saved. Try again' }, { status: 502 })
    }
    const body = await req.json().catch(() => null) as any
    const postId = typeof body?.postId === 'string' ? body.postId : ''
    let result: { error?: string }
    switch (body?.action) {
      case 'hide': {
        const done = await hidePhoneAsset(String(body.id ?? ''))
        return NextResponse.json(done ? {} : { error: 'That could not be removed. Try again' }, { status: done ? 200 : 502 })
      }
      case 'ideas': return NextResponse.json(await phoneIdeas({ page: cleanPhone(body.slide), screen: String(body.screen ?? ''), shown: Array.isArray(body.shown) ? body.shown.map(String) : [], steer: String(body.steer ?? '') }))
      case 'create': result = await createPhonePost({ slides: Array.isArray(body.slides) ? body.slides : [], caption: String(body.caption ?? ''), endWithApp: body.endWithApp === true }); break
      case 'add': result = await addPhoneSlide(postId, body.slide); break
      case 'set': result = await setPhoneSlide(postId, Number(body.index), body.slide, typeof body.caption === 'string' ? body.caption : undefined); break
      default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }
    return NextResponse.json({ ...(await loadState()), error: result.error })
  } catch (err) {
    return NextResponse.json({ error: said(err) }, { status: 500 })
  }
}

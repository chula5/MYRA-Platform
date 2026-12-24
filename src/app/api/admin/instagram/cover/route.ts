// INSTAGRAM STUDIO — covers, behind the admin gate.
//   GET ?layout=…&photo=…    a cover as she is choosing it: the picture itself, drawn from the
//                            choices in the address, before anything is put on a post
//   GET ?for=<post>          the cover photographs taken for that post or its project
//   POST take                take a cover photograph (a minute or two)
//   POST set                 this cover becomes the post's first slide
//   POST titles              ideas for the cover's title, from the looks and the date; saves nothing
// take and set answer with the studio's fresh state, like the main route.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { composeCover } from '@/lib/instagram-studio/cover-draw'
import { cleanCover, coverFromQuery, isCoverPicture, isDrawnSlide } from '@/lib/instagram-studio/covers'
import { listCoverPhotos, setCover, takeCoverPhoto } from '@/lib/instagram-studio/cover-store'
import { seedreamHere } from '@/lib/instagram-studio/cover-shot'
import { loadState } from '@/lib/instagram-studio/store'
import { suggestTitles } from '@/lib/instagram-studio/title-ideas'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  const q = req.nextUrl.searchParams
  const postId = q.get('for')
  // `seedream` tells the picker whether a cover photograph can be taken on this machine at all.
  if (postId) return NextResponse.json({ photos: await listCoverPhotos(postId), seedream: seedreamHere() })
  try {
    const cover = coverFromQuery(q)
    // Only MYRA's own pictures, or a brand's from its shop, are ever fetched for a cover: never a slide that has words.
    if (!isCoverPicture(cover.photo)) return NextResponse.json({ error: isDrawnSlide(cover.photo) ? 'That picture already has words on it. Choose a photograph' : 'Choose a picture for the cover first' }, { status: 400 })
    const jpeg = await composeCover(cover)
    return new NextResponse(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=600' } })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'The cover could not be drawn' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const postId = str(body?.postId)
  switch (str(body?.action)) {
    case 'take': {
      const taken = await takeCoverPhoto(postId, str(body?.sourceUrl), str(body?.set))
      return NextResponse.json({ photos: await listCoverPhotos(postId), photo: taken.photo ?? null, error: taken.error })
    }
    case 'set': {
      const result = await setCover(postId, cleanCover(body?.cover))
      return NextResponse.json({ ...(await loadState()), error: result.error })
    }
    case 'titles':
      return NextResponse.json(await suggestTitles({ postId, steer: str(body?.steer), shown: Array.isArray(body?.shown) ? body.shown.filter((t: unknown) => typeof t === 'string') : [] }))
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
}

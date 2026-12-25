// INSTAGRAM STUDIO — themes (lib/instagram-studio/themes), behind the admin gate. Every
// answer carries the fresh list. Reading the feeds takes a minute or two. A picture of an
// icon's look arrives as a form (themeId + file); everything else as JSON.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { addOwnTheme, addSource, dismissTheme, loadThemes, makeThemeFromPicture, makeThemeProject, pullThemes, setSource, setThemeStyle } from '@/lib/instagram-studio/themes'
import { MAX_SCREENSHOT_BYTES } from '@/lib/screenshot-save'
import { createThemePost } from '@/lib/instagram-studio/cover-store'
import { makeSeries, makeSeriesIdea, planSeries, readSeries, suggestSeries } from '@/lib/instagram-studio/series'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  return NextResponse.json(await loadThemes())
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    let fd: FormData
    try { fd = await req.formData() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
    const file = fd.get('file')
    if (!(file instanceof File) || !file.size) return NextResponse.json({ ...(await loadThemes()), error: 'Choose a picture of the look' }, { status: 400 })
    if (!file.type.startsWith('image/')) return NextResponse.json({ ...(await loadThemes()), error: 'That is not a picture' }, { status: 400 })
    if (file.size > MAX_SCREENSHOT_BYTES) return NextResponse.json({ ...(await loadThemes()), error: 'That picture is too big. A screenshot of it is plenty' }, { status: 413 })
    let made: { error?: string }
    try { made = await makeThemeFromPicture(String(fd.get('themeId') ?? ''), Buffer.from(await file.arrayBuffer()), file.type) } catch (err) {
      console.error('[api/admin/instagram/themes] picture', err)
      made = { error: 'MYRA could not read that picture. Try again' }
    }
    return NextResponse.json({ ...(await loadThemes()), error: made.error })
  }
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const themeId = str(body?.themeId)
  /** What a run of posts is about: a theme, or an Outfit Review project that has photographs. */
  const of = themeId ? { themeId } : { projectId: str(body?.projectId) }
  let result: { error?: string; added?: number; postId?: string; plan?: unknown; made?: number; series?: unknown; idea?: unknown; looks?: unknown; madeKeys?: string[] }
  switch (str(body?.action)) {
    case 'pull': result = await pullThemes(); break
    case 'own': result = await addOwnTheme(str(body?.idea)); break
    case 'make': result = await makeThemeProject(themeId, body?.again === true); break
    case 'style': result = await setThemeStyle(themeId, str(body?.text)); break
    case 'dismiss': result = await dismissTheme(themeId); break
    case 'post': result = await createThemePost({ projectId: str(body?.projectId), title: str(body?.title), brief: str(body?.brief) || null }); break
    // A run of five posts across the theme (lib/instagram-studio/series).
    case 'plan': result = await planSeries({ ...of, kept: body?.kept, fresh: body?.fresh === true, shown: Array.isArray(body?.shown) ? body.shown.filter((t: unknown) => typeof t === 'string') : [] }); break
    case 'series': result = await makeSeries({ ...of, posts: body?.posts }); break
    // A series: one idea with a name, across posts that each have their own subject.
    case 'seriesIdeas': result = await suggestSeries({ ask: str(body?.ask), shown: Array.isArray(body?.shown) ? body.shown.filter((t: unknown) => typeof t === 'string') : [] }); break
    case 'seriesRead': result = await readSeries(body?.idea); break
    case 'seriesMake': result = await makeSeriesIdea(body?.idea, body?.skip); break
    case 'addSource': result = await addSource(str(body?.address)); break
    case 'setSource': result = await setSource(str(body?.feedUrl), body?.on === true); break
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
  return NextResponse.json({ ...(await loadThemes()), error: result.error, added: result.added, postId: result.postId, plan: result.plan, made: result.made, series: result.series, idea: result.idea, looks: result.looks, madeKeys: result.madeKeys })
}

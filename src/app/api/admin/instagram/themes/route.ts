// INSTAGRAM STUDIO — themes (lib/instagram-studio/themes), behind the admin gate. Every
// answer carries the fresh list. Reading the feeds takes most of a minute.

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { addOwnTheme, addSource, dismissTheme, loadThemes, makeThemeProject, pullThemes, setSource, setThemeStyle } from '@/lib/instagram-studio/themes'
import { createThemePost } from '@/lib/instagram-studio/cover-store'
import { makeSeries, planSeries } from '@/lib/instagram-studio/series'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  return NextResponse.json(await loadThemes())
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad request' }, { status: 400 }) }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const themeId = str(body?.themeId)
  /** What a run of posts is about: a theme, or an Outfit Review project that has photographs. */
  const of = themeId ? { themeId } : { projectId: str(body?.projectId) }
  let result: { error?: string; added?: number; postId?: string; plan?: unknown; made?: number }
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
    case 'addSource': result = await addSource(str(body?.address)); break
    case 'setSource': result = await setSource(str(body?.feedUrl), body?.on === true); break
    default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }
  return NextResponse.json({ ...(await loadThemes()), error: result.error, added: result.added, postId: result.postId, plan: result.plan, made: result.made })
}

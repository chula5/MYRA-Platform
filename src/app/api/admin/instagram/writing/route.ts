// INSTAGRAM STUDIO — WRITING. POST writes a carousel's words again, or makes it a draft.
// (A slide she is changing is drawn by the phones, layout and app-slide routes.)

import { NextRequest, NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-request'
import { createWritingPost, loadState } from '@/lib/instagram-studio/store'
import { cleanWritingSlide, type WritingSlide } from '@/lib/instagram-studio/writing'
import { newWords } from '@/lib/instagram-studio/writing-words'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Not authorised' }, { status: 401 })
  try {
    const body = await req.json().catch(() => null) as any
    const slides = (Array.isArray(body?.slides) ? body.slides : []).slice(0, 10).map(cleanWritingSlide).filter((s: WritingSlide | null): s is WritingSlide => !!s)
    const name = String(body?.name ?? '').trim().slice(0, 80), caption = String(body?.caption ?? '')
    if (!slides.length) return NextResponse.json({ error: 'There are no slides in it' }, { status: 400 })
    if (body.action === 'words') return NextResponse.json(await newWords({ name, slides, caption, steer: String(body.steer ?? '') }))
    if (body.action !== 'create') return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    const looks = (Array.isArray(body.looks) ? body.looks : []).slice(0, 40).map((l: any) => ({ url: String(l?.url ?? ''), lookId: String(l?.lookId ?? '') }))
    const result = await createWritingPost({ name, slides, caption, looks })
    return NextResponse.json({ ...(await loadState()), error: result.error })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Something went wrong. Try again' }, { status: 500 })
  }
}

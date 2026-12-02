// ONE TURN WITH A STYLIST, over its own route (2026-12-02).
//
// The chat used to run as a server action under whichever page she was on —
// 60 seconds at most — and a turn that composes outfits (Sonnet, then MYRA's
// composer over the whole library, then the look check) can take longer. When
// the page's function was cut off the drawer sat on "thinking…" forever. Here
// the turn has its own two minutes, and the stylist herself stops well inside
// them (lib/stylist-chat's time budget).

import { NextResponse, type NextRequest } from 'next/server'
import { sendToStylist } from '@/app/me/stylist-chat-actions'
import type { ChatTurn, ChatFocus } from '@/lib/stylist-chat'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(req: NextRequest) {
  let body: { stylistId?: string; message?: string; history?: ChatTurn[]; asMemberId?: string; focus?: ChatFocus | null }
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Nothing was sent' }, { status: 400 }) }
  if (!body.stylistId || !body.message) return NextResponse.json({ error: 'Say something first' }, { status: 400 })
  try {
    const r = await sendToStylist(body.stylistId, body.message, Array.isArray(body.history) ? body.history : [], body.asMemberId, body.focus ?? null)
    return NextResponse.json(r, { status: r.error === 'Not signed in' ? 401 : 200 })
  } catch (err) {
    console.error('[stylist-chat route]', err)
    return NextResponse.json({ error: 'The stylist could not answer just now' }, { status: 500 })
  }
}

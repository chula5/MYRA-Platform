'use client'

// INSTAGRAM STUDIO — saying what the cover should be (lib/instagram-studio/cover-ask): tick the
// post's pieces if it is about some of them, type it, and MYRA takes the photograph or uses one
// that is there. What comes back goes behind the five options above the words; the post is not
// touched until one of them is pressed.

import { useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { StudioPost } from '@/lib/instagram-studio/types'
import { STILL_MOST, type CoverAnswer, type CoverTurn } from '@/lib/instagram-studio/cover-brief'

const STARTERS = ['An editorial image', 'A cover around these pieces', 'This item as the cover']

export default function CoverChat({ post, api, words, onAnswer, onPhoto }: {
  post: StudioPost
  api: string
  words: { title: string; kicker: string }
  onAnswer: (a: CoverAnswer) => void
  onPhoto: (photo: { photo_id: string; url: string; set_id: string | null }, still: boolean) => void
}) {
  const [said, setSaid] = useState<(CoverTurn & { bad?: boolean })[]>([])
  const [text, setText] = useState('')
  const [ticked, setTicked] = useState<string[]>([])
  const [busy, setBusy] = useState<'reading' | 'taking' | null>(null)
  const [gone, setGone] = useState<string[]>([])
  // A shop that has taken its picture down leaves nothing to photograph from.
  const pieces = (post.pieces ?? []).filter((p) => p.image_url && !gone.includes(p.item_id))
  const say = (turn: CoverTurn & { bad?: boolean }) => setSaid((s) => [...s, turn])

  const call = async (body: Record<string, unknown>) => {
    const r = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postId: post.post_id, ...body }) })
    const j = await r.json().catch(() => null)
    return j ?? { error: `That did not go through (${r.status}). Try again` }
  }
  const send = async () => {
    const message = text.trim()
    if (!message || busy) return
    const history = said.map(({ from, text: t }) => ({ from, text: t }))
    const names = pieces.filter((p) => ticked.includes(p.item_id)).map((p) => p.name)
    say({ from: 'her', text: names.length ? `${message} (${names.join(', ')})` : message })
    setText('')
    setBusy('reading')
    let taking = false
    try {
      const a: CoverAnswer = await call({ action: 'ask', message, ticked, history, title: words.title, kicker: words.kicker })
      if (a.reply) say({ from: 'myra', text: a.reply })
      if (a.error) { say({ from: 'myra', text: a.error, bad: true }); return }
      onAnswer(a)
      if (!a.shot) return
      taking = true
      setBusy('taking')
      const j = await call({ action: 'shoot', shot: a.shot })
      if (j.error || !j.photo?.url) say({ from: 'myra', text: j.error || 'The photograph could not be taken. Try again', bad: true })
      else { onPhoto(j.photo, a.shot.kind === 'still'); say({ from: 'myra', text: 'Taken. It is behind the five covers; press the one you want, or tell me what to change.' }) }
    } catch {
      say({ from: 'myra', text: taking ? 'The photograph is taking longer than the connection held. Close this and open it again in a minute: it will be here' : 'That did not go through. Try again', bad: true })
    } finally { setBusy(null) }
  }

  return (
    <div className="mt-3 rounded-[10px] border border-[#E2E0DB] bg-white p-3">
      <p className="text-[11px] tracking-[0.14em] text-[#4A4E57]">TELL MYRA WHAT THE COVER SHOULD BE</p>
      {!!said.length && (
        <div data-lenis-prevent className="mt-3 max-h-[260px] space-y-2 overflow-y-auto" aria-live="polite">
          {said.map((t, i) => (
            <div key={i} className={t.from === 'her' ? 'text-right' : ''}>
              <p className={`inline-block max-w-[85%] rounded-[12px] px-3 py-2 text-left text-[14px] normal-case leading-snug ${t.from === 'her' ? 'bg-[#0A0A0A] text-white' : `border border-[#E2E0DB] ${t.bad ? 'text-[#B83A3A]' : 'text-[#4A4E57]'}`}`}>{t.text}</p>
            </div>
          ))}
        </div>
      )}
      {!!pieces.length && (
        <div className="mt-3">
          <p className="text-[12px] normal-case text-[#6B6B6B]">Tick any pieces it should be about{ticked.length ? ` · ${ticked.length} ticked` : ''}</p>
          <div data-lenis-prevent className="mt-1.5 flex gap-2 overflow-x-auto p-1">
            {pieces.map((p) => {
              const on = ticked.includes(p.item_id)
              return (
                <button key={p.item_id} type="button" aria-pressed={on} disabled={!on && ticked.length >= STILL_MOST} title={[p.brand, p.name].filter(Boolean).join(' ')} aria-label={[p.brand, p.name].filter(Boolean).join(' ')}
                  onClick={() => setTicked((t) => (on ? t.filter((x) => x !== p.item_id) : [...t, p.item_id]))}
                  className={`relative flex-shrink-0 overflow-hidden rounded-[8px] bg-[#F2F2F0] ring-offset-2 disabled:opacity-40 ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(p.image_url, 200)} alt="" loading="lazy" className="h-[84px] w-[67px] object-cover" onError={() => { setGone((g) => [...g, p.item_id]); setTicked((t) => t.filter((x) => x !== p.item_id)) }} />
                  {on && <span aria-hidden className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] text-white">✓</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
      <form className="mt-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send() }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={800} disabled={!!busy} aria-label="Say what the cover should be" placeholder="An editorial image in low light, or this bag on its own as the cover"
          className="normal-case min-w-0 flex-1 rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2.5 text-[14px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none" />
        <button type="submit" disabled={!!busy || !text.trim()} className="rounded-full border border-[#0A0A0A] bg-[#0A0A0A] px-4 py-2 text-[11px] tracking-[0.14em] text-white transition-opacity hover:opacity-85 disabled:opacity-40">{busy === 'reading' ? 'READING…' : busy === 'taking' ? 'TAKING IT…' : 'MAKE IT'}</button>
      </form>
      {busy === 'taking' ? <p className="mt-2 text-[12px] normal-case text-[#6B6B6B]" role="status">Seedream is taking the photograph. A minute or two.</p> : !said.length && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {STARTERS.map((s) => <button key={s} type="button" onClick={() => setText(s)} className="rounded-full border border-[#E2E0DB] px-3 py-1.5 text-[12px] normal-case text-[#6B6B6B] hover:border-[#0A0A0A]">{s}</button>)}
        </div>
      )}
    </div>
  )
}

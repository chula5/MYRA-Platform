'use client'

// INSTAGRAM STUDIO — talking to a post (lib/instagram-studio/post-chat). What was said stays
// under the post while the page is open. A change that needs a new photograph is watched here,
// and the photograph goes on the slide by itself when it lands; if the page is closed first,
// CHANGE THE OUTFIT on that slide still offers it (SlidePhotos remembers the look).

import { useEffect, useRef, useState } from 'react'
import type { ChatAnswer, ChatTurn, Coming } from '@/lib/instagram-studio/post-chat'
import type { StudioPost } from '@/lib/instagram-studio/types'

const API = '/api/admin/instagram'
type Act = (body: Record<string, unknown>, opts?: { slow?: boolean; path?: string }) => Promise<boolean>
interface Said extends ChatTurn { done?: string[]; failed?: string[] }

export default function PostChat({ post, busy, act, onState }: { post: StudioPost; busy: boolean; act: Act; onState: (json: any) => void }) {
  const [said, setSaid] = useState<Said[]>([])
  const [text, setText] = useState('')
  const [thinking, setThinking] = useState(false)
  const [coming, setComing] = useState<Coming[]>([])
  const [shootsHere, setShootsHere] = useState(true)
  const putting = useRef(false)
  const latest = useRef(post)
  latest.current = post

  const say = (turn: Said) => setSaid((s) => [...s, turn])
  const send = async () => {
    const message = text.trim()
    if (!message || thinking || busy) return
    const history = said.map((t) => ({ from: t.from, text: [t.text, ...(t.done ?? [])].join(' ') }))
    say({ from: 'her', text: message })
    setText('')
    setThinking(true)
    try {
      const r = await fetch(`${API}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ postId: post.post_id, message, history }) })
      const j = await r.json().catch(() => ({}))
      onState(j)
      const chat = j?.chat as ChatAnswer | undefined
      if (!r.ok || !chat || chat.error) say({ from: 'myra', text: chat?.error ?? 'That did not go through. Try again' })
      else {
        say({ from: 'myra', text: chat.reply || (chat.done.length ? 'Done.' : 'Nothing was changed.'), done: chat.done, failed: chat.failed })
        for (const c of chat.coming) try { window.localStorage.setItem(`myra-look-of:${c.was}`, c.lookId) } catch { /* private window */ }
        setComing((all) => [...all, ...chat.coming])
      }
    } catch {
      say({ from: 'myra', text: 'That took too long to hear back. Look at the post before asking again' })
    } finally { setThinking(false) }
  }

  // A photograph on its way: looked for every ten seconds, put on the slide it was asked for.
  useEffect(() => {
    if (!coming.length) return
    const t = setInterval(() => {
      if (putting.current) return
      putting.current = true
      void (async () => {
        try {
          for (const c of coming) {
            const j = await fetch(`${API}/look?look=${c.lookId}`, { cache: 'no-store' }).then((r) => r.json())
            if (typeof j?.shootsHere === 'boolean') setShootsHere(j.shootsHere)
            if (!j?.look || j.look.shooting) continue
            if (latest.current.status === 'generating') continue
            const fresh: string | null = j.look.refused ? null : j.look.latest
            setComing((all) => all.filter((x) => x !== c))
            // The slide may have moved since; it is found by the photograph it still shows.
            const index = latest.current.images.findIndex((s) => s.layout?.photos.includes(c.was))
            const at = index < 0 ? -1 : latest.current.images[index].layout!.photos.indexOf(c.was)
            if (!fresh || fresh === c.was) say({ from: 'myra', text: `The new photograph was turned down by MYRA\u2019s check${j.look.refused ? `: ${j.look.refused}` : ''}. The post still has the old one; press CHANGE THE OUTFIT to see it` })
            else if (index < 0) say({ from: 'myra', text: 'The new photograph has landed, but the old one is no longer on this post. It is in your outfit photos' })
            else if (await act({ action: 'setLayoutPhoto', postId: post.post_id, index, at, lookId: c.lookId, url: fresh }, { slow: true })) say({ from: 'myra', text: `The new photograph is on slide ${index + 1}` })
          }
        } catch { /* the next look tries again */ } finally { putting.current = false }
      })()
    }, 10_000)
    return () => clearInterval(t)
  }, [coming, act, post.post_id])

  return (
    <div className="mt-5 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-4">
      <p className="mb-3 text-[13px] tracking-[0.12em] text-[#0A0A0A]">TELL MYRA WHAT TO CHANGE</p>
      {!!said.length && (
        <div className="mb-3 space-y-3" aria-live="polite">
          {said.map((t, i) => (
            <div key={i} className={t.from === 'her' ? 'text-right' : ''}>
              <p className={`inline-block max-w-[85%] rounded-[12px] px-3 py-2 text-left text-[14px] normal-case leading-snug ${t.from === 'her' ? 'bg-[#0A0A0A] text-white' : 'border border-[#E2E0DB] bg-white text-[#4A4E57]'}`}>{t.text}</p>
              {t.done?.map((d) => <p key={d} className="mt-1 text-[12px] normal-case text-[#6B6B6B]">✓ {d}</p>)}
              {t.failed?.map((f) => <p key={f} className="mt-1 text-[12px] normal-case text-[#B83A3A]">{f}</p>)}
            </div>
          ))}
        </div>
      )}
      {!!coming.length && (
        <p className="mb-3 text-[12px] normal-case text-[#6B6B6B]">
          {coming.length === 1 ? 'A new photograph is' : `${coming.length} new photographs are`} on the way, about three minutes each.{shootsHere ? '' : ' They are taken on your Mac, so they start when MYRA is running there.'}
        </p>
      )}
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send() }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1200} aria-label="Say what to change on this post" disabled={thinking}
          placeholder="My wardrobe on the phone on slide 2, swap the second outfit, a shorter title"
          className="normal-case min-w-0 flex-1 rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2.5 text-[14px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none" />
        <button type="submit" disabled={thinking || busy || !text.trim()} className="rounded-full border border-[#0A0A0A] bg-[#0A0A0A] px-4 py-2 text-[11px] tracking-[0.14em] text-white transition-opacity hover:opacity-85 disabled:opacity-40">{thinking ? 'WORKING…' : 'SEND'}</button>
      </form>
    </div>
  )
}

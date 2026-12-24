'use client'

// INSTAGRAM STUDIO — outfits to tick, and what can be done with the ticked ones: go on a post
// she already has, become a new post, or be sent for their photograph. The same board is under
// ASK, under a picture she dropped in, and on a post itself (ADD OUTFITS).
//
// Chloe, 2026-12-24: "should be able to select multiple outfits already composed and add them to
// existing posts, like the Posse jacket ones, I wanted to add the silk coats."

import { useMemo, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { MadeOutfit } from '@/lib/instagram-studio/made-outfits'
import { CAROUSEL_LIMIT, type StudioPost } from '@/lib/instagram-studio/types'

const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#4A4E57]`
const LINK = 'text-[11px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A]'
const STATE: Record<MadeOutfit['state'], string> = { ready: 'PHOTOGRAPHED', waiting: 'WAITING FOR ITS PHOTOGRAPH', refused: 'PHOTOGRAPH TURNED DOWN', none: 'NO PHOTOGRAPH YET' }

export type Act = (body: Record<string, unknown>, opts?: { slow?: boolean; path?: string }) => Promise<boolean>

/** The posts outfits can still be added to: her drafts, never a film. */
export const openPosts = (posts: StudioPost[]) => posts.filter((p) => ['ready', 'failed'].includes(p.status) && !p.images.some((s) => s.video_url))
export function postName(p: StudioPost): string {
  const own = p.images.map((s) => s.layout?.title?.trim()).find((t) => t && !/^look \d+$/i.test(t))
  const home = p.project_title?.trim()
  return [own, home && home.toUpperCase() !== own?.toUpperCase() ? home : null].filter(Boolean).join(' · ') || 'Untitled post'
}

export default function OutfitBoard({ outfits, posts, act, onPhotograph, onOptions, onAdded, post }: {
  outfits: MadeOutfit[]
  posts: StudioPost[]
  act: Act
  /** Sends the ticked ones without a photograph; says what happened. */
  onPhotograph: (ids: string[]) => Promise<boolean>
  /** Draws post options from the ticked ones; left out where a new post makes no sense. */
  onOptions?: (chosen: MadeOutfit[]) => Promise<void>
  onAdded?: () => void
  /** On a post's own card, the outfits go on that post and there is nothing to choose. */
  post?: StudioPost
}) {
  const [ticked, setTicked] = useState<string[]>([])
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState<'add' | 'photograph' | 'options' | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const drafts = useMemo(() => openPosts(posts), [posts])
  const target = post ?? drafts.find((p) => p.post_id === to) ?? null
  const there = useMemo(() => new Set((target?.images ?? []).flatMap((s) => s.layout?.photos ?? [])), [target])
  // In the order she ticked them: that is the order of the slides.
  const chosen = ticked.map((id) => outfits.find((o) => o.lookId === id)).filter((o): o is MadeOutfit => !!o)
  const shot = chosen.filter((o) => o.photo && !there.has(o.photo))
  const without = chosen.filter((o) => o.state === 'none' || o.state === 'refused')
  const waiting = chosen.filter((o) => o.state === 'waiting')
  const room = target ? CAROUSEL_LIMIT - target.images.length : CAROUSEL_LIMIT
  const tooMany = !!target && shot.length > room

  const add = async () => {
    if (!target || !shot.length || tooMany) return
    setBusy('add'); setNote(null)
    const ok = await act({ action: 'addLooks', postId: target.post_id, photos: shot.map((o) => ({ lookId: o.lookId, url: o.photo })) }, { slow: true })
    setBusy(null)
    if (!ok) return
    setNote(`${shot.length} added to ${postName(target)}.`)
    const gone = new Set(shot.map((o) => o.lookId))
    setTicked((t) => t.filter((id) => !gone.has(id)))
    onAdded?.()
  }

  return (
    <div>
      <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 bg-white/95 px-1 py-3">
        <p className="mr-2 text-[12px] tracking-[0.08em] text-[#4A4E57]" aria-live="polite">{chosen.length ? `${chosen.length} CHOSEN` : 'PRESS THE OUTFITS YOU WANT'}</p>
        {!post && !!drafts.length && (
          <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="The post to add them to"
            className="max-w-[300px] rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] normal-case text-[#4A4E57] focus:border-[#0A0A0A] focus:outline-none">
            <option value="">Add to a post…</option>
            {drafts.map((p) => <option key={p.post_id} value={p.post_id}>{postName(p)} ({p.images.length} {p.images.length === 1 ? 'slide' : 'slides'})</option>)}
          </select>
        )}
        {(post || target) && <button type="button" className={BTN_DARK} disabled={!shot.length || tooMany || !!busy} onClick={() => void add()}>{busy === 'add' ? 'DRAWING THE SLIDES…' : shot.length ? `ADD ${shot.length} TO ${post ? 'THIS POST' : 'IT'}` : `ADD TO ${post ? 'THIS POST' : 'IT'}`}</button>}
        {onOptions && <button type="button" className={target ? BTN_LINE : BTN_DARK} disabled={!chosen.some((o) => o.photo) || !!busy} onClick={async () => { setBusy('options'); setNote(null); await onOptions(chosen.filter((o) => o.photo)); setBusy(null) }}>{busy === 'options' ? 'DRAWING POST OPTIONS…' : 'MAKE A NEW POST'}</button>}
        {!!without.length && (
          <button type="button" className={BTN_LINE} disabled={!!busy} onClick={async () => { setBusy('photograph'); setNote(null); const ok = await onPhotograph(without.map((o) => o.lookId)); setBusy(null); if (ok) setNote(`${without.length} sent to be photographed. They stay chosen, and can be added when they land.`) }}>
            {busy === 'photograph' ? 'SENDING…' : `PHOTOGRAPH ${without.length}`}
          </button>
        )}
        {!!chosen.length && <button type="button" className={LINK} onClick={() => setTicked([])}>CLEAR</button>}
      </div>
      {tooMany && <p className="mb-3 text-[13px] normal-case text-[#B83A3A]" role="alert">{room <= 0 ? `That post is full: Instagram takes ${CAROUSEL_LIMIT} pictures.` : `That post has room for ${room} more.`}</p>}
      {!!chosen.length && !tooMany && (!!without.length || !!waiting.length) && <p className="mb-3 text-[13px] normal-case text-[#6B6B6B]">An outfit needs its photograph before it can go on a post.</p>}
      {note && <p className="mb-3 text-[13px] normal-case text-[#4A4E57]" role="status">{note}</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4">
        {outfits.map((o) => {
          const n = ticked.indexOf(o.lookId)
          const on = n >= 0
          const already = !!o.photo && there.has(o.photo)
          return (
            <button key={o.lookId} type="button" aria-pressed={on} disabled={already} title={o.pieces.map((p) => [p.brand, p.name].filter(Boolean).join(' ')).join(' · ')}
              onClick={() => setTicked((t) => (on ? t.filter((id) => id !== o.lookId) : [...t, o.lookId]))} className={`min-w-0 text-left ${already ? 'opacity-40' : ''}`}>
              <span className={`relative block aspect-[3/4] overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                {o.photo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={thumbUrl(o.photo, 500)} alt="" loading="lazy" className="h-full w-full object-cover" />
                  : (
                    <span className="grid h-full grid-cols-2 grid-rows-2 gap-1 bg-white p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {o.pieces.slice(0, 4).map((p) => <img key={p.item_id} src={thumbUrl(p.image_url, 300)} alt={p.name} loading="lazy" className="h-full min-h-0 w-full object-contain" />)}
                    </span>
                  )}
                {on && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] text-white">{n + 1}</span>}
              </span>
              <span className="mt-2 block truncate text-[12px] normal-case text-[#4A4E57]">{[o.pieces[0]?.brand, o.pieces[0]?.name].filter(Boolean).join(' · ')}</span>
              <span className="block text-[10px] tracking-[0.1em] text-[#7C838B]">{already ? 'ON THE POST' : STATE[o.state]}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

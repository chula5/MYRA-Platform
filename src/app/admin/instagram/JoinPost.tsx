'use client'

// ADD TO ANOTHER POST: this post's slides, copied onto the end of another draft.

import { useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import { canJoin, isCover, roomIn } from '@/lib/instagram-studio/post-join'
import type { StudioPost } from '@/lib/instagram-studio/types'
import { DARK, LABEL, SOFT } from './brand-ui'

/** The drafts another post's slides can go into. */
export const joinable = (posts: StudioPost[], not?: string) => posts.filter((p) => p.post_id !== not && ['ready', 'failed'].includes(p.status) && !p.images.some((s) => s.video_url) && roomIn(p.images) > 0)

export default function JoinPost({ post, posts, join, close }: { post: StudioPost; posts: StudioPost[]; join: (toId: string, indexes: number[]) => void; close: () => void }) {
  const [picked, setPicked] = useState<number[]>(() => post.images.map((s, i) => (canJoin(s) && !isCover(s) ? i : -1)).filter((i) => i >= 0))
  const [to, setTo] = useState<string | null>(null)
  const others = joinable(posts, post.post_id)
  const target = others.find((p) => p.post_id === to)
  const over = target ? picked.length - roomIn(target.images) : 0
  return (
    <div className="mt-4 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-5">
      <div className="flex items-center gap-4"><span className={LABEL}>ADD TO ANOTHER POST</span><button type="button" className={`${SOFT} ml-auto`} onClick={close}>CLOSE</button></div>
      <p className="mt-3 text-[13px] normal-case text-[#4A4E57]">Which slides go in. This post stays as it is</p>
      <div className="mt-2 flex flex-wrap gap-2 p-1">
        {post.images.map((s, i) => canJoin(s) && (
          <button key={i} type="button" aria-pressed={picked.includes(i)} aria-label={`Slide ${i + 1}`} onClick={() => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].sort((a, b) => a - b)))} className={`h-[110px] w-[88px] overflow-hidden rounded-[8px] ring-offset-2 ${picked.includes(i) ? 'ring-2 ring-[#0A0A0A]' : 'opacity-45 hover:opacity-80'}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(s.url, 240)} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
      <p className="mt-4 text-[13px] normal-case text-[#4A4E57]">{others.length ? 'Which post they go into, after its own slides' : 'There is no other draft with room'}</p>
      <div className="mt-2 grid max-h-[340px] grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2 overflow-y-auto p-1">
        {others.map((p) => (
          <button key={p.post_id} type="button" aria-pressed={to === p.post_id} onClick={() => setTo(p.post_id)} className={`flex items-center gap-3 rounded-[10px] border bg-white p-2 text-left ${to === p.post_id ? 'border-[#0A0A0A] ring-1 ring-[#0A0A0A]' : 'border-[#E2E0DB] hover:border-[#A8A8A4]'}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(p.images.find((s) => s.url)?.url ?? p.photo_url, 160)} alt="" className="h-[60px] w-12 flex-shrink-0 rounded-[6px] object-cover" />
            <span className="min-w-0"><span className="block truncate text-[13px] text-[#0A0A0A]">{(p.project_title ?? 'Outfit').toUpperCase()}</span><span className="block text-[12px] normal-case text-[#6B6B6B]">{p.images.length} {p.images.length === 1 ? 'slide' : 'slides'}, room for {roomIn(p.images)}</span></span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" className={DARK} disabled={!target || !picked.length || over > 0} onClick={() => join(target!.post_id, picked)}>ADD {picked.length} {picked.length === 1 ? 'SLIDE' : 'SLIDES'}</button>
        {over > 0 && <span className="text-[13px] normal-case text-[#B83A3A]">Take {over} off: that post has room for {roomIn(target!.images)}</span>}
      </div>
    </div>
  )
}

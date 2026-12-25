'use client'

// INSTAGRAM STUDIO — ADD OUTFITS on a post: every outfit already made, searched by what is in it,
// several ticked at once (OutfitBoard). With nothing typed it shows the newest photographs, the
// post's own project first.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ProjectPhotoGroup } from '@/lib/review-photos'
import type { MadeOutfit } from '@/lib/instagram-studio/made-outfits'
import type { StudioPost } from '@/lib/instagram-studio/types'
import OutfitBoard, { type Act } from './OutfitBoard'

const ASK = '/api/admin/instagram/ask'

export default function AddOutfits({ post, groups, act, close }: { post: StudioPost; groups: ProjectPhotoGroup[]; act: Act; close: () => void }) {
  const [text, setText] = useState('')
  const [found, setFound] = useState<MadeOutfit[] | null>(null)
  const [looking, setLooking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shootsHere, setShootsHere] = useState(true)
  const asked = useRef(0)

  const newest = useMemo(() => {
    const seen = new Set<string>()
    const out: MadeOutfit[] = []
    for (const g of groups.slice().sort((a, b) => Number(b.projectId === post.project_id) - Number(a.projectId === post.project_id))) for (const p of g.photos) {
      if (p.refused || seen.has(p.lookId)) continue
      seen.add(p.lookId)
      out.push({ lookId: p.lookId, outfitId: p.lookId, photo: p.url, state: 'ready', pieces: p.pieces, createdAt: '' })
    }
    return out.slice(0, 45)
  }, [groups, post.project_id])

  const find = async (quiet = false) => {
    const id = ++asked.current
    if (!quiet) { setLooking(true); setError(null) }
    try {
      const j = await fetch(ASK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'find', text }) }).then((r) => r.json())
      if (id !== asked.current) return
      if (j?.error) { if (!quiet) setError(j.error) } else { setFound(j.outfits ?? []); if (typeof j.shootsHere === 'boolean') setShootsHere(j.shootsHere) }
    } catch { if (!quiet && id === asked.current) setError('That did not go through. Try again') } finally { if (id === asked.current) setLooking(false) }
  }
  useEffect(() => {
    if (text.trim().length < 3) { asked.current++; setFound(null); setLooking(false); return }
    const t = setTimeout(() => void find(), 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  const outfits = found ?? newest
  const waiting = outfits.some((o) => o.state === 'waiting')
  useEffect(() => {
    if (!waiting || !found) return
    const t = setInterval(() => void find(true), 20_000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, !!found, text])

  return (
    <div className="mt-4 rounded-[12px] border border-[#E2E0DB] bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={200} aria-label="Find outfits already made" placeholder="Find outfits already made: silk coats"
          className="normal-case min-w-0 flex-1 basis-[240px] rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2.5 text-[14px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none" />
        <button type="button" aria-label="Close" title="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#0A0A0A] bg-white text-[16px] leading-none text-[#0A0A0A] transition-colors hover:bg-[#0A0A0A] hover:text-white" onClick={close}>×</button>
      </div>
      <p className="mt-2 text-[13px] normal-case text-[#6B6B6B]" role="status">
        {looking ? 'Looking through your outfits…' : found ? (found.length ? `${found.length} outfit${found.length === 1 ? '' : 's'} with ${text.trim()} in ${found.length === 1 ? 'it' : 'them'}.` : `No outfits made with ${text.trim()} yet.`) : 'Your newest photographed outfits. Each one you add gets its own slide.'}
        {waiting && !shootsHere ? ' Photographs are taken on your Mac, so waiting ones start when MYRA is running there.' : ''}
      </p>
      {error && <p className="mt-2 text-[13px] normal-case text-[#B83A3A]" role="alert">{error}</p>}
      {!!outfits.length && (
        <div data-lenis-prevent className="mt-1 max-h-[620px] overflow-y-auto px-1 pb-2">
          <OutfitBoard outfits={outfits} posts={[]} post={post} act={act} onPhotograph={async (ids) => {
            const j = await fetch(ASK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'photograph', lookIds: ids }) }).then((r) => r.json()).catch(() => ({ error: 'That did not go through. Try again' }))
            if (j?.error) { setError(j.error); return false }
            void find(true)
            return true
          }} />
        </div>
      )}
    </div>
  )
}

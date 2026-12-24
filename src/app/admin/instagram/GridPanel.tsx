'use client'

// THE GRID — @myraassistant as it will look: the posts already on it, with the drafts above in the
// order they go up. Beside the schedule, and redrawn as posts are chosen, timed or posted.

import { useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { GridTile } from '@/lib/instagram-studio/grid'

const LINK = 'text-[11px] tracking-[0.12em] text-[#0A0A0A] underline underline-offset-2'
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()

export default function GridPanel({ tiles, chosen, opened, open, connected, loading }: {
  tiles: GridTile[]; chosen: string[]; opened: string | null; open: (postId: string) => void
  /** The profile itself was read from Instagram. */
  connected: boolean; loading: boolean
}) {
  const [all, setAll] = useState(false)
  const untimed = tiles.filter((t) => t.state === 'untimed').length
  const shown = all ? tiles : tiles.filter((t) => t.state !== 'untimed')
  const count = (s: GridTile['state']) => tiles.filter((t) => t.state === s).length

  return (
    <aside aria-label="The grid" data-lenis-prevent className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">THE GRID</h2>
        <span className="text-[11px] tracking-[0.1em] text-[#0A0A0A]">@MYRAASSISTANT</span>
      </div>
      <p className="mt-1 text-[13px] text-[#0A0A0A] normal-case">How the profile will look. {count('posted')} posted, {count('timed')} with a time, {untimed} without.</p>
      {untimed > 0 && <button type="button" className={`${LINK} mt-2`} onClick={() => setAll(!all)}>{all ? 'HIDE THE ONES WITH NO TIME' : `SHOW THE ${untimed} WITH NO TIME`}</button>}
      {!connected && !loading && <p className="mt-2 text-[13px] text-[#B83A3A] normal-case">The posts already on Instagram show here once @myraassistant is connected.</p>}

      {shown.length > 0 ? (
        <div className="mt-3 grid grid-cols-3 gap-[2px] overflow-hidden rounded-[6px]">
          {shown.map((t) => {
            const picked = !!t.postId && chosen.includes(t.postId)
            const inside = (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(t.url, 384)} alt="" loading="lazy" className="h-full w-full object-cover" />
                {t.state !== 'posted' && <span className={`absolute bottom-1.5 left-1.5 rounded-full px-1.5 py-0.5 text-[10px] leading-tight ${picked ? 'bg-[#0A0A0A] text-white' : 'bg-white text-[#0A0A0A]'}`}>{t.at ? day(t.at) : 'NO TIME'}</span>}
                {(t.many || t.video) && (
                  <svg className="absolute right-1.5 top-1.5 text-white drop-shadow-[0_0_2px_rgba(0,0,0,0.6)]" width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
                    {t.video ? <path d="M4 2.5v9l7.5-4.5z" /> : <><rect x="1" y="4" width="9" height="9" rx="1.5" /><path d="M4.5 1h7A1.5 1.5 0 0 1 13 2.5v7h-1.5V3a.5.5 0 0 0-.5-.5H4.5z" /></>}
                  </svg>
                )}
                {!!t.postId && opened === t.postId && <span className="pointer-events-none absolute inset-0 shadow-[inset_0_0_0_3px_#0A0A0A]" />}
              </>
            )
            const cls = 'relative block aspect-[3/4] w-full overflow-hidden bg-[#F2F2F0]'
            const id = t.postId
            return t.state !== 'posted' && id
              ? <button key={t.key} type="button" className={cls} aria-label={`Open this post, ${t.at ? `goes up ${day(t.at)}` : 'no time yet'}`} onClick={() => open(id)}>{inside}</button>
              : t.permalink
                ? <a key={t.key} className={cls} href={t.permalink} target="_blank" rel="noreferrer" aria-label="Posted: view on Instagram">{inside}</a>
                : <div key={t.key} className={cls}>{inside}</div>
          })}
        </div>
      ) : <p className="mt-6 text-[13px] text-[#0A0A0A] normal-case">Choose a post and it takes its place here.</p>}
    </aside>
  )
}

'use client'

// SHARING — the speech bubbles in the top corner, beside YOU, on every one of
// her pages. A small ink dot on it when a friend has asked, or has sent
// something she has not read.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ChatIcon } from './AppIcons'
import { sharingUnread } from '@/app/me/sharing/actions'

const EVERY_MS = 45_000

export default function ShareButton({ active, showLabel = true, testMemberId, onClick }: { active?: boolean; showLabel?: boolean; testMemberId?: string; /** HER VIEW: a button that opens the room in place rather than a link. */ onClick?: () => void }) {
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    let live = true
    const look = () => void sharingUnread(testMemberId).then((r) => { if (live) setUnread(r.count) }).catch(() => {})
    look()
    const t = setInterval(look, EVERY_MS)
    // Opening the room reads it: the page says so and the dot goes at once.
    const onRead = () => setUnread(0)
    window.addEventListener('myra:sharing-read', onRead)
    return () => { live = false; clearInterval(t); window.removeEventListener('myra:sharing-read', onRead) }
  }, [testMemberId])

  const inner = (
    <>
      <ChatIcon />
      {unread > 0 && !active && <span aria-hidden className="app-dot" />}
    </>
  )
  const label = unread ? `Sharing — ${unread} new` : 'Sharing'
  return onClick
    ? <button type="button" onClick={onClick} data-tour="sharing" aria-label={label} className={`app-circle shrink-0 ${active ? 'app-circle-on' : ''}`}>{inner}</button>
    : <Link href="/me/sharing" data-tour="sharing" aria-label={label} className={`app-circle shrink-0 ${active ? 'app-circle-on' : ''}`}>{inner}</Link>
}

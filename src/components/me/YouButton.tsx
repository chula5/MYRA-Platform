'use client'

// YOU — her own corner of the screen, kept out of the row of rooms.

import Link from 'next/link'
import { UserIcon } from './AppIcons'

export default function YouButton({ active, onClick, showLabel = true }: { active?: boolean; onClick?: () => void; showLabel?: boolean }) {
  const inner = (
    <>
      <UserIcon />
    </>
  )
  const cls = `app-circle shrink-0 ${active ? 'app-circle-on' : ''}`
  return onClick
    ? <button type="button" data-tour="you" aria-label="You" onClick={onClick} className={cls}>{inner}</button>
    : <Link href="/me/profile" data-tour="you" aria-label="You" className={cls}>{inner}</Link>
}

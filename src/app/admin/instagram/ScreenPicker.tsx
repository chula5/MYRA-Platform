'use client'

// What a template's phone shows: the ready screens, then every screen saved under PHONE SCREENS
// (Chloe, 2026-12-26: "make sure the phone screen options show here"). One picker for a slide's
// words, a new post and a page being redesigned.

import { useCallback, useEffect, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import { phoneScreenUrl, screensFor, type LayoutDef, type PhoneScreen } from '@/lib/instagram-studio/layouts'
import type { PhoneAsset } from '@/lib/instagram-studio/phone-slide'

/** Kept between openings, so the row is there at once; read again each time for new ones. */
let last: PhoneAsset[] | null = null

export default function ScreenPicker({ def, value, onPick, photo, bar = false, api = '/api/admin/instagram' }: {
  def: LayoutDef; value: PhoneScreen; onPick: (s: PhoneScreen) => void; photo: boolean
  /** One row to run along sideways, for the bar at the foot of the page. */
  bar?: boolean
  api?: string
}) {
  const [saved, setSaved] = useState<PhoneAsset[] | null>(last)
  const [failed, setFailed] = useState(false)
  const read = useCallback(async () => {
    setFailed(false)
    try {
      const r = await fetch(`${api}/phones`, { cache: 'no-store' })
      if (!r.ok) throw new Error()
      last = (await r.json()).screens as PhoneAsset[]
      setSaved(last)
    } catch { setFailed(true) }
  }, [api])
  useEffect(() => { void read() }, [read])

  const tile = (id: PhoneScreen, label: string, inside: React.ReactNode) => (
    <button key={id} type="button" aria-pressed={value === id} title={label} onClick={() => onPick(id)} className={`text-center ${bar ? 'w-14 flex-shrink-0' : 'w-full'}`}>
      <span className={`flex aspect-[1/2] w-full items-center justify-center overflow-hidden rounded-[8px] border border-[#E2E0DB] bg-white text-[11px] tracking-[0.1em] text-[#0A0A0A] ring-offset-2 ${value === id ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>{inside}</span>
      <span className={`mt-1.5 block text-[11px] leading-tight text-[#0A0A0A] ${bar ? 'truncate' : ''}`}>{label}</span>
    </button>
  )
  // eslint-disable-next-line @next/next/no-img-element
  const picture = (src: string) => <img src={src} alt="" loading="lazy" className="h-full w-full object-cover object-top" />

  return (
    <div className="w-full min-w-0">
      <div data-lenis-prevent className={bar ? 'flex items-start gap-3 overflow-x-auto p-1 pb-2' : 'grid max-h-[430px] grid-cols-[repeat(auto-fill,minmax(68px,1fr))] items-start gap-x-3 gap-y-4 overflow-y-auto p-1'}>
        {screensFor(def).filter((s) => s.id !== 'photo' || photo).map((s) => tile(s.id, s.label, s.id === 'logo' ? 'MYRA' : s.id === 'photo' ? 'PHOTO' : picture(phoneScreenUrl(s.id))))}
        {(saved ?? []).map((a) => tile(a.url as PhoneScreen, a.label, picture(thumbUrl(a.url, 240))))}
      </div>
      {!saved && !failed && <p className="mt-2 text-[13px] normal-case text-[#0A0A0A]">Reading your saved screens…</p>}
      {failed && <p className="mt-2 text-[13px] normal-case text-[#0A0A0A]" role="alert">Your saved screens could not be read. <button type="button" className="ml-2 rounded-full border border-[#0A0A0A] bg-white px-4 py-1.5 text-[12px] uppercase tracking-[0.1em]" onClick={() => void read()}>TRY AGAIN</button></p>}
    </div>
  )
}

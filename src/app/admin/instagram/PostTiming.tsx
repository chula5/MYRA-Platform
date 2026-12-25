'use client'

// INSTAGRAM STUDIO — on a post's own card: the time it goes up (SCHEDULE), and the brands
// tagged on each of its slides. The time is the same one the SCHEDULE panel and grid show.

import { useState } from 'react'
import { dayValue, slotAt, whenWords } from '@/lib/instagram-studio/schedule-plan'
import { TAG_LIMIT, brandKey, cleanHandle, type SlideTag } from '@/lib/instagram-studio/tags'

const API = '/api/admin/instagram/schedule'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border border-[#0A0A0A] transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#0A0A0A]`
const INPUT = 'rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#0A0A0A] normal-case focus:border-[#0A0A0A] focus:outline-none'

/** SCHEDULE beside POST TO INSTAGRAM. `before` saves a caption she is still typing. */
export function ScheduleButton({ postId, time, disabled, before, onState }: {
  postId: string; time: string | null; disabled: boolean; before: () => Promise<boolean>; onState: (json: any) => void
}) {
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState('')
  const [clock, setClock] = useState('18:00')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = () => {
    const d = time ? new Date(time) : new Date(Date.now() + 86_400_000)
    setDate(dayValue(d))
    setClock(time ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '18:00')
    setError(null); setOpen(true)
  }
  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null)
    try {
      if (!(await before())) { setError('The caption did not save. Try again'); return }
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (j?.times) onState(j)
      if (!r.ok || j?.error || j?.setup) { setError(j?.error || j?.setup || 'That did not go through. Try again'); return }
      setOpen(false)
    } catch { setError('That did not go through. Try again') } finally { setBusy(false) }
  }
  const slot = slotAt(date, clock)
  const past = !!slot && slot.getTime() <= Date.now()
  const problem = error && <span className="w-full text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</span>

  if (open) return (
    <form className="flex w-full flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (slot && !past) void send({ action: 'set', items: [{ postId, at: slot.toISOString() }] }) }}>
      <input type="date" className={INPUT} aria-label="The day it goes up" value={date} min={dayValue(new Date())} onChange={(e) => setDate(e.target.value)} />
      <input type="time" className={INPUT} aria-label="The time it goes up" value={clock} onChange={(e) => setClock(e.target.value)} />
      <button type="submit" className={BTN_DARK} disabled={busy || disabled || !slot || past}>{busy ? 'SAVING…' : 'SCHEDULE IT'}</button>
      <button type="button" className={BTN_LINE} disabled={busy} onClick={() => setOpen(false)}>CANCEL</button>
      {past && <span className="w-full text-[13px] text-[#B83A3A] normal-case">That time has already passed</span>}
      {problem}
    </form>
  )
  if (!time) return <button type="button" className={BTN_LINE} disabled={disabled} onClick={start}>SCHEDULE</button>
  return (
    <span className="flex w-full flex-wrap items-center gap-2 rounded-[10px] bg-[#F5F5F3] px-4 py-3">
      <span className="mr-auto text-[13px] tracking-[0.06em] text-[#0A0A0A]">GOES UP {whenWords(new Date(time)).toUpperCase()}</span>
      <button type="button" className={BTN_LINE} disabled={busy || disabled} onClick={start}>CHANGE THE TIME</button>
      <button type="button" className={BTN_LINE} disabled={busy} onClick={() => void send({ action: 'clear', postIds: [postId] })}>{busy ? 'TAKING OFF…' : 'TAKE OFF'}</button>
      {problem}
    </span>
  )
}

const Cross = () => <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>

/** Who is tagged, slide by slide. A tag comes off with its cross and goes back with its plus; a
 *  brand whose Instagram name MYRA does not have asks for it. */
export function PostTags({ tags, disabled, change }: {
  tags: SlideTag[][]; disabled: boolean
  change: (index: number, brand: string, patch: { off?: boolean; handle?: string }) => Promise<boolean>
}) {
  const [asking, setAsking] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  if (!tags.some((t) => t.length)) return null
  const run = async (index: number, brand: string, patch: { off?: boolean; handle?: string }) => {
    setBusy(true)
    const ok = await change(index, brand, patch)
    setBusy(false)
    if (ok) { setAsking(null); setName('') }
  }
  const missing = tags.some((slide) => slide.some((t) => !t.handle))
  const over = tags.reduce((n, slide) => n + new Set(slide.filter((t) => t.handle && !t.off).map((t) => t.handle)).size, 0) - TAG_LIMIT
  const PILL = 'inline-flex items-center gap-2 rounded-full border py-1.5 pl-3.5 pr-2.5 text-[13px] text-[#0A0A0A] normal-case transition-colors hover:border-[#0A0A0A] disabled:opacity-40'
  return (
    <div className="mt-6 border-t border-[#E2E0DB] pt-4">
      <p className="text-[12px] tracking-[0.14em] text-[#0A0A0A]">BRANDS TAGGED</p>
      <p className="mt-1 text-[13px] text-[#0A0A0A] normal-case">These are tagged on the picture when it goes up.{missing ? ' MYRA does not have the Instagram name for the dashed ones yet: press one to add it, or it goes up without that tag.' : ''}{over > 0 ? ` Instagram takes ${TAG_LIMIT} tags on a post, so the last ${over} will be left off.` : ''}</p>
      {tags.map((slide, i) => slide.length > 0 && (
        <div key={i} className="mt-3 flex flex-wrap items-center gap-2">
          {tags.length > 1 && <span className="w-[58px] flex-shrink-0 text-[11px] tracking-[0.1em] text-[#0A0A0A]">PAGE {i + 1}</span>}
          {slide.map((t) => {
            const id = `${i}:${brandKey(t.brand)}`
            if (asking === id) return (
              <form key={id} className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (cleanHandle(name)) void run(i, t.brand, { handle: name }) }}>
                <input autoFocus className={`${INPUT} w-[230px]`} aria-label={`${t.brand} on Instagram`} placeholder={`${t.brand} on Instagram`} value={name} onChange={(e) => setName(e.target.value)} />
                <button type="submit" className={BTN_DARK} disabled={busy || !cleanHandle(name)}>SAVE</button>
                <button type="button" className={BTN_LINE} onClick={() => { setAsking(null); setName('') }}>CANCEL</button>
              </form>
            )
            if (!t.handle) return (
              <button key={id} type="button" disabled={disabled || busy} aria-label={`Add ${t.brand}'s Instagram name`} onClick={() => { setName(''); setAsking(id) }} className={`${PILL} border-dashed border-[#0A0A0A]`}>
                {t.brand}<span className="text-[16px] leading-none" aria-hidden="true">+</span>
              </button>
            )
            return (
              <button key={id} type="button" disabled={disabled || busy} aria-label={t.off ? `Tag ${t.brand}` : `Do not tag ${t.brand}`} title={t.brand}
                onClick={() => void run(i, t.brand, { off: !t.off })} className={`${PILL} ${t.off ? 'border-[#E2E0DB]' : 'border-[#0A0A0A]'}`}>
                <span className={`normal-case ${t.off ? 'line-through' : ''}`}>@{t.handle}</span>
                {t.off ? <span className="text-[16px] leading-none" aria-hidden="true">+</span> : <Cross />}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

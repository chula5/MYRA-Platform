'use client'

// INSTAGRAM STUDIO — 3 WAYS: choose themes and occasions, MYRA finds the pieces and builds an
// outfit for each occasion; look through them, photograph them, make the posts, give them times.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { StudioPost } from '@/lib/instagram-studio/types'
import { OCCASIONS, WAYS_MOST, WAYS_THEMES, chosenLook, type WaysLook, type WaysPost, type WaysState } from '@/lib/instagram-studio/ways-themes'
import SchedulePanel from './SchedulePanel'

const WAYS_API = '/api/admin/instagram/ways'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#0A0A0A]`
const LINK = 'text-[11px] tracking-[0.12em] text-[#0A0A0A] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'normal-case rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#0A0A0A] placeholder:text-[#8A8A86] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[11px] tracking-[0.16em] text-[#0A0A0A]'
const CHIP = (on: boolean) => `rounded-full border px-4 py-2 text-[11px] tracking-[0.12em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] bg-white text-[#0A0A0A] hover:border-[#0A0A0A]'}`

const pieceLine = (l: WaysLook) => l.pieces.slice(1).map((p) => [p.brand, p.name, p.price].filter(Boolean).join(' · ')).join('\n')
const needsPhoto = (l: WaysLook | null) => !!l && !l.photo && !l.shooting

/** One occasion: the outfit, on a model once photographed, and the others MYRA built for it. */
function Way({ occasion, looks, look, show }: { occasion: string; looks: WaysLook[]; look: WaysLook | null; show: (id: string) => void }) {
  const at = look ? looks.indexOf(look) : -1
  const step = (by: number) => show(looks[(at + by + looks.length) % looks.length].lookId)
  return (
    <div className="min-w-0">
      <p className="mb-2 text-[12px] tracking-[0.1em] text-[#0A0A0A]">{occasion}</p>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[10px] bg-white ring-1 ring-[#E2E0DB]" title={look ? pieceLine(look) : undefined}>
        {!look ? <span className="flex h-full items-center justify-center px-4 text-center text-[12px] text-[#0A0A0A] normal-case">Nothing in the library worked for this</span>
          // eslint-disable-next-line @next/next/no-img-element
          : look.photo ? <img src={thumbUrl(look.photo, 700)} alt={`${occasion}: ${pieceLine(look)}`} className="h-full w-full object-cover" />
          : <div className="grid h-full grid-cols-2 gap-2 p-3">
              {look.pieces.slice(0, 6).map((p, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={`${p.item_id}-${i}`} src={thumbUrl(p.image_url, 320)} alt={[p.brand, p.name].filter(Boolean).join(' ')} className="h-full min-h-0 w-full min-w-0 object-contain" />
              ))}
            </div>}
        {look?.shooting && <span className="absolute inset-x-0 bottom-0 bg-white/90 py-1.5 text-center text-[11px] tracking-[0.12em] text-[#0A0A0A]">PHOTOGRAPH ON ITS WAY</span>}
      </div>
      {look?.shootError && !look.photo && !look.shooting && <p className="mt-1.5 text-[12px] text-[#B83A3A] normal-case">The photograph did not come out. Photograph it again, or try another outfit.</p>}
      {looks.length > 1 && (
        <div className="mt-1.5 flex items-center justify-between">
          <button type="button" className={`${LINK} px-2 py-1`} aria-label={`Previous outfit for ${occasion}`} onClick={() => step(-1)}>←</button>
          <span className="text-[11px] text-[#0A0A0A]">OUTFIT {at + 1} OF {looks.length}</span>
          <button type="button" className={`${LINK} px-2 py-1`} aria-label={`Next outfit for ${occasion}`} onClick={() => step(1)}>→</button>
        </div>
      )}
    </div>
  )
}

export default function WaysTab({ posts, onPosted, openPosts }: { posts: StudioPost[]; onPosted: () => void; openPosts: () => void }) {
  const [state, setState] = useState<WaysState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [themes, setThemes] = useState<string[]>(['midi-skirt'])
  const [own, setOwn] = useState('')
  const [occasions, setOccasions] = useState<string[]>([...WAYS_THEMES[0].occasions])
  /** Null: a different occasion each. Otherwise what all three are dressed for, '' for anything. */
  const [mood, setMood] = useState<string | null>(null)
  const [count, setCount] = useState(3)
  /** The outfit she is looking at for each way. */
  const [shown, setShown] = useState<Record<string, string>>({})

  const take = useCallback((j: any) => { if (Array.isArray(j?.runs)) setState({ runs: j.runs, shootsHere: !!j.shootsHere }) }, [])
  const reread = useCallback(async () => { try { const r = await fetch(WAYS_API, { cache: 'no-store' }); if (r.ok) take(await r.json()) } catch { /* the next look tries again */ } }, [take])
  useEffect(() => { void reread() }, [reread])

  const send = async (body: Record<string, unknown>): Promise<boolean> => {
    try {
      const r = await fetch(WAYS_API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      take(j)
      if (!r.ok || j?.error) { setError(j?.error || 'That did not go through. Try again'); return false }
      return true
    } catch { setError('That did not go through. Try again'); return false }
  }

  const looksOf = (p: WaysPost) => p.ways.map((w) => chosenLook(w.looks, shown[`${p.key}:${w.occasion}`]))
  const cards = (state?.runs ?? []).flatMap((r) => r.posts).filter((p) => p.ways.length === 3)
  const canMake = (p: WaysPost) => !p.postId && looksOf(p).every((l) => !!l?.photo)
  const toShoot = cards.filter((p) => !p.postId).flatMap((p) => (looksOf(p).every(Boolean) ? looksOf(p).filter(needsPhoto) : [])) as WaysLook[]
  const toMake = cards.filter(canMake)
  const moving = (state?.runs ?? []).some((r) => r.status === 'queued' || r.status === 'running') || cards.some((p) => p.ways.some((w) => w.looks.some((l) => l.shooting)))
  useEffect(() => {
    if (!moving) return
    const t = setInterval(() => void reread(), 8000)
    return () => clearInterval(t)
  }, [moving, reread])

  const picked = WAYS_THEMES.filter((t) => themes.includes(t.id))
  const total = (own.trim() ? 1 : picked.length) * count
  const single = !!own.trim() || picked.length === 1
  const pickTheme = (id: string) => {
    setOwn('')
    const next = themes.includes(id) ? themes.filter((x) => x !== id) : [...themes, id]
    setThemes(next)
    const only = next.length === 1 ? WAYS_THEMES.find((t) => t.id === next[0]) : null
    if (only) { setOccasions([...only.occasions]); setMood(only.mood ?? null) }
  }
  const start = async () => {
    setError(null)
    const list = own.trim() ? [{ title: own.trim(), ask: own.trim(), occasions, mood }] : picked.map((t) => ({ title: t.title, ask: t.ask, occasions: single ? occasions : [...t.occasions], mood: single ? mood : t.mood ?? null }))
    for (const t of list) { setBusy(`FINDING ${t.title.toUpperCase()}…`); if (!(await send({ action: 'start', ...t, count }))) break }
    setBusy(null)
  }
  const photograph = async (looks: WaysLook[]) => { setError(null); setBusy('SENDING TO BE PHOTOGRAPHED…'); await send({ action: 'photograph', lookIds: looks.map((l) => l.lookId) }); setBusy(null) }
  const make = async (list: WaysPost[]) => {
    setError(null)
    for (let i = 0; i < list.length; i++) {
      setBusy(list.length > 1 ? `MAKING POST ${i + 1} OF ${list.length}…` : 'MAKING THE POST…')
      if (!(await send({ action: 'post', projectId: list[i].projectId, index: list[i].index, lookIds: looksOf(list[i]).map((l) => l!.lookId) }))) break
      onPosted()
    }
    setBusy(null)
  }
  const waysPosts = useMemo(() => posts.filter((p) => p.images.some((s) => s.layout?.layout?.startsWith('ways-'))), [posts])

  return (
    <div className="space-y-10">
      <section>
        <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">1 · THE PIECE</h2>
        <p className="mt-1 text-[13px] text-[#0A0A0A] normal-case">Choose one theme or several. MYRA finds pieces you have not posted yet and styles each one three ways.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {WAYS_THEMES.map((t) => <button key={t.id} type="button" aria-pressed={!own.trim() && themes.includes(t.id)} className={CHIP(!own.trim() && themes.includes(t.id))} onClick={() => pickTheme(t.id)}>{t.title.replace(/^THE /, '')}</button>)}
          <input className={`${INPUT} w-[240px]`} value={own} maxLength={60} placeholder="Or your own: burgundy skirt" aria-label="Your own theme" onChange={(e) => setOwn(e.target.value)} />
        </div>
        <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-4">
          <div>
            <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">2 · THE OCCASIONS</h2>
            {single && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" aria-pressed={mood === null} className={CHIP(mood === null)} onClick={() => setMood(null)}>A DIFFERENT ONE EACH</button>
                <button type="button" aria-pressed={mood !== null} className={CHIP(mood !== null)} onClick={() => setMood((m) => m ?? '')}>NO OCCASIONS ON THE POST</button>
              </div>
            )}
            {single && mood !== null ? (
              <label className="mt-3 block"><span className={LABEL}>DRESS ALL THREE FOR</span><br />
                <select className={`${INPUT} mt-1.5 w-[190px]`} value={mood} onChange={(e) => setMood(e.target.value)}>
                  <option value="">Anything</option>
                  {OCCASIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
            ) : single ? (
              <div className="mt-3 flex flex-wrap gap-3">
                {[0, 1, 2].map((i) => (
                  <label key={i} className="block"><span className={LABEL}>WAY {i + 1}</span><br />
                    <select className={`${INPUT} mt-1.5 w-[190px]`} value={occasions[i]} onChange={(e) => setOccasions((o) => o.map((x, k) => (k === i ? e.target.value : x)))}>
                      {OCCASIONS.map((o) => <option key={o} value={o} disabled={occasions.includes(o) && occasions[i] !== o}>{o}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            ) : <p className="mt-3 max-w-[560px] text-[13px] text-[#0A0A0A] normal-case">{picked.length ? picked.map((t) => `${t.title.replace(/^THE /, '').toLowerCase()}: ${t.mood ? `three ${t.mood.toLowerCase()} looks, no occasions` : t.occasions.join(', ')}`).join(' · ') : 'Choose a theme first'}</p>}
          </div>
          <label className="block"><span className={LABEL}>POSTS {picked.length > 1 && !own.trim() ? 'PER THEME' : ''}</span><br />
            <select className={`${INPUT} mt-1.5`} value={count} onChange={(e) => setCount(Number(e.target.value))}>{Array.from({ length: WAYS_MOST }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
          </label>
          <button type="button" className={BTN_DARK} disabled={!!busy || !total} onClick={() => void start()}>{busy ?? `MAKE THE OUTFITS FOR ${total} POST${total === 1 ? '' : 'S'}`}</button>
        </div>
        {error && <p className="mt-4 text-[13px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[14px] tracking-[0.1em] text-[#0A0A0A]">3 · THE OUTFITS</h2>
            <p className="mt-1 max-w-[820px] text-[13px] text-[#0A0A0A] normal-case">Use the arrows to swap an outfit, then photograph them. Each post needs all three photographs.{state && !state.shootsHere && ' Photographs are taken by MYRA on your Mac: they wait here until it is running.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {toShoot.length > 0 && <button type="button" className={toMake.length ? BTN_LINE : BTN_DARK} disabled={!!busy} onClick={() => void photograph(toShoot)}>PHOTOGRAPH ALL · {toShoot.length}</button>}
            {toMake.length > 0 && <button type="button" className={BTN_DARK} disabled={!!busy} onClick={() => void make(toMake)}>MAKE {toMake.length === 1 ? 'THE POST' : `ALL ${toMake.length} POSTS`}</button>}
          </div>
        </div>
        {!state ? <p className="py-16 text-center text-[12px] tracking-[0.1em] text-[#0A0A0A]">READING…</p>
          : !state.runs.length ? <p className="py-16 text-center text-[13px] text-[#0A0A0A] normal-case">Nothing yet. Choose a theme above and MYRA will build the outfits.</p>
          : state.runs.map((r) => (
            <div key={r.projectId} className="mt-6">
              <div className="flex flex-wrap items-baseline gap-4 border-b border-[#E2E0DB] pb-2">
                <h3 className="text-[13px] tracking-[0.1em] text-[#0A0A0A]">{r.title}</h3>
                <span className="text-[12px] text-[#0A0A0A] normal-case">{r.status === 'queued' || r.status === 'running' ? `Building outfits: ${r.tried} of ${r.planned} pieces done` : r.error && !r.posts.length ? r.error : `${r.posts.length} piece${r.posts.length === 1 ? '' : 's'}`}</span>
                <a className={`${LINK} ml-auto`} href={`/admin/outfit-review/projects/${r.projectId}`}>CHANGE PIECES IN OUTFIT REVIEW</a>
                {!r.posts.some((p) => p.ways.some((w) => w.looks.some((l) => l.chosen))) && r.status !== 'running' && <button type="button" className={LINK} disabled={!!busy} onClick={() => void send({ action: 'remove', projectId: r.projectId })}>REMOVE</button>}
              </div>
              <div className="mt-4 grid gap-6 2xl:grid-cols-2">
                {r.posts.map((p) => {
                  const looks = looksOf(p), whole = looks.every(Boolean), left = looks.filter(needsPhoto) as WaysLook[]
                  return (
                    <div key={p.key} className="rounded-[14px] border border-[#E2E0DB] bg-[#FAFAF9] p-4">
                      <div className="mb-4 flex items-center gap-4">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(p.piece.image_url, 200)} alt="" className="h-16 w-14 rounded-[8px] bg-white object-contain" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] tracking-[0.08em] text-[#0A0A0A]">{p.title}</p>
                          <p className="truncate text-[12px] text-[#0A0A0A] normal-case">{[p.piece.brand, p.piece.name, p.piece.price].filter(Boolean).join(' · ')}</p>
                        </div>
                        {p.postId ? <button type="button" className={BTN_LINE} onClick={openPosts}>POST MADE · OPEN</button>
                          : whole && left.length > 0 ? <button type="button" className={BTN_LINE} disabled={!!busy} onClick={() => void photograph(left)}>PHOTOGRAPH {left.length === 3 ? 'THESE THREE' : left.length === 1 ? 'THIS ONE' : 'THESE TWO'}</button>
                          : canMake(p) ? <button type="button" className={BTN_DARK} disabled={!!busy} onClick={() => void make([p])}>MAKE THE POST</button> : null}
                      </div>
                      <div className="grid grid-cols-3 gap-3">
                        {p.ways.map((w, i) => <Way key={w.occasion} occasion={w.occasion} looks={w.looks} look={looks[i]} show={(id) => setShown((s) => ({ ...s, [`${p.key}:${w.occasion}`]: id }))} />)}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
      </section>

      {waysPosts.length > 0 && <div><h2 className="mb-4 text-[14px] tracking-[0.1em] text-[#0A0A0A]">4 · THE POSTS</h2><SchedulePanel posts={waysPosts} /></div>}
    </div>
  )
}

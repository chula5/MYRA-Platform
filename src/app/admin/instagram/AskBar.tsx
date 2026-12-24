'use client'

// INSTAGRAM STUDIO — ASK FOR A POST. "A post around silk coats": MYRA finds the outfits already
// made, wherever she said yes to them, and draws a few posts from the photographed ones. KEEP
// makes that one a draft. Outfits still waiting for a photograph are shown as their pieces, so
// "not photographed yet" never reads as "none found" (lib/instagram-studio/post-ask).

import { useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { AskAnswer, PostOption } from '@/lib/instagram-studio/post-ask'
import type { MadeOutfit } from '@/lib/instagram-studio/made-outfits'
import { layoutQuery } from '@/lib/instagram-studio/layouts'

const API = '/api/admin/instagram'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white`
const LINK = 'text-[11px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A]'
const HEAD = 'text-[13px] tracking-[0.1em] text-[#4A4E57]'
type Act = (body: Record<string, unknown>, opts?: { slow?: boolean; path?: string }) => Promise<boolean>
const STATE: Record<MadeOutfit['state'], string> = { ready: 'PHOTOGRAPHED', waiting: 'WAITING FOR ITS PHOTOGRAPH', refused: 'PHOTOGRAPH TURNED DOWN', none: 'NO PHOTOGRAPH YET' }

function Outfit({ outfit }: { outfit: MadeOutfit }) {
  return (
    <div className="min-w-0">
      <div className="aspect-[3/4] overflow-hidden rounded-[10px] bg-[#F2F2F0]">
        {outfit.photo
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={thumbUrl(outfit.photo, 500)} alt="" loading="lazy" className="h-full w-full object-cover" />
          : (
            <div className="grid h-full grid-cols-2 gap-1 bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {outfit.pieces.slice(0, 4).map((p) => <img key={p.item_id} src={thumbUrl(p.image_url, 300)} alt={p.name} loading="lazy" className="h-full min-h-0 w-full object-contain" />)}
            </div>
          )}
      </div>
      <p className="mt-2 truncate text-[12px] normal-case text-[#4A4E57]">{[outfit.pieces[0]?.brand, outfit.pieces[0]?.name].filter(Boolean).join(' · ')}</p>
      <p className="text-[10px] tracking-[0.1em] text-[#7C838B]">{STATE[outfit.state]}</p>
    </div>
  )
}

export default function AskBar({ act, onKept }: { act: Act; onKept: () => void }) {
  const [text, setText] = useState('')
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState<(AskAnswer & { shootsHere?: boolean }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kept, setKept] = useState<string[]>([])
  const [note, setNote] = useState<string | null>(null)
  const [project, setProject] = useState<string | null>(null)

  const send = async (body: Record<string, unknown>) => {
    setError(null)
    try {
      const r = await fetch(`${API}/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j?.error) { setError(j?.error || 'That did not go through. Try again'); return null }
      return j
    } catch { setError('That did not go through. Try again'); return null }
  }
  const ask = async () => {
    if (asking || text.trim().length < 3) return
    setAsking(true); setNote(null); setKept([]); setProject(null)
    const j = await send({ action: 'ask', text })
    if (j) setAnswer(j)
    setAsking(false)
  }
  const keep = (o: PostOption) => {
    setKept((k) => [...k, o.id])
    void act({ action: 'createLayout', layout: { ...o.layout, photos: undefined, pieces: undefined, captions: undefined }, photos: o.photos }, { slow: true })
  }

  const ready = answer?.outfits.filter((o) => o.state === 'ready') ?? []
  const waiting = answer?.outfits.filter((o) => o.state === 'waiting') ?? []
  const without = answer?.outfits.filter((o) => o.state === 'none' || o.state === 'refused') ?? []

  return (
    <section className="mb-8 rounded-[14px] border border-[#E2E0DB] bg-white p-5">
      <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); void ask() }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label="What should the post be about?"
          placeholder="Make a post around silk coats"
          className="normal-case min-w-0 flex-1 basis-[280px] rounded-[10px] border border-[#E2E0DB] bg-white px-4 py-3 text-[15px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none" />
        <button type="submit" className={BTN_DARK} disabled={asking || text.trim().length < 3}>{asking ? 'FINDING YOUR OUTFITS…' : 'SHOW ME OPTIONS'}</button>
      </form>
      {error && <p className="mt-3 text-[12px] normal-case text-[#B83A3A]" role="alert">{error}</p>}

      {answer && (
        <div className="mt-6 space-y-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <p className={HEAD}>
              {answer.subject.toUpperCase()} · {answer.outfits.length
                ? `${answer.outfits.length} OUTFIT${answer.outfits.length === 1 ? '' : 'S'} ALREADY MADE, ${ready.length} PHOTOGRAPHED`
                : 'NO OUTFITS MADE YET'}
            </p>
            <button type="button" className={LINK} onClick={() => { setAnswer(null); setText('') }}>CLOSE</button>
          </div>

          {!!answer.options.length && (
            <div>
              <h3 className={HEAD}>POST OPTIONS</h3>
              <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
                {answer.options.map((o) => (
                  <div key={o.id} className="min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${API}/layout?${layoutQuery(o.layout)}`} alt={`${o.label}: ${o.layout.title}`} className="aspect-[4/5] w-full rounded-[10px] bg-[#F2F2F0] object-cover" />
                    <p className="mt-2 text-[12px] tracking-[0.06em] text-[#4A4E57]">{o.label.toUpperCase()}</p>
                    <p className="mb-2 text-[12px] normal-case leading-snug text-[#6B6B6B]">{o.note}</p>
                    <button type="button" className={BTN_DARK} disabled={kept.includes(o.id)} onClick={() => keep(o)}>{kept.includes(o.id) ? 'IN YOUR POSTS' : 'KEEP THIS ONE'}</button>
                  </div>
                ))}
              </div>
              {!!kept.length && <button type="button" className={`${LINK} mt-4`} onClick={onKept}>GO TO POSTS →</button>}
            </div>
          )}

          {!!answer.outfits.length && (
            <div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h3 className={HEAD}>THE OUTFITS</h3>
                {!!without.length && (
                  <button type="button" className={BTN_LINE} onClick={async () => {
                    const j = await send({ action: 'photograph', lookIds: without.map((o) => o.lookId) })
                    if (!j) return
                    setNote(`${j.queued} sent to be photographed.`)
                    const sent = new Set(without.map((o) => o.lookId))
                    setAnswer((a) => a && { ...a, outfits: a.outfits.map((o) => (sent.has(o.lookId) ? { ...o, state: 'waiting' as const } : o)) })
                  }}>PHOTOGRAPH THE {without.length} WITHOUT</button>
                )}
              </div>
              {note && <p className="mt-2 text-[13px] normal-case text-[#4A4E57]">{note}</p>}
              {!!waiting.length && (
                <p className="mt-2 text-[13px] normal-case text-[#6B6B6B]">
                  {waiting.length} {waiting.length === 1 ? 'is' : 'are'} waiting for a photograph, about three minutes each.
                  {answer.shootsHere ? '' : ' Photographs are taken on your Mac, so they start when MYRA is running there.'} Ask again once they have landed and they join the options.
                </p>
              )}
              <div className="mt-4 grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-9">
                {answer.outfits.map((o) => <Outfit key={o.outfitId} outfit={o} />)}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {project
              ? <a className={BTN_LINE} href={`/admin/outfit-review/projects/${project}`}>CHOOSE FROM THE NEW LOOKS</a>
              : <button type="button" className={answer.outfits.length ? BTN_LINE : BTN_DARK} onClick={async () => { const j = await send({ action: 'compose', subject: answer.subject }); if (j?.projectId) setProject(j.projectId) }}>{answer.outfits.length ? 'MAKE MORE OUTFITS LIKE THIS' : 'MAKE OUTFITS ABOUT THIS'}</button>}
          </div>
        </div>
      )}
    </section>
  )
}

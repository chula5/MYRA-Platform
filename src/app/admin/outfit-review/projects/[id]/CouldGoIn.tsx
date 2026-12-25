'use client'

// WHAT ELSE COULD GO IN (lib/review-project-suggest): outfits already made about the same thing,
// added with a tap and taken out with another; and the pieces that fit the brief and are not in
// the project yet, ticked and styled here.

import { useCallback, useEffect, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { ProjectSuggestions } from '@/lib/review-project-suggest'

const BTN = 'rounded-full border px-4 py-2 text-[11px] tracking-[0.14em] transition-colors disabled:opacity-40'
const DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const LINE = `${BTN} border-[#E2E0DB] text-[#4A4E57] hover:border-[#0A0A0A]`
const HEAD = 'text-[12px] tracking-[0.12em] text-[#4A4E57]'
const GRID = 'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8'
const FEW = 8

export default function CouldGoIn({ projectId, settled, act, changed }: {
  projectId: string
  /** The project is not composing: pieces can be styled in it. */
  settled: boolean
  act: (body: Record<string, unknown>) => Promise<any>
  changed: () => void
}) {
  const [found, setFound] = useState<ProjectSuggestions | null>(null)
  const [added, setAdded] = useState<string[]>([])
  const [ticked, setTicked] = useState<string[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [all, setAll] = useState({ outfits: false, pieces: false })

  const load = useCallback(async () => {
    setError(null)
    try {
      const j = await fetch(`/api/admin/review-projects/${projectId}/suggest`, { cache: 'no-store' }).then((r) => r.json())
      setFound({ outfits: j.outfits ?? [], pieces: j.pieces ?? [] })
      if (j.error) setError(j.error)
    } catch { setFound({ outfits: [], pieces: [] }); setError('The suggestions did not load. Try again') }
  }, [projectId])
  useEffect(() => { void load() }, [load])

  async function send(key: string, body: Record<string, unknown>): Promise<boolean> {
    setBusy(key); setError(null)
    try {
      const j = await act(body)
      if (j?.error) { setError(j.error); return false }
      changed()
      return true
    } catch { setError('That did not go through. Try again'); return false } finally { setBusy(null) }
  }

  if (!found) return <p id="could-go-in" className="text-[12px] normal-case text-[#7C838B]" role="status">Looking for more that could go in…</p>
  const { outfits, pieces } = found
  if (!outfits.length && !pieces.length) return error ? (
    <p id="could-go-in" className="text-[12px] normal-case text-[#B83A3A]" role="alert">{error} <button type="button" className="underline" onClick={() => void load()}>Try again</button></p>
  ) : null

  return (
    <section id="could-go-in" className="space-y-7 rounded-[14px] border border-[#E2E0DB] bg-white p-5">
      {error && <p className="text-[12px] normal-case text-[#B83A3A]" role="alert">{error}</p>}

      {outfits.length > 0 && (
        <div>
          <h2 className={HEAD}>ALREADY MADE, COULD GO IN <span className="text-[#A8A8A4]">{outfits.length}</span></h2>
          <p className="mt-1 text-[12px] normal-case text-[#6B6B6B]">Outfits you have said yes to elsewhere. Adding one brings it in with its photograph, and it stays where it was too.</p>
          <div className={GRID}>
            {(all.outfits ? outfits : outfits.slice(0, FEW)).map((o) => {
              const lead = o.pieces[0]
              const isIn = added.includes(o.outfitId)
              return (
                <div key={o.outfitId} className="flex min-w-0 flex-col">
                  <div className="aspect-[2/3] overflow-hidden rounded-[8px] bg-[#F2F2F0]">
                    {o.photo ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={thumbUrl(o.photo, 600)} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="grid h-full grid-cols-2 gap-px bg-[#E2E0DB]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {o.pieces.slice(0, 4).map((p) => <img key={p.item_id} src={thumbUrl(p.image_url, 400)} alt="" className="h-full min-h-0 w-full bg-white object-contain" />)}
                      </div>
                    )}
                  </div>
                  <p className="mt-2 truncate text-[11px] normal-case text-[#6B6B6B]">{lead?.brand}</p>
                  <p className="truncate text-[12px] normal-case text-[#4A4E57]" title={lead?.name}>{lead?.name}</p>
                  <p className="mb-2 text-[11px] normal-case text-[#7C838B]">{o.photo ? 'Photographed' : 'No photograph yet'}</p>
                  <button type="button" className={`${isIn ? LINE : DARK} mt-auto`} disabled={busy !== null} aria-label={`${isIn ? 'Take out' : 'Add'} the outfit with ${lead?.name ?? 'this piece'}`}
                    onClick={async () => {
                      if (await send(o.outfitId, { action: isIn ? 'take-out' : 'add-outfit', outfitId: o.outfitId })) setAdded((a) => (isIn ? a.filter((x) => x !== o.outfitId) : [...a, o.outfitId]))
                    }}>
                    {busy === o.outfitId ? '…' : isIn ? 'ADDED · UNDO' : 'ADD'}
                  </button>
                </div>
              )
            })}
          </div>
          {outfits.length > FEW && <button type="button" className={`${LINE} mt-3`} onClick={() => setAll((a) => ({ ...a, outfits: !a.outfits }))}>{all.outfits ? 'SHOW FEWER' : `SHOW ALL ${outfits.length}`}</button>}
        </div>
      )}

      {pieces.length > 0 && (
        <div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className={HEAD}>IN THE LIBRARY, NOT IN HERE YET <span className="text-[#A8A8A4]">{pieces.length}</span></h2>
              <p className="mt-1 text-[12px] normal-case text-[#6B6B6B]">{settled ? 'Tick the ones you want and MYRA makes outfits around them in this project.' : 'You can add these when MYRA has finished composing.'}</p>
            </div>
            <button type="button" className={DARK} disabled={!ticked.length || !settled || busy !== null}
              onClick={async () => {
                if (!(await send('pieces', { action: 'style-pieces', itemIds: ticked }))) return
                setFound((f) => (f ? { ...f, pieces: f.pieces.filter((p) => !ticked.includes(p.item_id)) } : f)); setTicked([])
              }}>
              {busy === 'pieces' ? 'STARTING…' : ticked.length ? `MAKE OUTFITS WITH ${ticked.length === 1 ? 'IT' : `THESE ${ticked.length}`}` : 'MAKE OUTFITS'}
            </button>
          </div>
          <div className={GRID}>
            {(all.pieces ? pieces : pieces.slice(0, FEW * 2)).map((p) => {
              const on = ticked.includes(p.item_id)
              return (
                <button key={p.item_id} type="button" aria-pressed={on} disabled={!settled || (!on && ticked.length >= 12)} className="min-w-0 text-left disabled:opacity-60"
                  onClick={() => setTicked((t) => (on ? t.filter((x) => x !== p.item_id) : [...t, p.item_id]))}>
                  <span className={`relative block aspect-[3/4] overflow-hidden rounded-[8px] bg-[#F2F2F0] ${on ? 'ring-2 ring-[#0A0A0A]' : ''}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(p.image_url, 600)} alt="" className="h-full w-full object-cover" />
                    <span aria-hidden className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border text-[12px] ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#C9C7C2] bg-white text-transparent'}`}>✓</span>
                  </span>
                  <span className="mt-2 block truncate text-[11px] normal-case text-[#6B6B6B]">{p.brand}</span>
                  <span className="block truncate text-[12px] normal-case text-[#4A4E57]" title={p.name}>{p.name}</span>
                  <span className="block text-[11px] text-[#7C838B]">{p.price}</span>
                </button>
              )
            })}
          </div>
          {pieces.length > FEW * 2 && <button type="button" className={`${LINE} mt-3`} onClick={() => setAll((a) => ({ ...a, pieces: !a.pieces }))}>{all.pieces ? 'SHOW FEWER' : `SHOW ALL ${pieces.length}`}</button>}
        </div>
      )}
    </section>
  )
}

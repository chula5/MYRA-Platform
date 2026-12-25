'use client'

// INSTAGRAM STUDIO — ASK FOR A POST. "A post around silk coats": MYRA finds the outfits already
// made, wherever she said yes to them, and draws a few posts from the photographed ones. KEEP
// makes that one a draft. Outfits still waiting for a photograph are shown as their pieces, so
// "not photographed yet" never reads as "none found" (lib/instagram-studio/post-ask).
//
// Or a picture is dropped in, pasted or chosen: one piece to build outfits around, or a whole look
// to make outfits in the style of, with whatever she writes beside it. That makes an Outfit Review
// project (one engine), and its outfits arrive here as they are composed (lib/instagram-studio/drop-in).

import { useCallback, useEffect, useRef, useState } from 'react'
import type { AskAnswer, PostOption } from '@/lib/instagram-studio/post-ask'
import type { MadeOutfit } from '@/lib/instagram-studio/made-outfits'
import type { DropState } from '@/lib/instagram-studio/drop-in'
import type { StudioPost } from '@/lib/instagram-studio/types'
import OutfitBoard, { type Act } from './OutfitBoard'
import { layoutQuery } from '@/lib/instagram-studio/layouts'

const API = '/api/admin/instagram'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white`
const CROSS = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#0A0A0A] bg-white text-[16px] leading-none text-[#0A0A0A] transition-colors hover:bg-[#0A0A0A] hover:text-white'
const CHIP = (on: boolean) => `rounded-full border px-3 py-1.5 text-[11px] tracking-[0.1em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]'}`
/** The picture she dropped in last, so its outfits are still here when the page is opened again. */
const KEPT = 'myra-instagram-drop'
const HEAD = 'text-[13px] tracking-[0.1em] text-[#4A4E57]'

function Options({ options, kept, keep, onKept }: { options: PostOption[]; kept: string[]; keep: (o: PostOption) => void; onKept: () => void }) {
  return (
    <div>
      <h3 className={HEAD}>POST OPTIONS</h3>
      <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        {options.map((o) => (
          <div key={o.id} className="min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${API}/layout?${layoutQuery(o.layout)}`} alt={`${o.label}: ${o.layout.title}`} className="aspect-[4/5] w-full rounded-[10px] bg-[#F2F2F0] object-cover" />
            <p className="mt-2 text-[12px] tracking-[0.06em] text-[#4A4E57]">{o.label.toUpperCase()}</p>
            <p className="mb-2 text-[12px] normal-case leading-snug text-[#6B6B6B]">{o.note}</p>
            <button type="button" className={BTN_DARK} disabled={kept.includes(o.id)} onClick={() => keep(o)}>{kept.includes(o.id) ? 'IN YOUR POSTS' : 'KEEP THIS ONE'}</button>
          </div>
        ))}
      </div>
      {!!kept.length && <button type="button" className={`${BTN_LINE} mt-4`} onClick={onKept}>GO TO POSTS</button>}
    </div>
  )
}

export default function AskBar({ act, onKept, posts, shrink }: { act: Act; onKept: () => void; posts: StudioPost[]; shrink: (file: File) => Promise<File> }) {
  const [text, setText] = useState('')
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState<(AskAnswer & { shootsHere?: boolean }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kept, setKept] = useState<string[]>([])
  const [note, setNote] = useState<string | null>(null)
  const [project, setProject] = useState<string | null>(null)

  // ── a picture dropped in ──
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [picture, setPicture] = useState<'piece' | 'look'>('piece')
  const [auto, setAuto] = useState(true)
  const [over, setOver] = useState(false)
  const [drop, setDrop] = useState<DropState | null>(null)
  const [dropOptions, setDropOptions] = useState<PostOption[]>([])
  const [shootsHere, setShootsHere] = useState(true)
  const input = useRef<HTMLInputElement>(null)
  const takeFile = useCallback((f: File | null | undefined) => {
    if (!f || !f.type.startsWith('image/')) return
    setError(null); setFile(f)
    setPreview((was) => { if (was) URL.revokeObjectURL(was); return URL.createObjectURL(f) })
  }, [])
  const clearFile = () => { setFile(null); setPreview((was) => { if (was) URL.revokeObjectURL(was); return null }); if (input.current) input.current.value = '' }
  // A screenshot pasted anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))?.getAsFile()
      if (f) { e.preventDefault(); takeFile(f) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [takeFile])

  const readDrop = useCallback(async (id: string) => {
    try {
      const j = await fetch(`${API}/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'project', projectId: id }) }).then((r) => r.json())
      if (j?.project) { setDrop(j); if (typeof j.shootsHere === 'boolean') setShootsHere(j.shootsHere) }
      else if (j?.error) { try { window.localStorage.removeItem(KEPT) } catch { /* private window */ } setDrop(null) }
    } catch { /* the next look tries again */ }
  }, [])
  useEffect(() => { try { const id = window.localStorage.getItem(KEPT); if (id) void readDrop(id) } catch { /* private window */ } }, [readDrop])
  const dropId = drop?.project?.id ?? null
  const composing = drop?.project?.status === 'queued' || drop?.project?.status === 'running'
  const dropWaiting = !!drop?.outfits.some((o) => o.state === 'waiting')
  useEffect(() => {
    if (!dropId || (!composing && !dropWaiting)) return
    const t = setInterval(() => void readDrop(dropId), composing ? 4_000 : 15_000)
    return () => clearInterval(t)
  }, [dropId, composing, dropWaiting, readDrop])
  const closeDrop = () => { setDrop(null); setDropOptions([]); try { window.localStorage.removeItem(KEPT) } catch { /* private window */ } }

  const make = async () => {
    if (!file || asking) return
    setAsking(true); setError(null); setDropOptions([]); setKept([])
    try {
      const fd = new FormData()
      const said = text.trim()
      fd.set('file', await shrink(file)); fd.set('picture', picture); fd.set('auto', auto ? '1' : '0')
      fd.set(picture === 'look' ? 'note' : 'brief', said)
      const r = await fetch('/api/admin/review-projects', { method: 'POST', body: fd })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j?.error || !j?.project) { setError(j?.error || 'That picture could not be read. Try again'); return }
      const id = String(j.project.project_id)
      try { window.localStorage.setItem(KEPT, id) } catch { /* private window */ }
      setAnswer(null); setText(''); clearFile()
      await readDrop(id)
    } catch { setError('That did not go through. Try again') } finally { setAsking(false) }
  }
  const photograph = async (ids: string[]): Promise<boolean> => {
    const j = await send({ action: 'photograph', lookIds: ids })
    if (!j) return false
    if (typeof j.shootsHere === 'boolean') setShootsHere(j.shootsHere)
    const sent = new Set(ids)
    const mark = (o: MadeOutfit): MadeOutfit => (sent.has(o.lookId) ? { ...o, state: 'waiting' } : o)
    setAnswer((a) => a && { ...a, outfits: a.outfits.map(mark) })
    setDrop((d) => d && { ...d, outfits: d.outfits.map(mark) })
    return true
  }
  const draw = async (about: string, chosen: MadeOutfit[]) => (await send({ action: 'options', about, outfits: chosen }))?.options as PostOption[] | undefined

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
    <section className={`mb-8 rounded-[14px] border bg-white p-5 transition-colors ${over ? 'border-[#0A0A0A]' : 'border-[#E2E0DB]'}`}
      onDragOver={(e) => { if (Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(e) => { e.preventDefault(); setOver(false); takeFile(e.dataTransfer.files?.[0]) }}>
      <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); void (file ? make() : ask()) }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label="What should the post be about?"
          placeholder={!file ? 'Make a post around silk coats' : picture === 'look' ? 'Anything to change? In brown, or with trousers instead' : 'How should it be worn? For Christmas lunch, or with jeans'}
          className="normal-case min-w-0 flex-1 basis-[280px] rounded-[10px] border border-[#E2E0DB] bg-white px-4 py-3 text-[15px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none" />
        <button type="submit" className={BTN_DARK} disabled={asking || (!file && text.trim().length < 3)}>{file ? (asking ? 'READING THE PICTURE…' : 'MAKE OUTFITS') : asking ? 'FINDING YOUR OUTFITS…' : 'SHOW ME OPTIONS'}</button>
      </form>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => takeFile(e.target.files?.[0])} />
      {!file
        ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={BTN_LINE} onClick={() => input.current?.click()}>ADD A PICTURE</button>
            <p className="text-[13px] normal-case text-[#6B6B6B]">{over ? 'Let go to add the picture.' : 'A piece to style, or a look you like. Drop it here, or paste it.'}</p>
          </div>
        )
        : (
          <div className="mt-4 flex flex-wrap items-start gap-4">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview ?? ''} alt="The picture you added" className="h-[160px] w-[120px] rounded-[10px] bg-[#F2F2F0] object-cover" />
              <button type="button" aria-label="Remove the picture" title="Remove the picture" className={`${CROSS} absolute -right-3 -top-3`} disabled={asking} onClick={clearFile}>×</button>
            </div>
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={picture === 'piece'} className={CHIP(picture === 'piece')} onClick={() => setPicture('piece')}>BUILD OUTFITS AROUND THIS PIECE</button>
                <button type="button" aria-pressed={picture === 'look'} className={CHIP(picture === 'look')} onClick={() => setPicture('look')}>MAKE OUTFITS IN THIS STYLE</button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={auto} className={CHIP(auto)} onClick={() => setAuto(true)}>MYRA PICKS THE BEST AND PHOTOGRAPHS THEM</button>
                <button type="button" aria-pressed={!auto} className={CHIP(!auto)} onClick={() => setAuto(false)}>I&rsquo;LL CHOOSE</button>
              </div>
              {asking && <p className="text-[13px] normal-case text-[#6B6B6B]" role="status">{picture === 'look' ? 'Reading the look: its pieces, cloths and colours.' : 'Reading the piece and looking for it in the shops. Up to a minute.'}</p>}
            </div>
          </div>
        )}
      {error && <p className="mt-3 text-[12px] normal-case text-[#B83A3A]" role="alert">{error}</p>}

      {drop?.project && (
        <div className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {drop.project.picture && <img src={drop.project.picture} alt="The picture these are made from" className="h-[80px] w-[60px] rounded-[8px] bg-[#F2F2F0] object-cover" />}
            <div className="min-w-0 flex-1">
              <p className={HEAD}>{drop.project.title.toUpperCase()}</p>
              <p className="mt-1 text-[13px] normal-case text-[#6B6B6B]" role="status">
                {composing ? `Making outfits${drop.project.of > 1 ? `, ${Math.min(drop.project.done + 1, drop.project.of)} of ${drop.project.of}` : ''}. ${drop.outfits.length ? `${drop.outfits.length} so far.` : 'The first ones take a minute or two.'}`
                  : drop.project.status === 'failed' || !drop.outfits.length ? (drop.project.error ?? 'No outfits could be made from that picture.') : `${drop.outfits.length} outfits made.`}
                {dropWaiting && ` Photographs take about three minutes each.${shootsHere ? '' : ' They are taken on your Mac, so they start when MYRA is running there.'}`}
              </p>
            </div>
            <a className={BTN_LINE} href={`/admin/outfit-review/projects/${drop.project.id}`}>OPEN IN OUTFIT REVIEW</a>
            <button type="button" aria-label="Close these outfits" title="Close" className={CROSS} onClick={closeDrop}>×</button>
          </div>
          {!!dropOptions.length && <Options options={dropOptions} kept={kept} keep={keep} onKept={onKept} />}
          {!!drop.outfits.length && <OutfitBoard outfits={drop.outfits} posts={posts} act={act} onPhotograph={photograph}
            onOptions={async (chosen) => { const o = await draw(drop.project!.title, chosen); if (o) { setKept([]); setDropOptions(o) } }} />}
        </div>
      )}

      {answer && (
        <div className="mt-6 space-y-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <p className={HEAD}>
              {answer.subject.toUpperCase()} · {answer.outfits.length
                ? `${answer.outfits.length} OUTFIT${answer.outfits.length === 1 ? '' : 'S'} ALREADY MADE, ${ready.length} PHOTOGRAPHED`
                : 'NO OUTFITS MADE YET'}
            </p>
            <button type="button" aria-label="Close this answer" title="Close" className={CROSS} onClick={() => { setAnswer(null); setText('') }}>×</button>
          </div>

          {!!answer.options.length && <Options options={answer.options} kept={kept} keep={keep} onKept={onKept} />}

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
              <OutfitBoard outfits={answer.outfits} posts={posts} act={act} onPhotograph={photograph}
                onOptions={async (chosen) => { const o = await draw(answer.subject, chosen); if (o) { setKept([]); setAnswer((a) => a && { ...a, options: o }) } }} />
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

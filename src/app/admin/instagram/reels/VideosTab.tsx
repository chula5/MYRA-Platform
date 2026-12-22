'use client'

// INSTAGRAM STUDIO, VIDEOS. Top to bottom: an IDEA (the calendar's, the magazines', the
// library's, or her own words) becomes a THEME, which is an Outfit Review project composing
// in the background; every theme, and every project already made in Outfit Review, is shown
// as a VIDEO in the chosen template; opening one lets her choose its pieces and looks and
// MAKE THE VIDEO, which is filmed here in the browser and kept as a draft under POSTS.
//
// The Icon Edit is the one template that does not film a theme: it films a person (one of
// MYRA's style influences) from photographs of her, so with it chosen the idea is a name and
// the videos are people. To the rest of this file an icon is a theme whose every piece is a
// photograph of her.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import {
  REEL_MAX_FRAMES, REEL_MIN_FRAMES, VIDEO_TEMPLATES, videoTemplate,
  type ReelAnchor, type ReelIdea, type ReelIdeas, type ReelLook, type ReelTheme, type VideoTemplateId,
} from '@/lib/instagram-studio/types'
import ReelPlayer from './ReelPlayer'
import { RecordingError, buildScene, cutOutsRefused, posesOf, recordReel, type FrameChoice, type Poses } from './reel-assets'
import { beltStopsAt, reelSeconds, type Scene } from './reel-engine'

const API = '/api/admin/instagram/reels'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#4A4E57]`
const BTN_SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
const LINK = 'text-[10px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A] disabled:opacity-40'
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[10px] tracking-[0.18em] text-[#A8A8A4]'
const CHIP = 'rounded-full border border-[#E2E0DB] bg-white px-4 py-2 text-[12px] tracking-[0.1em] text-[#4A4E57] transition-colors hover:border-[#0A0A0A] disabled:opacity-40'

/** Pieces in a card's small preview of the first film (the others say how many they open with). */
const CARD_PIECES = 4

const composing = (t: ReelTheme) => t.status === 'queued' || t.status === 'running'
const isIcon = (t: ReelTheme) => t.kind === 'icon'
// An icon can always be opened: that is where her pictures are added.
const filmable = (t: ReelTheme) => isIcon(t) || (!composing(t) && t.anchors >= REEL_MIN_FRAMES)
const shotUrls = (anchors: ReelAnchor[]) => anchors.flatMap((a) => a.looks.flatMap((l) => (l.shoot_url ? [l.shoot_url] : [])))
/** The poses a template cares about: only the films that stand cut-out figures side by side. */
const posesFor = (anchors: ReelAnchor[], templateId: VideoTemplateId): Promise<Poses> => (videoTemplate(templateId).pose ? posesOf(shotUrls(anchors)) : Promise.resolve({}))
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

async function call(body: Record<string, unknown>): Promise<any> {
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const json = await r.json().catch(() => ({}))
  if (!r.ok && !json?.error) json.error = `Something went wrong (${r.status})`
  return json
}

// A theme's pieces and looks, remembered for the cards; the editor always reads them fresh.
const remembered = new Map<string, Promise<ReelAnchor[]>>()
function framesOf(projectId: string, fresh = false): Promise<ReelAnchor[]> {
  let made = fresh ? undefined : remembered.get(projectId)
  if (!made) {
    made = fetch(`${API}?theme=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then(async (r) => {
      const json = await r.json().catch(() => ({}))
      if (!r.ok || json?.error) throw new Error(json?.error || 'That theme would not open')
      return (json.anchors ?? []) as ReelAnchor[]
    })
    remembered.set(projectId, made)
    made.catch(() => remembered.delete(projectId))
  }
  return made
}

// Cards build their previews two at a time, so a page of them does not ask for everything at once.
let busy = 0
const queue: (() => void)[] = []
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (busy >= 2) await new Promise<void>((go) => queue.push(go))
  busy++
  try { return await job() } finally { busy--; queue.shift()?.() }
}

type Line = { index: number; lookId: string | null }

/** The lines a film opens with, in the theme's order. Piece to outfit takes any piece, those
 *  already photographed on a model first; the films made of model photographs take every
 *  photographed look, so a piece shot in two outfits is in them twice. A film that stands
 *  figures side by side leaves out a model who is not standing facing the camera (Chloe,
 *  2026-12-21: one mid-stride came out small, one seen from behind "doesn't look very good"). */
function firstLines(anchors: ReelAnchor[], templateId: VideoTemplateId, count: number, poses: Poses = {}): Line[] {
  const usable = anchors.filter((a) => a.looks.length)
  if (videoTemplate(templateId).uses !== 'pieces') {
    return usable.flatMap((a) => a.looks.filter((l) => l.shoot_url && poses[l.shoot_url]?.ok !== false).map((l) => ({ index: a.index, lookId: l.look_id }))).slice(0, count)
  }
  const shot = usable.filter((a) => a.looks[0]?.shoot_url)
  const rest = usable.filter((a) => !a.looks[0]?.shoot_url)
  return [...shot, ...rest].slice(0, count).sort((a, b) => a.index - b.index).map((a) => ({ index: a.index, lookId: a.looks[0]?.look_id ?? null }))
}

function toChoices(anchors: ReelAnchor[], lines: Line[]): (FrameChoice & { chosen: ReelLook | undefined })[] {
  return lines.flatMap((line) => {
    const anchor = anchors.find((a) => a.index === line.index)
    if (!anchor) return []
    const look = Math.max(0, anchor.looks.findIndex((l) => l.look_id === line.lookId))
    return [{ anchor, look, chosen: anchor.looks[look] }]
  })
}

// ─── ideas ───────────────────────────────────────────────────────────────────

function IdeaShelf({ label, line, ideas, themes, start, starting }: {
  label: string; line?: string | null; ideas: ReelIdea[]; themes: ReelTheme[]; start: (idea: ReelIdea) => void; starting: string | null
}) {
  if (!ideas.length) return null
  return (
    <div className="mt-5">
      <p className={LABEL}>{label}{line && <span className="ml-2 tracking-[0.08em]">{line}</span>}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {ideas.map((idea) => {
          const made = themes.some((t) => same(t.title, idea.title))
          return (
            <span key={`${idea.source}-${idea.title}`} className="inline-flex items-center gap-2">
              <button type="button" className={CHIP} disabled={starting !== null} onClick={() => start(idea)} title={made ? 'Already a theme: open its video' : `MYRA composes outfits for: ${idea.brief}`}>
                {starting === idea.title ? 'Starting…' : idea.title}
                {made && <span className="ml-2 text-[#A8A8A4]">Made</span>}
                {!made && idea.source === 'library' && idea.note && <span className="ml-2 text-[#A8A8A4]">{idea.note.replace(/ new in the library$/, ' new')}</span>}
              </button>
              {idea.source === 'magazine' && idea.note && (idea.link
                ? <a className={LINK} href={idea.link} target="_blank" rel="noreferrer">{idea.note} ↗</a>
                : <span className={LINK}>{idea.note}</span>)}
            </span>
          )
        })}
      </div>
    </div>
  )
}

// ─── a theme as a video ──────────────────────────────────────────────────────

function ThemeCard({ theme, templateId, open }: { theme: ReelTheme; templateId: VideoTemplateId; open: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  const [state, setState] = useState<'waiting' | 'loading' | 'ready' | 'short' | 'failed'>('waiting')
  const [hover, setHover] = useState(false)
  const ready = filmable(theme)
  const template = videoTemplate(templateId)

  useEffect(() => {
    const el = ref.current
    if (!ready || !el) return
    let gone = false
    setScene(null)
    setState('waiting')
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      seen.disconnect()
      setState('loading')
      void inTurn(async () => {
        if (gone) return
        try {
          const anchors = await framesOf(theme.project_id)
          const lines = firstLines(anchors, templateId, template.uses === 'pieces' ? CARD_PIECES : template.start, await posesFor(anchors, templateId))
          // A film of model photographs needs enough of them: say so rather than load a few and fail.
          if (lines.length < template.min) { setState('short'); return }
          const made = await buildScene(toChoices(anchors, lines), { size: 256, film: templateId })
          if (gone) return
          const enough = made.frames.length >= template.min
          setScene(enough ? made : null)
          setState(enough ? 'ready' : 'failed')
        } catch {
          if (!gone) setState('failed')
        }
      })
    }, { rootMargin: '300px' })
    seen.observe(el)
    return () => { gone = true; seen.disconnect() }
  }, [ready, theme.project_id, templateId, template])

  const status = isIcon(theme) ? `${theme.shot} picture${theme.shot === 1 ? '' : 's'}`
    : composing(theme) ? `Composing… ${theme.anchors} of ${theme.anchors_planned || '?'} pieces`
    : theme.status === 'failed' ? theme.error || 'MYRA could not compose this'
    : !ready ? `${theme.anchors} piece${theme.anchors === 1 ? '' : 's'}: a film needs ${REEL_MIN_FRAMES}`
    : template.uses !== 'pieces' ? `${theme.shot} look${theme.shot === 1 ? '' : 's'} on a model${theme.shooting ? ` · ${theme.shooting} being photographed` : ''}`
    : `${theme.anchors} pieces · ${theme.shot ? `${theme.shot} on a model` : 'flat lays'}${theme.shooting ? ` · ${theme.shooting} being photographed` : ''}`

  return (
    <div className="min-w-0">
      <button ref={ref} type="button" disabled={!ready} onClick={open} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}
        className="block w-full rounded-[12px] ring-offset-2 transition-shadow hover:ring-1 hover:ring-[#A8A8A4] focus-visible:ring-2 focus-visible:ring-[#0A0A0A] disabled:cursor-default disabled:hover:ring-0">
        <ReelPlayer scene={scene} playing={hover && state === 'ready'} pixels={360}
          label={composing(theme) ? 'Composing…' : !ready ? null : state === 'short' ? (isIcon(theme) ? (theme.shot >= template.min ? `Needs ${template.min} full-length pictures facing forward` : `Needs ${template.min} pictures. Open to add them`) : `Needs ${template.min} looks on a model${template.pose ? ' facing forward' : ''}`) : state === 'failed' ? (template.uses === 'cutouts' ? 'Open it to see the video' : 'The pictures would not load') : state !== 'ready' ? 'Loading…' : null} />
      </button>
      <p className="mt-2 truncate text-[12px] tracking-[0.06em] text-[#4A4E57]">{theme.title}</p>
      <p className="text-[10px] tracking-[0.1em] text-[#A8A8A4]">{status}</p>
    </div>
  )
}

// ─── choosing the pieces and making the video ────────────────────────────────

type Making = { stage: 'filming' | 'saving'; done: number } | null

function LookStrip({ look }: { look: ReelLook | undefined }) {
  if (!look) return <span className="text-[11px] text-[#A8A8A4]">No look yet</span>
  if (look.shoot_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={thumbUrl(look.shoot_url, 160)} alt="The look on a model" className="h-16 w-12 flex-shrink-0 rounded-[6px] object-cover" />
  }
  return (
    <span className="flex gap-1.5 overflow-hidden">
      {look.pieces.slice(0, 5).map((p, i) => (
        <span key={`${p.item_id}-${i}`} title={[p.brand?.toUpperCase(), p.name, p.price].filter(Boolean).join(' · ')} className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-[6px] border border-[#E2E0DB] bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(p.image_url, 160)} alt="" loading="lazy" className="h-full w-full object-contain" />
        </span>
      ))}
    </span>
  )
}

function ThemeEditor({ theme, templateId, close, onKept }: { theme: ReelTheme; templateId: VideoTemplateId; close: () => void; onKept: (json: any) => void }) {
  const [anchors, setAnchors] = useState<ReelAnchor[] | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const icon = isIcon(theme)
  const [words, setWords] = useState(icon ? theme.title : '')
  const [poses, setPoses] = useState<Poses>({})
  const [adding, setAdding] = useState(false)
  const [link, setLink] = useState('')
  const known = useRef(new Set<string>())
  const [scene, setScene] = useState<Scene | null>(null)
  const [building, setBuilding] = useState(false)
  const [making, setMaking] = useState<Making>(null)
  const [picking, setPicking] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [again, setAgain] = useState(0)
  const started = useRef(false)
  const template = videoTemplate(templateId)
  const photos = template.uses !== 'pieces'

  const read = useCallback(async () => {
    try {
      const fresh = await framesOf(theme.project_id, true)
      const stand = await posesFor(fresh, templateId)
      setAnchors(fresh)
      setPoses(stand)
      if (!started.current) {
        started.current = true
        setLines(firstLines(fresh, templateId, template.start, stand))
      } else if (icon) {
        // Pictures added since the last read join the end of the film.
        const added = fresh.filter((a) => a.looks[0] && !known.current.has(a.looks[0].look_id)).map((a) => ({ index: a.index, lookId: a.looks[0].look_id }))
        if (added.length) setLines((all) => [...all, ...added].slice(0, REEL_MAX_FRAMES))
      }
      for (const a of fresh) for (const l of a.looks) known.current.add(l.look_id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That theme would not open')
    }
  }, [theme.project_id, templateId, template.start, icon])
  useEffect(() => { void read() }, [read])

  // Each line as it stands now: a look can move up its piece's list once it has been photographed.
  const choices = useMemo(() => toChoices(anchors ?? [], lines), [anchors, lines])
  // What is in the film: every line for piece to outfit, only the photographed ones for the rest.
  const filmed = useMemo(() => (photos ? choices.filter((c) => c.chosen?.shoot_url) : choices), [choices, photos])
  const signature = `${choices.map((c) => `${c.anchor.index}:${c.chosen?.look_id}:${c.chosen?.shoot_url ?? ''}`).join('|')}#${words.trim()}`

  useEffect(() => {
    if (!filmed.length) { setScene(null); return }
    let gone = false
    setBuilding(true)
    const wait = setTimeout(() => {
      void buildScene(filmed, { size: 640, words, film: templateId }).then((made) => { if (!gone) { setScene(made); setBuilding(false) } })
    }, 250)
    return () => { gone = true; clearTimeout(wait) }
    // The signature stands for the choices and the words; `again` asks once more for cut-outs that were not ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, again])

  const cutting = !!scene?.pending
  useEffect(() => {
    if (!cutting) return
    const t = setTimeout(() => setAgain((n) => n + 1), 8000)
    return () => clearTimeout(t)
  }, [cutting, scene])

  const shooting = !!anchors?.some((a) => a.looks.some((l) => l.shooting))
  useEffect(() => {
    if (!shooting) return
    const t = setInterval(() => void read(), 10_000)
    return () => clearInterval(t)
  }, [shooting, read])

  const change = (at: number, to: Partial<Line>) => setLines((all) => all.map((l, i) => (i === at ? { ...l, ...to } : l)))
  const move = (at: number, by: -1 | 1) => setLines((all) => {
    const to = at + by
    if (to < 0 || to >= all.length) return all
    const next = all.slice()
    ;[next[at], next[to]] = [next[to], next[at]]
    return next
  })
  // The next look of this line's piece that no other line is showing.
  const turn = (at: number, by: -1 | 1) => {
    const c = choices[at]
    if (!c) return
    const n = c.anchor.looks.length
    for (let step = 1; step < n; step++) {
      const look = c.anchor.looks[(((c.look + by * step) % n) + n) % n]
      if (lines.some((l, i) => i !== at && l.lookId === look.look_id)) continue
      change(at, { lookId: look.look_id })
      return
    }
  }
  /** The look a piece joins the film with: one not already in it, a photographed one first. */
  const freeLook = (a: ReelAnchor) => {
    const free = a.looks.filter((l) => !lines.some((x) => x.lookId === l.look_id))
    return free.find((l) => l.shoot_url && poses[l.shoot_url]?.ok !== false) ?? free.find((l) => l.shoot_url) ?? free[0]
  }

  async function pick(lookIds: string[]) {
    setError(null)
    setPicking((p) => [...p, ...lookIds])
    for (const lookId of lookIds) {
      const res = await call({ action: 'pick', lookId })
      if (res?.error) { setError(res.error); break }
    }
    await read()
    setPicking((p) => p.filter((id) => !lookIds.includes(id)))
  }

  /** Pictures of her, from files or a link: put in MYRA's Cloudinary and kept against her. */
  async function addPictures(files: File[], from?: string) {
    if (adding || (!files.length && !from)) return
    setError(null)
    setAdding(true)
    try {
      if (from) {
        const res = await call({ action: 'icon-picture', themeId: theme.project_id, link: from })
        if (res?.error) throw new RecordingError(res.error)
        setLink('')
      }
      for (const file of files) {
        const signed = await call({ action: 'sign', themeId: theme.project_id })
        if (signed?.error || !signed?.url) throw new RecordingError(signed?.error || 'That picture could not be added')
        const form = new FormData()
        for (const [k, v] of Object.entries(signed.fields as Record<string, string>)) form.set(k, v)
        form.set('file', file)
        const uploaded = await fetch(signed.url, { method: 'POST', body: form }).then((r) => r.json()).catch(() => null)
        if (!uploaded?.secure_url) throw new RecordingError(uploaded?.error?.message || `${file.name} could not be added`)
        const res = await call({ action: 'icon-picture', themeId: theme.project_id, uploadedUrl: uploaded.secure_url })
        if (res?.error) throw new RecordingError(res.error)
      }
    } catch (err) {
      setError(err instanceof RecordingError ? err.message : 'That picture could not be added. Try again')
    } finally {
      await read()
      setAdding(false)
    }
  }

  async function make() {
    if (!scene || making) return
    setError(null)
    try {
      // What is filmed is what is on screen: a line whose pictures would not load is not in it.
      const film = await buildScene(filmed, { size: 640, words, film: templateId })
      if (film.pending) throw new RecordingError('Some pictures are still being cut out of their backgrounds. Give it a minute and make it again')
      if (film.frames.length < template.min) throw new RecordingError(`Only ${film.frames.length} of the ${photos ? 'looks' : 'pieces'} have pictures that load. ${template.name} needs ${template.min}`)
      setMaking({ stage: 'filming', done: 0 })
      const { blob } = await recordReel(film, (done) => setMaking({ stage: 'filming', done }))
      setMaking({ stage: 'saving', done: 1 })
      const signed = await call({ action: 'sign' })
      if (signed?.error || !signed?.url) throw new RecordingError(signed?.error || 'The video could not be saved')
      const form = new FormData()
      for (const [k, v] of Object.entries(signed.fields as Record<string, string>)) form.set(k, v)
      form.set('file', blob, `reel.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`)
      const uploaded = await fetch(signed.url, { method: 'POST', body: form }).then((r) => r.json()).catch(() => null)
      if (!uploaded?.secure_url) throw new RecordingError(uploaded?.error?.message || 'The video could not be saved')
      const kept = await call({
        action: 'keep', projectId: theme.project_id, templateId, words, uploadedUrl: uploaded.secure_url,
        lookIds: filmed.map((c) => c.chosen?.look_id).filter(Boolean),
      })
      if (kept?.error) throw new RecordingError(kept.error)
      onKept(kept)
    } catch (err) {
      setError(err instanceof RecordingError ? err.message : 'The video could not be made. Try again')
    } finally {
      setMaking(null)
    }
  }

  // Piece to outfit shows a piece once; the films of model photographs can show it in each of its looks.
  const spare = (anchors ?? []).filter((a) => a.looks.length && (photos ? !!freeLook(a) : !lines.some((l) => l.index === a.index)))
  const unshot = choices.filter((c) => c.chosen && !c.chosen.shoot_url && !c.chosen.shooting && c.chosen.decision === 'pending').map((c) => c.chosen!.look_id)
  const tooFew = filmed.length < template.min
  const seconds = reelSeconds(Math.max(filmed.length, 1), templateId, !!words.trim())
  const stops = templateId === 'icon-edit' ? beltStopsAt(filmed.length) : []
  const noun = icon ? 'outfits' : photos ? 'looks' : 'pieces'

  return (
    <section className="mb-12 rounded-[14px] border border-[#E2E0DB] bg-white p-5">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">{theme.title}</h2>
          <p className="mt-1 text-[11px] tracking-[0.1em] text-[#A8A8A4]">
            {template.name} · {filmed.length} {noun} · {seconds.toFixed(1)} seconds
          </p>
        </div>
        <span className="flex items-center gap-4">
          {!icon && <a className={LINK} href={`/admin/outfit-review/projects/${theme.project_id}`}>Open in Outfit Review ↗</a>}
          <button type="button" className={BTN_SOFT} onClick={close} disabled={!!making}>Close</button>
        </span>
      </div>
      {error && <p className="mb-4 text-[12px] text-[#B83A3A]" role="alert">{error}</p>}

      <div className="grid gap-8 lg:grid-cols-[minmax(240px,360px)_minmax(0,1fr)]">
        <div>
          <ReelPlayer scene={scene} playing={!making} pixels={540} label={!anchors ? 'Opening…' : !scene ? (building ? 'Loading the pictures…' : icon ? 'Add pictures of her outfits' : photos ? 'No looks photographed on a model yet' : 'Choose some pieces') : null} />
          <p className="mt-2 text-[11px] text-[#A8A8A4]">
            {cutting ? 'Cutting pictures out of their backgrounds… a minute the first time.' : building && scene ? 'Updating…' : 'This is the video, playing in a loop.'}
            {!building && cutOutsRefused() && ' This month\'s cut-out allowance is nearly used up, so a model who has not been cut out before is left out or shown as her photo.'}
          </p>
        </div>

        <div className="min-w-0">
          <label className="block max-w-[420px]">
            <span className={LABEL}>{icon ? 'Her name, under the title' : templateId === 'grid' ? 'Words before the logo at the end (optional)' : templateId === 'flick' || templateId === 'lookbook' ? 'Words over the opening (optional)' : 'Words across the top (optional)'}</span>
            <input className={`${INPUT} mt-1`} value={words} maxLength={60} onChange={(e) => setWords(e.target.value)} placeholder={`e.g. ${theme.title}`} />
          </label>

          <p className={`${LABEL} mt-6`}>{icon ? 'Her outfits, in the order they pass' : photos ? 'The looks, in the order they appear' : 'The pieces, in the order they are clicked'}</p>
          <ol className="mt-2 divide-y divide-[#EFEEEA] border-y border-[#EFEEEA]">
            {choices.map((c, i) => {
              const look = c.chosen
              const busyHere = !!look && (look.shooting || picking.includes(look.look_id))
              return (
                <li key={`${c.anchor.index}:${look?.look_id ?? i}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <span className="w-4 text-[11px] text-[#A8A8A4]">{i + 1}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(c.anchor.piece.image_url, 160)} alt="" className="h-16 w-12 flex-shrink-0 rounded-[6px] border border-[#E2E0DB] bg-white object-contain" />
                  <span className="min-w-0 basis-[150px] flex-1">
                    <span className="block truncate text-[12px] tracking-[0.06em] text-[#4A4E57]">{c.anchor.piece.brand ?? ''}</span>
                    <span className="block truncate text-[11px] text-[#6B6B6B] normal-case">{c.anchor.piece.name}</span>
                  </span>
                  {icon && (
                    <span className="flex min-w-0 basis-[260px] flex-1 flex-col gap-1">
                      {stops.includes(i) && <span className="text-[10px] tracking-[0.1em] text-[#4A4E57]">The rail stops on this one</span>}
                      {look?.shoot_url && poses[look.shoot_url]?.ok === false && <span className="text-[10px] tracking-[0.1em] text-[#7C838B] normal-case">{poses[look.shoot_url].why}: may not sit well in the row</span>}
                    </span>
                  )}
                  <span className={icon ? 'hidden' : 'flex min-w-0 basis-[260px] flex-1 items-center gap-3'}>
                    <LookStrip look={look} />
                    <span className="flex flex-col gap-1">
                      {c.anchor.looks.length > 1 && (
                        <span className="flex items-center gap-2">
                          <button type="button" className={LINK} aria-label="The look before" onClick={() => turn(i, -1)}>←</button>
                          <span className="text-[10px] tracking-[0.1em] text-[#A8A8A4]">Look {c.look + 1} of {c.anchor.looks.length}</span>
                          <button type="button" className={LINK} aria-label="The next look" onClick={() => turn(i, 1)}>→</button>
                        </span>
                      )}
                      {look?.shoot_url && template.pose && poses[look.shoot_url]?.ok === false ? <span className="text-[10px] tracking-[0.1em] text-[#7C838B] normal-case">{poses[look.shoot_url].why}: may not sit well in the row</span>
                        : look?.shoot_url ? <span className="text-[10px] tracking-[0.1em] text-[#4A4E57]">On a model</span>
                        : busyHere ? <span className="text-[10px] tracking-[0.1em] text-[#7C838B]">Being photographed… a few minutes</span>
                        : look?.shoot_error ? <span className="text-[10px] tracking-[0.1em] text-[#7C838B]" title={look.shoot_error}>The photo was refused · {photos ? 'not in this video' : 'shown as pieces'}</span>
                        : look ? <button type="button" className={`${LINK} text-left underline`} disabled={!!making} onClick={() => void pick([look.look_id])}>Pick + photograph on a model</button>
                        : null}
                    </span>
                  </span>
                  <span className="ml-auto flex items-center gap-3">
                    <button type="button" className={LINK} aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button type="button" className={LINK} aria-label="Move later" disabled={i === choices.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button type="button" className={LINK} onClick={() => setLines((all) => all.filter((_, at) => at !== i))}>Remove</button>
                  </span>
                </li>
              )
            })}
          </ol>

          {spare.length > 0 && lines.length < REEL_MAX_FRAMES && (
            <div className="mt-4">
              <p className={LABEL}>{icon ? 'Add an outfit' : 'Add a piece'}</p>
              <div data-lenis-prevent className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {spare.map((a) => (
                  <button key={a.index} type="button" title={[a.piece.brand?.toUpperCase(), a.piece.name].filter(Boolean).join(' · ')}
                    onClick={() => setLines((all) => [...all, { index: a.index, lookId: (photos ? freeLook(a) : a.looks[0])?.look_id ?? null }])}
                    className="relative h-20 w-[60px] flex-shrink-0 overflow-hidden rounded-[6px] border border-[#E2E0DB] bg-white hover:border-[#0A0A0A]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(a.piece.image_url, 160)} alt="" loading="lazy" className="h-full w-full object-contain" />
                    {!icon && (photos ? freeLook(a) : a.looks[0])?.shoot_url && <span className="absolute inset-x-0 bottom-0 bg-white/90 py-0.5 text-center text-[8px] tracking-[0.1em] text-[#4A4E57]">Model</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {icon && (
            <div className="mt-5">
              <p className={LABEL}>Add pictures of her</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <label className={`${BTN_LINE} cursor-pointer ${adding ? 'pointer-events-none opacity-40' : ''}`}>
                  {adding ? 'Adding…' : 'Choose pictures'}
                  <input type="file" accept="image/*" multiple className="sr-only" disabled={adding} onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void addPictures(files) }} />
                </label>
                <form className="flex min-w-0 flex-1 basis-[280px] gap-2" onSubmit={(e) => { e.preventDefault(); if (link.trim()) void addPictures([], link.trim()) }}>
                  <input className={`${INPUT} min-w-0 flex-1`} value={link} onChange={(e) => setLink(e.target.value)} placeholder="or paste a link to a picture" aria-label="A link to a picture" />
                  <button type="submit" className={BTN_SOFT} disabled={adding || !link.trim()}>Add</button>
                </form>
              </div>
              <p className="mt-2 max-w-[640px] text-[11px] leading-relaxed text-[#A8A8A4] normal-case">
                One outfit a picture: full length, facing the camera, on her own. She is cut out of each one; a picture that is already a cut-out (a PNG with nothing behind her) is used as it is.
              </p>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" className={BTN_DARK} disabled={!scene || tooFew || !!making || building || cutting} onClick={() => void make()}>
              {making?.stage === 'filming' ? `Filming… ${Math.round(making.done * 100)}%` : making?.stage === 'saving' ? 'Saving…' : 'Make the video'}
            </button>
            {unshot.length > 0 && (
              <button type="button" className={BTN_LINE} disabled={!!making || picking.length > 0} onClick={() => void pick(unshot)}>
                Pick + photograph all {unshot.length} on a model
              </button>
            )}
          </div>
          <p className="mt-3 max-w-[640px] text-[11px] leading-relaxed text-[#A8A8A4] normal-case">
            {making ? 'The video is built one frame at a time, then saved. Keep this tab open until it is.'
              : icon && tooFew ? `${template.name} needs at least ${template.min} pictures of her that can be cut out; this has ${filmed.length}.`
              : icon ? 'The rail stops on every other outfit and passes the ones between. The finished video is kept under POSTS with a caption; nothing goes to Instagram until you press POST. These are someone else\'s photographs of a real person: post only ones you have the right to use.'
              : tooFew && photos ? `${template.name} is made of looks photographed on a model and needs at least ${template.min}; this has ${filmed.length}. Add a piece below and press Pick + photograph: picking a look is the same yes as in Outfit Review, and it joins the video when its photo lands.`
              : tooFew ? `A film needs at least ${template.min} pieces.`
              : photos ? 'Only looks photographed on a model are in this video; one still being photographed joins it when the photo lands. The finished video is kept under POSTS with a caption; nothing goes to Instagram until you press POST.'
              : 'A look with no model photo is shown as its pieces. Picking a look is the same yes as in Outfit Review: it becomes a draft outfit in MYRA and is photographed on a model, and the film changes to the photo when it lands. The finished video is kept under POSTS with a caption; nothing goes to Instagram until you press POST.'}
          </p>
        </div>
      </div>
    </section>
  )
}

// ─── the tab ─────────────────────────────────────────────────────────────────

export default function VideosTab({ onKept }: { onKept: (json: any) => void }) {
  const [themes, setThemes] = useState<ReelTheme[] | null>(null)
  const [icons, setIcons] = useState<ReelTheme[] | null>(null)
  const [name, setName] = useState('')
  const [ideas, setIdeas] = useState<ReelIdeas | null>(null)
  const [templateId, setTemplateId] = useState<VideoTemplateId>(VIDEO_TEMPLATES[0].id)
  const [brief, setBrief] = useState('')
  const [starting, setStarting] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const editor = useRef<HTMLDivElement>(null)

  const read = useCallback(async (withIdeas: boolean) => {
    try {
      const r = await fetch(`${API}${withIdeas ? '?ideas=1' : ''}`, { cache: 'no-store' })
      const json = await r.json().catch(() => ({}))
      if (Array.isArray(json?.themes)) setThemes(json.themes)
      if (json?.ideas) setIdeas(json.ideas)
      if (!r.ok || json?.error) setError(json?.error || `The themes would not load (${r.status})`)
    } catch {
      setError('The themes would not load. Try again')
    }
  }, [])
  useEffect(() => { void read(true) }, [read])

  // The Icon Edit films people, not themes: they are read when it is first chosen.
  const iconMode = videoTemplate(templateId).source === 'icon'
  useEffect(() => { setOpenId(null); setError(null); setNotice(null) }, [iconMode])
  useEffect(() => {
    if (!iconMode || icons) return
    fetch(`${API}?icons=1`, { cache: 'no-store' }).then((r) => r.json()).then((json) => {
      setIcons(Array.isArray(json?.themes) ? json.themes : [])
      if (json?.error) setError(json.error)
    }).catch(() => { setIcons([]); setError('The icons would not load. Try again') })
  }, [iconMode, icons])

  async function addIcon(typed: string) {
    setError(null)
    setStarting(typed)
    const json = await call({ action: 'icon', name: typed })
    setStarting(null)
    if (Array.isArray(json?.themes)) setIcons(json.themes)
    if (json?.error || !json?.project_id) { setError(json?.error || 'She could not be added'); return }
    setName('')
    open(json.project_id)
  }

  const anyComposing = !!themes?.some(composing)
  useEffect(() => {
    if (!anyComposing) return
    const t = setInterval(() => void read(false), 6000)
    return () => clearInterval(t)
  }, [anyComposing, read])

  const open = useCallback((projectId: string) => {
    setOpenId(projectId)
    requestAnimationFrame(() => editor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [])

  async function start(idea: { title: string; brief: string }) {
    setError(null)
    setNotice(null)
    const made = themes?.find((t) => same(t.title, idea.title))
    if (made) {
      if (filmable(made)) open(made.project_id)
      else setNotice(composing(made) ? `MYRA is still composing ${made.title}. It is in the videos below.` : `${made.title} has too few pieces for a film. Open it in Outfit Review, or try other words.`)
      return
    }
    setStarting(idea.title)
    const json = await call({ action: 'theme', brief: idea.brief, title: idea.title })
    setStarting(null)
    if (Array.isArray(json?.themes)) setThemes(json.themes)
    if (json?.error) { setError(json.error); return }
    setBrief('')
    setNotice(`MYRA is composing outfits for ${idea.title}. It appears in the videos below as it goes, and in Outfit Review.`)
  }

  const shown = useMemo(() => {
    if (iconMode) return icons ?? []
    const all = (themes ?? []).filter((t) => composing(t) || t.anchors >= REEL_MIN_FRAMES || (t.status === 'failed' && !!t.error))
    // A film of model photographs: the themes with enough of them come first.
    const template = videoTemplate(templateId)
    if (template.uses === 'pieces') return all
    const enough = (t: ReelTheme) => t.shot >= template.min
    return [...all.filter(enough), ...all.filter((t) => !enough(t))]
  }, [themes, icons, iconMode, templateId])
  const opened = (iconMode ? icons : themes)?.find((t) => t.project_id === openId) ?? null
  const list = iconMode ? icons : themes
  const typed = brief.trim()

  return (
    <div>
      {iconMode && (
        <section>
          <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">1 · An icon</h2>
          <p className="mt-1 max-w-[760px] text-[12px] text-[#6B6B6B] normal-case">
            Type a name. She is kept with MYRA&apos;s style influences; open her below, add pictures of her outfits, and the video is made from them.
          </p>
          <form className="mt-4 flex max-w-[560px] flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void addIcon(name.trim()) }}>
            <input className={`${INPUT} min-w-0 flex-1`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="A name, e.g. Kate Moss" aria-label="A name" />
            <button type="submit" className={BTN_DARK} disabled={!name.trim() || starting !== null}>{starting ? 'Adding…' : 'Add her'}</button>
          </form>
          {error && <p className="mt-4 text-[12px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
        </section>
      )}
      <section className={iconMode ? 'hidden' : undefined}>
        <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">1 · An idea</h2>
        <p className="mt-1 max-w-[760px] text-[12px] text-[#6B6B6B] normal-case">
          Press one, or type your own. MYRA finds the pieces for it in the item library and composes outfits around each, the way Outfit Review does.
        </p>
        <form className="mt-4 flex max-w-[560px] flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (typed) void start({ title: typed, brief: typed }) }}>
          <input className={`${INPUT} min-w-0 flex-1`} value={brief} maxLength={120} onChange={(e) => setBrief(e.target.value)} placeholder="A theme, e.g. fur jackets" aria-label="A theme" />
          <button type="submit" className={BTN_DARK} disabled={!typed || starting !== null}>{starting && same(starting, typed) ? 'Starting…' : 'Make outfits'}</button>
        </form>
        {!ideas && <p className="mt-5 text-[11px] tracking-[0.1em] text-[#A8A8A4]">Reading the calendar, the magazines and the library…</p>}
        {ideas && (
          <>
            <IdeaShelf label="Right now" ideas={ideas.season} themes={themes ?? []} start={start} starting={starting} />
            <IdeaShelf label="In the magazines" line={ideas.read_at ? `read ${new Date(ideas.read_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : null} ideas={ideas.magazine} themes={themes ?? []} start={start} starting={starting} />
            <IdeaShelf label="New in the library" ideas={ideas.library} themes={themes ?? []} start={start} starting={starting} />
          </>
        )}
        {notice && <p className="mt-4 text-[12px] text-[#4A4E57] normal-case" role="status">{notice}</p>}
        {error && <p className="mt-4 text-[12px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
      </section>

      <section className="mt-12">
        <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">2 · Video template</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {VIDEO_TEMPLATES.map((t) => (
            <button key={t.id} type="button" aria-pressed={templateId === t.id} onClick={() => setTemplateId(t.id)}
              className={`${CHIP} ${templateId === t.id ? '!border-[#0A0A0A] !bg-[#0A0A0A] !text-white' : ''}`}>{t.name}</button>
          ))}
        </div>
        <p className="mt-2 max-w-[760px] text-[12px] text-[#6B6B6B] normal-case">{videoTemplate(templateId).line}</p>
      </section>

      <section className="mt-12">
        <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">3 · Videos</h2>
        <p className="mt-1 max-w-[760px] text-[12px] text-[#6B6B6B] normal-case">
          {iconMode ? 'Everyone in MYRA\'s style influences. Open one to add pictures of her outfits, put them in order and make the video.'
            : 'Every theme here and every project made in Outfit Review, as a video. Hover over one to play it; open it to choose its pieces and make it.'}
        </p>
        <div ref={editor} className="scroll-mt-6 pt-6">
          {opened && <ThemeEditor key={`${opened.project_id}:${templateId}`} theme={opened} templateId={templateId} close={() => setOpenId(null)} onKept={onKept} />}
        </div>
        {!list && <p className="py-14 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">Loading…</p>}
        {list && !shown.length && <p className="py-14 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">{iconMode ? 'Nobody yet. Type a name above.' : 'No themes yet. Press an idea above and its video appears here.'}</p>}
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
          {shown.map((t) => <ThemeCard key={t.project_id} theme={t} templateId={templateId} open={() => open(t.project_id)} />)}
        </div>
      </section>
    </div>
  )
}

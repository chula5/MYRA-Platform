'use client'

// INSTAGRAM STUDIO — choosing a post's COVER. Five options are drawn at once, one of each
// layout (covers.ts), over the cover photographs taken for this post; she presses the one she
// wants and it becomes the first slide. The lettering is the templates' own (layout-draw.ts), so a
// cover reads as the same hand as the slides after it; the words, the crop and the logo can be
// changed, and every option redraws. TITLE IDEAS writes eight titles from the looks and the
// date (title-ideas.ts); pressing one puts it on all five. A cover photograph is the outfit taken again in one of
// the cover rooms (a minute or two); until one is taken the options use the post's own photos.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { StudioPost } from '@/lib/instagram-studio/types'
import { COVER_KICKER_MAX, COVER_LAYOUTS, COVER_LIGHTS, COVER_SETS, COVER_TITLE_MAX, TITLE_ANGLES, coverOptions, coverQuery, isCoverPicture, type CoverCrop, type PostCover, type TitleIdea } from '@/lib/instagram-studio/covers'
import CoverChat from './CoverChat'

const COVER_API = '/api/admin/instagram/cover'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
const LABEL = 'text-[10px] tracking-[0.18em] text-[#A8A8A4]'
const CHIP = (on: boolean) => `rounded-full border px-3 py-1.5 text-[10px] tracking-[0.14em] transition-colors ${on ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white' : 'border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]'}`
const TILE = (on: boolean) => `block flex-shrink-0 overflow-hidden rounded-[8px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`

type Act = (body: Record<string, unknown>, opts?: { slow?: boolean; path?: string }) => Promise<boolean>
interface CoverPhoto { photo_id: string; url: string; set_id: string | null }
type Logo = 'fits' | 'all' | 'none'

const isOurs = (u: string | null | undefined): u is string => !!u && u.includes('res.cloudinary.com')
/** "Fur coats" → FUR COATS; a title too long for a cover is cut at a word. */
function coverWords(text: string | null): string {
  const t = (text ?? '').replace(/<[^>]*>/g, ' ').replace(/[^A-Za-z0-9À-ÿ'’&,.\- ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase()
  if (t.length <= 28) return t
  return t.slice(0, 29).replace(/\s+\S*$/, '')
}

/** Her choices settle for a moment before the options are drawn again. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t) }, [value, ms])
  return settled
}

export default function CoverPicker({ post, projectPhotos, act, close, api: API = COVER_API }: { post: StudioPost; projectPhotos: string[]; act: Act; close: () => void; api?: string }) {
  const current = post.images[0]?.cover ?? null
  const [title, setTitle] = useState(current?.title ?? coverWords(post.project_title))
  const [kicker, setKicker] = useState(current?.kicker ?? 'THE EDIT')
  const [crop, setCrop] = useState<CoverCrop>(current?.crop ?? 'full')
  const [logo, setLogo] = useState<Logo>('fits')

  // The post's own photographs: what a cover photograph is taken from, and what the options
  // use until one has been taken.
  // Never a slide that already has words on it (a cover, a template slide): the photograph
  // under that slide is offered in its place, so lettering is never set over lettering.
  const own = useMemo(() => {
    const plain = post.images.filter((s) => s.url && !s.cover && !s.layout && !s.app && !s.phone).map((s) => s.url)
    const under = post.images.flatMap((s) => (s.cover ? [s.cover.photo] : s.layout?.photos ?? []))
    return Array.from(new Set([post.photo_url, ...projectPhotos, ...plain, ...under].filter(isCoverPicture)))
  }, [post.photo_url, post.images, projectPhotos])
  // A cover photograph is taken from one of MYRA's own outfit photographs, not a brand's picture.
  const ours = useMemo(() => own.filter(isOurs), [own])

  const [taken, setTaken] = useState<CoverPhoto[]>([])
  // The options wait for the list of cover photographs, so they are drawn once, over the right pictures.
  const [listed, setListed] = useState(false)
  // Whether Seedream can be reached from here: on the live site only once its two keys are in.
  const [noSeedream, setNoSeedream] = useState(false)
  const [picked, setPicked] = useState<string | null>(isCoverPicture(current?.photo) ? current.photo : null)
  const [source, setSource] = useState<string | null>(ours[0] ?? null)
  const [room, setRoom] = useState<string>(COVER_SETS[0].id)
  const [taking, setTaking] = useState(0)
  const [error, setError] = useState<string | null>(null)

  // Title ideas: written when she asks, never saved. Everything shown so far is sent back, so
  // pressing again gives different ones.
  const [ideas, setIdeas] = useState<TitleIdea[]>([])
  const [steer, setSteer] = useState('')
  const [writing, setWriting] = useState(false)
  const [ideasError, setIdeasError] = useState<string | null>(null)
  const shownIdeas = useRef<string[]>([])
  const writeIdeas = useCallback(async () => {
    setWriting(true)
    setIdeasError(null)
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'titles', postId: post.post_id, steer, shown: shownIdeas.current }) })
      const j = await r.json().catch(() => ({}))
      const got: TitleIdea[] = Array.isArray(j?.ideas) ? j.ideas : []
      if (got.length) { setIdeas(got); shownIdeas.current = [...shownIdeas.current, ...got.map((i) => i.title)].slice(-60) }
      if (!r.ok || j?.error || !got.length) setIdeasError(j?.error || 'The ideas could not be written just now. Try again')
    } catch {
      setIdeasError('The ideas could not be reached just now. Try again')
    } finally {
      setWriting(false)
    }
  }, [API, post.post_id, steer])
  const useIdea = (idea: TitleIdea) => { setTitle(idea.title); setKicker(idea.kicker ?? '') }

  useEffect(() => {
    let live = true
    fetch(`${API}?for=${post.post_id}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!live) return; if (Array.isArray(j?.photos)) setTaken(j.photos); if (j && j.seedream === null) setNoSeedream(true) }).catch(() => {}).finally(() => { if (live) setListed(true) })
    return () => { live = false }
  }, [API, post.post_id])

  const take = useCallback(async () => {
    if (!source) return
    setError(null)
    setTaking((n) => n + 1)
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'take', postId: post.post_id, sourceUrl: source, set: room }) })
      const j = await r.json().catch(() => ({}))
      if (Array.isArray(j?.photos) && j.photos.length) setTaken(j.photos)
      else if (j?.photo) setTaken((t) => [j.photo, ...t])
      if (!r.ok || j?.error) setError(j?.error || `The photograph could not be taken (${r.status})`)
      else if (j?.photo?.url) setPicked(j.photo.url)
    } catch {
      setError('The photograph is taking longer than the connection held. Close this and open it again in a minute: it will be here')
    } finally {
      setTaking((n) => n - 1)
    }
  }, [API, post.post_id, room, source])

  // One picture chosen: all five over it. None chosen: the five spread over what there is.
  const behind = picked ? [picked] : taken.length ? taken.map((t) => t.url) : own
  const options = useMemo(
    () => coverOptions({ title: title.trim(), kicker: kicker.trim() || null, ink: 'auto', place: 'middle', crop, logo: logo === 'fits' ? null : logo === 'all' }, behind),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [title, kicker, crop, logo, behind.join('|')],
  )
  const shown = useSettled(options, 500)
  const use = (cover: PostCover) => { void act({ action: 'set', postId: post.post_id, cover }, { slow: true, path: API }); close() }

  return (
    <div className="mt-4 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-[12px] tracking-[0.12em] text-[#4A4E57]">THE COVER · PRESS THE ONE YOU WANT</p>
        <button type="button" className="text-[10px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A]" onClick={close}>CLOSE</button>
      </div>

      <CoverChat post={post} api={API} words={{ title, kicker }}
        onAnswer={(a) => { if (a.title) setTitle(a.title); if (a.kicker !== undefined) setKicker(a.kicker ?? ''); if (a.crop) setCrop(a.crop); if (a.use) setPicked(a.use) }}
        // A still life already fills a cover: nothing is added above or below it.
        onPhoto={(p, still) => { setTaken((t) => [p, ...t.filter((x) => x.photo_id !== p.photo_id)]); setPicked(p.url); if (still) setCrop('whole') }} />

      {/* The five options */}
      {!title.trim() ? (
        <p className="py-10 text-center text-[11px] tracking-[0.12em] text-[#A8A8A4]">GIVE THE COVER ITS TITLE BELOW</p>
      ) : !listed ? (
        <p className="py-10 text-center text-[11px] tracking-[0.12em] text-[#A8A8A4]">DRAWING THE FIVE…</p>
      ) : !behind.length ? (
        <p className="py-10 text-center text-[11px] tracking-[0.12em] text-[#A8A8A4]">THIS POST HAS NO PHOTOGRAPH TO PUT BEHIND THE WORDS YET</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((c) => {
            const layout = COVER_LAYOUTS.find((l) => l.id === c.layout)!
            const isCurrent = !!current && current.layout === c.layout && current.photo === c.photo && current.title === c.title
            return (
              <div key={c.layout} className="min-w-0">
                <button type="button" onClick={() => use(c)} title={`Use this cover: ${layout.note}`}
                  className={`block w-full overflow-hidden rounded-[10px] bg-[#EDEDEA] ring-offset-2 transition-shadow ${isCurrent ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-2 hover:ring-[#0A0A0A]'}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${API}?${coverQuery(c)}`} alt={`${layout.label} cover`} className="aspect-[4/5] w-full object-cover" />
                </button>
                <p className="mt-2 text-[11px] tracking-[0.1em] text-[#4A4E57]">{layout.label.toUpperCase()}{isCurrent ? ' · ON THE POST' : ''}</p>
                <p className="text-[10px] leading-snug tracking-[0.04em] text-[#A8A8A4] normal-case">{layout.note}</p>
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        {/* The words */}
        <div className="min-w-0 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className={LABEL}>TITLE</span>
              <input className={`${INPUT} mt-1`} value={title} maxLength={COVER_TITLE_MAX} onChange={(e) => setTitle(e.target.value.toUpperCase())} placeholder="FUR SEASON" />
            </label>
            <label className="block"><span className={LABEL}>SMALL LINE</span>
              <input className={`${INPUT} mt-1`} value={kicker} maxLength={COVER_KICKER_MAX} onChange={(e) => setKicker(e.target.value.toUpperCase())} placeholder="None" />
            </label>
          </div>
          {/* Title ideas */}
          <div className="rounded-[10px] border border-[#E2E0DB] bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={BTN_DARK} disabled={writing} onClick={() => void writeIdeas()}>{writing ? 'WRITING THEM…' : ideas.length ? 'MORE IDEAS' : 'TITLE IDEAS'}</button>
              <input className={`${INPUT} min-w-[180px] flex-1`} value={steer} maxLength={200} onChange={(e) => setSteer(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !writing) void writeIdeas() }} placeholder="Steer them if you like: about the corduroy, drier, for Christmas…" aria-label="Steer the title ideas" />
            </div>
            {!ideas.length && !ideasError && <p className="mt-2 text-[11px] leading-snug text-[#A8A8A4] normal-case">Eight titles written from the looks in this post, their pieces, what they were made for, the date and what the magazines are saying. Press one and all five covers take it.</p>}
            {ideas.length > 0 && (
              <div className={`mt-3 grid gap-2 sm:grid-cols-2 ${writing ? 'opacity-50' : ''}`}>
                {ideas.map((idea) => {
                  const on = title === idea.title
                  return (
                    <button key={idea.title} type="button" aria-pressed={on} onClick={() => useIdea(idea)} title="Put this on the five covers"
                      className={`rounded-[8px] border px-3 py-2 text-left transition-colors ${on ? 'border-[#0A0A0A] bg-[#F2F2F0]' : 'border-[#E2E0DB] hover:border-[#0A0A0A]'}`}>
                      <span className="block min-h-[14px] text-[10px] tracking-[0.16em] text-[#7C838B]">{idea.kicker ?? ''}</span>
                      <span className="block text-[14px] font-semibold leading-tight tracking-[0.06em] text-[#0A0A0A]">{idea.title}</span>
                      <span className="mt-1 block text-[10px] tracking-[0.04em] text-[#A8A8A4] normal-case">{TITLE_ANGLES.find((a) => a.id === idea.angle)?.label ?? ''}</span>
                    </button>
                  )
                })}
              </div>
            )}
            {ideasError && <p className="mt-2 text-[12px] text-[#B83A3A] normal-case" role="alert">{ideasError}</p>}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <div><span className={LABEL}>PICTURE</span>
              <div className="mt-1.5 flex gap-1.5">{([['full', 'WHOLE OUTFIT', 'Head to toe: nothing of her is cut, the wall carried on at the sides'], ['whole', 'FILLS THE FRAME', 'The photograph edge to edge: a tall one loses its foot'], ['close', 'CLOSE CROP', 'Collar to hip']] as [CoverCrop, string, string][]).map(([v, l, why]) => <button key={v} type="button" title={why} className={CHIP(crop === v)} onClick={() => setCrop(v)}>{l}</button>)}</div>
            </div>
            <div><span className={LABEL}>MYRA LOGO</span>
              <div className="mt-1.5 flex gap-1.5">{([['fits', 'WHERE IT FITS'], ['all', 'ON ALL'], ['none', 'NONE']] as [Logo, string][]).map(([v, l]) => <button key={v} type="button" className={CHIP(logo === v)} onClick={() => setLogo(v)}>{l}</button>)}</div>
            </div>
          </div>
        </div>

        {/* The picture behind */}
        <div className="min-w-0 space-y-3">
          <div>
            <span className={LABEL}>THE PICTURE BEHIND THE WORDS{picked ? '' : ' · MIXED ACROSS THE FIVE'}</span>
            <div data-lenis-prevent className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
              {[...taken.map((t) => ({ url: t.url, note: COVER_SETS.find((s) => s.id === t.set_id)?.label ?? 'Cover photo' })), ...own.map((u) => ({ url: u, note: 'Outfit photo' }))].map((p) => (
                <button key={p.url} type="button" title={p.note} aria-pressed={picked === p.url} onClick={() => setPicked(picked === p.url ? null : p.url)} className={TILE(picked === p.url)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl(p.url, 200)} alt={p.note} loading="lazy" className="h-[84px] w-[67px] object-cover" />
                </button>
              ))}
            </div>
          </div>
          {ours.length > 0 && (
            <div className="rounded-[10px] border border-[#E2E0DB] bg-white p-3">
              <span className={LABEL}>TAKE A COVER PHOTOGRAPH · THE SAME OUTFIT, IN A ROOM WORTH A COVER</span>
              {ours.length > 1 && (
                <div data-lenis-prevent className="mt-2 flex gap-2 overflow-x-auto pb-1">
                  {ours.map((u) => (
                    <button key={u} type="button" aria-pressed={source === u} title="Take the cover from this outfit" onClick={() => setSource(u)} className={TILE(source === u)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumbUrl(u, 160)} alt="" loading="lazy" className="h-[60px] w-[48px] object-cover" />
                    </button>
                  ))}
                </div>
              )}
              {/* The four lights are the feed style's; each place belongs to one of them. */}
              <div className="mt-3 space-y-2">
                {(Object.keys(COVER_LIGHTS) as (keyof typeof COVER_LIGHTS)[]).map((k) => (
                  <div key={k} className="flex flex-wrap items-center gap-1.5">
                    <span className="w-[210px] shrink-0 text-[10px] tracking-[0.14em] text-[#7C838B]" title={COVER_LIGHTS[k].hint}>{COVER_LIGHTS[k].label.toUpperCase()} <span className="normal-case tracking-normal text-[#A8A8A4]">· {COVER_LIGHTS[k].hint}</span></span>
                    {COVER_SETS.filter((s) => s.light === k).map((s) => <button key={s.id} type="button" className={CHIP(room === s.id)} onClick={() => setRoom(s.id)}>{s.label.toUpperCase()}</button>)}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" className={BTN_DARK} disabled={!source || taking > 0 || noSeedream} onClick={() => void take()}>{taking > 0 ? 'TAKING IT… A MINUTE OR TWO' : 'TAKE THE PHOTOGRAPH'}</button>
                <span className="text-[11px] text-[#A8A8A4] normal-case">{noSeedream ? 'Seedream is not connected on the live site yet: it needs the two Higgsfield API keys (HF_API_KEY_ID and HF_API_KEY_SECRET) in Vercel. Until then, covers use the photos above. ' : ''}Seedream shoots it: every piece as it is, on a new model, in MYRA&rsquo;s light. Take as many as you like and choose.</span>
              </div>
            </div>
          )}
          {error && <p className="text-[12px] text-[#B83A3A] normal-case" role="alert">{error}</p>}
        </div>
      </div>
      <div className="mt-4"><button type="button" className={BTN_SOFT} onClick={close}>DONE</button></div>
    </div>
  )
}

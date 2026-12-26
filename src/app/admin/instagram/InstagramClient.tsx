'use client'

// INSTAGRAM STUDIO. The tabs (BRANDS, posts that introduce brands, is ./BrandsTab; PHONE SCREENS, an app screen on a phone over a wardrobe picture, is ./PhonesTab; PICTURE + WORDS, an art picture with a line or the logo, is the same file with `art`): THEMES (ideas for posts; ./ThemesTab), MAKE A POST (pick a
// template, pick an outfit photo, GENERATE), VIDEOS (a theme or an icon → a film of it;
// ./reels/VideosTab) and POSTS (each draft with its pictures or its video, pieces and caption,
// and the POST button). Any picture post can end on the APP SLIDE (a phone showing the app, a
// headline and the download button), drawn by MYRA from the view she picks; see AppSlideEditor.
// A picture takes a minute or two, so while anything is in the making the page reads the
// state again every few seconds; a caption she is typing is never overwritten by a re-read.
// THEMES (ThemesTab) is where ideas for posts come in; any draft can be given a COVER, chosen
// from five drawn over a cover photograph (CoverPicker).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { PhotoPiece, ProjectPhoto, ProjectPhotoGroup } from '@/lib/review-photos'
import { CAPTION_LIMIT, CAROUSEL_LIMIT, type StudioConnection, type StudioPost, type StudioState, type StudioTemplate } from '@/lib/instagram-studio/types'
import VideosTab from './reels/VideosTab'
import ThemesTab from './ThemesTab'
import WaysTab from './WaysTab'
import SchedulePanel from './SchedulePanel'
import { PostTags, ScheduleButton } from './PostTiming'
import CoverPicker from './CoverPicker'
import PhonesTab, { PhoneEditor } from './PhonesTab'
import BrandsTab, { Pictures as BrandPictures } from './BrandsTab'
import SlidePhotos from './SlidePhotos'
import RedesignPage from './RedesignPage'
import JoinPost, { joinable } from './JoinPost'
import { canJoin } from '@/lib/instagram-studio/post-join'
import AskBar from './AskBar'
import PostChat from './PostChat'
import { APP_GROUNDS, APP_VIEWS, DEFAULT_APP_SLIDE, appSlideQuery, appView, appViewUrl, type AppGround, type AppSlide } from '@/lib/instagram-studio/app-views'
import { BRAND_LAYOUTS, LIVE_LAYOUTS, piecesInWays, sharedPiece, waysTitle, wornWith, screensFor, cleanLayout, isBrandLayout, layoutDef, layoutExample, layoutFewest, layoutHasWords, layoutNeeds, layoutPicked, layoutQuery, layoutTakes, phoneScreenUrl, pieceLine, type PhoneScreen, startLayout, type LayoutDef, type LayoutId, type PostLayout } from '@/lib/instagram-studio/layouts'

const API = '/api/admin/instagram'
/** A ready template is chosen by "layout:<id>"; one of her own by its template_id. */
const layoutOf = (id: string | null): LayoutDef | null => (id?.startsWith('layout:') ? layoutDef(id.slice(7)) : null)
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#4A4E57]`
const BTN_SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
const LINK = 'text-[10px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A] disabled:opacity-40'
// normal-case: the admin shell sets everything in capitals, and a caption must show as it will post.
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
// A page's own buttons, under its picture: big enough to be seen as buttons.
const PAGE_BTN = 'rounded-full border border-[#0A0A0A] bg-white px-3.5 py-2 text-[11px] tracking-[0.1em] text-[#0A0A0A] transition-colors hover:bg-[#0A0A0A] hover:text-white disabled:opacity-40'
const PAGE_DARK = `${PAGE_BTN} !bg-[#0A0A0A] !text-white hover:opacity-85`
const LABEL = 'text-[10px] tracking-[0.18em] text-[#A8A8A4]'

const downloadUrl = (u: string) => (u.includes('res.cloudinary.com') ? u.replace('/upload/', '/upload/fl_attachment/') : u)
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()
const pieceTitle = (p: PhotoPiece) => [p.brand, p.name, p.price].filter(Boolean).join(' · ')

/** Vercel refuses a request over 4.5MB; a template never needs more than 1600px. */
async function shrink(file: File): Promise<File> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
    return blob ? new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' }) : file
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Act = (body: Record<string, unknown>, opts?: { slow?: boolean; path?: string }) => Promise<boolean>
type Chosen = { photo: ProjectPhoto; projectId: string; title: string }

function PieceRow({ pieces }: { pieces: PhotoPiece[] }) {
  return (
    <div className="flex gap-1.5 overflow-hidden">
      {pieces.map((p, i) => (
        <span key={`${p.item_id}-${i}`} title={pieceTitle(p)} className="h-11 w-11 flex-shrink-0 rounded-[6px] border border-[#E2E0DB] bg-white overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbUrl(p.image_url, 160)} alt="" loading="lazy" className="h-full w-full object-contain" />
        </span>
      ))}
    </div>
  )
}

/** Asks once more before anything that cannot be taken back. */
function Confirm({ label, ask, yes, onYes, className, disabled }: { label: string; ask: string; yes: string; onYes: () => void; className: string; disabled?: boolean }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <button type="button" className={className} disabled={disabled} onClick={() => setAsking(true)}>{label}</button>
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="text-[11px] tracking-[0.1em] text-[#4A4E57]">{ask}</span>
      <button type="button" className={BTN_DARK} onClick={() => { setAsking(false); onYes() }}>{yes}</button>
      <button type="button" className={BTN_SOFT} onClick={() => setAsking(false)}>CANCEL</button>
    </span>
  )
}

function ConnectionStrip({ connection, notice, act }: { connection: StudioConnection; notice: { error: string | null; connected: boolean }; act: Act }) {
  const on = !connection.blocked
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] border border-[#E2E0DB] bg-white px-4 py-3">
      <span className={`h-2 w-2 rounded-full ${on ? 'bg-[#0A0A0A]' : 'bg-[#A8A8A4]'}`} />
      <span className="text-[12px] tracking-[0.1em] text-[#4A4E57]">
        {on ? `POSTING TO @${(connection.username ?? connection.expected).toUpperCase()}` : `POSTING IS OFF · ${(connection.blocked ?? '').toUpperCase()}`}
      </span>
      {on && connection.expiresAt && <span className="text-[11px] tracking-[0.08em] text-[#A8A8A4]">SIGNED IN UNTIL {day(connection.expiresAt)} · RENEWS ITSELF</span>}
      <span className="ml-auto flex items-center gap-3">
        {connection.configured && !connection.connected && <a href={`${API}/connect`} className={BTN_DARK}>CONNECT @{connection.expected.toUpperCase()}</a>}
        {connection.connected && <Confirm label="DISCONNECT" ask="STOP POSTING FROM HERE?" yes="DISCONNECT" className={LINK} onYes={() => void act({ action: 'disconnect' })} />}
      </span>
      {notice.error && <p className="basis-full text-[11px] tracking-[0.08em] text-[#B83A3A]">{notice.error}</p>}
      {notice.connected && on && <p className="basis-full text-[11px] tracking-[0.08em] text-[#6B6B6B]">Connected. Drafts can be posted from the POSTS tab.</p>}
    </div>
  )
}

// ─── templates ───────────────────────────────────────────────────────────────

function TemplateEditor({ template, act, close }: { template: StudioTemplate; act: Act; close: () => void }) {
  const [name, setName] = useState(template.name)
  const [notes, setNotes] = useState(template.notes ?? '')
  const [usePieces, setUsePieces] = useState(template.use_pieces)
  return (
    <div className="mt-4 grid gap-4 rounded-[12px] border border-[#E2E0DB] bg-white p-4 md:grid-cols-[160px_minmax(0,1fr)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumbUrl(template.image_url, 500)} alt="" className="w-full rounded-[8px] bg-[#F2F2F0] object-contain" />
      <div className="space-y-3 min-w-0">
        <label className="block"><span className={LABEL}>NAME</span><input className={`${INPUT} mt-1`} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block">
          <span className={LABEL}>WHAT TO KEEP FROM IT</span>
          <textarea className={`${INPUT} mt-1`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Keep the low sun and the stone wall. She always looks away from the camera. Keep the MYRA wordmark bottom left." />
        </label>
        <label className="flex items-start gap-2 text-[12px] text-[#4A4E57]">
          <input type="checkbox" className="mt-0.5" checked={usePieces} onChange={(e) => setUsePieces(e.target.checked)} />
          <span>It shows the pieces on their own (a grid, a flat lay or a collage). MYRA then also shows the picture model each piece&rsquo;s shop photo.</span>
        </label>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" className={BTN_DARK} onClick={async () => { if (await act({ action: 'updateTemplate', templateId: template.template_id, name, notes, usePieces })) close() }}>SAVE</button>
          <button type="button" className={BTN_SOFT} onClick={close}>CLOSE</button>
          <span className="ml-auto"><Confirm label="DELETE TEMPLATE" ask="DELETE IT? PICTURES ALREADY MADE STAY." yes="DELETE" className={LINK} onYes={async () => { if (await act({ action: 'deleteTemplate', templateId: template.template_id })) close() }} /></span>
        </div>
      </div>
    </div>
  )
}

function Templates({ templates, chosen, choose, brand, act, upload, uploading }: {
  brand: (id: LayoutId) => void
  templates: StudioTemplate[]; chosen: string | null; choose: (id: string) => void; act: Act; upload: (files: File[]) => Promise<string | null>; uploading: boolean
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const edited = templates.find((t) => t.template_id === editing) ?? null
  return (
    <section>
      <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">1 · TEMPLATE</h2>
      <p className="mt-1 text-[12px] text-[#6B6B6B]">A picture of a post you like. Add as many as you want; each one is remade with the outfit you choose. The first {LIVE_LAYOUTS.length} are laid out by MYRA: your photo stays exactly as it is, and they take a few seconds. The BRAND ones use a brand&rsquo;s own pictures, so they open in BRANDS.</p>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
        {LIVE_LAYOUTS.map((l) => {
          const id = `layout:${l.id}`
          return (
            <div key={id} className="min-w-0">
              <button type="button" onClick={() => choose(id)} aria-pressed={chosen === id} title={l.about}
                className={`block w-full aspect-[4/5] overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${chosen === id ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={layoutExample(l.id)} alt={l.label} loading="lazy" className="h-full w-full object-cover" />
              </button>
              <p className="mt-2 truncate text-[12px] tracking-[0.06em] text-[#4A4E57]">{l.label.toUpperCase()}</p>
              <p className="text-[10px] tracking-[0.1em] text-[#A8A8A4]">{layoutNeeds(l)}</p>
            </div>
          )
        })}
        {BRAND_LAYOUTS.map((l) => (
          <div key={l.id} className="min-w-0">
            <button type="button" onClick={() => brand(l.id)} title={l.about} className="block w-full aspect-[4/5] overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 transition-shadow hover:ring-1 hover:ring-[#A8A8A4]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={layoutExample(l.id)} alt={`Brand slide: ${l.label}`} loading="lazy" className="h-full w-full object-cover" />
            </button>
            <p className="mt-2 truncate text-[12px] tracking-[0.06em] text-[#4A4E57]">BRAND · {l.label.toUpperCase()}</p>
            <p className="text-[10px] tracking-[0.1em] text-[#A8A8A4]">OPENS IN BRANDS</p>
          </div>
        ))}
        {templates.map((t) => (
          <div key={t.template_id} className="min-w-0">
            <button type="button" onClick={() => choose(t.template_id)} aria-pressed={chosen === t.template_id}
              className={`block w-full aspect-[4/5] overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${chosen === t.template_id ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(t.image_url, 500)} alt={t.name} loading="lazy" className="h-full w-full object-cover" />
            </button>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="truncate text-[12px] tracking-[0.06em] text-[#4A4E57]">{t.name.toUpperCase()}</span>
              <button type="button" className={LINK} onClick={() => setEditing(editing === t.template_id ? null : t.template_id)}>EDIT</button>
            </div>
            {t.use_pieces && <p className="text-[10px] tracking-[0.1em] text-[#A8A8A4]">SHOWS THE PIECES</p>}
          </div>
        ))}
        <label className={`flex aspect-[4/5] cursor-pointer flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#A8A8A4] text-center text-[11px] tracking-[0.14em] text-[#6B6B6B] hover:border-[#0A0A0A] hover:text-[#0A0A0A] ${uploading ? 'pointer-events-none opacity-50' : ''}`}>
          <span className="text-[22px] leading-none">+</span>
          {uploading ? 'ADDING…' : 'ADD TEMPLATES'}
          <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading}
            onChange={async (e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (!files.length) return; const added = await upload(files); if (added) { choose(added); setEditing(added) } }} />
        </label>
      </div>
      {edited && <TemplateEditor key={edited.template_id} template={edited} act={act} close={() => setEditing(null)} />}
    </section>
  )
}

// ─── outfit photos ───────────────────────────────────────────────────────────

function Photos({ groups, chosen, choose, error, most }: { groups: ProjectPhotoGroup[]; chosen: Chosen[]; choose: (c: Chosen) => void; error: string | null; most: number }) {
  const [filter, setFilter] = useState('')
  const shown = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return groups
    const has = (text: string) => words.every((w) => text.includes(w))
    return groups
      .map((g) => (has(g.title.toLowerCase()) ? g : { ...g, photos: g.photos.filter((p) => has(`${g.title} ${p.pieces.map((x) => `${x.brand ?? ''} ${x.name}`).join(' ')}`.toLowerCase())) }))
      .filter((g) => g.photos.length)
  }, [groups, filter])
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">2 · OUTFIT PHOTO</h2>
          <p className="mt-1 text-[12px] text-[#6B6B6B]">Every photo of an outfit you said yes to, in a project, on the Review cards or in the Composer. Its pieces come with it.{most > 1 ? ` Choose up to ${most}, in the order you want them.` : ''}</p>
        </div>
        <input className={`${INPUT} max-w-[320px]`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by project, brand or piece" aria-label="Filter the photos" />
      </div>
      {error && <p className="mt-3 text-[11px] tracking-[0.1em] text-[#B83A3A]">{error}</p>}
      {!groups.length && !error && <p className="py-14 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">NO PROJECT PHOTOS YET. PICK A LOOK IN AN OUTFIT REVIEW PROJECT AND ITS PHOTO LANDS HERE.</p>}
      {!!groups.length && !shown.length && <p className="py-14 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">NOTHING MATCHES &ldquo;{filter.toUpperCase()}&rdquo;</p>}
      <div className="mt-6 space-y-10">
        {shown.map((g) => (
          <div key={g.projectId}>
            <h3 className="mb-3 text-[12px] tracking-[0.12em] text-[#6B6B6B]">{g.title.toUpperCase()} <span className="text-[#A8A8A4]">{g.photos.length}</span></h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
              {g.photos.map((p) => {
                const at = chosen.findIndex((c) => c.photo.key === p.key)
                const on = at >= 0
                return (
                  <div key={p.key} className="min-w-0">
                    <button type="button" aria-pressed={on} onClick={() => choose({ photo: p, projectId: g.projectId, title: g.title })}
                      className={`relative block w-full aspect-[3/4] overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumbUrl(p.url, 500)} alt="" loading="lazy" className="h-full w-full object-cover" />
                      {p.refused && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[9px] tracking-[0.1em] text-[#B83A3A]">CHECK REFUSED</span>}
                      {on && most > 1 && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] text-white">{at + 1}</span>}
                    </button>
                    <div className="mt-2"><PieceRow pieces={p.pieces} /></div>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ─── one piece, three ways ───────────────────────────────────────────────────

/** The pieces that already have three outfits photographed: one click fills a 3 ways template. */
function WaysPicker({ groups, chosen, use, choose }: { groups: ProjectPhotoGroup[]; chosen: Chosen[]; use: (three: Chosen[], title: string) => void; choose: (c: Chosen) => void }) {
  const all = useMemo(() => groups.flatMap((g) => g.photos.map((photo): Chosen => ({ photo, projectId: g.projectId, title: g.title }))), [groups])
  const ways = useMemo(() => piecesInWays(all), [all])
  const nearly = useMemo(() => piecesInWays(all, 2).length - ways.length, [all, ways])
  return (
    <section className="mt-12">
      <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">2 · THE PIECE</h2>
      <p className="mt-1 text-[12px] text-[#6B6B6B]">Every piece you have photographed in three outfits. Use its three, or click the ones you want in order. Head-to-toe photos sit together best.{nearly > 0 ? ` ${nearly} more ${nearly === 1 ? 'piece has' : 'pieces have'} two outfits: photograph one more and ${nearly === 1 ? 'it joins' : 'they join'} this list.` : ''}</p>
      {!ways.length && <p className="py-10 text-[12px] tracking-[0.1em] text-[#A8A8A4]">NO PIECE HAS THREE OUTFITS PHOTOGRAPHED YET.</p>}
      <div className="mt-5 grid gap-x-8 gap-y-8 xl:grid-cols-2">
        {ways.map((w) => (
          <div key={w.piece.item_id} className="min-w-0 rounded-[12px] border border-[#E2E0DB] bg-white p-4">
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(w.piece.image_url, 160)} alt="" className="h-16 w-14 shrink-0 rounded-[6px] object-contain" />
              <div className="min-w-0">
                <p className="truncate text-[13px] tracking-[0.06em] text-[#0A0A0A]">{w.title}</p>
                <p className="truncate text-[12px] normal-case text-[#6B6B6B]">{[w.piece.brand, w.piece.name].filter(Boolean).join(' · ')}</p>
              </div>
              <button type="button" className={`${BTN_LINE} ml-auto shrink-0`} onClick={() => use(w.outfits.slice(0, 3), w.title)}>USE {w.outfits.length > 3 ? 'THE FIRST THREE' : 'THESE THREE'}</button>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-5">
              {w.outfits.map((o) => {
                const at = chosen.findIndex((c) => c.photo.key === o.photo.key)
                return (
                  <button key={o.photo.key} type="button" aria-pressed={at >= 0} aria-label={o.photo.pieces.map((p) => p.name).join(', ')} onClick={() => choose(o)} className={`relative aspect-[3/4] overflow-hidden rounded-[8px] bg-[#F2F2F0] ring-offset-2 ${at >= 0 ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(o.photo.url, 400)} alt="" loading="lazy" className="h-full w-full object-cover" />
                    {at >= 0 && <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A0A0A] text-[11px] text-white">{at + 1}</span>}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

// ─── the app slide ───────────────────────────────────────────────────────────

/** Her choices settle for a moment before the preview is drawn again. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t) }, [value, ms])
  return settled
}

/** Which view of the app, on which ground, under which words. The preview is the slide itself. */
function AppSlideEditor({ initial, saveLabel, onSave, close }: { initial: AppSlide; saveLabel: string; onSave: (app: AppSlide) => void; close: () => void }) {
  const [app, setApp] = useState<AppSlide>(initial)
  const set = (patch: Partial<AppSlide>) => setApp((a) => ({ ...a, ...patch }))
  const shown = useSettled(app, 450)
  const ground = APP_GROUNDS[app.ground]
  const view = appView(app.view)
  const TILE = (on: boolean) => `block w-full overflow-hidden rounded-[8px] ring-offset-2 transition-shadow ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`
  return (
    <div className="mt-4 grid gap-5 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-4 md:grid-cols-[220px_minmax(0,1fr)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${API}/app-slide?${appSlideQuery(shown)}`} alt="The slide as it will post" className="w-full rounded-[8px] bg-[#F2F2F0] aspect-[4/5] object-contain" />
      <div className="min-w-0 space-y-4">
        <div>
          <span className={LABEL}>THE VIEW OF THE APP</span>
          <div className="mt-2 grid grid-cols-3 gap-3 sm:grid-cols-5 2xl:grid-cols-9">
            {APP_VIEWS.map((v) => (
              <div key={v.id} className="min-w-0">
                <button type="button" aria-pressed={app.view === v.id} onClick={() => set({ view: v.id })} className={TILE(app.view === v.id)} style={{ background: ground.colour }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={appViewUrl(v.id)} alt={v.label} loading="lazy" className="aspect-[4/5] w-full object-contain p-1.5" />
                </button>
                <p className="mt-1 text-[10px] leading-tight tracking-[0.08em] text-[#6B6B6B]">{v.label.toUpperCase()}</p>
              </div>
            ))}
            <div className="min-w-0">
              <button type="button" aria-pressed={!app.view} onClick={() => set({ view: null })} className={TILE(!app.view)} style={{ background: ground.colour }}>
                <span className="flex aspect-[4/5] w-full items-end p-2 text-left text-[9px] leading-tight tracking-[0.1em]" style={{ color: ground.ink }}>WORDS ONLY</span>
              </button>
              <p className="mt-1 text-[10px] leading-tight tracking-[0.08em] text-[#6B6B6B]">NO PHONE</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <span className={LABEL}>GROUND</span>
            <div className="mt-2 flex gap-2">
              {(Object.keys(APP_GROUNDS) as AppGround[]).map((g) => (
                <button key={g} type="button" aria-pressed={app.ground === g} title={APP_GROUNDS[g].label} onClick={() => set({ ground: g })}
                  className={`h-9 w-9 rounded-full border border-[#E2E0DB] ring-offset-2 ${app.ground === g ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`} style={{ background: APP_GROUNDS[g].colour }}>
                  <span className="sr-only">{APP_GROUNDS[g].label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5 pb-1 text-[12px] text-[#4A4E57]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={app.cover} onChange={(e) => set({ cover: e.target.checked, button: e.target.checked ? false : app.button })} />
              <span>A cover: the phones as the picture, the words small, bottom left</span>
            </label>
            {!app.cover && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={app.button} onChange={(e) => set({ button: e.target.checked })} />
                <span>The App Store badge and the logo (the end slide)</span>
              </label>
            )}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block"><span className={LABEL}>HEADLINE</span>
            <input className={`${INPUT} mt-1`} value={app.title ?? ''} maxLength={60} onChange={(e) => set({ title: e.target.value || null })} placeholder={view?.line ?? 'Your headline'} />
          </label>
          <label className="block"><span className={LABEL}>SMALL LINE UNDER IT</span>
            <input className={`${INPUT} mt-1`} value={app.kicker ?? ''} maxLength={40} onChange={(e) => set({ kicker: e.target.value || null })} placeholder="None" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BTN_DARK} disabled={!app.view && !app.title?.trim()} onClick={() => onSave(app)}>{saveLabel}</button>
          <button type="button" className={BTN_SOFT} onClick={close}>CANCEL</button>
          <span className="text-[11px] text-[#A8A8A4]">Leave the headline empty to use the view&rsquo;s own line.</span>
        </div>
      </div>
    </div>
  )
}

// ─── a ready template's words ────────────────────────────────────────────────

/** What the phone in the picture shows. */
function ScreenPicker({ def, value, onPick, photo }: { def: LayoutDef; value: PhoneScreen; onPick: (s: PhoneScreen) => void; photo: boolean }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      {screensFor(def).filter((s) => s.id !== 'photo' || photo).map((s) => (
        <button key={s.id} type="button" aria-pressed={value === s.id} onClick={() => onPick(s.id)} className="w-14 text-center">
          <span className={`flex aspect-[1/2] w-full items-center justify-center overflow-hidden rounded-[8px] border border-[#E2E0DB] bg-white text-[9px] tracking-[0.1em] text-[#6B6B6B] ring-offset-2 ${value === s.id ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
            {s.id === 'logo' ? 'MYRA' : s.id === 'photo' ? 'PHOTO' : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={phoneScreenUrl(s.id)} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
            )}
          </span>
          <span className="mt-1 block text-[10px] leading-tight text-[#6B6B6B]">{s.label}</span>
        </button>
      ))}
    </div>
  )
}

/** The words on one drawn slide. The preview is the slide itself. */
function LayoutEditor({ initial, onSave, close }: { initial: PostLayout; onSave: (l: PostLayout) => void; close: () => void }) {
  const [l, setL] = useState<PostLayout>(initial)
  const def = layoutDef(l.layout)!
  const shown = useSettled(l, 600)
  const [brand = '', piece = ''] = (l.captions[0] ?? '').split('/').map((s) => s.replace(/^ | $/g, ''))
  const name = (b: string, p: string) => setL((x) => ({ ...x, captions: [`${b.replace(/\//g, ' ')} / ${p.replace(/\//g, ' ')}`] }))
  return (
    <div className="mt-4 grid gap-5 rounded-[12px] border border-[#E2E0DB] bg-[#FAFAF9] p-4 md:grid-cols-[260px_minmax(0,1fr)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${API}/layout?${layoutQuery(shown)}`} alt="The slide as it will post" className="aspect-[4/5] w-full rounded-[8px] bg-[#F2F2F0] object-contain" />
      <div className="min-w-0 space-y-3">
        {def.screen && <div><span className={LABEL}>ON THE PHONE</span><div className="mt-2"><ScreenPicker def={def} value={l.screen} photo={!!l.photos.length} onPick={(screen) => setL((x) => ({ ...x, screen }))} /></div></div>}
        {def.captions && [0, 1].map((i) => (
          <label key={i} className="block"><span className={LABEL}>{i ? 'CAPTION, LOWER ROW' : 'CAPTION, UPPER ROW'}</span><input className={`${INPUT} mt-1`} value={l.captions[i] ?? ''} maxLength={80} onChange={(e) => setL((x) => ({ ...x, captions: [0, 1].map((n) => (n === i ? e.target.value : x.captions[n] ?? '')) }))} placeholder="First line / second line" /></label>
        ))}
        {layoutHasWords(def) && <>{def.titleLabel && <label className="block"><span className={LABEL}>{def.titleLabel}</span><input className={`${INPUT} mt-1`} value={l.title} maxLength={44} onChange={(e) => setL((x) => ({ ...x, title: e.target.value }))} /></label>}
        {def.kickerLabel && <label className="block"><span className={LABEL}>{def.kickerLabel}</span><input className={`${INPUT} mt-1`} value={l.kicker ?? ''} maxLength={40} onChange={(e) => setL((x) => ({ ...x, kicker: e.target.value }))} placeholder="None" /></label>}</>}
        {def.id === 'brand-four' && l.captions.some(Boolean) && [0, 1, 2, 3].map((i) => (
          <label key={i} className="block"><span className={LABEL}>NAME ON PICTURE {i + 1}</span><input className={`${INPUT} mt-1`} value={l.captions[i] ?? ''} maxLength={40} onChange={(e) => setL((x) => ({ ...x, captions: [0, 1, 2, 3].map((n) => (n === i ? e.target.value : x.captions[n] ?? '')) }))} /></label>
        ))}
        {(def.id === 'ways-sheet' || def.id === 'ways-row') && [0, 1, 2].map((i) => (
          <label key={i} className="block"><span className={LABEL}>OCCASION, WAY {i + 1}</span><input className={`${INPUT} mt-1`} value={l.captions[i] ?? ''} maxLength={24} placeholder="None" onChange={(e) => setL((x) => ({ ...x, captions: [0, 1, 2].map((n) => (n === i ? e.target.value : x.captions[n] ?? '')) }))} /></label>
        ))}
        {def.names && <>
          <label className="block"><span className={LABEL}>BRAND</span><input className={`${INPUT} mt-1`} value={brand} maxLength={36} onChange={(e) => name(e.target.value, piece)} /></label>
          <label className="block"><span className={LABEL}>PIECE</span><input className={`${INPUT} mt-1`} value={piece} maxLength={40} onChange={(e) => name(brand, e.target.value)} /></label>
        </>}
        <div className="flex gap-2 pt-1">
          <button type="button" className={BTN_DARK} onClick={() => onSave(l)}>SAVE THE SLIDE</button>
          <button type="button" className={BTN_SOFT} onClick={close}>CANCEL</button>
        </div>
      </div>
    </div>
  )
}

// ─── a post ──────────────────────────────────────────────────────────────────

function PostCard({ post, posts, templates, connection, act, projectPhotos, groups, onState, time, onSchedule }: { time: string | null; onSchedule: (json: any) => void; onState: (json: any) => void; post: StudioPost; posts: StudioPost[]; templates: StudioTemplate[]; connection: StudioConnection; act: Act; projectPhotos: string[]; groups: ProjectPhotoGroup[] }) {
  const posted = post.status === 'posted'
  const busy = post.status === 'generating' || post.status === 'posting'
  const locked = posted || busy

  // Her typing is hers until it is saved; a re-read only fills the box when she has not touched it.
  const [draft, setDraft] = useState(post.caption)
  const dirty = useRef(false)
  useEffect(() => { if (!dirty.current) setDraft(post.caption) }, [post.caption])
  const save = useCallback(async () => {
    if (!dirty.current) return true
    dirty.current = false
    return act({ action: 'caption', postId: post.post_id, caption: draft })
  }, [act, draft, post.post_id])

  const [steer, setSteer] = useState('')
  const [rewriting, setRewriting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [addTemplate, setAddTemplate] = useState('')
  const [addText, setAddText] = useState('')
  // The app slide being added ('new') or changed (its place in the carousel); null when closed.
  const [appEditor, setAppEditor] = useState<number | 'new' | null>(null)
  const [layoutAt, setLayoutAt] = useState<number | null>(null)
  const [phoneAt, setPhoneAt] = useState<number | null>(null)
  // The slide whose photographs are being changed (SlidePhotos); null when closed.
  const [photosAt, setPhotosAt] = useState<number | null>(null)
  const [brandCoverAt, setBrandCoverAt] = useState<number | null>(null)
  // The page being designed again (RedesignPage), and the one whose cross was pressed.
  const [redesignAt, setRedesignAt] = useState<number | null>(null)
  const [crossAt, setCrossAt] = useState<number | null>(null)
  const shut = () => { setAppEditor(null); setLayoutAt(null); setPhoneAt(null); setPhotosAt(null); setBrandCoverAt(null); setCoverOpen(false); setRedesignAt(null); setCrossAt(null); setJoining(false) }
  /** One panel at a time; the same button closes it. */
  const open = (on: boolean, show: () => void) => { shut(); if (!on) show() }
  const endsOnApp = !!post.images[post.images.length - 1]?.app?.button
  const [coverOpen, setCoverOpen] = useState(false)
  const [joining, setJoining] = useState(false)
  const hasCover = !!post.images[0]?.cover
  const ownOutfit = !!post.look_id

  // A video post is one film; its pictures cannot be retaken, added to or reordered here.
  const film = post.images.some((s) => !!s.video_url)
  const unfinished = post.images.some((s) => !s.url)
  const cannotPost = connection.blocked ?? (unfinished ? 'One picture is not made yet' : !post.images.length ? 'There is no picture yet' : draft.length > CAPTION_LIMIT ? 'The caption is too long' : null)

  return (
    <article id={`post-${post.post_id}`} className="scroll-mt-6 rounded-[14px] border border-[#E2E0DB] bg-white p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-[12px] tracking-[0.1em] text-[#4A4E57]">
          {(post.project_title ?? 'OUTFIT').toUpperCase()} <span className="text-[#A8A8A4]">· {day(post.created_at)}</span>
        </p>
        <p className="text-[11px] tracking-[0.14em] text-[#6B6B6B]">
          {posted ? <>POSTED {post.posted_at ? day(post.posted_at) : ''}{post.ig_permalink && <> · <a href={post.ig_permalink} target="_blank" rel="noreferrer" className="underline hover:text-[#0A0A0A]">VIEW ON INSTAGRAM ↗</a></>}</>
            : post.status === 'generating' ? 'MAKING THE PICTURE… A MINUTE OR TWO'
            : post.status === 'posting' ? 'POSTING…'
            : post.status === 'failed' ? 'THE PICTURE FAILED'
            : film ? 'DRAFT · VIDEO'
            : post.images.length > 1 ? `DRAFT · CAROUSEL OF ${post.images.length}` : 'DRAFT'}
        </p>
      </div>
      {post.error && <p className="mb-4 text-[12px] text-[#B83A3A]">{post.error}</p>}

      {/* While a page is being designed again it has the whole width; the caption waits underneath. */}
      <div className={`grid gap-6 ${redesignAt === null ? 'lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]' : ''}`}>
        {/* The pictures, in carousel order */}
        <div className="min-w-0">
          <div data-lenis-prevent className="flex gap-4 overflow-x-auto pb-2">
            {post.images.map((s, i) => (
              <div key={`${i}-${s.url}`} className="w-[240px] flex-shrink-0 sm:w-[280px]">
                <div className={`relative overflow-hidden rounded-[10px] bg-[#F2F2F0] ${s.video_url ? 'aspect-[9/16]' : 'aspect-[4/5]'}`}>
                  {s.video_url
                    ? <video src={s.video_url} poster={s.url || undefined} controls loop muted playsInline preload="metadata" className="h-full w-full object-contain" />
                    : s.url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <a href={s.url} target="_blank" rel="noreferrer"><img src={thumbUrl(s.url, 800)} alt="" className="h-full w-full object-contain" /></a>
                    : <span className="flex h-full items-center justify-center px-4 text-center text-[11px] tracking-[0.14em] text-[#A8A8A4]">{busy ? 'MAKING THE PICTURE…' : 'NOT MADE'}</span>}
                  {s.url && busy && <span className="absolute inset-x-0 bottom-0 bg-white/85 py-1 text-center text-[10px] tracking-[0.14em] text-[#4A4E57]">WORKING…</span>}
                  {!locked && !film && crossAt !== i && (
                    <button type="button" aria-label={`Delete page ${i + 1}`} title="Delete this page" onClick={() => setCrossAt(i)}
                      className="absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0A0A0A] shadow-md transition-colors hover:bg-[#0A0A0A] hover:text-white">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
                    </button>
                  )}
                  {!locked && crossAt === i && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/90 px-5 text-center" role="alertdialog" aria-label={`Delete page ${i + 1}?`}>
                      <p className="text-[14px] normal-case text-[#0A0A0A]">{post.images.length === 1 ? 'Delete the only page? The post stays, with no picture.' : `Delete page ${i + 1}?`}</p>
                      <button type="button" autoFocus className={BTN_DARK} onClick={() => { shut(); void act({ action: 'removeSlide', postId: post.post_id, index: i }) }}>DELETE</button>
                      <button type="button" className={BTN_SOFT} onClick={() => setCrossAt(null)}>KEEP IT</button>
                    </div>
                  )}
                </div>
                <p className="mt-2 truncate text-[11px] tracking-[0.08em] text-[#6B6B6B]">{i + 1} · {(s.template_name ?? 'TEMPLATE').toUpperCase()}{s.text ? ` · “${s.text}”` : ''}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {!locked && !film && <button type="button" className={PAGE_DARK} aria-expanded={redesignAt === i} onClick={() => open(redesignAt === i, () => setRedesignAt(i))}>REDESIGN</button>}
                  {!locked && s.app && <button type="button" className={PAGE_BTN} onClick={() => open(appEditor === i, () => setAppEditor(i))}>{s.app.view ? 'CHANGE SCREEN OR WORDS' : 'EDIT WORDS'}</button>}
                  {!locked && s.phone && <button type="button" className={PAGE_BTN} aria-expanded={phoneAt === i} onClick={() => open(phoneAt === i, () => setPhoneAt(i))}>{s.phone.art ? 'CHANGE PICTURE OR WORDS' : 'CHANGE SCREEN OR WORDS'}</button>}
                  {!locked && s.cover && <button type="button" className={PAGE_BTN} onClick={() => open(coverOpen, () => setCoverOpen(true))}>EDIT COVER</button>}
                  {!locked && s.layout && s.layout.layout !== 'shop-look' && <button type="button" className={PAGE_BTN} onClick={() => open(layoutAt === i, () => setLayoutAt(i))}>{s.layout.layout === 'phone' ? 'EDIT' : 'EDIT WORDS'}</button>}
                  {!locked && s.layout && s.layout.photos.length > 0 && !isBrandLayout(s.layout.layout) && <button type="button" className={PAGE_BTN} onClick={() => open(photosAt === i, () => setPhotosAt(i))}>{s.layout.photos.length > 1 ? 'CHANGE AN OUTFIT' : 'CHANGE THE OUTFIT'}</button>}
                  {!locked && s.layout?.layout === 'brand-cover' && <button type="button" className={PAGE_BTN} aria-expanded={brandCoverAt === i} onClick={() => open(brandCoverAt === i, () => setBrandCoverAt(i))}>{s.layout.photos.length ? 'CHANGE PHOTO' : 'ADD A PHOTO'}</button>}
                  {!locked && !s.video_url && (s.template_id || ((s.app || s.cover || s.layout || s.phone) && !s.url)) && <button type="button" className={PAGE_BTN} onClick={() => void act({ action: 'retake', postId: post.post_id, index: i }, { slow: true })}>{s.url ? 'NEW TAKE' : 'TRY AGAIN'}</button>}
                  {!locked && post.images.length > 1 && <>
                    <button type="button" className={PAGE_BTN} disabled={i === 0} aria-label={`Move page ${i + 1} earlier`} onClick={() => { shut(); void act({ action: 'moveSlide', postId: post.post_id, index: i, by: -1 }) }}>←</button>
                    <button type="button" className={PAGE_BTN} disabled={i === post.images.length - 1} aria-label={`Move page ${i + 1} later`} onClick={() => { shut(); void act({ action: 'moveSlide', postId: post.post_id, index: i, by: 1 }) }}>→</button>
                  </>}
                  {s.video_url ? <a className={PAGE_BTN} href={downloadUrl(s.video_url)}>DOWNLOAD VIDEO</a> : s.url && <a className={PAGE_BTN} href={downloadUrl(s.url)}>DOWNLOAD</a>}
                </div>
              </div>
            ))}
          </div>

          {!locked && redesignAt !== null && post.images[redesignAt] && (
            <RedesignPage key={`${redesignAt}-${post.images[redesignAt].url}`} post={post} index={redesignAt} groups={groups} act={act} close={() => setRedesignAt(null)} />
          )}

          {!locked && !film && post.images.length < CAROUSEL_LIMIT && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {ownOutfit && templates.length > 0 && <select className={`${INPUT} max-w-[220px]`} value={addTemplate} onChange={(e) => setAddTemplate(e.target.value)} aria-label="Template for another picture">
                <option value="">Add a picture in…</option>
                {templates.map((t) => <option key={t.template_id} value={t.template_id}>{t.name}</option>)}
              </select>}
              {addTemplate && <input className={`${INPUT} max-w-[240px]`} value={addText} onChange={(e) => setAddText(e.target.value)} placeholder="Words on it (optional)" />}
              {addTemplate && <button type="button" className={BTN_LINE} onClick={() => { void act({ action: 'addSlide', postId: post.post_id, templateId: addTemplate, text: addText }, { slow: true }); setAddTemplate(''); setAddText('') }}>ADD</button>}
              {!addTemplate && <button type="button" className={BTN_LINE} onClick={() => setAppEditor(appEditor === 'new' ? null : 'new')}>{endsOnApp ? 'ADD AN APP SLIDE' : 'END WITH THE APP SLIDE'}</button>}
            </div>
          )}
          {!locked && !film && (hasCover || post.images.length < CAROUSEL_LIMIT) && !coverOpen && (
            <div className="mt-3"><button type="button" className={hasCover ? BTN_LINE : BTN_DARK} onClick={() => setCoverOpen(true)}>{hasCover ? 'CHANGE THE COVER' : 'ADD A COVER · 5 OPTIONS'}</button></div>
          )}
          {!busy && !film && post.images.some(canJoin) && joinable(posts, post.post_id).length > 0 && !joining && (
            <div className="mt-3"><button type="button" className={BTN_LINE} onClick={() => open(false, () => setJoining(true))}>ADD TO ANOTHER POST</button></div>
          )}
          {!busy && joining && (
            <JoinPost post={post} posts={posts} close={() => setJoining(false)}
              join={async (toId, indexes) => { if (await act({ action: 'joinPosts', postId: post.post_id, toId, indexes })) { setJoining(false); document.getElementById(`post-${toId}`)?.scrollIntoView({ behavior: 'smooth' }) } }} />
          )}
          {!locked && coverOpen && <CoverPicker post={post} projectPhotos={projectPhotos} act={act} close={() => setCoverOpen(false)} />}
          {!locked && brandCoverAt !== null && post.images[brandCoverAt]?.layout?.layout === 'brand-cover' && (
            <div className="mt-4 grid">
              <BrandPictures
                key={`${brandCoverAt}-${post.images[brandCoverAt].url}`}
                s={{ key: 'cover', brand: '', l: post.images[brandCoverAt].layout! }}
                names={Array.from(new Set(post.images.map((x) => x.layout).filter((l): l is PostLayout => !!l && isBrandLayout(l.layout) && l.layout !== 'brand-cover').flatMap((l) => (l.captions.some(Boolean) ? l.captions.filter(Boolean) : [l.title])).filter(Boolean)))}
                change={(l) => { if (l.photos) void act({ action: 'setBrandCover', postId: post.post_id, index: brandCoverAt, url: l.photos[0] ?? null }, { slow: true }) }}
                close={() => setBrandCoverAt(null)}
              />
            </div>
          )}
          {!locked && photosAt !== null && post.images[photosAt]?.layout && (
            <SlidePhotos key={`${photosAt}-${post.images[photosAt].url}`} post={post} index={photosAt} groups={groups} act={act} close={() => setPhotosAt(null)} />
          )}
          {!locked && phoneAt !== null && post.images[phoneAt]?.phone && (
            <PhoneEditor key={phoneAt} initial={post.images[phoneAt].phone!} caption={draft} close={() => setPhoneAt(null)}
              onSave={(slide, caption) => { dirty.current = false; setDraft(caption); void act({ action: 'set', postId: post.post_id, index: phoneAt, slide, caption }, { slow: true, path: `${API}/phones` }); setPhoneAt(null) }} />
          )}
          {!locked && layoutAt !== null && post.images[layoutAt]?.layout && (
            <LayoutEditor key={layoutAt} initial={cleanLayout(post.images[layoutAt].layout)} close={() => setLayoutAt(null)}
              onSave={(layout) => { void act({ action: 'setLayout', postId: post.post_id, index: layoutAt, layout }, { slow: true }); setLayoutAt(null) }} />
          )}
          {!locked && appEditor === 'new' && (
            <AppSlideEditor initial={{ ...DEFAULT_APP_SLIDE, button: !endsOnApp }} saveLabel={endsOnApp ? 'ADD THE SLIDE' : 'ADD AS THE LAST SLIDE'} close={() => setAppEditor(null)}
              onSave={(app) => { void act({ action: 'addApp', postId: post.post_id, app }, { slow: true }); setAppEditor(null) }} />
          )}
          {!locked && typeof appEditor === 'number' && post.images[appEditor]?.app && (
            <AppSlideEditor key={appEditor} initial={{ ...DEFAULT_APP_SLIDE, ...post.images[appEditor].app! }} saveLabel="SAVE THE SLIDE" close={() => setAppEditor(null)}
              onSave={(app) => { void act({ action: 'setApp', postId: post.post_id, index: appEditor, app }, { slow: true }); setAppEditor(null) }} />
          )}

          {!posted && !film && <PostChat post={post} busy={busy} act={act} onState={onState} />}

          {ownOutfit && (
            <div className="mt-5 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(post.photo_url, 160)} alt="The outfit photo" title="The outfit photo" className="h-11 w-9 flex-shrink-0 rounded-[6px] object-cover" />
              <PieceRow pieces={post.pieces} />
            </div>
          )}
        </div>

        {/* The caption */}
        <div className="min-w-0">
          <div className="flex items-baseline justify-between">
            <span className={LABEL}>CAPTION</span>
            <span className={`text-[10px] tracking-[0.1em] ${draft.length > CAPTION_LIMIT ? 'text-[#B83A3A]' : 'text-[#A8A8A4]'}`}>{draft.length} / {CAPTION_LIMIT}</span>
          </div>
          <textarea
            className={`${INPUT} mt-1 leading-relaxed`} rows={9} value={draft} readOnly={posted} disabled={rewriting}
            placeholder={busy ? 'Writing the caption…' : 'Write the caption'}
            onChange={(e) => { dirty.current = true; setDraft(e.target.value) }} onBlur={() => void save()}
          />
          {!posted && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input className={`${INPUT} min-w-0 flex-1`} value={steer} onChange={(e) => setSteer(e.target.value)} placeholder="Any direction? e.g. shorter, lead with the coat" />
              <button type="button" className={BTN_LINE} disabled={rewriting}
                onClick={async () => { setRewriting(true); await save(); await act({ action: 'rewrite', postId: post.post_id, text: steer }); setRewriting(false); setSteer('') }}>
                {rewriting ? 'WRITING…' : 'REWRITE'}
              </button>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {!posted && (
              <Confirm label="POST TO INSTAGRAM" ask={`POST TO @${connection.expected.toUpperCase()} NOW?`} yes="YES, POST" className={BTN_DARK} disabled={busy || !!cannotPost}
                onYes={async () => { if (await save()) void act({ action: 'publish', postId: post.post_id }, { slow: true }) }} />
            )}
            {!posted && <ScheduleButton postId={post.post_id} time={time} disabled={post.status !== 'ready' || unfinished || !post.images.length || draft.length > CAPTION_LIMIT} before={save} onState={onSchedule} />}
            <button type="button" className={BTN_SOFT} onClick={async () => { try { await navigator.clipboard.writeText(draft); setCopied(true) } catch { setCopied(false) } }}>{copied ? 'COPIED' : 'COPY CAPTION'}</button>
            <span className="ml-auto">
              <Confirm label={posted ? 'REMOVE FROM THIS PAGE' : 'DELETE DRAFT'} ask={posted ? 'IT STAYS ON INSTAGRAM. REMOVE IT HERE?' : 'DELETE THIS DRAFT?'} yes={posted ? 'REMOVE' : 'DELETE'} className={LINK} disabled={post.status === 'posting'}
                onYes={() => void act({ action: 'deletePost', postId: post.post_id })} />
            </span>
          </div>
          {!posted && !busy && cannotPost && <p className="mt-2 text-[11px] tracking-[0.06em] text-[#A8A8A4]">Posting is off for this draft: {cannotPost.toLowerCase()}.</p>}
          {!posted && post.tags && <PostTags tags={post.tags} disabled={busy} change={(index, brand, patch) => act({ action: 'setTag', postId: post.post_id, index, brand, ...patch })} />}
        </div>
      </div>
    </article>
  )
}

/** The post as it will look, large and pinned at the top beside the choices, always clear of the bar of words below. */
function PostPreview({ src, template }: { src: string | null; template: string | null }) {
  const picture = src ?? template
  const frame = 'aspect-[4/5] w-full overflow-hidden rounded-[12px] border border-[#E2E0DB] bg-white'
  // eslint-disable-next-line @next/next/no-img-element
  const image = picture && <img src={picture} alt={src ? 'The post as it will look' : 'The template'} className="h-full w-full object-contain" />
  return (
    <aside className="sticky top-6 hidden flex-shrink-0 md:block" style={{ width: 'max(240px, min(34vw, calc((100vh - 270px) * 0.8)))' }}>
      <p className={`${LABEL} mb-3`}>{src ? 'YOUR POST' : template ? 'THE TEMPLATE' : 'PREVIEW'}</p>
      {src
        ? <a href={src} target="_blank" rel="noreferrer" title="Open it full size" className={`block ${frame}`}>{image}</a>
        : image
        ? <div className={frame}>{image}</div>
        : <div className={`${frame} flex items-center justify-center text-[12px] tracking-[0.06em] text-[#A8A8A4]`}>Choose a template to see it here</div>}
    </aside>
  )
}

// ─── the page ────────────────────────────────────────────────────────────────

export default function InstagramClient({ initial, groups, photosError, notice }: {
  initial: StudioState; groups: ProjectPhotoGroup[]; photosError: string | null; notice: { error: string | null; connected: boolean }
}) {
  const [state, setState] = useState(initial)
  const [tab, setTab] = useState<'themes' | 'ways' | 'make' | 'brands' | 'phones' | 'art' | 'videos' | 'posts'>(initial.posts.some((p) => p.status !== 'posted') ? 'posts' : 'make')
  const [templateId, setTemplateId] = useState<string | null>(null)
  /** The brand slide chosen on MAKE A POST, for the BRANDS tab to open with. */
  const [brandFirst, setBrandFirst] = useState<LayoutId | null>(null)
  const [picked, setPicked] = useState<Chosen[]>([])
  const photo = picked[0] ?? null
  const [words, setWords] = useState<{ title: string; kicker: string; captions: string[]; screen: PhoneScreen }>({ title: '', kicker: '', captions: [], screen: 'logo' })
  // Which of the look's pieces a template of pieces shows, in her order; none picked = the look's first few.
  const [pieceIds, setPieceIds] = useState<string[]>([])
  const [text, setText] = useState('')
  const [endWithApp, setEndWithApp] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [slow, setSlow] = useState(0)
  const [uploading, setUploading] = useState(false)

  // When each post goes up: read by the SCHEDULE panel, and changed there or on a post's card.
  const [times, setTimes] = useState<Record<string, string>>({})
  const [schedule, setSchedule] = useState<unknown>(null)
  const take = useCallback((json: any) => {
    if (Array.isArray(json?.templates) && Array.isArray(json?.posts) && json?.connection) setState({ templates: json.templates, posts: json.posts, connection: json.connection, setup: json.setup })
  }, [])
  const reread = useCallback(async () => {
    try { const r = await fetch(API, { cache: 'no-store' }); if (r.ok) take(await r.json()) } catch { /* the next tick tries again */ }
  }, [take])

  const act: Act = useCallback(async (body, opts) => {
    setError(null)
    if (opts?.slow) { setSlow((n) => n + 1); setTimeout(() => void reread(), 1500) }
    try {
      const r = await fetch(opts?.path ?? API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const json = await r.json().catch(() => ({}))
      take(json)
      if (!r.ok || json?.error) { setError(json?.error || `Something went wrong (${r.status})`); return false }
      return true
    } catch {
      // A long request can outlive the connection; the work carries on and the re-read shows it.
      if (!opts?.slow) setError('That did not go through. Try again')
      return false
    } finally {
      if (opts?.slow) setSlow((n) => n - 1)
    }
  }, [reread, take])

  const working = slow > 0 || state.posts.some((p) => p.status === 'generating' || p.status === 'posting')
  useEffect(() => {
    if (!working) return
    const t = setInterval(() => void reread(), 5000)
    return () => clearInterval(t)
  }, [working, reread])

  const upload = useCallback(async (files: File[]): Promise<string | null> => {
    setUploading(true)
    setError(null)
    let last: string | null = null
    try {
      for (const file of files) {
        const form = new FormData()
        form.set('file', await shrink(file))
        form.set('name', file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim())
        const r = await fetch(`${API}/templates`, { method: 'POST', body: form })
        const json = await r.json().catch(() => ({}))
        take(json)
        if (!r.ok || json?.error) { setError(json?.error || `That picture could not be added (${r.status})`); break }
        const added = Array.isArray(json.templates) ? json.templates[json.templates.length - 1] : null
        last = added?.template_id ?? last
      }
    } catch {
      setError('That picture could not be added. Try again')
    } finally {
      setUploading(false)
    }
    return files.length === 1 ? last : null
  }, [take])

  const template = state.templates.find((t) => t.template_id === templateId) ?? null
  const ready = layoutOf(templateId)
  const mostPhotos = ready ? layoutTakes(ready, CAROUSEL_LIMIT - (endWithApp ? 1 : 0)) : 1
  const chooseTemplate = (id: string) => {
    setTemplateId(id)
    const def = layoutOf(id)
    if (def) { const s = startLayout(def.id); setWords({ title: s.title, kicker: s.kicker ?? '', captions: s.captions, screen: s.screen }) }
    setPieceIds([])
    setPicked((p) => p.slice(0, def ? layoutTakes(def, CAROUSEL_LIMIT - (endWithApp ? 1 : 0)) : 1))
  }
  const choosePhoto = (c: Chosen) => { setPieceIds([]); setPicked((p) => {
    if (mostPhotos === 1) return p[0]?.photo.key === c.photo.key ? [] : [c]
    if (p.some((x) => x.photo.key === c.photo.key)) return p.filter((x) => x.photo.key !== c.photo.key)
    return p.length < mostPhotos ? [...p, c] : p
  }) }
  const needs = ready ? layoutFewest(ready, words.screen) : 1
  // 3 ways: the piece all the chosen outfits have; its name is the title until she writes her own.
  const shared = ready?.ways && picked.length ? sharedPiece(picked.map((p) => p.photo.pieces)) : null
  const apart = !!ready?.ways && picked.length > 1 && !shared
  const waysName = shared && picked.length > 1 ? waysTitle(shared, picked[0].title) : ''
  // The first slide as it will be drawn, while she chooses.
  const preview = useSettled(ready && (photo || !needs) && !(ready.ways && (picked.length < 3 || apart)) ? layoutQuery(cleanLayout({
    layout: ready.id, ...words, ...(ready.ways ? { title: words.title || waysName, ...(ready.each ? { kicker: '1' } : {}) } : {}), photos: ready.each && photo ? [photo.photo.url] : picked.map((p) => p.photo.url), captions: ready.names && photo ? [pieceLine(photo.photo.pieces)] : words.captions,
    pieces: ready.ways ? (!shared || !photo || !ready.pieces ? [] : ready.each ? wornWith(photo.photo.pieces, shared) : [{ image: shared.image_url, brand: shared.brand ?? '', name: shared.name, price: shared.price }]) : ready.pieces && photo ? layoutPicked(ready, photo.photo.pieces, pieceIds) : [],
  })) : '', 600)
  // Every photo of a post's project, newest first: what its cover can be taken from.
  const photosOf = useMemo(() => new Map(groups.map((g) => [g.projectId, g.photos.filter((p) => !p.refused).map((p) => p.url)])), [groups])
  const drafts = state.posts.filter((p) => p.status !== 'posted').length

  function generate() {
    if (ready) {
      if (picked.length < needs || apart) return
      void act({ action: 'createLayout', layout: { layout: ready.id, ...words }, photos: picked.slice(0, mostPhotos).map((p) => ({ lookId: p.photo.lookId, url: p.photo.url })), pieceIds, endWithApp, eachWay: false }, { slow: true })
      setPicked([])
      setPieceIds([])
      setTab('posts')
      return
    }
    if (!template || !photo) return
    void act({ action: 'create', templateId: template.template_id, lookId: photo.photo.lookId, photoUrl: photo.photo.url, text, endWithApp }, { slow: true })
    setPicked([])
    setText('')
    setTab('posts')
  }

  if (state.setup) {
    return <p className="rounded-[12px] border border-[#E2E0DB] bg-white px-4 py-6 text-[12px] tracking-[0.08em] text-[#B83A3A]">{state.setup.toUpperCase()}</p>
  }

  const TAB = (on: boolean) => `pb-2 text-[12px] tracking-[0.14em] border-b-2 transition-colors ${on ? 'border-[#0A0A0A] text-[#0A0A0A]' : 'border-transparent text-[#A8A8A4] hover:text-[#4A4E57]'}`

  return (
    <div className={tab === 'make' && (template || ready || photo) ? 'pb-56' : ''}>
      <ConnectionStrip connection={state.connection} notice={notice} act={act} />

      <AskBar act={act} onKept={() => setTab('posts')} />

      <div className="mb-8 flex gap-8 border-b border-[#E2E0DB]">
        <button type="button" className={TAB(tab === 'themes')} onClick={() => setTab('themes')}>THEMES</button>
        <button type="button" className={TAB(tab === 'ways')} onClick={() => setTab('ways')}>3 WAYS</button>
        <button type="button" className={TAB(tab === 'make')} onClick={() => setTab('make')}>MAKE A POST</button>
        <button type="button" className={TAB(tab === 'brands')} onClick={() => { setBrandFirst(null); setTab('brands') }}>BRANDS</button>
        <button type="button" className={TAB(tab === 'phones')} onClick={() => setTab('phones')}>PHONE SCREENS</button>
        <button type="button" className={TAB(tab === 'art')} onClick={() => setTab('art')}>PICTURE + WORDS</button>
        <button type="button" className={TAB(tab === 'videos')} onClick={() => setTab('videos')}>VIDEOS</button>
        <button type="button" className={TAB(tab === 'posts')} onClick={() => setTab('posts')}>POSTS <span className="opacity-60">{state.posts.length}</span>{drafts > 0 && <span className="opacity-60"> · {drafts} DRAFT{drafts === 1 ? '' : 'S'}</span>}</button>
      </div>

      {error && <p className="mb-6 text-[12px] text-[#B83A3A]" role="alert">{error}</p>}

      {tab === 'themes' ? (
        <ThemesTab initial={null} onPosted={() => { void reread(); setTab('posts') }} />
      ) : tab === 'ways' ? (
        <WaysTab posts={state.posts} onPosted={() => void reread()} openPosts={() => setTab('posts')} />
      ) : tab === 'make' ? (
        <>
          {/* The whole window, past the admin column, so the large preview takes nothing from the choices. */}
          <div className="md:mx-[calc(50%-50vw+40px)] md:flex md:items-start md:gap-10">
            <div className="min-w-0 flex-1">
              <Templates templates={state.templates} chosen={templateId} choose={chooseTemplate} brand={(id) => { setBrandFirst(id); setTab('brands') }} act={act} upload={upload} uploading={uploading} />
              {ready?.ways && <WaysPicker groups={groups} chosen={picked} choose={choosePhoto} use={(three, title) => { setPicked(three); setWords((w) => ({ ...w, title })) }} />}
              <Photos groups={groups} chosen={picked} choose={choosePhoto} error={photosError} most={mostPhotos} />
            </div>
            <PostPreview src={ready && preview ? `${API}/layout?${preview}` : null} template={ready ? layoutExample(ready.id) : template?.image_url ?? null} />
          </div>
          {(template || ready || photo) && (
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E2E0DB] bg-white/95 backdrop-blur">
              {ready?.id === 'ways-sheet' && (
                <div className="flex flex-wrap items-center gap-3 border-b border-[#E2E0DB] px-6 py-3">
                  <span className="text-[12px] text-[#4A4E57]">An occasion for each outfit (optional)</span>
                  {[0, 1, 2].map((i) => (
                    <input key={i} className={`${INPUT} max-w-[200px]`} value={words.captions[i] ?? ''} maxLength={24} placeholder={['The office', 'The weekend', 'Dinner'][i]} aria-label={`Occasion for way ${i + 1}`}
                      onChange={(e) => setWords((w) => ({ ...w, captions: [0, 1, 2].map((n) => (n === i ? e.target.value : w.captions[n] ?? '')) }))} />
                  ))}
                </div>
              )}
              {ready && (ready.screen || ready.captions || (ready.pieces > 0 && !ready.ways && photo)) && (
                <div className="flex flex-wrap items-end gap-4 border-b border-[#E2E0DB] px-6 py-3">
                  {ready.screen && <ScreenPicker def={ready} value={words.screen} photo={!!photo} onPick={(screen) => setWords((w) => ({ ...w, screen }))} />}
                  {ready.captions && [0, 1].map((i) => (
                    <input key={i} className={`${INPUT} max-w-[420px]`} value={words.captions[i] ?? ''} maxLength={80} placeholder="First line / second line" aria-label={i ? 'Caption, lower row' : 'Caption, upper row'}
                      onChange={(e) => setWords((w) => ({ ...w, captions: [0, 1].map((n) => (n === i ? e.target.value : w.captions[n] ?? '')) }))} />
                  ))}
                  {ready.pieces > 0 && !ready.ways && photo && <>
                    <span className="self-center text-[12px] text-[#4A4E57]">{ready.pieces === 1 ? 'Choose the piece' : `Choose up to ${ready.pieces} pieces`}</span>
                    {photo.photo.pieces.map((p) => {
                      const at = pieceIds.indexOf(p.item_id)
                      return (
                        <button key={p.item_id} type="button" aria-pressed={at >= 0} title={pieceTitle(p)}
                          onClick={() => setPieceIds((ids) => (at >= 0 ? ids.filter((x) => x !== p.item_id) : ready.pieces === 1 ? [p.item_id] : ids.length < ready.pieces ? [...ids, p.item_id] : ids))}
                          className={`h-14 w-14 overflow-hidden rounded-[8px] border border-[#E2E0DB] bg-white ring-offset-2 ${at >= 0 ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={thumbUrl(p.image_url, 160)} alt={pieceTitle(p)} className="h-full w-full object-contain" />
                        </button>
                      )
                    })}
                  </>}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-4 px-6 py-3">
                <div className="flex items-center gap-3">
                  {ready
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={layoutExample(ready.id)} alt="" className="h-14 w-11 rounded-[6px] object-cover" />
                    : template
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={thumbUrl(template.image_url, 160)} alt="" className="h-14 w-11 rounded-[6px] object-cover" />
                    : <span className="flex h-14 w-11 items-center justify-center rounded-[6px] border border-dashed border-[#A8A8A4] text-[#A8A8A4]">1</span>}
                  <span className="text-[#A8A8A4]">+</span>
                  {photo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={thumbUrl(photo.photo.url, 160)} alt="" className="h-14 w-11 rounded-[6px] object-cover" />
                    : <span className="flex h-14 w-11 items-center justify-center rounded-[6px] border border-dashed border-[#A8A8A4] text-[#A8A8A4]">2</span>}
                </div>
                <p className="min-w-0 text-[12px] tracking-[0.06em] text-[#4A4E57]">
                  {ready ? ready.label.toUpperCase() : template ? template.name.toUpperCase() : 'CHOOSE A TEMPLATE'} <span className="text-[#A8A8A4]">+</span> {picked.length > 1 ? `${picked.length} PHOTOS` : photo ? `${photo.title.toUpperCase()} · ${photo.photo.pieces.length} PIECES` : needs ? 'CHOOSE AN OUTFIT PHOTO' : 'NO PHOTO NEEDED'}{needs > picked.length && picked.length > 0 && <span className="text-[#B83A3A]"> · {needs - picked.length} MORE TO CHOOSE</span>}{apart && <span className="text-[#B83A3A]"> · THESE OUTFITS SHARE NO PIECE</span>}
                </p>
                <label className="ml-auto flex items-center gap-2 text-[12px] text-[#4A4E57]">
                  <input type="checkbox" checked={endWithApp} onChange={(e) => setEndWithApp(e.target.checked)} />
                  <span>End with the app slide</span>
                </label>
                {ready ? layoutHasWords(ready) && <>
                  {ready.titleLabel && <input className={`${INPUT} max-w-[200px]`} value={words.title} maxLength={44} onChange={(e) => setWords((w) => ({ ...w, title: e.target.value }))} placeholder={waysName || ready.titleLabel} aria-label={ready.titleLabel} title={ready.titleLabel} />}
                  {ready.kickerLabel && <input className={`${INPUT} max-w-[200px]`} value={words.kicker} maxLength={40} onChange={(e) => setWords((w) => ({ ...w, kicker: e.target.value }))} placeholder={ready.kickerLabel} aria-label={ready.kickerLabel} title={ready.kickerLabel} />}
                </> : <input className={`${INPUT} max-w-[320px]`} value={text} maxLength={120} onChange={(e) => setText(e.target.value)} placeholder="Words on the picture (optional)" aria-label="Words on the picture" />}
                <button type="button" className={BTN_DARK} disabled={ready ? picked.length < needs || apart : !template || !photo} onClick={generate}>{ready ? 'MAKE THE POST' : 'GENERATE'}</button>
              </div>
            </div>
          )}
        </>
      ) : tab === 'brands' ? (
        <BrandsTab first={brandFirst} posts={state.posts} make={async (body) => { if (await act({ action: 'createBrands', ...body }, { slow: true })) setTab('posts'); else window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
      ) : tab === 'phones' ? (
        <PhonesTab key="phones" posts={state.posts} onState={take} openPosts={() => setTab('posts')} />
      ) : tab === 'art' ? (
        <PhonesTab key="art" art posts={state.posts} onState={take} openPosts={(id) => { setTab('posts'); if (id) setTimeout(() => document.getElementById(`post-${id}`)?.scrollIntoView({ block: 'start' }), 80) }} />
      ) : tab === 'videos' ? (
        <VideosTab onKept={(json) => { take(json); setTab('posts') }} />
      ) : state.posts.length ? (
        <div className="space-y-6">
          <SchedulePanel posts={state.posts} refresh={reread} canEdit incoming={schedule} onTimes={setTimes} />
          {state.posts.map((p) => <PostCard key={p.post_id} post={p} posts={state.posts} templates={state.templates} connection={state.connection} act={act} onState={take} time={times[p.post_id] ?? null} onSchedule={setSchedule} projectPhotos={(p.project_id && photosOf.get(p.project_id)) || []} groups={groups} />)}
        </div>
      ) : (
        <p className="py-20 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">{working ? 'MAKING YOUR FIRST POST…' : 'NO POSTS YET. MAKE ONE FROM A THEME, OR FROM A TEMPLATE AND AN OUTFIT PHOTO.'}</p>
      )}
    </div>
  )
}

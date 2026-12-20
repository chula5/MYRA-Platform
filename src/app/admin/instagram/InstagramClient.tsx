'use client'

// INSTAGRAM STUDIO. Two tabs: MAKE A POST (pick a template, pick an outfit photo, GENERATE)
// and POSTS (each draft with its pictures, pieces and caption, and the POST button).
// A picture takes a minute or two, so while anything is in the making the page reads the
// state again every few seconds; a caption she is typing is never overwritten by a re-read.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import type { PhotoPiece, ProjectPhoto, ProjectPhotoGroup } from '@/lib/review-photos'
import { CAPTION_LIMIT, CAROUSEL_LIMIT, type StudioConnection, type StudioPost, type StudioState, type StudioTemplate } from '@/lib/instagram-studio/types'

const API = '/api/admin/instagram'
const BTN = 'px-4 py-2 text-[11px] tracking-[0.14em] rounded-full border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const BTN_DARK = `${BTN} border-[#0A0A0A] bg-[#0A0A0A] text-white hover:opacity-85`
const BTN_LINE = `${BTN} border-[#0A0A0A] text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white disabled:hover:bg-transparent disabled:hover:text-[#4A4E57]`
const BTN_SOFT = `${BTN} border-[#E2E0DB] text-[#6B6B6B] hover:border-[#0A0A0A]`
const LINK = 'text-[10px] tracking-[0.14em] text-[#6B6B6B] hover:text-[#0A0A0A] disabled:opacity-40'
// normal-case: the admin shell sets everything in capitals, and a caption must show as it will post.
const INPUT = 'normal-case w-full rounded-[8px] border border-[#E2E0DB] bg-white px-3 py-2 text-[13px] text-[#4A4E57] placeholder:text-[#A8A8A4] focus:border-[#0A0A0A] focus:outline-none'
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

/** A look card numbers itself; the box says which look comes next and how to change it. */
const wordsHint = (t: StudioTemplate | null | undefined, otherwise: string) => (t?.finish === 'look-card' ? `LOOK ${t.last_number + 1} · type a number to change it` : otherwise)

type Act = (body: Record<string, unknown>, opts?: { slow?: boolean }) => Promise<boolean>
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
  const [lookCard, setLookCard] = useState(template.finish === 'look-card')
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
        <label className="flex items-start gap-2 text-[12px] text-[#4A4E57]">
          <input type="checkbox" className="mt-0.5" checked={lookCard} onChange={(e) => setLookCard(e.target.checked)} />
          <span>It is a look card (photographs on a printed card). MYRA numbers each one, LOOK 1, LOOK 2 and so on, prints the real MYRA logo at the foot and the pieces&rsquo; brands in small letters under it.</span>
        </label>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" className={BTN_DARK} onClick={async () => { if (await act({ action: 'updateTemplate', templateId: template.template_id, name, notes, usePieces, finish: lookCard ? 'look-card' : null })) close() }}>SAVE</button>
          <button type="button" className={BTN_SOFT} onClick={close}>CLOSE</button>
          <span className="ml-auto"><Confirm label="DELETE TEMPLATE" ask="DELETE IT? PICTURES ALREADY MADE STAY." yes="DELETE" className={LINK} onYes={async () => { if (await act({ action: 'deleteTemplate', templateId: template.template_id })) close() }} /></span>
        </div>
      </div>
    </div>
  )
}

function Templates({ templates, chosen, choose, act, upload, uploading }: {
  templates: StudioTemplate[]; chosen: string | null; choose: (id: string) => void; act: Act; upload: (files: File[]) => Promise<string | null>; uploading: boolean
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const edited = templates.find((t) => t.template_id === editing) ?? null
  return (
    <section>
      <h2 className="text-[14px] tracking-[0.1em] text-[#4A4E57]">1 · TEMPLATE</h2>
      <p className="mt-1 text-[12px] text-[#6B6B6B]">A picture of a post you like. Add as many as you want; each one is remade with the outfit you choose.</p>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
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
            {t.finish === 'look-card' && <p className="text-[10px] tracking-[0.1em] text-[#A8A8A4]">LOOK CARD · NEXT IS LOOK {t.last_number + 1}</p>}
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

function Photos({ groups, chosen, choose, error }: { groups: ProjectPhotoGroup[]; chosen: Chosen | null; choose: (c: Chosen) => void; error: string | null }) {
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
          <p className="mt-1 text-[12px] text-[#6B6B6B]">Every photo from your Outfit Review projects. Its pieces come with it.</p>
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
                const on = chosen?.photo.key === p.key
                return (
                  <div key={p.key} className="min-w-0">
                    <button type="button" aria-pressed={on} onClick={() => choose({ photo: p, projectId: g.projectId, title: g.title })}
                      className={`relative block w-full aspect-[3/4] overflow-hidden rounded-[10px] bg-[#F2F2F0] ring-offset-2 transition-shadow ${on ? 'ring-2 ring-[#0A0A0A]' : 'hover:ring-1 hover:ring-[#A8A8A4]'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumbUrl(p.url, 500)} alt="" loading="lazy" className="h-full w-full object-cover" />
                      {p.refused && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[9px] tracking-[0.1em] text-[#B83A3A]">CHECK REFUSED</span>}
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

// ─── a post ──────────────────────────────────────────────────────────────────

function PostCard({ post, templates, connection, act }: { post: StudioPost; templates: StudioTemplate[]; connection: StudioConnection; act: Act }) {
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

  const unfinished = post.images.some((s) => !s.url)
  const cannotPost = connection.blocked ?? (unfinished ? 'One picture is not made yet' : !post.images.length ? 'There is no picture yet' : draft.length > CAPTION_LIMIT ? 'The caption is too long' : null)

  return (
    <article className="rounded-[14px] border border-[#E2E0DB] bg-white p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-[12px] tracking-[0.1em] text-[#4A4E57]">
          {(post.project_title ?? 'OUTFIT').toUpperCase()} <span className="text-[#A8A8A4]">· {day(post.created_at)}</span>
        </p>
        <p className="text-[11px] tracking-[0.14em] text-[#6B6B6B]">
          {posted ? <>POSTED {post.posted_at ? day(post.posted_at) : ''}{post.ig_permalink && <> · <a href={post.ig_permalink} target="_blank" rel="noreferrer" className="underline hover:text-[#0A0A0A]">VIEW ON INSTAGRAM ↗</a></>}</>
            : post.status === 'generating' ? 'MAKING THE PICTURE… A MINUTE OR TWO'
            : post.status === 'posting' ? 'POSTING…'
            : post.status === 'failed' ? 'THE PICTURE FAILED'
            : post.images.length > 1 ? `DRAFT · CAROUSEL OF ${post.images.length}` : 'DRAFT'}
        </p>
      </div>
      {post.error && <p className="mb-4 text-[12px] text-[#B83A3A]">{post.error}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {/* The pictures, in carousel order */}
        <div className="min-w-0">
          <div data-lenis-prevent className="flex gap-4 overflow-x-auto pb-2">
            {post.images.map((s, i) => (
              <div key={`${i}-${s.url}`} className="w-[240px] flex-shrink-0 sm:w-[280px]">
                <div className="relative aspect-[4/5] overflow-hidden rounded-[10px] bg-[#F2F2F0]">
                  {s.url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <a href={s.url} target="_blank" rel="noreferrer"><img src={thumbUrl(s.url, 800)} alt="" className="h-full w-full object-contain" /></a>
                    : <span className="flex h-full items-center justify-center px-4 text-center text-[11px] tracking-[0.14em] text-[#A8A8A4]">{busy ? 'MAKING THE PICTURE…' : 'NOT MADE'}</span>}
                  {s.url && busy && <span className="absolute inset-x-0 bottom-0 bg-white/85 py-1 text-center text-[10px] tracking-[0.14em] text-[#4A4E57]">WORKING…</span>}
                </div>
                <p className="mt-2 truncate text-[11px] tracking-[0.08em] text-[#6B6B6B]">{i + 1} · {(s.template_name ?? 'TEMPLATE').toUpperCase()}{s.text ? ` · “${s.text}”` : ''}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  {!locked && <button type="button" className={LINK} onClick={() => void act({ action: 'retake', postId: post.post_id, index: i }, { slow: true })}>{s.url ? 'NEW TAKE' : 'TRY AGAIN'}</button>}
                  {s.url && <a className={LINK} href={downloadUrl(s.url)}>DOWNLOAD</a>}
                  {!locked && post.images.length > 1 && i > 0 && <button type="button" className={LINK} aria-label="Move earlier" onClick={() => void act({ action: 'moveSlide', postId: post.post_id, index: i, by: -1 })}>←</button>}
                  {!locked && post.images.length > 1 && i < post.images.length - 1 && <button type="button" className={LINK} aria-label="Move later" onClick={() => void act({ action: 'moveSlide', postId: post.post_id, index: i, by: 1 })}>→</button>}
                  {!locked && <button type="button" className={LINK} onClick={() => void act({ action: 'removeSlide', postId: post.post_id, index: i })}>REMOVE</button>}
                </div>
              </div>
            ))}
          </div>

          {!locked && post.images.length < CAROUSEL_LIMIT && templates.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <select className={`${INPUT} max-w-[220px]`} value={addTemplate} onChange={(e) => setAddTemplate(e.target.value)} aria-label="Template for another picture">
                <option value="">Add a picture in…</option>
                {templates.map((t) => <option key={t.template_id} value={t.template_id}>{t.name}</option>)}
              </select>
              {addTemplate && <input className={`${INPUT} max-w-[240px]`} value={addText} onChange={(e) => setAddText(e.target.value)} placeholder={wordsHint(templates.find((t) => t.template_id === addTemplate), 'Words on it (optional)')} />}
              {addTemplate && <button type="button" className={BTN_LINE} onClick={() => { void act({ action: 'addSlide', postId: post.post_id, templateId: addTemplate, text: addText }, { slow: true }); setAddTemplate(''); setAddText('') }}>ADD</button>}
            </div>
          )}

          <div className="mt-5 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(post.photo_url, 160)} alt="The outfit photo" title="The outfit photo" className="h-11 w-9 flex-shrink-0 rounded-[6px] object-cover" />
            <PieceRow pieces={post.pieces} />
          </div>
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
            <button type="button" className={BTN_SOFT} onClick={async () => { try { await navigator.clipboard.writeText(draft); setCopied(true) } catch { setCopied(false) } }}>{copied ? 'COPIED' : 'COPY CAPTION'}</button>
            <span className="ml-auto">
              <Confirm label={posted ? 'REMOVE FROM THIS PAGE' : 'DELETE DRAFT'} ask={posted ? 'IT STAYS ON INSTAGRAM. REMOVE IT HERE?' : 'DELETE THIS DRAFT?'} yes={posted ? 'REMOVE' : 'DELETE'} className={LINK} disabled={post.status === 'posting'}
                onYes={() => void act({ action: 'deletePost', postId: post.post_id })} />
            </span>
          </div>
          {!posted && !busy && cannotPost && <p className="mt-2 text-[11px] tracking-[0.06em] text-[#A8A8A4]">Posting is off for this draft: {cannotPost.toLowerCase()}.</p>}
        </div>
      </div>
    </article>
  )
}

// ─── the page ────────────────────────────────────────────────────────────────

export default function InstagramClient({ initial, groups, photosError, notice }: {
  initial: StudioState; groups: ProjectPhotoGroup[]; photosError: string | null; notice: { error: string | null; connected: boolean }
}) {
  const [state, setState] = useState(initial)
  const [tab, setTab] = useState<'make' | 'posts'>(initial.posts.some((p) => p.status !== 'posted') ? 'posts' : 'make')
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [photo, setPhoto] = useState<Chosen | null>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [slow, setSlow] = useState(0)
  const [uploading, setUploading] = useState(false)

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
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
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
  const drafts = state.posts.filter((p) => p.status !== 'posted').length

  function generate() {
    if (!template || !photo) return
    void act({ action: 'create', templateId: template.template_id, lookId: photo.photo.lookId, photoUrl: photo.photo.url, text }, { slow: true })
    setPhoto(null)
    setText('')
    setTab('posts')
  }

  if (state.setup) {
    return <p className="rounded-[12px] border border-[#E2E0DB] bg-white px-4 py-6 text-[12px] tracking-[0.08em] text-[#B83A3A]">{state.setup.toUpperCase()}</p>
  }

  const TAB = (on: boolean) => `pb-2 text-[12px] tracking-[0.14em] border-b-2 transition-colors ${on ? 'border-[#0A0A0A] text-[#0A0A0A]' : 'border-transparent text-[#A8A8A4] hover:text-[#4A4E57]'}`

  return (
    <div className={tab === 'make' && (template || photo) ? 'pb-32' : ''}>
      <ConnectionStrip connection={state.connection} notice={notice} act={act} />

      <div className="mb-8 flex gap-8 border-b border-[#E2E0DB]">
        <button type="button" className={TAB(tab === 'make')} onClick={() => setTab('make')}>MAKE A POST</button>
        <button type="button" className={TAB(tab === 'posts')} onClick={() => setTab('posts')}>POSTS <span className="opacity-60">{state.posts.length}</span>{drafts > 0 && <span className="opacity-60"> · {drafts} DRAFT{drafts === 1 ? '' : 'S'}</span>}</button>
      </div>

      {error && <p className="mb-6 text-[12px] text-[#B83A3A]" role="alert">{error}</p>}

      {tab === 'make' ? (
        <>
          <Templates templates={state.templates} chosen={templateId} choose={setTemplateId} act={act} upload={upload} uploading={uploading} />
          <Photos groups={groups} chosen={photo} choose={setPhoto} error={photosError} />
          {(template || photo) && (
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E2E0DB] bg-white/95 backdrop-blur">
              <div className="flex flex-wrap items-center gap-4 px-6 py-3">
                <div className="flex items-center gap-3">
                  {template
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
                  {template ? template.name.toUpperCase() : 'CHOOSE A TEMPLATE'} <span className="text-[#A8A8A4]">+</span> {photo ? `${photo.title.toUpperCase()} · ${photo.photo.pieces.length} PIECES` : 'CHOOSE AN OUTFIT PHOTO'}
                </p>
                <input className={`${INPUT} ml-auto max-w-[320px]`} value={text} maxLength={120} onChange={(e) => setText(e.target.value)} placeholder={wordsHint(template, 'Words on the picture (optional)')} aria-label="Words on the picture" />
                <button type="button" className={BTN_DARK} disabled={!template || !photo} onClick={generate}>GENERATE</button>
              </div>
            </div>
          )}
        </>
      ) : state.posts.length ? (
        <div className="space-y-6">
          {state.posts.map((p) => <PostCard key={p.post_id} post={p} templates={state.templates} connection={state.connection} act={act} />)}
        </div>
      ) : (
        <p className="py-20 text-center text-[12px] tracking-[0.1em] text-[#A8A8A4]">{working ? 'MAKING YOUR FIRST POST…' : 'NO POSTS YET. MAKE ONE FROM A TEMPLATE AND AN OUTFIT PHOTO.'}</p>
      )}
    </div>
  )
}

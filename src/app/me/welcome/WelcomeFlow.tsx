'use client'

// HER FIRST TWO MINUTES, on one screen (Chloe's mock-up, 2026-12-06).
//
// "Make MYRA yours": five cards under one headline, each opening in place, so
// she sees the whole job at a glance and the app is full when she walks in.
//
//   YOUR STYLE     the style worlds as tiles (WorldTiles): a tap takes a whole
//                  world, the arrow opens it to pick brand by brand.
//   YOUR BUDGET    a low and a high for one piece, or a range per kind of piece
//                  (budget-actions → pilot_member.price_bands).
//   YOUR AVATAR    her photos and her agreement, straight into the avatar studio.
//   YOUR WARDROBE  ten photos of her in outfits, or of the pieces themselves,
//                  into the wardrobe import that lifts each piece out.
//   YOUR ORDERS    Gmail, for what she has already bought and her sizes.
//
// Only the first is asked of her: Enter MYRA waits for one style world, because
// without a brand MYRA has nothing to dress her from. Everything else can be
// finished later in You and the Dressing room. Her size is not asked here.
//
// Instagram, Calendar and the Mirror are no longer steps of the welcome: they
// live on in the Dressing room, You, and Connect Safari on For You.

import { MEMBER_HOME } from '@/lib/member-home'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import WorldTiles from '@/components/me/WorldTiles'
import { PRICE_BUCKETS } from '@/lib/pilot-stylist'
import { loadEmailPanel, scanNow, type EmailPanelView } from '../dressing-room/email-actions'
import { GMAIL_CONNECT_OPEN } from '@/lib/email/gmail-open'
import { loadMyAvatar, startMyAvatar } from '../avatar/actions'
import { CONSENT_TEXT } from '../avatar/consent'
import { shrinkAll, shrinkPhoto, UPLOAD_LIMIT_BYTES } from '../avatar/AvatarClient'
import { loadMyWardrobe, startMyBatch, uploadMyPhoto } from '../wardrobe/actions'
import { startTour } from '@/components/me/MeTour'
import { inNativeApp, APP_WELCOMED_KEY } from '@/components/me/AppFirstOpen'
import { markWelcomed, landFirstLooks } from './actions'
import { loadMyBudget, saveMyBudget } from './budget-actions'

type Range = { lo: number; hi: number }
const TOP = 1000
const STEP = 25
const money = (v: number) => (v >= TOP ? '£1,000+' : `£${v}`)
const words = (r: Range) => `${money(r.lo)} to ${money(r.hi)}`
const fromBand = (b: { min?: number | null; max?: number | null } | undefined): Range | null =>
  b ? { lo: b.min ?? 0, hi: b.max ?? TOP } : null

// The kinds she can price on their own: the composer's own buckets, in her words.
const KINDS: { id: string; label: string }[] = [
  { id: 'dress', label: 'Dresses' },
  { id: 'top', label: 'Tops' },
  { id: 'knitwear', label: 'Knitwear' },
  { id: 'bottom', label: 'Trousers, jeans & skirts' },
  { id: 'outerwear', label: 'Coats & jackets' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'bag', label: 'Bags' },
].filter((k) => PRICE_BUCKETS.some((b) => b.id === k.id))

const ICONS = [
  'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  'M3 12V4h8l10 10-8 8L3 12zM7.5 8.5h.01',
  'M12 11a4 4 0 100-8 4 4 0 000 8zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7',
  'M12 8V7a2 2 0 10-2-2M12 8l9 7v2H3v-2l9-7z',
  'M3 6h18v12H3zM3 7l9 6 9-6',
]

const PILL_DARK = 'min-h-[50px] rounded-full bg-[#0B0C0E] text-white text-[16px] font-semibold px-5 shadow-[0_8px_22px_-10px_rgba(0,0,0,0.5)] disabled:opacity-50'
const PILL_GREY = 'min-h-[48px] rounded-full bg-[#EEEFF1] text-[#0B0C0E] text-[16px] font-semibold px-5 disabled:opacity-50'
const BODY = 'text-[15px] leading-[1.4] text-[#5B5F66]'

export default function WelcomeFlow({ firstName, previewMemberId }: { firstName: string; previewMemberId?: string }) {
  const router = useRouter()
  const [open, setOpen] = useState<number | null>(0)
  const [styleDone, setStyleDone] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  // Style
  const [brands, setBrands] = useState(0)
  const [worlds, setWorlds] = useState(0)
  // Budget
  const [budget, setBudget] = useState<Range>({ lo: 50, hi: 300 })
  const [byKind, setByKind] = useState(false)
  const [kinds, setKinds] = useState<Record<string, Range>>({})
  const [budgetSaved, setBudgetSaved] = useState(false)
  const [savingBudget, setSavingBudget] = useState(false)
  // Avatar
  const [avatar, setAvatar] = useState<'none' | 'making' | 'choose' | 'ready'>('none')
  const [avatarOn, setAvatarOn] = useState(true)
  const [faces, setFaces] = useState<File[]>([])
  const [fulls, setFulls] = useState<File[]>([])
  const [agreed, setAgreed] = useState(false)
  const [startingAvatar, setStartingAvatar] = useState(false)
  // Wardrobe
  const [photos, setPhotos] = useState(0)
  const [picked, setPicked] = useState<string[]>([])
  const [adding, setAdding] = useState<string | null>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Orders
  const [email, setEmail] = useState<EmailPanelView | null>(null)

  useEffect(() => {
    void loadMyBudget(previewMemberId).then(({ bands }) => {
      const overall = fromBand(bands.default)
      if (overall) { setBudget(overall); setBudgetSaved(true) }
      const own: Record<string, Range> = {}
      for (const k of KINDS) { const r = fromBand(bands[k.id]); if (r) own[k.id] = r }
      if (Object.keys(own).length) { setKinds(own); setByKind(true); setBudgetSaved(true) }
    }).catch(() => undefined)
    void loadMyAvatar().then((v) => {
      if ('error' in v) return
      setAvatarOn(v.configured)
      if (v.avatar) setAvatar(v.avatar.status === 'ready' ? 'ready' : v.avatar.status === 'choose' || v.avatar.status === 'review' ? 'choose' : 'making')
    }).catch(() => undefined)
    void loadMyWardrobe().then((w) => { if (!('error' in w)) setPhotos(w.photos.length || w.items.length) }).catch(() => undefined)
    void loadEmailPanel(previewMemberId).then(setEmail).catch(() => undefined)

    const q = new URLSearchParams(window.location.search)
    if (q.get('email_connected')) { setMsg('Gmail connected. MYRA is reading your fashion order emails.'); setOpen(null); void scanNow().catch(() => undefined) }
    const err = q.get('email_error')
    if (err) { setMsg(err); setOpen(4) }
    // The app's first open brought her here: noted on her login and in the app.
    if (inNativeApp() && !previewMemberId) {
      try { localStorage.setItem(APP_WELCOMED_KEY, String(Date.now())) } catch { /* private window */ }
      void markWelcomed({ app: true }).catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => picked.forEach((u) => URL.revokeObjectURL(u)), [picked])

  const gmailOn = (email?.connections ?? []).some((c) => c.status !== 'disconnected')
  const canEnter = brands > 0
  // Gmail connect is hidden for now (lib/email/gmail-open): the orders card
  // shows only when it is open, or she has already connected an inbox.
  const showOrders = GMAIL_CONNECT_OPEN || gmailOn
  const done = [canEnter && styleDone, budgetSaved, avatar !== 'none', photos > 0, gmailOn].slice(0, showOrders ? 5 : 4)
  const doneCount = done.filter(Boolean).length

  /** Card i is finished: open the next one still to do, or close them all. */
  function next(i: number) {
    const todo = done.map((_, k) => k).filter((k) => k !== i && !done[k])
    const to = todo.find((k) => k > i) ?? todo[0] ?? null
    setOpen(to)
    // The card that opens comes to the top of the list, so she is never left looking at a closed one.
    requestAnimationFrame(() => {
      const list = listRef.current
      const card = to == null ? null : (list?.children[to] as HTMLElement | undefined)
      list?.scrollTo({ top: card ? card.offsetTop - list.offsetTop : 0 })
    })
  }

  async function saveBudget() {
    setSavingBudget(true)
    const raw: Record<string, { min: number; max: number }> = { default: { min: budget.lo, max: budget.hi } }
    if (byKind) for (const k of KINDS) { const r = kinds[k.id] ?? budget; raw[k.id] = { min: r.lo, max: r.hi } }
    const r = await saveMyBudget(raw, previewMemberId).catch(() => ({ error: 'That did not save. Try again.' }))
    setSavingBudget(false)
    if (r.error) { setMsg(r.error); return }
    setMsg(null)
    setBudgetSaved(true)
    next(1)
  }

  async function makeAvatar() {
    setStartingAvatar(true)
    setMsg(null)
    const small = await shrinkAll([...faces, ...fulls])
    if (small.reduce((n, f) => n + f.size, 0) > UPLOAD_LIMIT_BYTES) {
      setStartingAvatar(false)
      setMsg('Those photos are too large to send. Please choose JPEG or PNG photos, or fewer of them.')
      return
    }
    const fd = new FormData()
    small.slice(0, faces.length).forEach((f) => fd.append('face', f))
    small.slice(faces.length).forEach((f) => fd.append('full', f))
    fd.set('consent', agreed ? 'yes' : 'no')
    const r = await startMyAvatar(fd).catch(() => ({ error: 'Your avatar did not start. Try again.' } as { error?: string }))
    setStartingAvatar(false)
    if (r.error) { setMsg(r.error); return }
    setAvatar('making')
    next(2)
  }

  async function addWardrobe(files: FileList | null) {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, 10)
    if (!list.length) return
    setMsg(null)
    setPicked(list.map((f) => URL.createObjectURL(f)))
    const b = await startMyBatch().catch(() => ({} as { batchId?: string }))
    let sent = 0
    for (let i = 0; i < list.length; i++) {
      setAdding(`Adding ${i + 1} of ${list.length}`)
      const fd = new FormData()
      fd.append('file', await shrinkPhoto(list[i], 1800, 0.86))
      if (b.batchId) fd.append('batch_id', b.batchId)
      const r = await uploadMyPhoto(fd).catch(() => ({ error: 'failed' } as { error?: string }))
      if (r.error) setMsg('One of those photos did not go in. The rest are with MYRA.')
      else sent++
    }
    setAdding(null)
    if (photoRef.current) photoRef.current.value = ''
    if (!sent) { setMsg('Those photos did not go in. Try again.'); return }
    setPhotos((n) => n + sent)
    next(3)
  }

  function connectGmail() {
    if (!email?.gmailReady) { setMsg('Gmail connect is not switched on yet.'); return }
    const member = previewMemberId ? `&member=${previewMemberId}` : ''
    window.location.assign(`/api/email/google/start?return=${encodeURIComponent('/me/welcome')}${member}`)
  }

  // Her first looks are fetched from the worlds she has just chosen, then the door opens.
  const [entering, setEntering] = useState(false)
  const enter = async () => {
    if (entering) return
    setEntering(true)
    await landFirstLooks(previewMemberId).catch(() => undefined)
    startTour()
    router.push(MEMBER_HOME)
  }

  const avatarReady = agreed && faces.length >= 2 && fulls.length >= 1
  const cards = [
    { title: 'Your style', todo: 'Tap the worlds that feel like you. Expand to select or deselect brands.', did: `${worlds} ${worlds === 1 ? 'world' : 'worlds'} chosen` },
    { title: 'Your budget', todo: 'Slide both ends to set your range', did: byKind ? 'Set by item type' : `${words(budget)} a piece` },
    { title: 'Your avatar', todo: 'Three photos of you', did: avatar === 'ready' ? 'Avatar ready' : avatar === 'choose' ? 'Ready for you to look at' : 'MYRA is making your avatar' },
    { title: 'Your wardrobe', todo: '10 photos of you in outfits, or of your pieces', did: `${photos} ${photos === 1 ? 'photo' : 'photos'} in, pieces arriving` },
    { title: 'Your orders', todo: 'Connect Gmail for orders and sizes', did: 'Gmail connected' },
  ].slice(0, showOrders ? 5 : 4)

  return (
    <div className="myra-app fixed inset-0 z-[70] flex justify-center" style={{ background: 'linear-gradient(180deg, #F1F2F4 0%, #E4E5E8 45%, #D3D5D9 100%)' }}>
      <div className="w-full max-w-[560px] flex flex-col gap-3.5 px-5 pt-[calc(22px+env(safe-area-inset-top))] pb-[calc(18px+env(safe-area-inset-bottom))]">
        {previewMemberId && <p className="text-center text-[15px] bg-[#7C838B] text-white py-2 px-4 rounded-full">Preview · what she sees first · saving here is real</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/myra-logo-black.png" alt="MYRA" className="h-[34px] w-auto self-start" />
        <h1 className="app-h1 !text-[36px] mt-1">Make MYRA yours</h1>
        <p className="text-[16px] leading-[1.4] text-[#5B5F66]">{showOrders ? 'Five' : 'Four'} quick things, about two minutes. {doneCount} of {done.length} done.</p>
        {msg && <p role="status" className="text-[15px] text-[#0B0C0E] bg-white/80 rounded-[16px] px-4 py-3">{msg}</p>}

        <div ref={listRef} data-lenis-prevent className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5 rounded-[26px] [scrollbar-width:none]">
          {cards.map((c, i) => {
            const isOpen = open === i
            return (
              <section key={c.title} className="app-card shrink-0">
                <button type="button" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen} className="w-full min-h-[72px] flex items-center gap-3.5 px-3.5 py-3 text-left">
                  <span className="shrink-0 grid h-[46px] w-[46px] place-items-center rounded-[14px] bg-[#0B0C0E]">
                    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[i]} /></svg>
                  </span>
                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <span className="text-[18px] font-bold tracking-[-0.01em] text-[#0B0C0E]">{c.title}</span>
                    <span className="text-[15px] leading-[1.3] text-[#5B5F66]">{done[i] ? c.did : c.todo}</span>
                  </span>
                  <span className={`shrink-0 grid h-[30px] w-[30px] place-items-center rounded-full shadow-[0_2px_10px_rgba(43,43,43,0.1)] ${done[i] ? 'bg-[#0B0C0E] text-white' : 'bg-white text-[#0B0C0E]'}`}>
                    <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d={done[i] ? 'M3 8.5l3.2 3.2L13 5' : isOpen ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} />
                    </svg>
                  </span>
                </button>

                {/* Style stays mounted while closed, so her taps keep saving and her count stays true. */}
                {i === 0 && (
                  <div className={isOpen ? 'px-3 pb-3 flex flex-col gap-2.5' : 'hidden'}>
                    <WorldTiles testMemberId={previewMemberId} onChange={(b, w) => { setBrands(b); setWorlds(w) }} />
                    <button type="button" onClick={() => { setStyleDone(true); next(0) }} className={`${PILL_DARK} sticky bottom-2 ring-4 ring-[#F4F5F7]`}>
                      {worlds ? `Done, ${worlds} ${worlds === 1 ? 'world' : 'worlds'}` : 'Done'}
                    </button>
                  </div>
                )}

                {i === 1 && isOpen && (
                  <div className="px-3.5 pb-3.5 flex flex-col gap-3">
                    <div className="rounded-[16px] bg-white px-3.5 pt-1.5 pb-2.5 flex flex-col">
                      {byKind
                        ? KINDS.map((k) => <Dual key={k.id} label={k.label} value={kinds[k.id] ?? budget} onChange={(r) => setKinds((s) => ({ ...s, [k.id]: r }))} />)
                        : <Dual label="What I’d spend on one piece" value={budget} onChange={setBudget} />}
                    </div>
                    <button type="button" onClick={() => setByKind((v) => !v)} className={PILL_GREY}>{byKind ? 'Use one budget for everything' : 'Set budget per item type'}</button>
                    <button type="button" onClick={saveBudget} disabled={savingBudget} className={PILL_DARK}>{savingBudget ? 'Saving' : 'Done'}</button>
                  </div>
                )}

                {i === 2 && isOpen && (
                  <div className="px-3.5 pb-3.5 flex flex-col gap-3">
                    {avatar !== 'none' ? (
                      <>
                        <p className={BODY}>{avatar === 'ready' ? 'Your avatar is ready. Every look can be tried on you.' : avatar === 'choose' ? 'Your avatar is waiting for you: choose the face that is most you, then approve it.' : 'MYRA is making your avatar. It takes a few minutes, and you choose your face when it is ready.'}</p>
                        <button type="button" onClick={() => router.push('/me/avatar')} className={avatar === 'choose' ? PILL_DARK : PILL_GREY}>{avatar === 'choose' ? 'Choose my face' : 'Open my avatar'}</button>
                      </>
                    ) : !avatarOn ? (
                      <p className={BODY}>The avatar studio is not switched on yet. It will be waiting in You.</p>
                    ) : (
                      <>
                        <p className={BODY}>Two photos of your face and one full length, from your camera roll or taken now. MYRA does the rest.</p>
                        <Shots label="Your face" hint="Two, straight on and a slight turn" files={faces} setFiles={setFaces} max={3} />
                        <Shots label="Full length" hint="One, standing, facing the camera" files={fulls} setFiles={setFulls} max={2} />
                        <label className="flex items-start gap-3 text-[15px] leading-[1.4] text-[#3A3D42]">
                          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-[22px] w-[22px] shrink-0 accent-[#0B0C0E]" />
                          <span>{CONSENT_TEXT}</span>
                        </label>
                        <button type="button" onClick={makeAvatar} disabled={!avatarReady || startingAvatar} className={PILL_DARK}>{startingAvatar ? 'Preparing your photos' : 'Make my avatar'}</button>
                      </>
                    )}
                  </div>
                )}

                {i === 3 && isOpen && (
                  <div className="px-3.5 pb-3.5 flex flex-col gap-3">
                    <p className={BODY}>Select 10 photos of you wearing outfits, or photos of the pieces themselves. MYRA lifts each piece out and your wardrobe starts itself.</p>
                    <div className="grid grid-cols-5 gap-1.5">
                      {Array.from({ length: 10 }, (_, n) => (
                        <div key={n} className="aspect-[3/4] rounded-[12px] bg-[#DADBDE] overflow-hidden grid place-items-center text-[15px] font-semibold text-[#5B5F66]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {picked[n] ? <img src={picked[n]} alt="" className="h-full w-full object-cover" /> : n + 1}
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => photoRef.current?.click()} disabled={!!adding} className={PILL_DARK}>{adding ?? (photos ? 'Add more photos' : 'Choose from camera roll')}</button>
                    <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={(e) => addWardrobe(e.target.files)} />
                  </div>
                )}

                {i === 4 && isOpen && (
                  <div className="px-3.5 pb-3.5 flex flex-col gap-3">
                    <p className={BODY}>MYRA finds your latest orders and your sizes. Only fashion order emails are read.</p>
                    {gmailOn
                      ? <p className="text-[15px] text-[#0B0C0E]">{(email?.connections ?? []).filter((c) => c.status !== 'disconnected').map((c) => c.email).join(' · ')}</p>
                      : <button type="button" onClick={connectGmail} className={PILL_DARK}>Connect Gmail</button>}
                  </div>
                )}
              </section>
            )
          })}
        </div>

        <button type="button" onClick={enter} disabled={!canEnter || entering} className={`min-h-[52px] shrink-0 rounded-full text-[16px] font-semibold shadow-[0_8px_22px_-10px_rgba(0,0,0,0.35)] ${canEnter ? 'bg-[#0B0C0E] text-white' : 'bg-white text-[#0B0C0E] opacity-55'}`}>{entering ? 'Getting your looks ready…' : 'Enter MYRA'}</button>
        <p className="text-center text-[15px] text-[#5B5F66]">{canEnter ? 'Finish the rest any time in You.' : 'Choose at least one style world to enter.'}</p>
      </div>
    </div>
  )
}

/** A range with a handle at each end: the black stretch between them is hers. */
function Dual({ label, value, onChange }: { label: string; value: Range; onChange: (r: Range) => void }) {
  return (
    <div className="flex flex-col pt-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[16px] font-bold text-[#0B0C0E]">{label}</span>
        <span className="text-[16px] font-bold text-[#0B0C0E] whitespace-nowrap">{words(value)}</span>
      </div>
      <div className="app-dual">
        <div className="absolute inset-x-0 top-5 h-1 rounded-full bg-[#DADBDE]" />
        <div className="absolute top-5 h-1 rounded-full bg-[#0B0C0E]" style={{ left: `${value.lo / 10}%`, width: `${(value.hi - value.lo) / 10}%` }} />
        <input type="range" aria-label={`${label}, lowest`} min={0} max={TOP} step={STEP} value={value.lo}
          onChange={(e) => onChange({ lo: Math.min(Number(e.target.value), value.hi - STEP), hi: value.hi })} />
        <input type="range" aria-label={`${label}, highest`} min={0} max={TOP} step={STEP} value={value.hi}
          onChange={(e) => onChange({ lo: value.lo, hi: Math.max(Number(e.target.value), value.lo + STEP) })} />
      </div>
    </div>
  )
}

/** A few photos for the avatar: tap Add, tap a photo to take it out. */
function Shots({ label, hint, files, setFiles, max }: { label: string; hint: string; files: File[]; setFiles: (f: File[]) => void; max: number }) {
  const ref = useRef<HTMLInputElement>(null)
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-[16px] font-bold text-[#0B0C0E]">{label}</p>
        <p className="text-[15px] text-[#5B5F66]">{hint}</p>
      </div>
      <div className="flex gap-1.5">
        {files.map((f, i) => (
          <button key={i} type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="h-[64px] w-[48px] overflow-hidden rounded-[12px] bg-[#DADBDE]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previews[i]} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
        {files.length < max && (
          <button type="button" onClick={() => ref.current?.click()} className="h-[64px] w-[48px] rounded-[12px] bg-[#EEEFF1] text-[15px] font-semibold text-[#0B0C0E]">Add</button>
        )}
      </div>
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, max)); e.target.value = '' }} />
    </div>
  )
}

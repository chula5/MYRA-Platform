'use client'

import { MEMBER_HOME } from '@/lib/member-home'
// HER FIRST TWO MINUTES, in two phases.
//
// FIRST, THE BRANDS SHE LOVES — chosen a style world at a time (StyleWorlds:
// one tap takes a whole world, VIEW BRANDS unticks the odd one; brand by brand
// is still there underneath). It comes before connecting anything because it
// is the only part she can finish on her own, in ten seconds, with no account
// to authorise — and because it is the single largest thing MYRA can learn
// about her. Naming three brands seeds her whole taste model; connecting a
// mailbox that has to be scanned does not pay her back for minutes. Skippable,
// like everything else here, and she can change it all later in YOU.
//
// THEN, CONNECT YOUR ACCOUNTS. Four round icons, not cards of text: Instagram,
// email, calendar, photos. Hovering one says what MYRA does with it; a tick
// shows what is connected. All optional, so the way past sits above them,
// loud. All live on in her Dressing Room.
//
// THEN, MYRA WHERE SHE SHOPS. The Mirror is how MYRA comes to know her — every
// shop she opens in her order, a piece styled without leaving the shop — so it
// is a page of its own, not an icon she might not tap: the steps for the
// device in her hand (the iPhone app, where the extension came with the app;
// Safari on an iPhone; Chrome on a laptop), then the tour.

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import StyleWorlds from '@/components/me/StyleWorlds'
import GoogleReviewNote from '@/components/me/GoogleReviewNote'
import { connectAppleCalendar } from '@/components/me/AppleCalendarConnect'
import InstagramImport from '../dressing-room/InstagramImport'
import { loadEmailPanel, scanNow, type EmailPanelView } from '../dressing-room/email-actions'
import { loadArchivalPanel, syncArchivalInstagram, uploadArchivalPhoto, nudgeArchival, type ArchivalPanelView } from '../dressing-room/archival-actions'
import { loadCalendarPanel, syncMyCalendar, type CalendarPanelView } from '../dressing-room/calendar-actions'
import { startTour } from '@/components/me/MeTour'
import { inNativeApp, APP_WELCOMED_KEY } from '@/components/me/AppFirstOpen'
import { markWelcomed } from './actions'
import { InstagramIcon, MailIcon, CalendarIcon, ImageIcon } from '@/components/me/AppIcons'

// The Chrome Web Store listing for the MYRA Mirror extension, once published.
const MIRROR_STORE_URL = process.env.NEXT_PUBLIC_MIRROR_STORE_URL ?? ''
const MIRROR_IOS_URL = process.env.NEXT_PUBLIC_MIRROR_IOS_URL ?? ''
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.myraassistant.co.uk').replace(/\/+$/, '')

type Phase = 'brands' | 'connect' | 'mirror'

export default function WelcomeFlow({ firstName, previewMemberId, pictures = [] }: { firstName: string; previewMemberId?: string; /** Outfits the studio shot on models: the backdrop of every step. */ pictures?: string[] }) {
  const router = useRouter()
  const [phase, setPhase] = useState<Phase>('brands')
  const [brandCount, setBrandCount] = useState(0)
  const [email, setEmail] = useState<EmailPanelView | null>(null)
  const [archival, setArchival] = useState<ArchivalPanelView | null>(null)
  const [calendar, setCalendar] = useState<CalendarPanelView | null>(null)
  const [igImport, setIgImport] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  // The device in her hand decides what the Mirror step says.
  const [native, setNative] = useState(false)
  const [iphone, setIphone] = useState(false)
  const [copied, setCopied] = useState(false)

  const refresh = async () => { const [e, a, c] = await Promise.all([loadEmailPanel(previewMemberId), loadArchivalPanel(previewMemberId), loadCalendarPanel(previewMemberId)]); setEmail(e); setArchival(a); setCalendar(c) }

  useEffect(() => {
    void refresh()
    const q = new URLSearchParams(window.location.search)
    if (q.get('email_connected')) { setMsg('Email connected. MYRA is reading your order emails.'); void scanNow().catch(() => undefined) }
    if (q.get('instagram_connected')) { setMsg('Instagram connected. Your photos are coming in.'); void syncArchivalInstagram().then(() => nudgeArchival()).then(refresh).catch(() => undefined) }
    if (q.get('calendar_connected')) { setMsg('Calendar connected. MYRA is reading what is coming up.'); void syncMyCalendar(previewMemberId).then(refresh).catch(() => undefined) }
    const err = q.get('email_error') || q.get('instagram_error') || q.get('calendar_error')
    if (err) setMsg(err)
    const app = inNativeApp()
    // ?app=1 shows Chloe's preview what the iPhone app says (Safari, not Chrome).
    setNative(app || (!!previewMemberId && q.get('app') === '1'))
    setIphone(/iPhone|iPad/.test(navigator.userAgent))
    // The app's first open brought her here: noted on her login and in the
    // app, so For You opens as itself from now on. Not for a preview.
    if (app && !previewMemberId) {
      try { localStorage.setItem(APP_WELCOMED_KEY, String(Date.now())) } catch { /* private window */ }
      void markWelcomed({ app: true }).catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function addPhotos(files: FileList | null) {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, 24)
    if (!list.length) return
    setUploading(true)
    let added = 0
    for (let i = 0; i < list.length; i++) {
      setMsg(`Adding photo ${i + 1} of ${list.length}`)
      const fd = new FormData(); fd.set('file', list[i]); if (previewMemberId) fd.set('member', previewMemberId)
      const r = await uploadArchivalPhoto(fd)
      if (!r.error && !r.skipped) added++
    }
    setUploading(false)
    setMsg(`${added} photo${added === 1 ? '' : 's'} added. MYRA is looking at them.`)
    if (fileRef.current) fileRef.current.value = ''
    void nudgeArchival().catch(() => undefined)
    await refresh()
  }

  const inboxes = (email?.connections ?? []).filter((c) => c.status !== 'disconnected')
  const igs = (archival?.connections ?? []).filter((c) => c.status !== 'disconnected')
  const photos = archival?.looks.length ?? 0
  const cals = (calendar?.connections ?? []).filter((c) => c.status !== 'disconnected')
  const anything = inboxes.length > 0 || igs.length > 0 || photos > 0 || cals.length > 0
  const member = previewMemberId ? `&member=${previewMemberId}` : ''
  const gmailHref = `/api/email/google/start?return=${encodeURIComponent('/me/welcome')}${member}`
  const igHref = `/api/instagram/start?return=${encodeURIComponent('/me/welcome')}${member}`
  const tour = () => { startTour(); router.push(MEMBER_HOME) }
  // Connecting the Mirror means opening /mirror/connect IN THE BROWSER THAT
  // HAS THE EXTENSION — inside the app that is Safari, so the app hands the
  // page to Safari itself (the same door YOU uses).
  const connectPath = `/mirror/connect${previewMemberId ? `?as=${previewMemberId}` : ''}`
  const connectHref = `${SITE}${connectPath}`
  function connectMirror() {
    if (inNativeApp()) { window.location.href = `x-safari-${connectHref}`; return }
    window.open(connectPath, '_blank', 'noopener')
  }
  async function copyConnectLink() {
    try { await navigator.clipboard.writeText(connectHref); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { /* she can type it */ }
  }

  const who = firstName ? `${firstName}, ` : ''
  const stepNo = phase === 'brands' ? 1 : phase === 'connect' ? 2 : 3

  // ── Phase one: the brands she loves ───────────────────────────────────────
  if (phase === 'brands') {
    return (
      <Stage key={stepNo} pictures={pictures} step={stepNo} preview={previewMemberId ? 'The brands she names herself · saving here is real' : null}
        title={firstName ? <>{firstName}, which of these feel like <span className="app-soft">you?</span></> : <>Which of these feel like <span className="app-soft">you?</span></>}
        sub="Choose every world you’d shop and all its brands are yours. The more you choose, the more Myra can find you."
        next={{ label: brandCount ? 'Continue' : null, onClick: () => setPhase('connect') }}
        skip={{ label: 'Skip for now', onClick: () => setPhase('connect') }}
      >
        <div className="app-card p-3 sm:p-6">
          <StyleWorlds testMemberId={previewMemberId} onChange={setBrandCount} />
        </div>
        <p className="text-center text-[15px] text-[#6B6F76] mt-5">You can change these any time in You.</p>
      </Stage>
    )
  }

  // ── Phase three: MYRA where she shops ─────────────────────────────────────
  if (phase === 'mirror') {
    const safari = native || iphone
    const step = (n: number, text: React.ReactNode) => (
      <li className="flex items-start gap-4">
        <span className="shrink-0 grid h-8 w-8 place-items-center rounded-full bg-[#0B0C0E] text-white text-[15px] font-semibold">{n}</span>
        <span className="app-body leading-snug pt-[3px]">{text}</span>
      </li>
    )
    return (
      <Stage key={stepNo} pictures={pictures} step={stepNo} preview={previewMemberId ? 'Myra where she shops · connecting here is real' : null}
        title={safari ? <>{who}put Myra in <span className="app-soft">Safari.</span></> : <>{who}take Myra where you <span className="app-soft">shop.</span></>}
        sub={native
          ? 'Myra Mirror came with this app. Turn it on once and every shop you open in Safari is in your order. It is how Myra gets to know you.'
          : safari
            ? 'Myra Mirror lives inside the Myra app. Install it, turn the extension on, and every shop you open in Safari is in your order.'
            : 'Add Myra Mirror to Chrome and every brand site you open is in your order — keep a piece, or ask what to wear with it, without leaving the shop.'}
        next={{ label: 'Show me around', onClick: tour }}
        skip={{ label: 'Skip for now', onClick: tour }}
      >
        <div className="app-card p-5 sm:p-8 space-y-6">
          {native ? (
            <>
              <ol className="space-y-4">
                {step(1, <>Open <strong className="font-semibold">Settings → Apps → Safari → Extensions</strong>.</>)}
                {step(2, <>Tap <strong className="font-semibold">MYRA Mirror</strong>. Turn it on, and set <strong className="font-semibold">All Websites</strong> to <strong className="font-semibold">Allow</strong>.</>)}
                {step(3, <>Come back here and tap <strong className="font-semibold">Connect Myra</strong>. It opens in Safari once, and Myra knows it is you.</>)}
              </ol>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={connectMirror} className="app-pill-dark">Connect Myra in Safari</button>
                <button type="button" onClick={copyConnectLink} className="app-pill">{copied ? 'Copied' : 'Copy the link'}</button>
              </div>
              <p className="text-[15px] text-[#6B6F76] [overflow-wrap:anywhere]">
                If Safari does not open, go to {connectHref.replace(/^https?:\/\//, '')} in Safari yourself.
              </p>
            </>
          ) : safari ? (
            <>
              <ol className="space-y-4">
                {step(1, <>Install the <strong className="font-semibold">Myra</strong> app. The Safari extension comes inside it.</>)}
                {step(2, <>Open <strong className="font-semibold">Settings → Apps → Safari → Extensions</strong>, tap <strong className="font-semibold">MYRA Mirror</strong>, turn it on and set <strong className="font-semibold">All Websites</strong> to <strong className="font-semibold">Allow</strong>.</>)}
                {step(3, <>Come back and tap <strong className="font-semibold">Connect Myra</strong> — once, and Myra knows it is you.</>)}
              </ol>
              <div className="flex flex-wrap items-center gap-3">
                {MIRROR_IOS_URL && <a href={MIRROR_IOS_URL} target="_blank" rel="noopener noreferrer" className="app-pill-dark">Get the Myra app</a>}
                <button type="button" onClick={connectMirror} className="app-pill">Connect Myra</button>
              </div>
            </>
          ) : (
            <>
              <ol className="space-y-4">
                {step(1, MIRROR_STORE_URL
                  ? <>Add <strong className="font-semibold">MYRA Mirror</strong> to Chrome.</>
                  : <>Add <strong className="font-semibold">MYRA Mirror</strong> to Chrome. It is nearly ready, and the link will be waiting in You.</>)}
                {step(2, <>Tap <strong className="font-semibold">Connect Myra</strong> — once, and Myra knows it is you.</>)}
                {step(3, <>Open any brand site. The pieces you would wear come first; save one for later, or tap it to style it.</>)}
              </ol>
              <div className="flex flex-wrap items-center gap-3">
                {MIRROR_STORE_URL && <a href={MIRROR_STORE_URL} target="_blank" rel="noopener noreferrer" className="app-pill-dark">Add Myra to Chrome</a>}
                <button type="button" onClick={connectMirror} className="app-pill">Connect Myra</button>
              </div>
              <p className="text-[15px] text-[#6B6F76]">On your iPhone, Myra Mirror comes inside the Myra app — Settings → Apps → Safari → Extensions.</p>
            </>
          )}
        </div>
      </Stage>
    )
  }

  // ── Phase two: connect your accounts ──────────────────────────────────────
  const igOn = igs.length > 0 || photos > 0
  return (
    <Stage key={stepNo} pictures={pictures} step={stepNo} preview={previewMemberId ? 'What she sees after making her login · connecting here is real' : null}
      title={<>{firstName ? `${firstName}, let Myra` : 'Let Myra'} see your <span className="app-soft">style.</span></>}
      sub="Connect one or more. Nothing is posted, and only order emails are read."
      next={{ label: anything ? 'Continue' : null, onClick: () => setPhase('mirror') }}
      skip={{ label: 'Skip for now', onClick: () => setPhase('mirror') }}
    >
      {msg && <p className="app-body text-center mb-4">{msg}</p>}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <ConnectCard icon={<InstagramIcon />} title="Instagram" line="Shows how you really dress" on={igOn}
          onClick={() => (archival?.instagramReady && !igs.length ? window.location.assign(igHref) : setIgImport(true))} />
        <ConnectCard icon={<MailIcon />} title="Gmail" line="Finds what you’ve already bought" on={inboxes.length > 0}
          onClick={() => (email?.gmailReady ? window.location.assign(gmailHref) : setMsg('Gmail connect is not switched on yet.'))} />
        <ConnectCard icon={<CalendarIcon />} title="Calendar" line="Plans outfits for what’s coming up" on={cals.length > 0}
          onClick={async () => { setMsg('Reading your calendar…'); setMsg(await connectAppleCalendar(previewMemberId)); await refresh() }} />
        <ConnectCard icon={<ImageIcon />} title={uploading ? 'Adding…' : 'Photos'} line="Outfits you love wearing" on={photos > 0} disabled={uploading}
          onClick={() => fileRef.current?.click()} />
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addPhotos(e.target.files)} />

      {(inboxes.length > 0 || cals.length > 0 || igs.length > 0) && (
        <p className="text-[15px] text-center text-[#4A4E57] mt-5">
          ✓ {[...igs.map((c) => (c.username ? `@${c.username}` : 'Instagram')), ...inboxes.map((c) => c.email), ...cals.map((c) => (c.provider === 'apple' ? 'Apple Calendar' : `${c.email} calendar`))].join(' · ')}
          {photos > 0 ? ` · ${photos} photo${photos === 1 ? '' : 's'}` : ''}
        </p>
      )}
      {email?.gmailReady && <GoogleReviewNote className="text-center max-w-[44em] mx-auto mt-5" />}
      {igImport && <InstagramImport testMemberId={previewMemberId} onClose={() => setIgImport(false)} onImported={() => { void refresh() }} />}
      <p className="text-center text-[15px] text-[#6B6F76] mt-5">You can connect these any time in your Dressing room.</p>
    </Stage>
  )
}

/** One account to connect: a black square with its mark, the name, one line of why. */
function ConnectCard({ icon, title, line, on, onClick, disabled }: { icon: React.ReactNode; title: string; line: string; on?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={title}
      className="app-card relative text-left p-4 sm:p-6 min-h-[150px] sm:min-h-[190px] flex flex-col transition-transform active:scale-[0.98] hover:bg-white disabled:opacity-60">
      <span className="grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-[14px] bg-[#0B0C0E] text-white [&_svg]:w-6 [&_svg]:h-6">{icon}</span>
      {on && <span className="absolute top-4 right-4 grid h-7 w-7 place-items-center rounded-full bg-[#0B0C0E] text-white text-[14px]" aria-label="Connected">✓</span>}
      <span className="mt-auto pt-5 text-[18px] sm:text-[21px] font-bold tracking-[-0.01em] text-[#0B0C0E]">{title}</span>
      <span className="mt-1 text-[15px] sm:text-[17px] leading-snug text-[#5B5F66]">{line}</span>
    </button>
  )
}

/**
 * Every step wears the same clothes: full screen over the rooms, a grid of
 * outfits MYRA shot on models fading into the pale ground, the step count, a
 * bold line with her name, then the work, then the way on.
 */
function Stage({ pictures, step, preview, title, sub, next, skip, children }: {
  pictures: string[]
  step: number
  preview: string | null
  title: React.ReactNode
  sub: string
  next: { label: string | null; onClick: () => void }
  skip: { label: string; onClick: () => void }
  children: React.ReactNode
}) {
  const tiles = pictures.slice(0, 6)
  // A new step starts at its top, not where she left the last one.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollTo({ top: 0 }) }, [step])
  return (
    <div ref={box} data-lenis-prevent className="myra-app fixed inset-0 z-[70] overflow-y-auto" style={{ background: "#E4E5E8" }}>
      {tiles.length > 0 && (
        <div aria-hidden className="absolute inset-x-0 top-0 h-[64vh] sm:h-[72vh] overflow-hidden pointer-events-none">
          <div className={`grid grid-cols-3 sm:grid-cols-6 sm:grid-rows-1 gap-[3px] h-full ${tiles.length > 3 ? 'grid-rows-2' : ''}`}>
            {tiles.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt="" className="w-full h-full min-h-0 object-cover object-top" />
            ))}
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(241,242,244,0.1)_0%,rgba(233,234,237,0.45)_40%,rgba(228,229,232,0.92)_72%,#E4E5E8_100%)]" />
        </div>
      )}
      <div className={`relative w-full max-w-[860px] mx-auto px-5 sm:px-8 pb-[calc(40px+env(safe-area-inset-bottom))] ${tiles.length ? 'pt-[38vh] sm:pt-[44vh]' : 'pt-[calc(48px+env(safe-area-inset-top))]'}`}>
        {preview && (
          <p className="text-center text-[15px] bg-[#7C838B] text-white py-2.5 px-4 rounded-full mb-5">Preview · {preview}</p>
        )}
        <p className="text-[15px] font-semibold text-[#4A4E57]">Step {step} of 3</p>
        <h1 className="app-h1 mt-2">{title}</h1>
        <p className="app-sub mt-3 max-w-[38em]">{sub}</p>
        <div className="mt-7">{children}</div>
        <div className="mt-8 flex flex-col items-center gap-4">
          {next.label && <button type="button" onClick={next.onClick} className="app-pill-dark w-full sm:w-auto sm:min-w-[280px]">{next.label}</button>}
          <button type="button" onClick={skip.onClick} className="text-[16px] font-medium text-[#0B0C0E] py-2">{skip.label}</button>
        </div>
      </div>
    </div>
  )
}

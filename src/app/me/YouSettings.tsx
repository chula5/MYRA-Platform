'use client'

// YOU — her own room for the things only she can tell MYRA: her name, her
// sizes, the colours she loves and won't wear, and the accounts she has
// connected (each one can be let go of here). Full width, big type, round pills.

import { inPhoneFrame } from '@/lib/phone-frame'
import { useEffect, useMemo, useState } from 'react'
import {
  loadMySettings, myAssistantLink, myAssistantLinkState, revokeMyAssistantLink, saveMySettings,
  type AssistantLinkState, type YouSettingsView, type YouSizes,
} from './settings-actions'
import { disconnectInbox } from './dressing-room/email-actions'
import { disconnectMyCalendar } from './dressing-room/calendar-actions'
import { disconnectArchivalInstagram } from './dressing-room/archival-actions'
import { earlyAccessSignOut } from '@/app/earlyaccess/actions'
import { clearNativeShareToken } from '@/components/me/NativeShareBridge'
import { COLOUR_SHADES, COLOUR_FAMILY_IDS, OCCASION_TYPES, SHAPE_PREFERENCES, PIECE_PREFERENCES } from '@/lib/pilot-stylist'
import { SIZE_CATEGORIES, ladderFor, type SizeCategory } from '@/lib/size-canonical'
import { MirrorLoading } from '@/components/ArchiveCard'
import BrandPicker from '@/components/me/BrandPicker'
import { deleteMyAccount } from './delete-account-actions'

const SIZE_LABEL: Record<SizeCategory, string> = { tops: 'Tops & dresses', bottoms: 'Trousers & skirts', outerwear: 'Coats & jackets', shoes: 'Shoes' }

// The MYRA Mirror extension: where each browser's "Add" button sends her. The
// Chrome one is the Web Store listing; the Safari one is the MYRA app on the
// App Store, because on iPhone the extension ships inside the app.
const MIRROR_CHROME_URL = process.env.NEXT_PUBLIC_MIRROR_STORE_URL ?? ''
const MIRROR_SAFARI_URL = process.env.NEXT_PUBLIC_MIRROR_SAFARI_URL ?? ''
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.myraassistant.co.uk').replace(/\/+$/, '')

/** True inside the MYRA iPhone app (the Capacitor shell), where the page is not in Safari. */
function inNativeApp(): boolean {
  if (typeof window === 'undefined') return false
  try { return !!(window as any).Capacitor?.isNativePlatform?.() } catch { return false }
}
/** Safari, or something pretending: the extension only lives in Safari on iPhone. */
function onIphone(): boolean {
  return typeof navigator !== 'undefined' && /iPhone|iPad/.test(navigator.userAgent)
}

const row = 'min-w-0 rounded-[24px] bg-white/85 shadow-[0_14px_32px_-24px_rgba(43,43,43,0.35)]'
const tile = 'flex min-w-[160px] flex-1 items-center gap-4 rounded-2xl bg-white px-4 py-4 shadow-[0_8px_16px_-12px_rgba(120,120,120,0.7)]'
const card = 'min-w-0 rounded-[28px] bg-white/80 shadow-[0_18px_40px_-24px_rgba(43,43,43,0.35)] p-6 sm:p-9'
const heading = 'text-[clamp(26px,1.7vw,40px)] text-[#3A3D42]'
const label = 'text-[clamp(20px,1.1vw,28px)] text-[#5B5F66]'
const field = 'w-full rounded-full bg-white px-6 py-4 text-[clamp(20px,1.1vw,28px)] text-[#3A3D42] shadow-[0_10px_18px_-12px_rgba(120,120,120,0.6)] outline-none border-2 border-transparent focus:border-[#C9C9C9]'
const pill = (on: boolean) =>
  `rounded-full px-5 py-2.5 text-[clamp(18px,1vw,24px)] transition-colors ${on ? 'bg-[#3A3D42] text-white' : 'bg-white text-[#5B5F66] hover:text-[#3A3D42] shadow-[0_8px_16px_-12px_rgba(120,120,120,0.7)]'}`

function ServiceMark({ service }: { service: 'safari' | 'chrome' | 'claude' | 'chatgpt' | 'gmail' | 'calendar' | 'instagram' | 'email' }) {
  const logos: Record<typeof service, string> = {
    // Kept in /public/logos: Simple Icons dropped OpenAI, and its Anthropic
    // mark is the company's, not Claude's.
    safari: '/logos/safari.svg',
    chrome: '/logos/chrome.svg',
    claude: '/logos/claude.svg',
    chatgpt: '/logos/chatgpt.svg',
    gmail: 'https://cdn.simpleicons.org/gmail/EA4335',
    calendar: 'https://cdn.simpleicons.org/googlecalendar/4285F4',
    instagram: 'https://cdn.simpleicons.org/instagram/E4405F',
    email: 'https://cdn.simpleicons.org/maildotru/6E6B65',
  }
  return <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white p-2 shadow-[0_2px_8px_rgba(43,43,43,0.12)]">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={logos[service]} alt={`${service} logo`} className="h-full w-full object-contain" /></span>
}

function when(iso: string | null) {
  if (!iso) return 'not yet'
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export default function YouSettings({ testMemberId, initial }: { testMemberId?: string; initial?: YouSettingsView }) {
  const [view, setView] = useState<YouSettingsView | null | undefined>(initial)
  const [name, setName] = useState(initial?.name ?? '')
  const [sizes, setSizes] = useState<Record<SizeCategory, YouSizes> | null>(initial?.sizes ?? null)
  const [secondHand, setSecondHand] = useState(initial?.acceptsSecondHand ?? false)
  const [loved, setLoved] = useState<string[]>(initial?.coloursLoved ?? [])
  const [avoided, setAvoided] = useState<string[]>(initial?.coloursAvoided ?? [])
  const [shapesLoved, setShapesLoved] = useState<string[]>(initial?.shapesLoved ?? [])
  const [shapesAvoided, setShapesAvoided] = useState<string[]>(initial?.shapesAvoided ?? [])
  const [typesLoved, setTypesLoved] = useState<string[]>(initial?.typesLoved ?? [])
  const [typesAvoided, setTypesAvoided] = useState<string[]>(initial?.typesAvoided ?? [])
  const [neverWears, setNeverWears] = useState(initial?.neverWears ?? '')
  const [occasions, setOccasions] = useState<string[]>(initial?.occasions ?? [])
  const [open, setOpen] = useState<string | null>(null)
  const [editingPreferences, setEditingPreferences] = useState<Record<'colours' | 'shapes' | 'pieces', boolean>>({ colours: false, shapes: false, pieces: false })
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // MYRA inside an assistant: one link she pastes into Claude or ChatGPT.
  const [link, setLink] = useState<{ url: string; days?: number } | null>(null)
  const [linkState, setLinkState] = useState<AssistantLinkState | null>(null)
  const [linkBusy, setLinkBusy] = useState(false)
  useEffect(() => { void myAssistantLinkState(testMemberId).then(setLinkState) }, [testMemberId])
  async function makeLink() {
    setLinkBusy(true)
    const r = await myAssistantLink(testMemberId)
    setLinkBusy(false)
    if (r.error || !r.url) { setNote(r.error ?? 'Could not make the link'); return }
    setLink({ url: r.url, days: r.days })
    setLinkState(await myAssistantLinkState(testMemberId))
    try { await navigator.clipboard.writeText(r.url) } catch { /* she can copy it herself */ }
  }
  async function turnLinkOff() {
    if (!window.confirm('Turn the link off? Claude and ChatGPT stop being able to ask MYRA anything.')) return
    setLinkBusy(true)
    const r = await revokeMyAssistantLink(testMemberId)
    setLinkBusy(false)
    if (r.error) { setNote(r.error); return }
    setLink(null)
    setLinkState(await myAssistantLinkState(testMemberId))
  }
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null)

  // MYRA in her browser: the Mirror extension. Connecting means opening
  // /mirror/connect IN THE BROWSER THAT HAS THE EXTENSION — inside the iPhone
  // app that is not Safari, so the app hands the page to Safari itself.
  const connectPath = `/mirror/connect${testMemberId ? `?as=${testMemberId}` : ''}`
  const [native, setNative] = useState(false)
  const [iphone, setIphone] = useState(false)
  const [copiedConnect, setCopiedConnect] = useState(false)
  // HER VIEW's iPhone frame reads as the iPhone (wording only: connect still
  // asks Capacitor, so the frame never tries to hand off to Safari).
  useEffect(() => { setNative(inNativeApp()); setIphone(onIphone() || inPhoneFrame()) }, [])
  function connectMirror() {
    if (native) { window.location.href = `x-safari-${SITE}${connectPath}`; return }
    window.open(connectPath, '_blank', 'noopener')
  }
  async function copyConnectLink() {
    try { await navigator.clipboard.writeText(`${SITE}${connectPath}`); setCopiedConnect(true); setTimeout(() => setCopiedConnect(false), 2500) } catch { /* she can type it */ }
  }

  const reset = (v: YouSettingsView) => {
    setName(v.name); setSizes(v.sizes); setSecondHand(v.acceptsSecondHand)
    setLoved(v.coloursLoved); setAvoided(v.coloursAvoided); setNeverWears(v.neverWears); setOccasions(v.occasions)
    setShapesLoved(v.shapesLoved); setShapesAvoided(v.shapesAvoided); setTypesLoved(v.typesLoved); setTypesAvoided(v.typesAvoided)
  }

  useEffect(() => {
    if (initial) return
    let live = true
    void loadMySettings(testMemberId).then((v) => { if (!live) return; setView(v); if (v) reset(v) })
    return () => { live = false }
  }, [testMemberId])

  const dirty = useMemo(() => !!view && (
    name !== view.name || secondHand !== view.acceptsSecondHand || neverWears !== view.neverWears ||
    JSON.stringify(sizes) !== JSON.stringify(view.sizes) ||
    JSON.stringify(occasions) !== JSON.stringify(view.occasions) ||
    JSON.stringify(loved) !== JSON.stringify(view.coloursLoved) || JSON.stringify(avoided) !== JSON.stringify(view.coloursAvoided) ||
    JSON.stringify(shapesLoved) !== JSON.stringify(view.shapesLoved) || JSON.stringify(shapesAvoided) !== JSON.stringify(view.shapesAvoided) ||
    JSON.stringify(typesLoved) !== JSON.stringify(view.typesLoved) || JSON.stringify(typesAvoided) !== JSON.stringify(view.typesAvoided)
  ), [view, name, sizes, secondHand, loved, avoided, neverWears, occasions, shapesLoved, shapesAvoided, typesLoved, typesAvoided])

  if (view === undefined) return <MirrorLoading label="Opening your settings" />
  if (view === null || !sizes) return <p className="px-6 sm:px-10 py-16 text-[24px] text-[#5B5F66]">Sign in to see your settings.</p>

  async function save() {
    setSaving(true); setNote(null)
    const r = await saveMySettings({ name, sizes: sizes!, acceptsSecondHand: secondHand, coloursLoved: loved, coloursAvoided: avoided, occasions, shapesLoved, shapesAvoided, typesLoved, typesAvoided, neverWears }, testMemberId)
    setSaving(false)
    if (r.error) { setNote(r.error); return }
    const fresh = await loadMySettings(testMemberId)
    if (fresh) { setView(fresh); reset(fresh) }
    setNote('Saved')
    setTimeout(() => setNote(null), 2500)
  }

  async function letGo(kind: 'inbox' | 'calendar' | 'instagram', id: string, what: string) {
    if (!window.confirm(`Disconnect ${what}? MYRA stops reading it straight away.`)) return
    setBusy(id)
    const r = kind === 'inbox' ? await disconnectInbox(id, testMemberId)
      : kind === 'calendar' ? await disconnectMyCalendar(id, testMemberId)
      : await disconnectArchivalInstagram(id, testMemberId)
    setBusy(null)
    if (r.error) { setNote(r.error); return }
    const fresh = await loadMySettings(testMemberId)
    if (fresh) setView(fresh)
  }

  const setSize = (c: SizeCategory, key: keyof YouSizes, v: string) =>
    setSizes((cur) => ({ ...cur!, [c]: { ...cur![c], [key]: v === '' ? null : Number(v) } }))

  const toggleLove = (id: string, setLovedList: (fn: (items: string[]) => string[]) => void, setAvoidedList: (fn: (items: string[]) => string[]) => void) => {
    setLovedList((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id])
    setAvoidedList((items) => items.filter((item) => item !== id))
  }
  const titleCase = (t: string) => t.toLowerCase().replace(/(^|\s|\/|-)\S/g, (m) => m.toUpperCase())
  const chip = (st: string) => `rounded-full px-5 py-2.5 text-[clamp(18px,1vw,24px)] transition-colors ${
    st === 'loved' ? 'bg-[#3A3D42] text-white' : st === 'avoided' ? 'bg-[#F3E3E3] text-[#9B3A3A] line-through' : 'bg-white text-[#5B5F66] shadow-[0_8px_16px_-12px_rgba(120,120,120,0.7)]'}`
  // Whole colour families she has (e.g. "black"), shown before the shades so saving never loses them.
  const families = COLOUR_FAMILY_IDS.filter((f) => loved.includes(f) || avoided.includes(f))

  const accounts = [
    ...view.inboxes.map((c) => ({ id: c.connection_id, kind: 'inbox' as const, service: c.provider === 'gmail' ? 'gmail' as const : 'email' as const, title: c.provider === 'gmail' ? 'Gmail' : 'Email', who: c.email, when: `read ${when(c.last_scanned_at)}` })),
    ...view.calendars.map((c) => ({ id: c.connection_id, kind: 'calendar' as const, service: 'calendar' as const, title: c.provider === 'apple' ? 'Apple Calendar' : 'Calendar', who: c.provider === 'apple' ? 'On this iPhone' : c.email, when: `checked ${when(c.last_synced_at)}` })),
    ...view.instagram.map((c) => ({ id: c.connection_id, kind: 'instagram' as const, service: 'instagram' as const, title: 'Instagram', who: c.username ? `@${c.username}` : 'Instagram', when: `synced ${when(c.last_synced_at)}` })),
  ]

  // Every section is a row she taps open (Chloe, 2026-12-02): one open at a
  // time, the rest folded to their title and a one-line summary.
  const fold = (id: string, title: React.ReactNode, summary: string | null, body: React.ReactNode, extra: { anchor?: string } = {}) => {
    const isOpen = open === id
    return (
      <section id={extra.anchor} className={`${row} scroll-mt-28`}>
        <button type="button" aria-expanded={isOpen} onClick={() => setOpen((o) => (o === id ? null : id))}
          className="w-full flex items-center justify-between gap-4 text-left px-5 sm:px-7 py-5">
          <span className="min-w-0">
            <span className="block text-[20px] sm:text-[24px] font-semibold tracking-[-0.01em] text-[#0B0C0E]">{title}</span>
            {summary && !isOpen && <span className="block mt-0.5 text-[15px] sm:text-[17px] text-[#6E7278] truncate">{summary}</span>}
          </span>
          <span aria-hidden className={`shrink-0 grid place-items-center w-9 h-9 rounded-full bg-[#F1F2F4] text-[20px] text-[#3A3D42] transition-transform ${isOpen ? 'rotate-90' : ''}`}>›</span>
        </button>
        {isOpen && <div className="px-5 sm:px-7 pb-7">{body}</div>}
      </section>
    )
  }
  const short = (list: string[], all: { id?: string; value?: string; label: string }[]) => {
    const names = list.map((x) => all.find((a) => (a.id ?? a.value) === x)?.label).filter(Boolean).map((l) => titleCase(String(l)))
    return names.length ? (names.length > 3 ? `${names.slice(0, 3).join(' · ')} +${names.length - 3}` : names.join(' · ')) : 'Not set yet'
  }
  const sizeSummary = SIZE_CATEGORIES.filter((c) => sizes[c].value != null)
    .map((c) => `${SIZE_LABEL[c].split(' ')[0]} ${sizes[c].value}${sizes[c].adjacent != null ? `/${sizes[c].adjacent}` : ''}`).join(' · ') || 'Not set yet'

  return (
    <div className="min-h-[80vh] px-5 sm:px-10 pt-6 pb-10 sm:pt-10 sm:pb-14">
      <div className="max-w-[860px] flex items-center justify-between gap-6 mb-6 sm:mb-8">
        <h1 className="app-h1">You</h1>
        <div className="flex items-center gap-3">
          {note && <span className="text-[16px] text-[#5B5F66]">{note}</span>}
          <button type="button" onClick={save} disabled={!dirty || saving}
            className={dirty ? 'app-pill-dark' : 'app-pill opacity-60'}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      <div className="max-w-[860px] flex flex-col gap-3">
        {fold('name', 'Your name', `${name || 'Not set'}${secondHand ? ' · pre-loved on' : ''}`, (
          <>
            <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
            <label className="mt-6 flex items-center justify-between gap-6 cursor-pointer">
              <span className={label}>Show me pre-loved and vintage pieces</span>
              <button type="button" role="switch" aria-checked={secondHand} onClick={() => setSecondHand((s) => !s)}
                className={`relative shrink-0 w-[64px] h-[36px] rounded-full transition-colors ${secondHand ? 'bg-[#3A3D42]' : 'bg-[#D9D9D6]'}`}>
                <span className={`absolute top-[4px] w-[28px] h-[28px] rounded-full bg-white shadow transition-all ${secondHand ? 'left-[32px]' : 'left-[4px]'}`} />
              </button>
            </label>
          </>
        ))}

        {fold('sizes', <>Your sizes <span className="text-[#7C838B] font-normal">(UK)</span></>, sizeSummary, (
          <div className="space-y-4">
            {SIZE_CATEGORIES.map((c) => (
              <div key={c} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3">
                <span className={`${label} col-span-2 sm:col-span-1`}>{SIZE_LABEL[c]}</span>
                <select aria-label={`${SIZE_LABEL[c]} size`} className={`${field} !w-full sm:!w-[132px] !px-5 !py-3`} value={sizes[c].value ?? ''} onChange={(e) => setSize(c, 'value', e.target.value)}>
                  <option value="">—</option>
                  {ladderFor(c).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <select aria-label={`${SIZE_LABEL[c]} — also wears`} className={`${field} !w-full sm:!w-[168px] !px-5 !py-3`} value={sizes[c].adjacent ?? ''} onChange={(e) => setSize(c, 'adjacent', e.target.value)} disabled={sizes[c].value == null}>
                  <option value="">or also…</option>
                  {ladderFor(c).filter((n) => n !== sizes[c].value).map((n) => <option key={n} value={n}>also {n}</option>)}
                </select>
              </div>
            ))}
          </div>
        ))}

        {/* Brands — her own list, and MYRA's read of it. Saves on its own as
            she goes (re-seeding her brand model is too slow for Save). It
            folds itself: its row opens with SELECT BRANDS. */}
        <BrandPicker testMemberId={testMemberId} />

        {/* What she dresses for — so MYRA never offers a school run to someone whose children are grown. */}
        {fold('occasions', 'What you dress for', short(occasions, OCCASION_TYPES as any), (
          <>
            <p className={label}>Tap the ones that are part of your life.</p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {OCCASION_TYPES.map((o) => {
                const on = occasions.includes(o.id)
                return (
                  <button key={o.id} type="button" aria-pressed={on}
                    onClick={() => setOccasions((cur) => (cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id]))}
                    className={chip(on ? 'loved' : 'none')}>
                    {titleCase(o.label)}
                  </button>
                )
              })}
            </div>
          </>
        ))}

        {fold('colours', 'Colours', `${short(loved, COLOUR_SHADES as any)}${neverWears ? ' · never: ' + neverWears : ''}`, (
          <>
            <div className="flex flex-wrap gap-2.5">
              {COLOUR_SHADES.map((s) => {
                const on = loved.includes(s.id)
                return (
                  <button key={s.id} type="button" onClick={() => toggleLove(s.id, setLoved, setAvoided)} aria-pressed={on} className={chip(on ? 'loved' : 'none')}>
                    {s.label.toLowerCase().replace(/(^|\s|\/)\S/g, (m) => m.toUpperCase())}
                  </button>
                )
              })}
            </div>
            <h3 className={`${label} mt-7`}>Anything you never wear</h3>
            <textarea className={`${field} !rounded-[24px] mt-3 min-h-[100px] resize-y myra-guide-text`} value={neverWears}
              onChange={(e) => setNeverWears(e.target.value)} placeholder="Crop tops, anything too tight on the arms…" />
          </>
        ))}

        {fold('shapes', 'Shapes', short(shapesLoved, SHAPE_PREFERENCES as any), (
          <div className="flex flex-wrap gap-2.5">
            {SHAPE_PREFERENCES.map((s) => {
              const on = shapesLoved.includes(s.id)
              return (
                <button key={s.id} type="button" onClick={() => toggleLove(s.id, setShapesLoved, setShapesAvoided)} aria-pressed={on} className={chip(on ? 'loved' : 'none')}>
                  {titleCase(s.label)}
                </button>
              )
            })}
          </div>
        ))}

        {fold('pieces', 'Pieces', short(typesLoved, PIECE_PREFERENCES as any), (
          <div className="flex flex-wrap gap-2.5">
            {PIECE_PREFERENCES.map((p) => {
              const on = typesLoved.includes(p.value)
              return (
                <button key={p.value} type="button" onClick={() => toggleLove(p.value, setTypesLoved, setTypesAvoided)} aria-pressed={on} className={chip(on ? 'loved' : 'none')}>
                  {titleCase(p.label)}
                </button>
              )
            })}
          </div>
        ))}

        {/* MYRA in her browser — the Mirror extension, Safari on her phone or Chrome on a laptop. */}
        {fold('mirror', 'MYRA in Safari and Chrome', view.mirror.connected ? 'Connected' : 'Shop in your own order', (
          <>
            <div className="flex flex-wrap gap-3">
              {MIRROR_SAFARI_URL ? <a href={MIRROR_SAFARI_URL} target="_blank" rel="noopener noreferrer" className={tile}><ServiceMark service="safari" /><span className={label}>Add in Safari</span></a>
                : <button type="button" onClick={connectMirror} className={`${tile} text-left`}><ServiceMark service="safari" /><span className={label}>Open in Safari</span></button>}
              {MIRROR_CHROME_URL ? <a href={MIRROR_CHROME_URL} target="_blank" rel="noopener noreferrer" className={tile}><ServiceMark service="chrome" /><span className={label}>Add in Chrome</span></a>
                : <button type="button" onClick={connectMirror} className={`${tile} text-left`}><ServiceMark service="chrome" /><span className={label}>Connect Chrome</span></button>}
              <button type="button" onClick={connectMirror} className="flex min-w-[160px] flex-1 items-center gap-4 rounded-2xl bg-[#3A3D42] px-4 py-4 text-left text-white"><span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-[#3A3D42]">✓</span><span className={label + ' !text-white'}>{view.mirror.connected ? 'Connected' : 'Connect MYRA'}</span></button>
            </div>
            <p className={`${label} myra-guide-text mt-4`}>iPhone: Settings → Apps → Safari → Extensions → MYRA Mirror. Then return here and connect it.</p>
            {(iphone || native) && (
              <p className={`${label} myra-guide-text mt-3 flex flex-wrap items-center gap-3`}>
                <span className="[overflow-wrap:anywhere]">Connect opens Safari. If it doesn&rsquo;t, open Safari yourself and go to {SITE.replace(/^https?:\/\//, '')}{connectPath}.</span>
                <button type="button" onClick={copyConnectLink} className="underline underline-offset-4 text-[#3A3D42]">{copiedConnect ? 'Copied' : 'Copy the link'}</button>
              </p>
            )}
          </>
        ), { anchor: 'mirror' })}

        {/* MYRA where she already talks — Claude, ChatGPT. */}
        {fold('assistant', 'MYRA in Claude or ChatGPT', linkState?.connected ? 'Connected' : 'Add MYRA where you chat', (
          <>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={makeLink} disabled={linkBusy} className={`${tile} text-left`}><ServiceMark service="claude" /><span className={label}>Open Claude</span></button>
              <button type="button" onClick={makeLink} disabled={linkBusy} className={`${tile} text-left`}><ServiceMark service="chatgpt" /><span className={label}>Open ChatGPT</span></button>
              {linkState?.connected && <button type="button" onClick={turnLinkOff} disabled={linkBusy} className={pill(false)}>Turn it off</button>}
            </div>
            <p className={`${label} myra-guide-text mt-4`}>Open Claude or ChatGPT → add a connector → paste your MYRA link.</p>
            {link ? <span className={`${label} mt-3 block`}>Copied. It works for {link.days ?? 30} days.</span> : null}
            {link && (
              <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()}
                className={`${field} mt-4 !text-[16px] myra-guide-text`} />
            )}
          </>
        ), { anchor: 'assistant' })}

        {fold('accounts', 'Connected accounts', accounts.length ? accounts.map((a) => a.title).join(' · ') : 'Nothing connected yet', (
          accounts.length ? (
            <ul className="divide-y divide-[#EDEDEA]">
              {accounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-4 py-4 flex-wrap">
                  <div className="min-w-0 flex items-center gap-4">
                    <ServiceMark service={a.service} />
                    <div className="min-w-0">
                      <p className="text-[18px] text-[#3A3D42]">{a.title}</p>
                      <p className="myra-guide-text text-[15px] text-[#5B5F66] truncate">{a.who} · {a.when}</p>
                    </div>
                  </div>
                  <button type="button" disabled={busy === a.id} onClick={() => letGo(a.kind, a.id, a.who)} className={pill(false)}>
                    {busy === a.id ? 'Disconnecting…' : 'Disconnect'}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className={label}>Connect your email or Instagram from your Dressing Room.</p>
          )
        ))}

        {/* In the app, signing out also forgets the share sheet's sign-in. */}
        {!view.test && (
          <form action={earlyAccessSignOut} onSubmit={() => { void clearNativeShareToken() }} className="mt-6 flex justify-end">
            <button type="submit" className="app-pill">Sign out</button>
          </form>
        )}
        {!view.test && <DeleteAccount />}
      </div>
    </div>
  )
}

/**
 * DELETE MY ACCOUNT — two taps, the second one says exactly what goes. Apple
 * requires it in the app for any account made there.
 */
function DeleteAccount() {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setBusy(true); setError(null)
    void clearNativeShareToken()
    try {
      const r = await deleteMyAccount()
      if (r?.error) { setError(r.error); setBusy(false) }
    } catch (e: any) {
      // redirect() after a successful delete arrives here as a navigation, not a failure.
      if (String(e?.digest ?? e?.message ?? '').includes('NEXT_REDIRECT')) throw e
      setError('Something stopped your account being deleted. Please try again.'); setBusy(false)
    }
  }
  return (
    <section className={`${card} mt-10`}>
      <h2 className={heading}>Delete your account</h2>
      {!asking ? (
        <div className="mt-4 flex items-center justify-between gap-4 flex-wrap">
          <p className={label}>Remove your login and everything MYRA keeps for you.</p>
          <button type="button" onClick={() => setAsking(true)} className={pill(false)}>Delete my account</button>
        </div>
      ) : (
        <div className="mt-4">
          <p className={label}>
            This deletes your login, your sizes and taste, your looks, saved pieces, wardrobe, chats and connected
            accounts. It cannot be undone.
          </p>
          <div className="mt-6 flex gap-3 flex-wrap justify-end">
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={pill(false)}>Keep my account</button>
            <button type="button" disabled={busy} onClick={go} className={pill(true)}>{busy ? 'Deleting…' : 'Yes, delete everything'}</button>
          </div>
        </div>
      )}
      {error && <p className={`${label} mt-4 text-[#9B2C2C]`}>{error}</p>}
    </section>
  )
}

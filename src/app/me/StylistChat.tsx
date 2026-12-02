'use client'
import { SparkleIcon } from '@/components/me/AppIcons'

// STYLIST LENS — MYRA's house of stylists. Live stylist conversations retain
// their existing server behaviour; the marketplace and creator are a local,
// interactive preview for the next version of the product.

import { useEffect, useRef, useState } from 'react'
import ComposedLookCard from '@/components/me/ComposedLookCard'
import MicButton from '@/components/me/MicButton'
import WaysToWear from '@/components/me/WaysToWear'
import type { ItemAnswer } from '@/lib/mcp/myra-tools'
import type { ChatFocus } from '@/lib/stylist-chat'
import FallbackImage from '@/components/FallbackImage'
import {
  askMyraForOutfits, listChatStylists, loadStylistThread,
  type ChatStylist, type ChatMessage,
} from './stylist-chat-actions'

type Face = 'round' | 'oval' | 'triangle' | 'diamond' | 'rectangle'
type Glasses = 'round-white' | 'oval-brown' | 'square-tortoise' | 'cat-eye' | 'oval-black' | 'white-black' | 'zebra-square' | 'black-cateye'
type GlassesColour = 'cream' | 'tortoise' | 'black' | 'cherry' | 'cobalt' | 'lime'
type Hair = 'bob' | 'long' | 'up'
type PreviewStylist = { id: string; name: string; tagline: string; face: Face; glasses: Glasses; glassesColour: GlassesColour; hair: Hair; custom?: boolean }
type ActiveChat =
  | { kind: 'live'; stylist: ChatStylist }
  | { kind: 'general'; preview: PreviewStylist }
  | { kind: 'custom'; preview: PreviewStylist }

const TURN_TIMEOUT_MS = 115_000

const QUICK = [
  { label: 'Dinner', ask: 'What would you put me in for dinner?' },
  { label: 'Work', ask: 'Dress me for a working day.' },
  { label: 'Weekend', ask: 'Something for the weekend, please.' },
  { label: 'A coat', ask: 'Find me a coat.' },
]
const QUICK_CHIEF = [
  { label: 'Who should dress me?', ask: 'Who should dress me, and why?' },
  { label: 'My style', ask: 'What have you read about my style so far?' },
]

const AVATAR_PRESETS: Record<string, Pick<PreviewStylist, 'face' | 'glasses' | 'glassesColour' | 'hair'>> = {
  sciura: { face: 'oval', glasses: 'cat-eye', glassesColour: 'black', hair: 'up' },
  'scandi-mum': { face: 'round', glasses: 'square-tortoise', glassesColour: 'tortoise', hair: 'bob' },
  'the bohemian': { face: 'round', glasses: 'round-white', glassesColour: 'cream', hair: 'long' },
  americana: { face: 'oval', glasses: 'oval-brown', glassesColour: 'tortoise', hair: 'long' },
  'the parisienne': { face: 'diamond', glasses: 'cat-eye', glassesColour: 'cherry', hair: 'bob' },
  'the gen z girl': { face: 'rectangle', glasses: 'oval-black', glassesColour: 'black', hair: 'long' },
  'the archivist': { face: 'oval', glasses: 'square-tortoise', glassesColour: 'tortoise', hair: 'up' },
  'the corporate girl': { face: 'rectangle', glasses: 'square-tortoise', glassesColour: 'black', hair: 'up' },
  mila: { face: 'triangle', glasses: 'square-tortoise', glassesColour: 'tortoise', hair: 'long' },
}
const DEFAULT_AVATAR = { face: 'oval' as Face, glasses: 'cat-eye' as Glasses, glassesColour: 'black' as GlassesColour, hair: 'bob' as Hair }
const GENERAL: PreviewStylist = { id: 'myra-search', name: 'Ask MYRA', tagline: 'A fresh search, without a named stylist', face: 'round', glasses: 'round-white', glassesColour: 'cream', hair: 'long' }
const FACE_OPTIONS: { value: Face; label: string }[] = [
  { value: 'round', label: 'Round' }, { value: 'oval', label: 'Oval' }, { value: 'triangle', label: 'Inverted triangle' },
  { value: 'diamond', label: 'Diamond' }, { value: 'rectangle', label: 'Rectangle' },
]
const GLASSES_OPTIONS: { value: Glasses; label: string }[] = [
  { value: 'white-black', label: 'White with black rims' }, { value: 'zebra-square', label: 'Zebra square' },
  { value: 'black-cateye', label: 'Black cat-eye' }, { value: 'round-white', label: 'Big white round' },
  { value: 'oval-brown', label: 'Thin brown oval' }, { value: 'square-tortoise', label: 'Tortoise square' },
  { value: 'cat-eye', label: 'Cat-eye' }, { value: 'oval-black', label: 'Black wrap oval' },
]
const GLASSES_COLOURS: { value: GlassesColour; label: string; swatch: string }[] = [
  { value: 'cream', label: 'Cream', swatch: '#F5F0E6' }, { value: 'tortoise', label: 'Tortoise', swatch: '#72472D' },
  { value: 'black', label: 'Black', swatch: '#171416' }, { value: 'cherry', label: 'Cherry', swatch: '#A7373C' },
  { value: 'cobalt', label: 'Cobalt', swatch: '#2455A6' }, { value: 'lime', label: 'Lime', swatch: '#A8BE3B' },
]

function avatarFor(s: ChatStylist): PreviewStylist {
  const preset = AVATAR_PRESETS[s.name.toLowerCase()] ?? DEFAULT_AVATAR
  return { id: s.stylist_id, name: s.name, tagline: s.chief ? 'Chief stylist, routes every look' : s.tagline, ...preset }
}

export default function StylistChat({ asMemberId }: { asMemberId?: string }) {
  const [open, setOpen] = useState(false)
  const [stylists, setStylists] = useState<ChatStylist[]>([])
  const [memberName, setMemberName] = useState('')
  const [test, setTest] = useState(false)
  const [active, setActive] = useState<ActiveChat | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [previewThreads, setPreviewThreads] = useState<Record<string, ChatMessage[]>>({})
  const [customStylists, setCustomStylists] = useState<PreviewStylist[]>([])
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [creatorName, setCreatorName] = useState('')
  const [creatorView, setCreatorView] = useState('')
  const [face, setFace] = useState<Face>('round')
  const [glasses, setGlasses] = useState<Glasses>('round-white')
  const [glassesColour, setGlassesColour] = useState<GlassesColour>('cream')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // What to send again when a turn failed (her words are already on screen).
  const [retry, setRetry] = useState<string | null>(null)
  // The piece she last opened from a reply: "style it" means this one.
  const focus = useRef<ChatFocus | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open || stylists.length) return
    listChatStylists(asMemberId).then((r) => {
      setStylists(r.stylists); setMemberName(r.memberName); setTest(r.test)
      if (r.error) setError(r.error)
    })
  }, [open, stylists.length, asMemberId])

  useEffect(() => {
    setMessages([]); setError(null); setRetry(null); focus.current = null
    if (!active || active.kind !== 'live') return
    loadStylistThread(active.stylist.stylist_id, asMemberId).then((r) => { setMessages(r.messages); if (r.error) setError(r.error) })
  }, [active, asMemberId])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [messages, previewThreads, busy])

  const liveAvatars = stylists.map(avatarFor)
  const selectedPreview = active?.kind === 'live' ? avatarFor(active.stylist) : active?.preview ?? null
  const shownMessages = active?.kind === 'live'
    ? messages
    : active ? (previewThreads[active.preview.id] ?? []) : []
  const activeName = active?.kind === 'live' ? active.stylist.name : active?.preview.name ?? ''
  const quick = active?.kind === 'live' && active.stylist.chief ? QUICK_CHIEF : QUICK

  function startGeneral() {
    setCreatorOpen(false)
    setActive({ kind: 'general', preview: GENERAL })
  }

  function createPreview() {
    const preview: PreviewStylist = {
      id: `custom-${Date.now()}`,
      name: creatorName.trim() || 'New stylist',
      tagline: creatorView.trim() || 'A point of view made by you',
      face, glasses, glassesColour, hair: 'bob', custom: true,
    }
    setCustomStylists((current) => [...current, preview])
    setCreatorOpen(false)
    setCreatorName(''); setCreatorView('')
    setActive({ kind: 'custom', preview })
  }

  // A turn never hangs: it has its own route, gives up after TURN_TIMEOUT_MS,
  // and any failure says so in a line with TRY AGAIN (2026-12-02: the drawer
  // sat on "thinking…" for good when the page's function was cut off).
  async function send(text: string, again = false) {
    if (!active || busy) return
    const body = text.trim()
    if (!body) return
    setDraft(''); setError(null); setRetry(null)
    const mine: ChatMessage = { message_id: `m-${Date.now()}`, role: 'member', body, created_at: new Date().toISOString() }
    if (active.kind === 'custom') {
      const reply: ChatMessage = {
        message_id: `preview-${Date.now()}`, role: 'stylist', created_at: new Date().toISOString(),
        body: `I would begin with the point of view you gave me: ${active.preview.tagline.toLowerCase()}. Tell me where you are going.`,
      }
      setPreviewThreads((current) => ({
        ...current,
        [active.preview.id]: [...(current[active.preview.id] ?? []), mine, reply],
      }))
      return
    }
    const failed = (why?: string) => { setError(why ?? `${activeName} couldn't answer just now.`); setRetry(body) }
    if (active.kind === 'general') {
      if (!again) setPreviewThreads((current) => ({ ...current, [active.preview.id]: [...(current[active.preview.id] ?? []), mine] }))
      setBusy(true)
      try {
        const r = await askMyraForOutfits(body, asMemberId)
        if (r.error || !r.reply) { failed(r.error); return }
        setPreviewThreads((current) => ({ ...current, [active.preview.id]: [...(current[active.preview.id] ?? []), r.reply!] }))
      } catch { failed() } finally { setBusy(false) }
      return
    }
    const past = again ? messages.slice(0, -1) : messages
    const history = past.map((m) => ({
      role: m.role, body: m.body,
      items: (m.items ?? []).slice(0, 12),
      looks: (m.looks ?? []).slice(0, 4),
    }))
    if (!again) setMessages((current) => [...current, mine])
    setBusy(true)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TURN_TIMEOUT_MS)
    try {
      const res = await fetch('/api/me/stylist-chat', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ stylistId: active.stylist.stylist_id, message: body, history, asMemberId, focus: focus.current }),
      })
      const r = (await res.json().catch(() => ({}))) as { reply?: ChatMessage; error?: string }
      if (r.error || !r.reply) { failed(r.error); return }
      setMessages((current) => [...current, r.reply!])
    } catch {
      failed(ctrl.signal.aborted ? `${activeName} is taking too long. Try again?` : undefined)
    } finally {
      clearTimeout(timer); setBusy(false)
    }
  }

  return (
    <>
      {!open && <button onClick={() => setOpen(true)} aria-label="Talk to a stylist" className="app-pill fixed right-4 bottom-[calc(80px+env(safe-area-inset-bottom))] sm:right-8 sm:bottom-8 z-[56] !p-1 sm:!pl-2 sm:!pr-6 sm:!py-2.5 !text-[16px] sm:!text-[18px]">
        {/* A round button on a phone so it never sits on the room's words; the word comes back on a desktop. */}
        <span className="w-11 h-11 sm:w-10 sm:h-10 rounded-full bg-[#0B0C0E] text-white flex items-center justify-center"><SparkleIcon className="w-[18px] h-[18px]" /></span><span className="hidden sm:inline">Stylist</span>
      </button>}

      <aside className={`fixed right-0 top-0 h-full z-[57] w-[min(1100px,96vw)] myra-pearl shadow-[-8px_0_32px_rgba(43,43,43,0.16)] border-l border-[rgba(43,43,43,0.14)] flex flex-col transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full pointer-events-none'}`}>
        <header className="border-b border-[rgba(43,43,43,0.14)] px-6 sm:px-8 pt-[calc(24px+env(safe-area-inset-top,0px))] pb-5 flex items-start justify-between gap-4 flex-shrink-0">
          <div>
            {active || creatorOpen ? <button onClick={() => { setActive(null); setCreatorOpen(false) }} className="app-sub !text-[15px] hover:text-[#0B0C0E] mb-1">← Your stylists</button> : <p className="app-sub !text-[15px] mb-1">MYRA</p>}
            <p className="app-h2">{creatorOpen ? 'Create a stylist' : active ? activeName : 'Your stylists'}</p>
          </div>
          <button onClick={() => setOpen(false)} aria-label="Close" className="app-circle shrink-0 text-[26px] leading-none">×</button>
        </header>

        {creatorOpen ? <Creator face={face} glasses={glasses} glassesColour={glassesColour} name={creatorName} view={creatorView} onFace={setFace} onGlasses={setGlasses} onGlassesColour={setGlassesColour} onName={setCreatorName} onView={setCreatorView} onCreate={createPreview} />
          : active ? <ChatView active={active} avatar={selectedPreview!} messages={shownMessages} busy={busy} error={error} draft={draft} quick={quick} test={test} onDraft={setDraft} onSend={(t) => send(t)} onRetry={retry ? () => send(retry, true) : null} onFocus={(p) => { focus.current = p }} scroller={scroller} />
          : <LensHome memberName={memberName} stylists={liveAvatars} customStylists={customStylists} error={error} onLive={(id) => { const stylist = stylists.find((s) => s.stylist_id === id); if (stylist) setActive({ kind: 'live', stylist }) }} onGeneral={startGeneral} onCustom={(preview) => setActive({ kind: 'custom', preview })} onCreator={() => setCreatorOpen(true)} />}
      </aside>
    </>
  )
}

function LensHome({ memberName, stylists, customStylists, error, onLive, onGeneral, onCustom, onCreator }: { memberName: string; stylists: PreviewStylist[]; customStylists: PreviewStylist[]; error: string | null; onLive: (id: string) => void; onGeneral: () => void; onCustom: (s: PreviewStylist) => void; onCreator: () => void }) {
  const chats = [...stylists.slice(0, 4), ...customStylists]
  return <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[240px_1fr]">
    <nav className="border-b md:border-b-0 md:border-r border-[rgba(43,43,43,0.14)] px-5 py-5 overflow-y-auto">
      <div className="flex items-center justify-between mb-4"><p className="app-sub">Your chats</p><button onClick={onGeneral} aria-label="New chat" className="w-8 h-8 rounded-full border border-[#2B2B2B] text-[24px] leading-none hover:bg-[#2B2B2B] hover:text-white">+</button></div>
      <button onClick={onGeneral} className="w-full text-left rounded-2xl bg-[#2B2B2B] text-white px-4 py-4 mb-5 hover:bg-[#0A0A0A]"><span className="block text-[17px] font-semibold">New chat</span><span className="myra-guide-text normal-case block text-[15px] mt-1 opacity-75">Search with MYRA</span></button>
      <div className="space-y-1">{chats.map((s) => <button key={s.id} onClick={() => s.custom ? onCustom(s) : onLive(s.id)} className="w-full flex items-center gap-3 text-left rounded-xl px-2 py-2 hover:bg-white/80"><span className="min-w-0"><span className="block truncate text-[15px] tracking-[0.07em] text-[#0A0A0A]">{s.name}</span><span className="myra-guide-text normal-case block truncate text-[14px] text-[#7C838B]">{s.custom ? 'Your new stylist' : 'Start a conversation'}</span></span></button>)}</div>
    </nav>
    <section className="overflow-y-auto px-6 sm:px-8 py-7">
      <p className="myra-guide-text normal-case text-[23px] sm:text-[27px] text-[#2B2B2B] mb-2">{memberName ? `${memberName.split(' ')[0]}, meet your stylists.` : 'Meet your stylists.'}</p>
      <p className="myra-guide-text normal-case text-[17px] sm:text-[20px] text-[#7C838B] mb-7">Each has her own eye. Choose one, or make a new point of view for yourself.</p>
      {error && <p className="myra-guide-text normal-case text-[18px] text-[#B83A3A] mb-4">{error}</p>}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">{stylists.map((s) => <StylistCard key={s.id} s={s} onClick={() => onLive(s.id)} />)}{customStylists.map((s) => <StylistCard key={s.id} s={s} onClick={() => onCustom(s)} />)}<button onClick={onCreator} className="min-h-[120px] rounded-[24px] border border-dashed border-[rgba(43,43,43,0.45)] flex flex-col items-center justify-center gap-3 text-[#2B2B2B] hover:bg-white/70"><span className="w-12 h-12 rounded-full border border-current flex items-center justify-center text-[34px] font-normal">+</span><span className="text-[16px] tracking-[0.11em]">CREATE A STYLIST</span></button></div>
    </section>
  </div>
}

// A stylist is her type in words — no drawn portrait (Chloe, 2026-11-19: the
// little people looked odd in the pop-out chat).
function StylistCard({ s, onClick }: { s: PreviewStylist; onClick: () => void }) { return <button onClick={onClick} className="min-h-[120px] text-left rounded-[24px] bg-white/80 border border-[rgba(43,43,43,0.12)] px-5 py-5 hover:bg-white hover:border-[#2B2B2B] transition-colors focus:outline-none focus:border-[#2B2B2B]"><p className="text-[17px] sm:text-[19px] font-semibold text-[#0A0A0A]">{s.name}</p><p className="myra-guide-text normal-case text-[15px] sm:text-[17px] text-[#7C838B] mt-1.5 leading-snug">{s.tagline}</p>{s.custom && <span className="inline-block mt-3 text-[12px] tracking-[0.1em] text-[#7C838B]">YOUR PREVIEW</span>}</button> }

function Creator({ face, glasses, glassesColour, name, view, onFace, onGlasses, onGlassesColour, onName, onView, onCreate }: { face: Face; glasses: Glasses; glassesColour: GlassesColour; name: string; view: string; onFace: (x: Face) => void; onGlasses: (x: Glasses) => void; onGlassesColour: (x: GlassesColour) => void; onName: (x: string) => void; onView: (x: string) => void; onCreate: () => void }) {
  const preview: PreviewStylist = { id: 'preview', name: name || 'Your stylist', tagline: view || 'A point of view made by you', face, glasses, glassesColour, hair: 'bob' }
  return <div className="flex-1 overflow-y-auto px-6 sm:px-10 py-7 grid lg:grid-cols-[minmax(0,1fr)_280px] gap-10"><section>
    <p className="app-sub mb-7">Make your stylist</p>
    <label className="block text-[16px] font-semibold mb-3">Name your stylist</label>
    <input value={name} onChange={(e) => onName(e.target.value)} placeholder="E.G. SUNDAY GIRL" className="w-full bg-white border border-[rgba(43,43,43,0.25)] rounded-full px-6 py-4 text-[18px] text-[#2B2B2B] focus:outline-none" />
    <label className="block text-[16px] font-semibold mt-6 mb-3">Her point of view</label>
    <textarea value={view} onChange={(e) => onView(e.target.value)} placeholder="A few words about how she dresses you" className="myra-guide-text normal-case w-full min-h-[90px] bg-white border border-[rgba(43,43,43,0.25)] rounded-2xl px-5 py-4 text-[18px] text-[#2B2B2B] focus:outline-none resize-none" />
    <button onClick={onCreate} className="mt-7 app-pill-dark">Create preview</button>
  </section><aside className="rounded-[28px] bg-white/70 p-7 flex flex-col items-center justify-center min-h-[300px] h-fit sticky top-4"><p className="app-sub mb-5">Live preview</p><p className="text-[20px] font-semibold text-center">{preview.name}</p><p className="myra-guide-text normal-case text-[16px] text-[#7C838B] text-center mt-2">{preview.tagline}</p></aside></div>
}

function ChatView({ active, avatar, messages, busy, error, draft, quick, test, onDraft, onSend, onRetry, onFocus, scroller }: { active: ActiveChat; avatar: PreviewStylist; messages: ChatMessage[]; busy: boolean; error: string | null; draft: string; quick: typeof QUICK; test: boolean; onDraft: (x: string) => void; onSend: (x: string) => void; onRetry: (() => void) | null; onFocus: (p: ChatFocus) => void; scroller: React.RefObject<HTMLDivElement> }) {
  const chief = active.kind === 'live' && active.stylist.chief
  const intro = active.kind === 'general' ? 'Search for an outfit, a piece, or a direction. This preview starts fresh and is not attached to a named stylist.' : active.kind === 'custom' ? `This is a preview of ${avatar.name}. Try the voice and direction you have created.` : chief ? 'Ask me who should dress you. I read your pictures, your dressing room and your brands, and I say who.' : 'Tell me where you are going, or what you want to wear, and I will dress you my way.'
  return <><div ref={scroller} data-lenis-prevent className="flex-1 overflow-y-auto px-6 sm:px-8 py-6"><div className="mb-7"><p className="myra-guide-text normal-case text-[19px] sm:text-[22px] text-[#55534E] leading-snug">{avatar.tagline}</p></div>{!messages.length && !busy && <p className="myra-guide-text normal-case text-[21px] sm:text-[25px] text-[#55534E] max-w-xl">{intro}</p>}<div className="space-y-5">{messages.map((m) => <Bubble key={m.message_id} m={m} name={avatar.name} onOpen={onFocus} />)}{busy && <p className="myra-guide-text normal-case text-[20px] text-[#A8A8A4]">{avatar.name} is thinking…</p>}{error && <div className="flex items-center gap-3 flex-wrap"><p className="text-[17px] text-[#5B5F66]">{error}</p>{onRetry && <button type="button" onClick={onRetry} disabled={busy} className="app-pill !py-2 !px-4 !text-[15px]">Try again</button>}</div>}</div></div><div className="border-t border-[rgba(43,43,43,0.14)] px-6 sm:px-8 pt-4 pb-6 flex-shrink-0 myra-pearl"><div className="flex gap-2 overflow-x-auto pb-3">{quick.map((q) => <button key={q.label} onClick={() => onSend(q.ask)} disabled={busy} className="app-chip !text-[15px] disabled:opacity-50">{q.label}</button>)}</div><form data-journey-form="chat" onSubmit={(e) => { e.preventDefault(); onSend(draft) }} className="flex items-center gap-2"><input value={draft} onChange={(e) => onDraft(e.target.value)} placeholder={`Ask ${avatar.name}…`} className="myra-guide-text normal-case flex-1 min-w-0 bg-white border border-[rgba(43,43,43,0.25)] rounded-full px-6 py-4 text-[19px] text-[#2B2B2B] placeholder:text-[#A8A8A4] focus:outline-none" />{/* Speak instead: the words show as she says them and go when she stops. */}<MicButton onText={(t, final) => { onDraft(t); if (final && t.trim() && !busy) onSend(t) }} /><button type="submit" disabled={busy || !draft.trim()} aria-label="Send" className="w-14 h-14 rounded-full bg-[#2B2B2B] text-white flex items-center justify-center hover:bg-[#0A0A0A] disabled:opacity-40"><SendIcon className="w-6 h-6" /></button></form>{test && <p className="text-[14px] text-[#7C838B] mt-3">Testing as her — nothing is kept</p>}</div></>
}

function Bubble({ m, name, onOpen }: { m: ChatMessage; name: string; onOpen: (p: ChatFocus) => void }) {
  const mine = m.role === 'member'
  // A piece she taps opens in the mirror (its pictures, outfits, her avatar, VIEW ON SITE) — not the shop.
  const [opened, setOpened] = useState<ItemAnswer | null>(null)
  return <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[92%] ${mine ? '' : 'w-full'}`}>{!mine && <p className="text-[14px] font-semibold text-[#5B5F66] mb-1">{name}</p>}<p className={`myra-guide-text normal-case text-[19px] sm:text-[22px] leading-relaxed whitespace-pre-wrap rounded-[22px] px-6 py-4 ${mine ? 'bg-[#2B2B2B] text-white' : 'bg-white/85 text-[#2B2B2B] shadow-[0_2px_14px_rgba(43,43,43,0.08)]'}`}>{m.body}</p>{!!m.looks?.length && <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">{m.looks.map((l) => <ComposedLookCard key={l.look_id} look={l as any} />)}</div>}{!!m.items?.length && <div className="grid grid-cols-3 lg:grid-cols-4 gap-4 mt-5">{m.items.map((it) => <button type="button" key={it.item_id} onClick={() => { setOpened(it); onOpen({ item_id: it.item_id, name: it.name, brand: it.brand }) }} aria-label={`Open ${it.name}`} className="text-left bg-white/85 rounded-[12px] overflow-hidden shadow-[0_2px_14px_rgba(43,43,43,0.08)]"><div className="relative aspect-[3/4] bg-white">{it.image_url && <FallbackImage src={it.image_url} thumbWidth={300} alt={it.name} className="absolute inset-0 w-full h-full object-cover" />}</div><div className="px-2 py-2"><p className="text-[14px] font-semibold text-[#0A0A0A] truncate">{it.brand}</p><p className="myra-guide-text normal-case text-[16px] text-[#55534E] leading-snug line-clamp-2">{it.name}</p></div></button>)}</div>}{opened && <WaysToWear itemId={opened.item_id} piece={{ item_id: opened.item_id, product_name: opened.name, brand: opened.brand, image_url: opened.image_url, url: opened.url, price_gbp: opened.price_gbp }} autoStart={false} startLabel="Build outfits with it" onClose={() => setOpened(null)} />}</div></div>
}

function SpeechIcon({ className }: { className?: string }) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M4 5.5h16v10H9l-5 4v-4H4z" /></svg> }
function SendIcon({ className }: { className?: string }) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M4 12h15M13 6l6 6-6 6" /></svg> }

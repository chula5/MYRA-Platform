'use client'

// ALISON'S PAGE.
//
// Built to mirror the feed she already knows rather than to be a new thing:
// MYRA at the top, a search, the occasion grid with each name in white over a
// live look, and the same white actions over every card. What differs is only
// what it is made of — her looks, her verdicts, her stylist — not how it
// behaves.
//
// Less on screen at rest. The page opens on occasions and what she has loved;
// the grid of everything is one tap inside an occasion, the way the feed does
// it. Explore Styles searches her own looks rather than composing, because a
// client browsing should not have to wait for a stylist.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createPortal } from 'react-dom'
import ClientWardrobe from './ClientWardrobe'
import { moreLooks, tidyLooks, myRequests, reactToLook, requestLooks, savedWhileBrowsing, searchStudioLooks, type ClientView, type ClientLook, type ClientLookItem, type BrowsedPiece, type ClientInspiration } from './actions'
import ComposedLookCard from '@/components/me/ComposedLookCard'
import type { StudioLook } from '@/lib/studio-looks'
import { CLIENT_OCCASIONS, askKindForEvent, whereFor, ASK_KINDS, askKindFromWords, askWhenFor, askClimateFromWords, askFollowUp } from '@/lib/client-occasions'
import { lookSimilarity, relatedLooks, looksWearing } from '@/lib/look-similarity'
import FallbackImage from '@/components/FallbackImage'
import Hotspot from '@/components/hotspot/Hotspot'
import ShopTheLookOverlay from '@/components/source-panel/ShopTheLookOverlay'
import { getSavedItemIds, toggleSaveItem } from '@/app/edit/save-actions'
import type { Item, Brand, ItemType } from '@/types/database'
import { ArrowIcon, CloseIcon, PlusIcon, BackIcon, SearchIcon } from '@/components/me/AppIcons'
import OutfitDetailClient from '@/app/outfit/[id]/OutfitDetailClient'
import WaysToWear from '@/components/me/WaysToWear'
import { noticePieces } from '@/app/me/ways/actions'
import StyleOutfit from '@/components/me/StyleOutfit'
import AppleCalendarConnect from '@/components/me/AppleCalendarConnect'
import ShareWithFriend from '@/components/me/ShareWithFriend'
import InspirationToOutfit from '@/components/me/InspirationToOutfit'
import type { OutfitWithItems } from '@/types/database'
import { previewAskForMember, rescoreAskLook, type AskPreviewResult } from '@/app/admin/private-stylist/confidence-actions'
import { keepAskPreview, askPreviewAlternates } from '@/app/admin/private-stylist/actions.gated'
import type { AskSwapOption, AskLookEdits } from '@/app/admin/private-stylist/actions'
import { PICKER_COLOURS, PICKER_TYPES } from '@/components/admin/ItemPickerModal'
import { loadCalendarPanel, syncMyCalendar, planMyEvent, type CalendarPanelView } from '@/app/me/dressing-room/calendar-actions'
import { useScrollTo } from '@/lib/smooth-scroll'
import { journeySignal } from '@/lib/journey'

// The feed's section heading pair, so her page reads at the feed's scale.
function SectionHead({ label, note, heart = false, onSeeAll }: { label: string; note?: string; heart?: boolean; onSeeAll?: () => void }) {
  return (
    <div className="flex items-end justify-between gap-4 mb-4">
      <div className="min-w-0">
        <h2 className="app-h2 inline-flex items-center gap-2">
          {heart && <span className="text-[#0B0C0E]" aria-hidden>♥</span>}
          {label}
        </h2>
        {note && <p className="app-sub mt-1">{note}</p>}
      </div>
      {onSeeAll && <button type="button" onClick={onSeeAll} className="app-link shrink-0 mb-1">See all</button>}
    </div>
  )
}

/** An ask's occasion and an occasion row's label name the same thing ("Dinner or drinks" / "Dinners and drinks"). */
function sameOccasion(a: string, b: string) {
  const k = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter((w) => w.length > 2 && !['and', 'the', 'for'].includes(w)).map((w) => w.replace(/s$/, ''))
  const A = k(a), B = k(b)
  return !!A.length && !!B.length && (A[0] === B[0] || A.some((w) => B.includes(w)))
}

const LOOK_GRID = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'

const REASONS = [
  { id: 'not_my_style', label: 'Not my style' },
  { id: 'wrong_occasion', label: 'Wrong for the occasion' },
  { id: 'too_expensive', label: 'Too expensive' },
  { id: 'owned_similar', label: 'I have something like it' },
  { id: 'fit_concern', label: 'Not sure it would fit' },
  { id: 'colour', label: 'The colour' },
  { id: 'other', label: 'Something else' },
]

const RECENT_KEY = 'myra:me:recent'

/** How many looks a shelf shows at rest before SEE ALL. */
const SHELF_AT_REST = 6

/**
 * The shelves of her Looks room (Chloe, 2026-10-20: "the looks area should be
 * building out") — where each look came from, one row each:
 *   emailed  EMAILED TO YOU — exactly what a MYRA note showed her
 *   asked    YOU ASKED FOR — her occasions
 *   new      NEW FOR INSPIRATION — MYRA's own, unanswered
 *   saved    SAVED OUTFITS — what she saved or said yes to
 */
type ShelfKey = 'emailed' | 'asked' | 'inspiration' | 'new' | 'saved'
const SHELVES: Record<ShelfKey, { label: string; note: (n: number) => string }> = {
  // Heading and a count, nothing more (Chloe, 2026-12-02: "too much text").
  emailed: { label: 'Emailed to you', note: (n) => `${n} look${n === 1 ? '' : 's'}` },
  asked: { label: 'You asked for', note: (n) => `${n} look${n === 1 ? '' : 's'}` },
  inspiration: { label: 'From your inspiration', note: (n) => `${n} look${n === 1 ? '' : 's'}` },
  new: { label: 'New for you', note: (n) => `${n} look${n === 1 ? '' : 's'}` },
  saved: { label: 'Saved outfits', note: (n) => `${n} look${n === 1 ? '' : 's'}` },
}

/** Where a link put her: one look open, or one shelf (an email's, narrowed to one piece). */
export interface LooksLanding { look?: string; emailed?: string; piece?: string; shelf?: ShelfKey; saved?: boolean }

/** A raw <img> that fails takes its whole tile (the nearest button, else itself) with it — never a blank box. */
const hideTile = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget
  const tile = (img.closest('[data-tile], button') as HTMLElement | null) ?? img
  tile.style.display = 'none'
}
const ACTION = 'pointer-events-auto rounded-full bg-white/85 backdrop-blur text-[#0B0C0E] text-[14px] sm:text-[16px] font-semibold px-3.5 py-2 shadow-[0_4px_14px_-6px_rgba(0,0,0,0.35)] hover:bg-white'

export default function MyLooksClient({ view, readOnly = false, initialQuery = '', landing }: { view: ClientView; readOnly?: boolean; initialQuery?: string; landing?: LooksLanding }) {
  const [query, setQuery] = useState(initialQuery)
  const [occasion, setOccasion] = useState<string | null>(null)
  // One shelf opened in full — SEE ALL, or the email's link to one piece's outfits.
  const [shelf, setShelf] = useState<{ key: ShelfKey; deliveryId?: string; piece?: string } | null>(
    landing?.emailed ? { key: 'emailed', deliveryId: landing.emailed, piece: landing.piece } : landing?.shelf ? { key: landing.shelf } : null,
  )
  const [notice, setNotice] = useState<string | null>(landing?.saved ? 'Saved to your outfits' : null)
  const shelfRef = useRef<HTMLDivElement>(null)
  const scrollTo = useScrollTo()
  // One "related" view drives Similar Looks, Explore Styles and Style Item —
  // the three actions differ only in how the row is chosen.
  const [related, setRelated] = useState<
    { anchor: ClientLook; mode: 'similar' | 'explore' } | { item: ClientLookItem; anchor: ClientLook } | null
  >(null)
  const [savedItems, setSavedItems] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState(false)
  // The words a Looks search carried into a new ask ("Create these looks").
  const [askWords, setAskWords] = useState('')
  // What she has asked for that has not come back yet — kept under the ask
  // button, so a sent request never feels like it vanished into a spinner.
  const [pendingAsks, setPendingAsks] = useState<{ delivery_id: string; when: string; occasion_label: string; body?: string }[]>([])
  const router = useRouter()
  // Her first looks are being styled (ensureFirstLooks): look again every 4s
  // until they are here, for up to three minutes.
  useEffect(() => {
    if (!view.firstLooks) return
    let n = 0
    const t = setInterval(() => { if (++n > 45) clearInterval(t); else router.refresh() }, 4_000)
    return () => clearInterval(t)
  }, [view.firstLooks, router])
  useEffect(() => {
    if (readOnly) return
    let live = true
    let had = -1
    const look = () => myRequests()
      .then((r) => {
        if (!live) return
        const open = r.filter((a) => !a.answered).map(({ delivery_id, when, occasion_label, body }) => ({ delivery_id, when, occasion_label, body }))
        setPendingAsks(open)
        // An ask that has just come back: the looks are hers now, so redraw the room.
        if (had > 0 && open.length < had) router.refresh()
        had = open.length
      })
      .catch(() => {})
    void look()
    // While something is on its way, look again every so often (composing takes a minute or two).
    const id = setInterval(() => { if (had > 0) void look() }, 15_000)
    return () => { live = false; clearInterval(id) }
  }, [readOnly, asking, router])
  // Tapping a look opens it — the feed's own detail view, hosted over this page.
  const [openLook, setOpenLook] = useState<ClientLook | null>(null)
  // The piece to open the look on, when she tapped one in a card's strip.
  const [openItem, setOpenItem] = useState<string | null>(null)
  // STYLE IT on an open look: her editor over the look view.
  const [styling, setStyling] = useState<ClientLook | null>(null)
  const [openMode, setOpenMode] = useState<'similar' | 'explore' | null>(null)
  // Looks she stepped through inside the open view — Back walks this before it closes.
  const [trail, setTrail] = useState<ClientLook[]>([])
  // Her answers given in the open look this visit: the look leaves her deck at
  // once (a yes to SAVED, a no out of her Looks) without waiting for a reload.
  const [answers, setAnswers] = useState<Record<string, 'yes' | 'no'>>({})
  // The order she swipes in is fixed when she opens a look, so answering one
  // never reshuffles the looks either side of it.
  const [deckIds, setDeckIds] = useState<string[] | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  useEffect(() => { overlayRef.current?.scrollTo({ top: 0 }) }, [openLook?.look_id, openMode])
  const [zoom, setZoom] = useState(1)
  useEffect(() => {
    // The feed's detail is set in small editorial type; on a wide screen her copy scales up with the window.
    const fit = () => setZoom(Math.min(1.9, Math.max(1, window.innerWidth / 1500)))
    fit(); window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  useEffect(() => {
    if (!openLook) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [openLook])
  // The retail pieces of a look she opens are styled before she taps one
  // (lib/styled-ways-queue), so OTHER WAYS TO WEAR IT usually opens warm.
  useEffect(() => {
    if (!openLook) return
    const ids = openLook.items.filter((i) => i.item_id && !i.owned).map((i) => i.item_id as string)
    if (ids.length) noticePieces(ids, 'blend', 'look', view.memberId ?? undefined).catch(() => { /* a warm-up is a nicety */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLook?.look_id])
  const [recent, setRecent] = useState<string[]>([])

  // A link from an email lands here: the outfit opens at once, or the shelf it
  // named is scrolled to — never a fresh styling. The address is tidied
  // afterwards so a refresh is just her Looks.
  useEffect(() => {
    if (!landing) return
    if (landing.look) {
      const l = view.looks.find((x) => x.look_id === landing.look)
      if (l) setOpenLook(l)
    } else if (shelf) {
      requestAnimationFrame(() => { if (shelfRef.current) scrollTo(shelfRef.current, { offset: -24 }) })
    }
    if (landing.saved) setTimeout(() => setNotice(null), 4000)
    try { window.history.replaceState(null, '', '/me/looks') } catch { /* fine */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Which pieces are already hung in her wardrobe — the hearts in Shop the Look.
  useEffect(() => {
    if (readOnly) return
    const read = () => { getSavedItemIds().then((ids) => setSavedItems(new Set(ids))).catch(() => {}) }
    read()
    // A save made inside an open look, or on any heart, shows on the cards too.
    window.addEventListener('myra:item-saved', read)
    return () => window.removeEventListener('myra:item-saved', read)
  }, [readOnly])

  async function toggleItem(itemId: string) {
    setSavedItems((prev) => {
      const next = new Set(prev)
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId)
      return next
    })
    await toggleSaveItem(itemId)
    window.dispatchEvent(new Event('myra:item-saved'))
  }

  // Recently viewed, kept in her browser the way the feed kept it — a trail of
  // what she opened, not a judgement about it.
  useEffect(() => {
    try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')) } catch { /* fine */ }
  }, [])
  // Which look she opened, for the JOURNEY — every route into a look (tap,
  // swipe to the next, a deep link) lands on this state.
  useEffect(() => {
    // Chloe testing as her never reaches the tracker — it is not mounted for admin.
    if (!openLook) return
    journeySignal({
      type: 'look_open',
      target_kind: 'look',
      target_id: openLook.look_id,
      label: openLook.occasion_label || null,
      meta: { source: openLook.source ?? null, pieces: openLook.items.length },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLook?.look_id])

  function noteViewed(id: string) {
    setRecent((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 8)
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* fine */ }
      return next
    })
  }

  // TIDYING UP (Chloe, 2026-12-13): she removes an occasion or an inspiration;
  // it goes at once, Undo brings it back, and a look she saved stays saved.
  const [tidying, setTidying] = useState<'occasions' | 'inspirations' | null>(null)
  const [goneNow, setGoneNow] = useState<Set<string>>(new Set())
  const [tidied, setTidied] = useState<{ label: string; deliveryIds: string[]; inspirationIds: string[]; error?: string } | null>(null)
  const markGone = (ids: string[], gone: boolean) => setGoneNow((s) => {
    const n = new Set(s); for (const id of ids) { if (gone) n.add(id); else n.delete(id) } return n
  })
  async function tidy(label: string, deliveryIds: string[], inspirationIds: string[] = []) {
    const ids = [...deliveryIds, ...inspirationIds]
    if (!ids.length) return
    markGone(ids, true); setTidied({ label, deliveryIds, inspirationIds })
    const r = await tidyLooks({ deliveryIds, inspirationIds }).catch(() => ({ error: 'That did not work. Try again.' }))
    if (r.error) { markGone(ids, false); setTidied({ label, deliveryIds: [], inspirationIds: [], error: r.error }) }
  }
  async function untidy() {
    if (!tidied) return
    const { label, deliveryIds, inspirationIds } = tidied
    const ids = [...deliveryIds, ...inspirationIds]
    setTidied(null); markGone(ids, false)
    const r = await tidyLooks({ deliveryIds, inspirationIds }, true).catch(() => ({ error: 'That did not come back. Try again.' }))
    if (r.error) { markGone(ids, true); setTidied({ label, deliveryIds: [], inspirationIds: [], error: r.error }) } else router.refresh()
  }
  useEffect(() => { if (!tidied) return; const t = setTimeout(() => setTidied(null), 7000); return () => clearTimeout(t) }, [tidied])
  const inspirations = useMemo(() => (view.inspirations ?? []).filter((p) => !goneNow.has(p.id)), [view.inspirations, goneNow])

  // Everything she browses excludes what she has already turned down. A look
  // she said no to still counts for the learning; it just stops being offered
  // back to her in a grid, a search or an Explore row.
  const allLooks = useMemo(
    () => view.looks
      .map((l) => (answers[l.look_id] ? { ...l, response: answers[l.look_id] } : l))
      .map((l) => (l.delivery_id && goneNow.has(l.delivery_id) ? { ...l, tidied: true } : l))
      .filter((l) => !l.tidied || l.response || l.source === 'saved'),
    [view.looks, answers, goneNow],
  )
  // Only whole outfits on the model are offered (Chloe, 2026-12-02: "outfits
  // are only made in full, like it makes up the outfit photo as well, not just
  // the grid of the items"). A look whose shoot has not landed waits out of
  // sight; its pieces still count for the learning through allLooks.
  const browsable = useMemo(() => allLooks.filter((l) => l.response !== 'no' && !!l.image_url), [allLooks])
  // …except her own asks, which show the moment they are styled (Chloe,
  // 2026-12-04: "it should load instantly"). Until the shoot lands the look
  // opens on a calm frame with its pieces beneath; the photo replaces it.
  const deckable = useMemo(
    () => [...browsable, ...allLooks.filter((l) => l.source === 'asked' && !l.image_url && l.response !== 'no')],
    [allLooks, browsable],
  )
  // Her asks that came back but are still on the model: the occasion row shows
  // them as Styling… until their pictures land (re-read every 30s meanwhile).
  const shootingAsks = useMemo(() => {
    const day = Date.now() - 36 * 3_600_000
    const labels = new Set<string>()
    for (const l of allLooks) {
      if (l.source === 'asked' && !l.tidied && !l.image_url && l.response !== 'no' && Date.parse(l.published_at ?? '') > day) labels.add(l.occasion_label)
    }
    return Array.from(labels)
  }, [allLooks])
  useEffect(() => {
    if (readOnly || !shootingAsks.length) return
    const id = setInterval(() => router.refresh(), 30_000)
    return () => clearInterval(id)
  }, [readOnly, shootingAsks.length, router])

  // THE DECK she swipes through in an open look (Chloe, 2026-12-02: "start
  // working towards it predicting and suggesting looks"). The looks she has not
  // answered come first, led by the ones most like what she said yes to and
  // least like what she turned down — newest first between equals; the ones
  // she kept follow. Her answers also teach the persona layer on the server
  // (reactToLook → recordMemberLookFeedback), which shapes what is composed next.
  const ranked = useMemo(() => {
    const yes = allLooks.filter((l) => l.response === 'yes')
    const no = allLooks.filter((l) => l.response === 'no')
    const score = (l: ClientLook) =>
      (yes.length ? Math.max(...yes.map((k) => lookSimilarity(k, l))) : 0)
      - (no.length ? 0.6 * Math.max(...no.map((k) => lookSimilarity(k, l))) : 0)
    const fresh = deckable.filter((l) => !l.response)
      .map((l, i) => ({ l, s: score(l) - i * 0.002 }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.l)
    return [...fresh, ...deckable.filter((l) => l.response)]
  }, [allLooks, deckable])
  useEffect(() => {
    if (!openLook) { setDeckIds(null); return }
    setDeckIds((ids) => ids ?? ranked.map((l) => l.look_id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLook])
  const deck = useMemo(() => {
    const byId = new Map(deckable.map((l) => [l.look_id, l]))
    return (deckIds ?? ranked.map((l) => l.look_id))
      .map((id) => byId.get(id))
      .filter((l): l is ClientLook => !!l && (!answers[l.look_id] || l.look_id === openLook?.look_id))
  }, [deckIds, ranked, deckable, answers, openLook?.look_id])

  const occasions = useMemo(() => {
    const m = new Map<string, ClientLook[]>()
    // Emailed looks live in RECOMMENDED, not as an occasion of their own; what
    // came from a picture sits under that picture in YOUR INSPIRATION (Chloe,
    // 2026-12-13); what she tidied away stays away.
    for (const l of deckable) if (l.source !== "emailed" && l.source !== 'inspiration' && !l.tidied) m.set(l.occasion_label, [...(m.get(l.occasion_label) ?? []), l])
    return Array.from(m.entries())
  }, [deckable])

  // FIVE MORE for an occasion: asked from its last look; the new looks join
  // the deck she is swiping as soon as they are styled (re-read every 8s).
  const [more, setMore] = useState<{ label: string; had: Set<string>; until: number } | null>(null)
  const [moreNote, setMoreNote] = useState<string | null>(null)
  async function askMore(look: ClientLook) {
    if (more) return
    const had = new Set(deckable.filter((l) => l.occasion_label === look.occasion_label).map((l) => l.look_id))
    setMore({ label: look.occasion_label, had, until: Date.now() + 4 * 60_000 })
    const r = await moreLooks(look.look_id).catch(() => ({ error: 'failed' }))
    if (r.error) { setMore(null); setMoreNote('That did not work. Try again.') }
  }
  useEffect(() => {
    if (!more) return
    const id = setInterval(() => {
      if (Date.now() > more.until) { setMore(null); setMoreNote('No more just now — try again later.'); return }
      router.refresh()
    }, 8_000)
    return () => clearInterval(id)
  }, [more, router])
  useEffect(() => {
    if (!more) return
    const fresh = deckable.filter((l) => l.occasion_label === more.label && !more.had.has(l.look_id)).map((l) => l.look_id)
    if (!fresh.length) return
    setDeckIds((ids) => [...(ids ?? []), ...fresh.filter((id) => !(ids ?? []).includes(id))])
    setMore(null)
  }, [deckable, more])
  useEffect(() => { if (!moreNote) return; const t = setTimeout(() => setMoreNote(null), 3200); return () => clearTimeout(t) }, [moreNote])

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    return browsable.filter((l) => {
      const hay = [l.occasion_label, ...l.items.map((i) => `${i.brand} ${i.product_name} ${i.item_type ?? ''}`)]
        .join(' ').toLowerCase()
      return q.split(/\s+/).every((t) => hay.includes(t))
    })
  }, [browsable, query])

  // The studio's outfits that answer her words, under her own (Chloe, 2026-11-03).
  const [studioHits, setStudioHits] = useState<StudioLook[]>([])
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) { setStudioHits([]); return }
    let live = true
    const t = setTimeout(() => {
      void searchStudioLooks(q).then((r) => { if (live) setStudioHits(r) })
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [query])

  const loved = allLooks.filter((l) => l.response === 'yes')
  // The shelves. A look sits on the one its source names; SAVED OUTFITS also
  // holds anything she said yes to, wherever it came from.
  const shelfLooks: Record<ShelfKey, ClientLook[]> = useMemo(() => ({
    emailed: browsable.filter((l) => l.source === 'emailed'),
    asked: browsable.filter((l) => l.source === 'asked'),
    inspiration: browsable.filter((l) => l.source === 'inspiration' && !l.tidied),
    new: browsable.filter((l) => !l.response && (l.source ?? 'for_you') === 'for_you'),
    saved: browsable.filter((l) => l.source === 'saved' || l.response === 'yes'),
  }), [browsable])
  // One shelf opened: an email's link narrows it to that email, then to the
  // piece the link was for — and widens again rather than show nothing.
  const shelfOpen = useMemo(() => {
    if (!shelf) return null
    let looks = shelfLooks[shelf.key]
    let note = SHELVES[shelf.key].note(looks.length)
    if ((shelf.key === 'emailed' || shelf.key === 'inspiration') && (shelf.deliveryId || shelf.piece)) {
      const fromEmail = shelf.deliveryId ? looks.filter((l) => l.delivery_id === shelf.deliveryId) : looks
      const pool = fromEmail.length ? fromEmail : looks
      const wearing = shelf.piece ? pool.filter((l) => l.items.some((i) => i.item_id === shelf.piece)) : pool
      looks = wearing.length ? wearing : pool
      const piece = shelf.piece ? looks.flatMap((l) => l.items).find((i) => i.item_id === shelf.piece) : null
      note = piece && wearing.length
        ? `${[piece.brand, piece.product_name].filter(Boolean).join(' ')} · ${looks.length} way${looks.length === 1 ? '' : 's'} to wear it`
        : `${looks.length} outfit${looks.length === 1 ? '' : 's'} from ${shelf.key === 'inspiration' ? 'your picture' : 'this note'}`
    }
    return { label: SHELVES[shelf.key].label, note, looks }
  }, [shelf, shelfLooks])

  const relatedResults = useMemo(() => {
    if (!related) return []
    if ('item' in related) {
      return looksWearing(related.item.item_id ?? '', browsable, related.anchor.look_id)
    }
    return relatedLooks(related.anchor, browsable, related.mode, 6)
  }, [related, browsable])

  // Because you loved … — her unanswered looks ranked by likeness to what she
  // has already said yes to. Same similarity as Explore, different question.
  const becauseYouLoved = useMemo(() => {
    if (!loved.length) return []
    return browsable
      // Unanswered only. `!== 'yes'` let looks she had already turned down come
      // back recommended, which is worse than showing her nothing.
      .filter((l) => !l.response)
      .map((l) => ({ l, s: Math.max(...loved.map((k) => lookSimilarity(k, l))) }))
      .filter((x) => x.s > 0.1)
      .sort((a, b) => b.s - a.s)
      .slice(0, 3)
      .map((x) => x.l)
  }, [browsable, loved])

  const recentLooks = useMemo(
    () => recent.map((id) => browsable.find((l) => l.look_id === id)).filter(Boolean) as ClientLook[],
    [recent, browsable],
  )

  // RECOMMENDED: every whole outfit she has not answered, best guess first.
  const recommended = useMemo(() => ranked.filter((l) => !l.response), [ranked])
  // Asks still being styled that have no tile of their own yet.
  const waitingAsks = pendingAsks.filter((a) => !goneNow.has(a.delivery_id) && !occasions.some(([label]) => sameOccasion(label, a.occasion_label)))
  const hasOccasions = occasions.length > 0 || waitingAsks.length > 0 || shootingAsks.length > 0
  const emailedCount = useMemo(() => browsable.filter((l) => l.source === "emailed").length, [browsable])

  if (!view.memberId) {
    return <p className="text-[17px] text-[#4A4E57]">{view.error ? 'Your looks did not load. Close MYRA and open it again.' : 'Your stylist is still setting things up.'}</p>
  }

  function showRelated(next: NonNullable<typeof related>) {
    setRelated(next)
    setShelf(null)
    setOccasion(null)
    setQuery('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Open a look from a list of pictures: she swipes through that list, in its order.
  const openIn = (l: ClientLook, list: ClientLook[]) => {
    noteViewed(l.look_id); setDeckIds(list.map((x) => x.look_id)); setOpenItem(null); setOpenMode(null); setOpenLook(l)
  }

  const cardProps = (l: ClientLook) => ({
    look: l,
    readOnly,
    savedItems,
    onToggleItem: toggleItem,
    onOpen: () => noteViewed(l.look_id),
    onEnter: () => { noteViewed(l.look_id); setOpenItem(null); setOpenLook(l) },
    onEnterPiece: (itemId: string) => { noteViewed(l.look_id); setOpenItem(itemId); setOpenLook(l) },
    onSimilar: () => { noteViewed(l.look_id); showRelated({ anchor: l, mode: 'similar' }) },
    onExplore: () => { noteViewed(l.look_id); showRelated({ anchor: l, mode: 'explore' }) },
    onStyleItem: (itemId: string) => {
      const item = l.items.find((i) => i.item_id === itemId)
      if (item) { noteViewed(l.look_id); showRelated({ item, anchor: l }) }
    },
  })

  return (
    // Full width of the screen (design principle): breaks out of whatever
    // column holds it, on the set-wall grey texture the feed stands on.
    <div className="relative -mx-6 sm:-ml-8 sm:-mr-10 min-h-screen">
      {openLook && (() => {
        const idx = deck.findIndex((l) => l.look_id === openLook.look_id)
        const close = () => { setOpenLook(null); setOpenItem(null); setOpenMode(null); setTrail([]) }
        const back = () => { const prev = trail[trail.length - 1]; if (!prev) { close(); return } setTrail(trail.slice(0, -1)); setOpenMode(null); setOpenItem(null); setOpenLook(prev) }
        const goTo = (id: string, mode?: 'similar' | 'explore') => { const next = browsable.find((l) => l.look_id === id); if (!next) return; noteViewed(id); setTrail([...trail, openLook]); setOpenMode(mode ?? null); setOpenItem(null); setOpenLook(next) }
        return (<>
          {/* The tab bar floats: fill the room around it (beneath the bar), so the page behind never shows. */}
          <div aria-hidden className="sm:hidden fixed inset-x-0 bottom-0 h-[calc(68px+env(safe-area-inset-bottom))] z-[39] myra-app" />
          {/* Stops above the phone's tab bar, so every room is still a tap away from a look.
              The look itself is drawn full screen for a phone (LookHero), so no zoom. */}
          <div ref={overlayRef} data-lenis-prevent className="fixed inset-x-0 top-0 bottom-[calc(68px+env(safe-area-inset-bottom))] sm:bottom-0 z-[120] overflow-y-auto myra-app pt-[env(safe-area-inset-top,0px)]">
            <div>
              <OutfitDetailClient
                key={`${openLook.look_id}-${openMode ?? ''}-${openItem ?? ''}`}
                mode={openMode ?? undefined}
                initialItemId={openItem ?? undefined}
                outfitId={openLook.look_id}
                initialOutfit={lookAsOutfit(openLook)}
                showBrowseButtons
                canSave={!readOnly}
                savedItemIds={Array.from(savedItems)}
                host={{
                  onBack: back,
                  related: (mode) => widerRelated(openLook, browsable, mode).map(lookAsOutfit),
                  wearing: (itemId) => looksWearing(itemId, browsable, openLook.look_id).map(lookAsOutfit),
                  onOpenLook: goTo,
                  onStyle: readOnly && !view.memberId ? undefined : () => setStyling(openLook),
                  onSibling: (dir) => { const next = deck[idx + dir]; if (next) { noteViewed(next.look_id); setOpenMode(null); setOpenItem(null); setOpenLook(next) } },
                  hasPrev: idx > 0,
                  hasNext: idx >= 0 && idx < deck.length - 1,
                  prevImage: deck[idx - 1]?.image_url ?? null,
                  nextImage: deck[idx + 1]?.image_url ?? null,
                  look: {
                    title: lookTitle(openLook),
                    index: idx + 1,
                    total: deck.length,
                    pieces: openLook.items,
                    verdict: openLook.response,
                    readOnly,
                    reasons: REASONS,
                    onVerdict: async (v, picked, words) => {
                      const labels = picked.map((id) => REASONS.find((r) => r.id === id)?.label ?? id)
                      const note = picked.length > 1 ? `${labels.join(' · ')}${words.trim() ? ` — ${words.trim()}` : ''}` : words
                      return reactToLook(openLook.look_id, v, picked[0] ?? null, note)
                    },
                    // The last look of one of her asks: five more for the same occasion.
                    more: !readOnly && openLook.source === 'asked' && idx === deck.length - 1
                      ? { busy: !!more, onMore: () => void askMore(openLook), note: moreNote } : undefined,
                    // Kept: the look leaves her deck and the next one comes up (or the room, after her last).
                    onAnswered: (v) => {
                      const next = deck[idx + 1] ?? deck[idx - 1] ?? null
                      setAnswers((a) => ({ ...a, [openLook.look_id]: v }))
                      if (next) { noteViewed(next.look_id); setOpenMode(null); setOpenItem(null); setOpenLook(next) } else close()
                    },
                    share: (
                      <ShareWithFriend
                        variant="icon"
                        className="app-circle"
                        attachment={{
                          kind: 'look', look_id: openLook.look_id, image_url: openLook.image_url, occasion_label: openLook.occasion_label,
                          items: openLook.items.map((it) => ({ brand: it.brand, product_name: it.product_name, image_url: it.image_url, url: it.url, price_gbp: it.price_gbp, item_id: it.item_id })),
                        }}
                      />
                    ),
                  },
                }}
              />
            </div>
          </div>
        </>)
      })()}
      {styling && (
        <StyleOutfit
          items={styling.items.map((it) => ({
            brand: it.brand, product_name: it.product_name, item_id: it.item_id, image_url: it.image_url, owned: it.owned,
            url: it.url ?? undefined, price_gbp: it.price_gbp, item_type: it.item_type, slot: it.slot,
          }))}
          why={styling.request_text ?? undefined}
          occasion={styling.occasion_id}
          title={`${styling.occasion_label} — change any piece, then save it as a new outfit.`}
          testMemberId={readOnly ? view.memberId ?? undefined : undefined}
          onClose={() => setStyling(null)}
        />
      )}
      <ClientWardrobe readOnly={readOnly} loved={loved} onOpenLook={(l) => { setRelated(null); setQuery(''); if (l.source === 'inspiration' || l.tidied) openIn(l, [l]); else setOccasion(l.occasion_label) }} />

      {notice && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom,0px)+96px)] z-[130] rounded-full bg-[#141414] text-[#F7F6F3] px-6 py-3.5 text-[15px] md:text-[19px] shadow-[0_10px_26px_rgba(0,0,0,0.26)]">
          {notice}
        </div>
      )}
      {tidied && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom,0px)+96px)] z-[130] max-w-[calc(100vw-32px)] rounded-full bg-[#141414] text-[#F7F6F3] pl-6 pr-3 py-2 text-[15px] md:text-[18px] shadow-[0_10px_26px_rgba(0,0,0,0.26)] flex items-center gap-3">
          <span className="truncate">{tidied.error ?? `${tidied.label} removed`}</span>
          {tidied.error
            ? <button type="button" onClick={() => setTidied(null)} className="shrink-0 min-h-[40px] px-3 font-semibold underline underline-offset-4">OK</button>
            : <button type="button" onClick={() => void untidy()} className="shrink-0 min-h-[40px] px-3 font-semibold underline underline-offset-4">Undo</button>}
        </div>
      )}
      <div className="w-full px-6 sm:px-10 pb-16 flex flex-col">
        {/* The mirror — the original home page's opening: it arrives huge and
            docks above the headline, with the search and occasions beneath. */}
        {/* LOOKS — where she lands (redesign 2026-11-29): the question, her
            search, a picture in, then her occasions as a sideways row. */}
        <div className="pt-2 sm:pt-4 mb-10 sm:mb-14">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="app-kicker">{readOnly ? `Testing as ${view.name.split(' ')[0] || 'her'}` : `Styled for ${view.name.split(' ')[0] || 'you'}`}</p>
              <h1 className="app-h1 mt-3 max-w-[14ch]">What are you dressing for?</h1>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/myra-mirror-transparent.png" alt="" aria-hidden className="shrink-0 h-[92px] sm:h-[150px] w-auto -mt-1" />
          </div>

          <div className="mt-6 sm:mt-8 flex items-center gap-3 max-w-[880px]" data-tour="looks-search">
            <form
              className="app-search flex-1 min-w-0"
              onSubmit={(e) => { e.preventDefault(); if (!query.trim()) setAsking(true) }}
            >
              <input
                value={query}
                onChange={(e) => { setQuery(e.target.value); setOccasion(null); setRelated(null); setShelf(null) }}
                placeholder="Search or create a look"
                aria-label="Search your looks, or create a new one"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear" className="w-9 h-9 rounded-full flex items-center justify-center text-[#6B6F76] hover:text-[#0B0C0E]">
                  <CloseIcon className="w-[18px] h-[18px]" />
                </button>
              )}
              <button type="submit" className="app-search-go" aria-label={query.trim() ? 'Search' : 'Create a new look'}>
                <ArrowIcon />
              </button>
            </form>
            <InspirationToOutfit
              circle
              testMemberId={readOnly ? view.memberId ?? undefined : undefined}
              firstName={view.name.split(' ')[0] || 'her'}
              onLanded={(deliveryId) => { setRelated(null); setQuery(''); setOccasion(null); setShelf({ key: 'inspiration', deliveryId }) }}
            />
          </div>

          {/* ASK MYRA — the brief, opened from the search's arrow or NEW LOOK. */}
          {asking && (
            <div className="w-full mt-8">
              <AskPanel
                onDone={() => { setAsking(false); setAskWords('') }}
                initialWords={askWords}
                testMemberId={readOnly ? view.memberId ?? undefined : undefined}
                firstName={view.name.split(' ')[0] || 'her'}
                occasionIds={view.occasions}
              />
            </div>
          )}

          {/* OCCASIONS — each through one of her own looks, name over the foot
              of the picture. NEW LOOK is a big card until she has one; after
              that a button beside the title (Chloe, 2026-12-13). */}
          {!related && !searched && !occasion && !shelf && (
            <section className="mt-10 sm:mt-14">
              <div className="flex items-center gap-3 min-h-[44px]">
                <h2 className="app-h2">Occasions</h2>
                {hasOccasions && (
                  <button type="button" onClick={() => setAsking(true)} className="app-chip-on inline-flex items-center gap-1.5 min-h-[44px] !pl-3.5">
                    <PlusIcon className="w-4 h-4" />{readOnly ? 'New look (test)' : 'New look'}
                  </button>
                )}
                {hasOccasions && !readOnly && (
                  <button type="button" onClick={() => setTidying((t) => (t === 'occasions' ? null : 'occasions'))} aria-pressed={tidying === 'occasions'} className="app-link ml-auto shrink-0 min-h-[44px]">
                    {tidying === 'occasions' ? 'Done' : 'Edit'}
                  </button>
                )}
              </div>
              <div className="app-row mt-4 -mx-6 px-6 sm:-mx-10 sm:px-10 pb-2" data-lenis-prevent>
                {!hasOccasions && (
                <button
                  type="button"
                  onClick={() => setAsking(true)}
                  className="app-card shrink-0 w-[150px] sm:w-[230px] aspect-[3/4.1] p-4 sm:p-5 flex flex-col justify-between text-left"
                >
                  <span className="w-11 h-11 rounded-full bg-[#0B0C0E] text-white flex items-center justify-center"><PlusIcon className="w-5 h-5" /></span>
                  <span>
                    <span className="block text-[18px] sm:text-[22px] font-bold tracking-[-0.02em] leading-tight">{readOnly ? 'New look (test)' : 'New look'}</span>
                    <span className="block mt-1 text-[15px] text-[#5B5F66] leading-snug">Tell Myra the occasion</span>
                  </span>
                </button>
                )}
                {/* An ask on its way with no looks of its own yet: a grey tile, styling. */}
                {waitingAsks.map((a, i) => (
                  <div key={`pending-${i}`} className="app-photo relative shrink-0 w-[150px] sm:w-[230px] aspect-[3/4.1] !bg-[#DCDDE0]" aria-busy="true">
                    <span className="absolute inset-0 flex items-center justify-center"><span className="text-[15px] font-semibold text-[#3A3D42] animate-pulse">Styling…</span></span>
                    <span className="absolute left-3.5 right-3 bottom-3 text-left text-[#0B0C0E] text-[17px] sm:text-[21px] font-bold tracking-[-0.01em] leading-[1.15] line-clamp-2">{a.body?.trim() || a.occasion_label}</span>
                    {tidying === 'occasions' && <RemoveButton label={a.occasion_label} onRemove={() => void tidy(a.occasion_label, [a.delivery_id])} />}
                  </div>
                ))}
                {/* Back from styling, still being shot on the model: grey, styling, until the pictures land. */}
                {shootingAsks.filter((label) => !occasions.some(([o]) => o === label) && !pendingAsks.some((a) => sameOccasion(label, a.occasion_label))).map((label) => (
                  <div key={`shooting-${label}`} className="app-photo relative shrink-0 w-[150px] sm:w-[230px] aspect-[3/4.1] !bg-[#DCDDE0]" aria-busy="true">
                    <span className="absolute inset-0 flex items-center justify-center"><span className="text-[15px] font-semibold text-[#3A3D42] animate-pulse">Styling…</span></span>
                    <span className="absolute left-3.5 right-3 bottom-3 text-left text-[#0B0C0E] text-[17px] sm:text-[21px] font-bold tracking-[-0.01em] leading-[1.15] line-clamp-2">{label}</span>
                  </div>
                ))}
                {occasions.map(([label, looks]) => {
                  // The occasion through her first look that has a shoot; else a plain grey tile with its name.
                  const cover = looks.find((l) => l.image_url)?.image_url ?? looks[0]?.items.find((i) => i.image_url)?.image_url ?? null
                  return (
                  <div key={label} className="relative shrink-0">
                  <button
                    type="button"
                    // Straight into the look itself, swiping through this occasion (Chloe, 2026-12-02).
                    onClick={() => {
                      const ids = ranked.filter((l) => l.occasion_label === label).map((l) => l.look_id)
                      const first = looks.find((l) => l.look_id === ids[0]) ?? looks[0]
                      if (!first) { setOccasion(label); return }
                      setDeckIds(ids.length ? ids : looks.map((l) => l.look_id))
                      noteViewed(first.look_id); setOpenItem(null); setOpenMode(null); setOpenLook(first)
                    }}
                    className="group app-photo relative block w-[150px] sm:w-[230px] aspect-[3/4.1] !bg-[#DADBDE]"
                  >
                    {cover && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cover} alt="" loading="lazy" onError={hideTile} className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                    )}
                    {cover && <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 to-transparent" aria-hidden />}
                    {pendingAsks.some((a) => sameOccasion(label, a.occasion_label)) && !looks.length && (
                      // More on the way for this occasion: a light grey veil over it, styling.
                      <span className="absolute inset-0 bg-[rgba(225,226,230,0.72)] flex items-center justify-center" aria-busy="true">
                        <span className="text-[15px] font-semibold text-[#3A3D42] animate-pulse">Styling…</span>
                      </span>
                    )}
                    <span className={`absolute left-3.5 right-3 bottom-3 text-left ${cover ? 'text-white' : 'text-[#0B0C0E]'} text-[17px] sm:text-[21px] font-bold tracking-[-0.01em] leading-[1.15]`}>
                      {label}
                      <span className={`block text-[14px] font-medium mt-0.5 ${cover ? 'text-white/80' : 'text-[#5B5F66]'}`}>{looks.length} look{looks.length === 1 ? '' : 's'}</span>
                    </span>
                  </button>
                  {tidying === 'occasions' && (
                    <RemoveButton label={label} onRemove={() => void tidy(label, Array.from(new Set(looks.map((l) => l.delivery_id).filter((id): id is string => !!id))))} />
                  )}
                  </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* YOUR INSPIRATION — every picture she dropped in. */}
          {!related && !searched && !occasion && !shelf && !asking && inspirations.length > 0 && (
            <div className="mt-10 sm:mt-14">
              <InspirationRow
                pictures={inspirations}
                editing={tidying === 'inspirations'}
                onEdit={readOnly ? undefined : () => setTidying((t) => (t === 'inspirations' ? null : 'inspirations'))}
                onRemove={(p) => void tidy(p.title || 'Inspiration', p.delivery_id ? [p.delivery_id] : [], [p.id])}
                onOpen={(deliveryId) => { setShelf({ key: 'inspiration', deliveryId }) }}
                onSeeAll={() => setShelf({ key: 'inspiration' })}
              />
            </div>
          )}
        </div>

        {/* ── Similar Looks / Explore Styles / Style Item ──────────────────── */}
        {related && (
          <Results
            label={
              'item' in related
                ? `${related.item.product_name}, styled another way`
                : related.mode === 'similar'
                  ? 'Looks like this one'
                  : 'A different way to dress for it'
            }
            note={
              relatedResults.length
                ? `${relatedResults.length} of your looks`
                : 'item' in related
                  ? 'This is the only look you have wearing it'
                  : 'Nothing else of yours fits that yet'
            }
            onBack={() => setRelated(null)}
            looks={relatedResults}
            cardProps={cardProps}
            /* Style Item is the one case that can compose something new: if she
               has no other look wearing the piece, offer to make one. */
            empty={'item' in related && !readOnly ? (
              <StyleItemPrompt item={related.item} look={related.anchor} />
            ) : undefined}
          />
        )}

        {/* ── Search results ──────────────────────────────────────────────── */}
        {!related && searched && (
          <Results
            label={`“${query}”`}
            note={`${searched.length} look${searched.length === 1 ? '' : 's'}`}
            onBack={() => setQuery('')}
            looks={searched}
            cardProps={cardProps}
            empty={readOnly ? (studioHits.length ? <p className="text-center app-sub py-6">None of your own yet — the studio has these.</p> : undefined) : (
              <div className="flex flex-col items-center gap-4 py-10">
                {studioHits.length > 0 && <p className="text-center app-sub">None of your own yet — the studio has these.</p>}
                <button type="button" className="app-pill-dark" onClick={() => { setAskWords(query.trim()); setQuery(''); setAsking(true) }}>Create these looks</button>
              </div>
            )}
          />
        )}
        {/* What the studio has made with what she asked for: reachable from a search, not only the feed. */}
        {!related && searched && studioHits.length > 0 && (
          <section className="mt-12">
            <h2 className="app-h2">From the studio</h2>
            <p className="app-sub mt-2">{`${studioHits.length} outfit${studioHits.length === 1 ? '' : 's'} with “${query.trim()}”`}</p>
            <div className={`${LOOK_GRID} mt-6`}>
              {studioHits.map((l) => <ComposedLookCard key={l.outfit_id} look={l} testMemberId={readOnly ? view.memberId ?? undefined : undefined} />)}
            </div>
          </section>
        )}

        {/* ── One occasion, opened ────────────────────────────────────────── */}
        {!related && !searched && !shelf && occasion && (
          <Results
            label={occasion}
            note={`${occasions.find(([o]) => o === occasion)?.[1].length ?? 0} looks`}
            onBack={() => setOccasion(null)}
            looks={occasions.find(([o]) => o === occasion)?.[1] ?? []}
            cardProps={cardProps}
          />
        )}

        {/* ── One shelf, opened ──────────────────────────────────────────── */}
        {!related && !searched && shelfOpen && (
          <div ref={shelfRef}>
            {shelf?.key === 'inspiration' && shelf.deliveryId && (() => {
              const pic = view.inspirations?.find((p) => p.delivery_id === shelf.deliveryId)
              return pic?.image_url ? (
                <div className="flex justify-center mb-8">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={pic.image_url} alt={pic.title} onError={(e) => { e.currentTarget.style.display = 'none' }} className="w-[160px] md:w-[220px] aspect-[3/4] object-cover rounded-[14px] bg-[#E4E2DD]" />
                </div>
              ) : null
            })()}
            {shelf?.key === "emailed" && !shelf.deliveryId && !shelf.piece ? (
              <EmailedEditions looks={shelfOpen.looks} onBack={() => setShelf(null)} onOpen={openIn} />
            ) : (
              <Results
                label={shelfOpen.label}
                note={shelfOpen.note}
                onBack={() => setShelf(null)}
                looks={shelfOpen.looks}
                cardProps={cardProps}
              />
            )}
          </div>
        )}

        {/* ── At rest ─────────────────────────────────────────────────────── */}
        {!related && !searched && !occasion && !shelf && (
          <>
            {/* Where each look came from, one shelf each, newest first — what
                MYRA emailed, what she asked for, what is new to her. The
                thumbs moved here from FOR YOU (Chloe, 2026-10-18). */}
            {/* RECOMMENDED (Chloe, 2026-12-02: "the user clicks on [Looks] and it's like,
                wow, so much inspiration"). One feed of whole outfits on the model —
                what MYRA emailed, made, and was asked for — led by a big picture.
                Emailed to you is its own page, a link beside the heading. */}
            {recommended.length > 0 && (
              <section className="mb-16">
                <button type="button" onClick={() => openIn(recommended[0], recommended)} className="group app-photo relative block w-full aspect-[4/5] sm:aspect-[16/10] lg:aspect-[16/8] mb-10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={recommended[0].image_url as string} alt="" loading="eager" onError={hideTile} className="absolute inset-0 w-full h-full object-cover object-[center_20%] transition-transform duration-700 group-hover:scale-[1.02]" />
                  <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/50 to-transparent" aria-hidden />
                  <span className="absolute left-5 bottom-5 text-left text-white">
                    <span className="block text-[15px] font-medium text-white/85">For you today</span>
                    <span className="block text-[24px] sm:text-[30px] font-bold tracking-[-0.02em] leading-tight">{lookTitle(recommended[0])}</span>
                  </span>
                </button>
                <div className="flex items-end justify-between gap-4 mb-4">
                  <h2 className="app-h2">Recommended</h2>
                  {emailedCount > 0 && (
                    <button type="button" onClick={() => setShelf({ key: "emailed" })} className="app-link shrink-0 mb-1 inline-flex items-center gap-1.5">
                      Emailed to you <ArrowIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <PhotoFeed looks={recommended.slice(1)} onOpen={(l) => openIn(l, recommended)} />
              </section>
            )}

            {!readOnly && <SavedWhileBrowsing looks={view.looks} cardProps={cardProps} />}

            {shelfLooks.saved.length > 0 && (
              <section className="mb-16">
                <SectionHead label="Saved outfits" note={SHELVES.saved.note(shelfLooks.saved.length)} heart onSeeAll={shelfLooks.saved.length > SHELF_AT_REST ? () => setShelf({ key: "saved" }) : undefined} />
                <PhotoFeed looks={shelfLooks.saved.slice(0, SHELF_AT_REST)} onOpen={(l) => openIn(l, shelfLooks.saved)} />
              </section>
            )}

            {recentLooks.length > 0 && (
              <section className="mb-16">
                <SectionHead label="Recently viewed" />
                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-[6px]">
                  {recentLooks.map((l) => (
                    <button
                      key={l.look_id}
                      onClick={() => showRelated({ anchor: l, mode: 'similar' })}
                      className="relative w-full aspect-[3/4] overflow-hidden bg-[#E4E2DD] rounded-[14px]"
                    >
                      {l.image_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={l.image_url} alt="" loading="lazy" onError={hideTile} className="absolute inset-0 w-full h-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {!view.looks.some((l) => l.image_url) && (
              <p className="text-center app-sub py-12">
                {view.firstLooks ? 'MYRA is styling your first looks. They will be here in a minute.' : 'Your first looks are on their way.'}
              </p>
            )}
          </>
        )}

      </div>
    </div>
  )
}

/**
 * The pictures she dropped into INSPO TO OUTFIT, newest first, each with how
 * far MYRA has got. A picture still styling shows STYLING… and the page
 * re-reads every 10 seconds until it lands, so leaving the sheet never loses it.
 */
function InspirationRow({ pictures, onOpen, onSeeAll, editing = false, onEdit, onRemove }: {
  pictures: ClientInspiration[]; onOpen: (deliveryId: string) => void; onSeeAll?: () => void
  editing?: boolean; onEdit?: () => void; onRemove: (p: ClientInspiration) => void
}) {
  const router = useRouter()
  const styling = pictures.some((p) => p.status === 'queued' || p.status === 'running')
  useEffect(() => {
    if (!styling) return
    const t = setInterval(() => router.refresh(), 10_000)
    return () => clearInterval(t)
  }, [styling, router])
  return (
    <section>
      <div className="flex items-center gap-5 mb-4 min-h-[44px]">
        <h2 className="app-h2 mr-auto">Your inspiration</h2>
        {onEdit && <button type="button" onClick={onEdit} aria-pressed={editing} className="app-link shrink-0 min-h-[44px]">{editing ? 'Done' : 'Edit'}</button>}
        {onSeeAll && !editing && <button type="button" onClick={onSeeAll} className="app-link shrink-0 min-h-[44px]">See all</button>}
      </div>
      <div className="app-row -mx-6 px-6 sm:-mx-10 sm:px-10 pb-2" data-lenis-prevent>
        {pictures.map((p) => {
          const working = p.status === 'queued' || p.status === 'running'
          const ready = p.status === 'done' && !!p.delivery_id && p.looks_count > 0
          const line = working ? 'Styling…'
            : ready ? `${p.looks_count} outfit${p.looks_count === 1 ? '' : 's'}`
            : 'None kept'
          return (
            <div key={p.id} className="relative shrink-0">
            <button
              type="button"
              disabled={!ready}
              onClick={() => ready && onOpen(p.delivery_id!)}
              className="block w-[132px] md:w-[190px] text-left disabled:cursor-default"
              title={p.title}
            >
              <span className="app-photo relative block w-full aspect-[3/4]">
                {p.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt="" loading="lazy" className={`absolute inset-0 w-full h-full object-cover ${ready || working ? '' : 'opacity-50'}`} />
                )}
                {working && (
                  <span className="absolute left-2 top-2 flex h-2.5 w-2.5" aria-hidden>
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-60" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
                  </span>
                )}
              </span>
              <span className="block mt-2 text-[15px] md:text-[17px] font-semibold text-[#0B0C0E]">{line}</span>
              <span className="block text-[15px] md:text-[17px] text-[#6B6F76] truncate">{p.title}</span>
            </button>
            {/* One still styling is left to finish first. */}
            {editing && !working && <RemoveButton label={p.title || 'this inspiration'} onRemove={() => onRemove(p)} />}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** The cross on a tile while she is tidying up. */
function RemoveButton({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="absolute top-0 right-0 z-10 w-[52px] h-[52px] flex items-center justify-center">
      <span className="w-9 h-9 rounded-full bg-white text-[#0B0C0E] flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.28)]"><CloseIcon className="w-[18px] h-[18px]" /></span>
    </button>
  )
}

/** One shelf at rest: its newest looks, and SEE ALL when there are more. */
function Shelf({ shelfKey, looks, cardProps, onSeeAll, heart = false }: {
  shelfKey: ShelfKey
  looks: ClientLook[]
  cardProps: (l: ClientLook) => Record<string, unknown>
  onSeeAll: () => void
  heart?: boolean
}) {
  if (!looks.length) return null
  const { label, note } = SHELVES[shelfKey]
  return (
    <section className="mb-16">
      <SectionHead label={label} note={note(looks.length)} heart={heart} onSeeAll={looks.length > SHELF_AT_REST ? onSeeAll : undefined} />
      <div className={LOOK_GRID}>
        {looks.slice(0, SHELF_AT_REST).map((l) => <LookCard key={l.look_id} {...(cardProps(l) as any)} />)}
      </div>
    </section>
  )
}

function Results({
  label, note, onBack, looks, cardProps, empty,
}: {
  label: string
  note: string
  onBack: () => void
  looks: ClientLook[]
  cardProps: (l: ClientLook) => Record<string, unknown>
  empty?: React.ReactNode
}) {
  return (
    <section>
      <div className="flex items-center gap-4 mb-6">
        <button type="button" onClick={onBack} aria-label="Back" className="app-circle shrink-0"><BackIcon /></button>
        <div className="min-w-0">
          <h2 className="app-h2">{label}</h2>
          <p className="app-sub mt-0.5">{note}</p>
        </div>
      </div>
      {looks.length === 0 ? (
        empty ?? <p className="text-center app-sub py-10">Nothing here yet.</p>
      ) : (
        <PhotoFeed looks={looks} onOpen={(l) => (cardProps(l) as any).onEnter?.()} />
      )}
    </section>
  )
}

/** A look's name for a caption: what it was for, else what it is built on. */
function lookTitle(l: ClientLook): string {
  if (l.occasion_label && !["for you", "occasions"].includes(l.occasion_label.toLowerCase())) return l.occasion_label
  return "Styled for you"
}

/**
 * Whole outfits on the model, two across on a phone, in a staggered wall —
 * picture only, no pills (Chloe, 2026-12-02). Grows as she scrolls.
 */
function PhotoFeed({ looks, onOpen }: { looks: ClientLook[]; onOpen: (l: ClientLook) => void }) {
  const [shown, setShown] = useState(12)
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = endRef.current
    if (!el || shown >= looks.length) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setShown((n) => n + 12) }, { rootMargin: "800px" })
    io.observe(el)
    return () => io.disconnect()
  }, [shown, looks.length])
  const [gone, setGone] = useState<Set<string>>(new Set())
  const list = looks.filter((l) => l.image_url && !gone.has(l.look_id)).slice(0, shown)
  // Real columns, filled in a fixed order (look i → column i % n), not CSS
  // `columns`: Safari misaligned the column tops and tiles hopped columns as
  // more loaded.
  const n = useFeedColumns()
  const cols: { l: ClientLook; i: number; zoom: string | null }[][] = Array.from({ length: n }, () => [])
  // Here and there a tile shows the picture ZOOMED IN on one part of the
  // outfit, so a piece she missed in a full shot catches her further down
  // (Chloe, 2026-12-06). About one tile in four, never the first, never two in
  // a row, and the choice is fixed per look so it does not change as she
  // scrolls. A tap still opens the whole picture.
  let lastZoom = -9
  list.forEach((l, i) => {
    const h = feedHash(l.look_id)
    const zoom = i > 0 && i - lastZoom > 2 && h % 4 === 0 ? FEED_ZOOMS[(h >>> 3) % FEED_ZOOMS.length] : null
    if (zoom) lastZoom = i
    cols[i % n].push({ l, i, zoom })
  })
  return (
    <>
      <div className="flex items-start gap-[6px] sm:gap-3">
        {cols.map((col, c) => (
          <div key={c} className="flex-1 min-w-0 flex flex-col gap-[6px] sm:gap-3">
            {col.map(({ l, i, zoom }) => (
              <button
                key={l.look_id}
                type="button"
                onClick={() => onOpen(l)}
                className={`group app-photo isolate relative block w-full ${i % 3 === 1 ? "aspect-[3/4]" : "aspect-[3/4.5]"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={l.image_url as string}
                  alt=""
                  loading="lazy"
                  onError={() => setGone((g) => new Set(g).add(l.look_id))}
                  style={zoom ? { transform: 'scale(1.9)', transformOrigin: zoom } : undefined}
                  className={`absolute inset-0 w-full h-full object-cover object-top ${zoom ? '' : 'transition-transform duration-500 group-hover:scale-[1.03]'}`}
                />
              </button>
            ))}
          </div>
        ))}
      </div>
      <div ref={endRef} aria-hidden />
    </>
  )
}

/** Where a zoomed tile looks: the neckline and top, the waist and bag, the hem and shoes. */
const FEED_ZOOMS = ['50% 24%', '50% 52%', '50% 86%']
function feedHash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** How many feed columns fit: 2 on a phone, 3 from sm (640px), 4 from lg (1024px). */
function useFeedColumns(): number {
  const [n, setN] = useState(2)
  useEffect(() => {
    const sm = window.matchMedia('(min-width: 640px)')
    const lg = window.matchMedia('(min-width: 1024px)')
    const read = () => setN(lg.matches ? 4 : sm.matches ? 3 : 2)
    read()
    sm.addEventListener?.('change', read)
    lg.addEventListener?.('change', read)
    return () => { sm.removeEventListener?.('change', read); lg.removeEventListener?.('change', read) }
  }, [])
  return n
}

/** EMAILED TO YOU, its own page: one swipeable row per note, newest first. */
function EmailedEditions({ looks, onBack, onOpen }: { looks: ClientLook[]; onBack: () => void; onOpen: (l: ClientLook, list: ClientLook[]) => void }) {
  const editions = useMemo(() => {
    const m = new Map<string, ClientLook[]>()
    for (const l of looks) { const k = l.delivery_id ?? "?"; m.set(k, [...(m.get(k) ?? []), l]) }
    return Array.from(m.values())
      .map((ls) => ls.sort((a, b) => a.position - b.position))
      .sort((a, b) => Date.parse(b[0].published_at ?? "") - Date.parse(a[0].published_at ?? ""))
  }, [looks])
  const when = (iso: string | null) => {
    const d = new Date(iso ?? "")
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
  }
  return (
    <section>
      <div className="flex items-center gap-4 mb-8">
        <button type="button" onClick={onBack} aria-label="Back" className="app-circle shrink-0"><BackIcon /></button>
        <h2 className="app-h2">Emailed to you</h2>
      </div>
      {editions.length === 0 && <p className="text-center app-sub py-10">Your emailed looks show here once they are on the model.</p>}
      {editions.map((ed) => (
        <div key={ed[0].delivery_id} className="mb-10">
          <p className="app-sub mb-3">{when(ed[0].published_at)} · {ed.length} look{ed.length === 1 ? "" : "s"}</p>
          <div className="app-row -mx-6 px-6 sm:-mx-10 sm:px-10 pb-2" data-lenis-prevent>
            {ed.map((l, i) => (
              <button key={l.look_id} type="button" onClick={() => onOpen(l, ed)} className="group app-photo isolate relative shrink-0 w-[62vw] max-w-[300px] aspect-[3/4.3]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={l.image_url as string} alt="" loading={i < 3 ? "eager" : "lazy"} onError={hideTile} className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

function LookCard({
  look, readOnly, onSimilar, onExplore, onStyleItem, onOpen, onEnter, onEnterPiece, savedItems, onToggleItem,
}: {
  look: ClientLook
  readOnly?: boolean
  onSimilar?: () => void
  onExplore?: () => void
  onStyleItem?: (itemId: string) => void
  onOpen?: () => void
  /** Tap the look: open it full size, the way a feed card does. */
  onEnter?: () => void
  /** Tap a piece's pop-out: open the look on that piece. */
  onEnterPiece?: (itemId: string) => void
  savedItems: Set<string>
  onToggleItem: (itemId: string) => void
}) {
  const [sourcePanelOpen, setSourcePanelOpen] = useState(false)
  // The piece popped out of the strip under the picture, if any.
  const [peek, setPeek] = useState<number | null>(null)

  const [verdict, setVerdict] = useState<'yes' | 'no' | null>(look.response)
  // As many reasons as apply (a member, 2026-11-17: "it would be useful if I
  // could select more than 1 category"). The look keeps the first as its
  // reason; the rest travel with her words.
  const [reasons, setReasons] = useState<string[]>([])
  const [words, setWords] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  // The picture is MYRA's shoot of the whole outfit (Chloe, 2026-10-20: not a
  // close-up of one earring). The pieces live in a small strip underneath,
  // swiped along, each popping out on a tap. Until the shoot lands the card
  // is not shown at all (2026-12-04: never a grid of pieces standing in).
  const [deadPieces, setDeadPieces] = useState<Set<number>>(new Set())
  const [photoGone, setPhotoGone] = useState(false)
  const pieces = look.items.filter((i) => i.image_url)

  async function send(v: 'yes' | 'no') {
    setVerdict(v)
    if (v === 'no' && !reasons.length) return
    setSaving(true)
    const labels = reasons.map((id) => REASONS.find((r) => r.id === id)?.label ?? id)
    const note = reasons.length > 1 ? `${labels.join(' · ')}${words.trim() ? ` — ${words.trim()}` : ''}` : words
    const r = await reactToLook(look.look_id, v, reasons[0] ?? null, note)
    setSaving(false)
    if (!r.error) setSaved(true)
  }

  const total_gbp = look.items.reduce((n, i) => n + (i.owned ? 0 : (i.price_gbp ?? 0)), 0)

  // Outfits show only as their model photo: no shoot (or a dead one) and the card steps aside.
  if (!look.image_url || photoGone) return null

  return (
    <article className="relative flex flex-col app-card overflow-hidden">
      <div
        data-tour="look-open"
        className="group relative aspect-[3/4] w-full overflow-hidden rounded-[14px] cursor-pointer"
        onClick={() => { if (sourcePanelOpen) return; onEnter?.() }}
      >
        <FallbackImage
          src={look.image_url}
          thumbWidth={900}
          alt={look.occasion_label}
          loading="eager"
          onGone={() => setPhotoGone(true)}
          className="absolute inset-0 w-full h-full object-cover object-top"
        />

        {/* Style Item hotspots — see-through circles on the shoot itself. They
            show in the mirror too: they only ever navigate within her looks,
            and Chloe cannot check what she has not been shown. */}
        {look.image_url && look.items.filter((i) => i.item_id).map((it, i) => {
          const pos = slotPosition(it.slot ?? it.item_type ?? '')
          return (
            <Hotspot
              key={`${it.item_id}-${i}`}
              itemId={it.item_id as string}
              itemType={(it.item_type ?? 'top') as ItemType}
              x={pos.x}
              y={pos.y}
              variant="feed"
              onStyleItem={(itemId) => onStyleItem?.(itemId)}
            />
          )
        })}

        {/* Shop the look — the narrow column down the left of the photo. */}
        {sourcePanelOpen && look.items.length > 0 && (
          <div className="absolute inset-0 z-30" onClick={(e) => e.stopPropagation()}>
            <ShopTheLookOverlay
              items={look.items.map(asSourceItem)}
              onClose={() => setSourcePanelOpen(false)}
              size="large"
              canSave={!readOnly}
              savedItemIds={Array.from(savedItems)}
              onToggleItem={onToggleItem}
              onOpen={onEnterPiece}
            />
          </div>
        )}

        {/* Actions — Source Items + Similar Looks on one line, Explore Styles
            underneath. Same rows, same class, same z-40 as the feed card. On a
            phone the first row never wraps, so the pair stays side by side. */}
        <div className="absolute inset-x-0 bottom-0 z-40 pt-10 pb-3.5 px-3 bg-gradient-to-t from-black/55 via-black/20 to-transparent pointer-events-none">
          <div className="flex flex-nowrap sm:flex-wrap items-center justify-center gap-x-2 sm:gap-x-3 gap-y-2">
            <button data-tour="look-source" onClick={(e) => { e.stopPropagation(); if (!sourcePanelOpen) onOpen?.(); setSourcePanelOpen((v) => !v) }} className={ACTION}>
              Source
            </button>
            <button data-tour="look-similar" onClick={(e) => { e.stopPropagation(); onSimilar?.() }} className={ACTION}>Similar</button>
            <button data-tour="look-explore" onClick={(e) => { e.stopPropagation(); onExplore?.() }} className={ACTION}>Explore</button>
          </div>
        </div>
      </div>

      {/* The pieces, small, swiped along under the picture; a tap pops one out. */}
      {pieces.length > 0 && (
        <div className="relative px-3 pt-3">
          {peek != null && pieces[peek] && (
            <div
              role="dialog"
              aria-label={pieces[peek].product_name}
              className="absolute left-3 bottom-[calc(100%-4px)] z-50 w-[min(62%,260px)] rounded-[16px] bg-white shadow-[0_14px_34px_rgba(0,0,0,0.22)] overflow-hidden"
            >
              <div className="relative aspect-[3/4] bg-[#DADBDE]">
                <button type="button" aria-label={`See ${pieces[peek].product_name} in MYRA`} disabled={!pieces[peek].item_id || !onEnterPiece}
                  onClick={() => { const id = pieces[peek].item_id; if (id && onEnterPiece) { setPeek(null); onEnterPiece(id) } }}
                  className="absolute inset-0">
                  <FallbackImage src={pieces[peek].image_url as string} thumbWidth={520} alt={pieces[peek].product_name} onGone={() => { setDeadPieces((d) => new Set(d).add(peek)); setPeek(null) }} className="absolute inset-0 w-full h-full object-cover" />
                </button>
                {!readOnly && !pieces[peek].owned && pieces[peek].item_id && (
                  <button type="button" onClick={() => onToggleItem(pieces[peek].item_id as string)}
                    aria-label={savedItems.has(pieces[peek].item_id as string) ? 'Remove from saved' : 'Save this piece'}
                    className="absolute top-2 left-2 w-9 h-9 rounded-full bg-white/90 shadow-[0_2px_8px_rgba(0,0,0,0.15)] flex items-center justify-center">
                    <span className={`text-[20px] leading-none ${savedItems.has(pieces[peek].item_id as string) ? 'text-[#B83A3A]' : 'text-[#0B0C0E]'}`}>
                      {savedItems.has(pieces[peek].item_id as string) ? '♥' : '♡'}
                    </span>
                  </button>
                )}
                <button type="button" aria-label="Close" onClick={() => setPeek(null)}
                  className="absolute top-2 right-2 w-9 h-9 rounded-full bg-[#141414]/80 text-white text-[20px] leading-none">×</button>
              </div>
              <div className="px-4 py-3">
                {pieces[peek].brand && <p className="text-[15px] font-medium text-[#5B5F66]">{pieces[peek].brand}</p>}
                <p className="text-[16px] text-[#0B0C0E] leading-snug">{pieces[peek].product_name}</p>
                <p className="text-[15px] text-[#3A3D42] mt-1">
                  {pieces[peek].owned ? 'Yours' : pieces[peek].price_gbp != null ? `£${Math.round(pieces[peek].price_gbp as number)}` : ''}
                  {!pieces[peek].owned && pieces[peek].url && (
                    <a href={pieces[peek].url as string} target="_blank" rel="noreferrer" className="ml-3 underline underline-offset-4">Shop</a>
                  )}
                </p>
                {pieces[peek].item_id && onEnterPiece && (
                  <button type="button" onClick={() => { const id = pieces[peek].item_id as string; setPeek(null); onEnterPiece(id) }}
                    className="mt-2 text-[15px] font-medium text-[#0B0C0E] underline underline-offset-4">See in MYRA</button>
                )}
              </div>
            </div>
          )}
          <div data-lenis-prevent className="flex gap-[6px] overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {pieces.map((it, i) => deadPieces.has(i) ? null : (
              <button
                key={`${it.item_id ?? it.product_name}-${i}`}
                type="button"
                aria-label={`${it.brand} ${it.product_name}`}
                onClick={() => setPeek(peek === i ? null : i)}
                className={`relative shrink-0 snap-start w-[58px] h-[77px] rounded-[10px] bg-[#DADBDE] overflow-hidden transition-opacity ${peek === i || peek == null ? '' : 'opacity-60'}`}
              >
                <FallbackImage src={it.image_url as string} thumbWidth={160} alt="" onGone={() => setDeadPieces((d) => new Set(d).add(i))} className="absolute inset-0 w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="px-5 py-5">
        <div className="flex items-baseline justify-between gap-3 mb-3">
          <p className="text-[18px] font-semibold text-[#0B0C0E]">{total_gbp > 0 ? `${look.items.length} pieces · £${Math.round(total_gbp)}` : `${look.items.length} pieces`}</p>
          {/* Pass this look to a friend on MYRA — it lands in their chat. */}
          <ShareWithFriend
            variant="quiet"
            attachment={{
              kind: 'look', look_id: look.look_id, image_url: look.image_url, occasion_label: look.occasion_label,
              items: look.items.map((it) => ({ brand: it.brand, product_name: it.product_name, image_url: it.image_url, url: it.url, price_gbp: it.price_gbp, item_id: it.item_id })),
            }}
          />
        </div>
        {readOnly ? (
          <p className="text-[20px] text-[#55534E]">
            {look.response === 'yes' ? 'She said she would wear this'
              : look.response === 'no' ? 'She said not for her'
              : 'She has not answered yet'}
          </p>
        ) : saved || (look.response && !verdict) ? (
          <p className="text-[20px] text-[#0B0C0E]">
            {(saved ? verdict : look.response) === 'yes' ? 'Loved — noted.' : 'Noted, thank you.'}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => send('yes')}
                disabled={saving}
                className={`${verdict === 'yes' ? 'app-pill-dark' : 'app-pill'} !text-[17px]`}
              >
                I would wear this
              </button>
              <button
                onClick={() => setVerdict('no')}
                disabled={saving}
                className={`${verdict === 'no' ? 'app-pill-dark' : 'app-pill'} !text-[17px]`}
              >
                Not for me
              </button>
            </div>
            {verdict === 'no' && (
              <div className="mt-4 space-y-3">
                <p className="text-[18px] text-[#5B5F66]">Why not? Pick as many as apply.</p>
                <div className="flex flex-wrap gap-2">
                  {REASONS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={reasons.includes(r.id)}
                      onClick={() => setReasons((rs) => rs.includes(r.id) ? rs.filter((x) => x !== r.id) : [...rs, r.id])}
                      className={`text-[18px] px-3.5 py-2 border rounded-full transition-colors ${reasons.includes(r.id) ? 'bg-[#0B0C0E] border-[#0B0C0E] text-white' : 'border-[#C3BFB8] text-[#5B5F66]'}`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={words}
                  onChange={(e) => setWords(e.target.value)}
                  rows={2}
                  placeholder="In your own words — the most useful part"
                  className="w-full text-[20px] bg-transparent border border-[#C3BFB8] px-3 py-2.5 focus:outline-none focus:border-[#0B0C0E] rounded-full"
                />
                <button
                  onClick={() => send('no')}
                  disabled={saving || !reasons.length}
                  className="text-[20px] px-5 py-3 bg-[#0B0C0E] text-white disabled:opacity-40 rounded-full"
                >
                  {saving ? 'Sending…' : 'Send'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </article>
  )
}

/**
 * Her look items are denormalised onto the look row, so they are shaped for the
 * shop panel here rather than refetched. The panel only ever reads these
 * fields; the cast is the boundary between her stored look and the feed's
 * Item type.
 */
function asSourceItem(it: ClientLookItem): Item & { brand: Brand } {
  return {
    item_id: it.item_id ?? `unlinked-${it.product_name}`,
    product_name: it.product_name,
    image_url: it.image_url,
    // Owned pieces have no retailer link — the panel then shows no SHOP, which
    // is right: she already has it.
    retailer_url: it.owned ? null : it.url,
    price: it.price_gbp != null ? String(it.price_gbp) : null,
    currency: 'GBP',
    item_type: it.item_type,
    brand: { name: it.brand },
  } as unknown as Item & { brand: Brand }
}

/** One of her looks in the shape the feed's detail view reads. */
/** Similar / Explore from an open look, never a dead end: her looks for the
 *  same occasion and shape first, then — when those are few — the closest
 *  (Similar) or the most different (Explore) of all her others. */
function widerRelated(look: ClientLook, pool: ClientLook[], mode: 'similar' | 'explore'): ClientLook[] {
  const strict = relatedLooks(look, pool, mode, 6)
  if (strict.length >= 3) return strict
  const seen = new Set([look.look_id, ...strict.map((l) => l.look_id)])
  const rest = pool.filter((l) => !seen.has(l.look_id))
    .map((l) => ({ l, s: lookSimilarity(look, l) }))
    .sort((a, b) => (mode === 'similar' ? b.s - a.s : a.s - b.s))
    .map((x) => x.l)
  return [...strict, ...rest].slice(0, 6)
}

function lookAsOutfit(l: ClientLook): OutfitWithItems {
  return {
    outfit_id: l.look_id,
    image_url: l.image_url,
    aesthetic_label: l.occasion_label,
    status: 'live',
    outfit_item: l.items.map((it, i) => ({
      outfit_item_id: `${l.look_id}-${i}`,
      outfit_id: l.look_id,
      item_id: it.item_id ?? `unlinked-${i}`,
      slot: it.slot ?? it.item_type ?? 'top',
      item: asSourceItem(it),
    })),
  } as unknown as OutfitWithItems
}

// Where each piece's hotspot sits on the shoot — the feed's placeholder map.
function slotPosition(slot: string): { x: number; y: number } {
  const positions: Record<string, { x: number; y: number }> = {
    outerwear: { x: 50, y: 30 },
    top: { x: 45, y: 38 },
    bottom: { x: 50, y: 62 },
    dress: { x: 50, y: 50 },
    shoe: { x: 45, y: 88 },
    bag: { x: 70, y: 60 },
    jewellery: { x: 50, y: 22 },
    accessory: { x: 55, y: 20 },
  }
  return positions[slot] ?? { x: 50, y: 50 }
}

/**
 * The only thing on this page that cannot be answered from what she already
 * has: no other look of hers wears the piece, so MYRA has to make one.
 */
/**
 * KEPT WHILE BROWSING — the pieces she hearted on other people's sites,
 * newest first, along the top of her looks.
 *
 * Resting on one opens what to wear it with underneath: her own looks wearing
 * it when she has some, otherwise MYRA composes around it there and then, the
 * same way the Mirror's panel does on the shop's own page. Composing starts
 * only after she has stayed on a piece — passing the cursor along the rail
 * asks for nothing.
 */
function SavedWhileBrowsing({
  looks, cardProps,
}: {
  looks: ClientLook[]
  cardProps: (l: ClientLook) => any
}) {
  const [pieces, setPieces] = useState<BrowsedPiece[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const dwell = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Resting on a piece shows what MYRA keeps for it (nothing is spent); a
  // click asks for its ways. The sheet does the waiting (lib/styled-ways),
  // and nothing unchecked is shown. Every hook stands above the early
  // return: one below it crashed the room for anyone with a saved piece
  // (React: rendered more hooks than the render before).
  const [asked, setAsked] = useState<string | null>(null)
  const [deadIds, setDeadIds] = useState<Set<string>>(new Set())

  useEffect(() => { savedWhileBrowsing().then(setPieces).catch(() => setPieces([])) }, [])
  useEffect(() => () => { if (dwell.current) clearTimeout(dwell.current) }, [])

  if (!pieces || pieces.length === 0) return null

  const piece = pieces.find((p) => p.item_id === open) ?? null
  const wearing = piece ? looksWearing(piece.item_id, looks) : []

  function rest(p: BrowsedPiece) {
    if (dwell.current) clearTimeout(dwell.current)
    dwell.current = setTimeout(() => setOpen(p.item_id), 400)
  }
  function ask(p: BrowsedPiece) {
    if (dwell.current) clearTimeout(dwell.current)
    setOpen(p.item_id)
    setAsked(p.item_id)
  }

  return (
    <section className="mb-16">
      <SectionHead label="Kept while browsing" note={`${pieces.length} piece${pieces.length === 1 ? '' : 's'} · rest on one to see it styled`} />
      <div data-lenis-prevent className="flex gap-[6px] overflow-x-auto pb-2">
        {pieces.map((p) => !p.image_url || deadIds.has(p.item_id) ? null : (
          <button
            key={p.item_id}
            onMouseEnter={() => rest(p)}
            onFocus={() => rest(p)}
            onClick={() => ask(p)}
            className={`relative flex-none w-[clamp(150px,13vw,230px)] text-left transition-opacity ${open && open !== p.item_id ? 'opacity-60' : ''}`}
          >
            <div className="relative aspect-[3/4] bg-[#DADBDE] rounded-[14px] overflow-hidden">
              <FallbackImage src={p.image_url} thumbWidth={400} alt={p.product_name} onGone={() => setDeadIds((d) => new Set(d).add(p.item_id))} className="absolute inset-0 w-full h-full object-cover" />
              {p.sold && <span className="absolute top-2 left-2 bg-[#0B0C0E] text-white text-[13px] font-medium px-2.5 py-1 rounded-full">Sold</span>}
            </div>
            <p className={`mt-2 text-[17px] text-[#0B0C0E] leading-[1.25] line-clamp-2 ${open === p.item_id ? 'font-semibold' : ''}`}>{p.brand ?? p.product_name}</p>
            <p className="text-[15px] text-[#7C838B]">{p.host ?? ''}{p.price_gbp != null ? `${p.host ? ' · ' : ''}£${Math.round(p.price_gbp)}` : ''}</p>
          </button>
        ))}
      </div>

      {piece && (
        <div className="mt-6">
          <h2 className="app-h2 mb-4">
            {wearing.length
              ? `Your looks wearing the ${String(piece.brand ?? piece.product_name ?? 'piece')}`
              : `What to wear with the ${String(piece.brand ?? piece.product_name ?? 'piece')}`}
          </h2>
          {wearing.length > 0 ? (
            <div className={LOOK_GRID}>
              {wearing.slice(0, 3).map((l) => <LookCard key={l.look_id} {...cardProps(l)} />)}
            </div>
          ) : (
            <WaysToWear
              inline
              itemId={piece.item_id}
              piece={{ item_id: piece.item_id, product_name: piece.product_name, brand: piece.brand, image_url: piece.image_url }}
              heading="What to wear with it"
              autoStart={asked === piece.item_id}
            />
          )}
        </div>
      )}
    </section>
  )
}

// The one case that composes something new: she has no other look wearing the
// piece, so MYRA builds its ways here and now (judged first, kept after). Her
// stylist can still be asked for a delivery around it underneath.
function StyleItemPrompt({ item, look }: { item: ClientLookItem; look: ClientLook }) {
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  return (
    <div className="py-6 space-y-8">
      {item.item_id && (
        <WaysToWear
          inline
          itemId={item.item_id}
          piece={{ item_id: item.item_id, product_name: item.product_name, brand: item.brand, image_url: item.image_url }}
          heading="Other ways to wear it"
        />
      )}
      {sent ? (
        <p className="text-center text-[16px] text-[#7C838B]">In review</p>
      ) : (
      <div className="text-center">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          await requestLooks(
            look.occasion_id ?? 'casual_day',
            null,
            `Style my ${item.brand} ${item.product_name} another way`,
          )
          setBusy(false)
          setSent(true)
        }}
        className="text-[20px] px-6 py-3.5 bg-[#0B0C0E] text-white disabled:opacity-40 rounded-full"
      >
        {busy ? 'Asking…' : 'Ask your stylist for a look around it'}
      </button>
      </div>
      )}
    </div>
  )
}

function AskPanel({
  onDone, testMemberId, firstName, occasionIds, initialWords = '',
}: {
  onDone: () => void
  /** Words carried in from a Looks search ("Create these looks"). */
  initialWords?: string
  /** Her occasions, most often first. Anything she never dresses for is not offered. */
  occasionIds?: string[]
  /** Set in the admin mirror: runs the composer as a test for this member —
   *  nothing is saved, sent or learned unless KEEP is pressed. */
  testMemberId?: string
  firstName: string
}) {
  const [occasion, setOccasion] = useState('')
  const [climate, setClimate] = useState<string | null>(null)
  const [words, setWords] = useState(initialWords)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<AskPreviewResult | null>(null)
  const [kept, setKept] = useState(false)
  // Which test looks you have accepted — only these are kept.
  const [accepted, setAccepted] = useState<Set<number>>(new Set())
  // The open swap: which look, which piece, its options and the picker filters.
  const [swap, setSwap] = useState<{ look: number; piece: number; options: AskSwapOption[] | null; brands: { name: string; count: number }[]; types: string[] } | null>(null)
  const [swapError, setSwapError] = useState<string | null>(null)
  const [swapQ, setSwapQ] = useState('')
  const [swapBrand, setSwapBrand] = useState('')
  const [swapColour, setSwapColour] = useState('')
  const [swapType, setSwapType] = useState('')
  // What was changed on each test look — recorded as learning if it is kept.
  const [edits, setEdits] = useState<AskLookEdits[]>([])

  async function loadOptions(look: number, piece: number, f: { q: string; brand: string; colour: string; itemType: string }) {
    if (!preview) return
    setSwap((cur) => ({ look, piece, options: null, brands: cur?.look === look && cur?.piece === piece ? cur.brands : [], types: cur?.look === look && cur?.piece === piece ? cur.types : [] }))
    const r = await askPreviewAlternates(testMemberId!, occasion, climate, preview.looks[look].items, piece, f)
    if (r.error) { setSwapError(r.error); setSwap(null); return }
    setSwap({ look, piece, options: r.options ?? [], brands: r.brands ?? [], types: r.types ?? [] })
  }

  function openSwap(look: number, piece: number) {
    if (swap && swap.look === look && swap.piece === piece) { setSwap(null); return }
    setSwapError(null)
    setSwapQ(''); setSwapBrand(''); setSwapColour(''); setSwapType('')
    void loadOptions(look, piece, { q: '', brand: '', colour: '', itemType: '' })
  }

  // Filters re-query after a short pause, like the item picker.
  useEffect(() => {
    if (!swap) return
    const timer = setTimeout(() => {
      void loadOptions(swap.look, swap.piece, { q: swapQ, brand: swapBrand, colour: swapColour, itemType: swapType })
    }, 250)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swapQ, swapBrand, swapColour, swapType])

  // Which looks are being re-checked after an edit (Claude's eye takes a few seconds).
  const [checking, setChecking] = useState<Set<number>>(new Set())

  // UNDO: each look keeps what it was before every swap or remove — the pieces,
  // its score and check, and its recorded edits — so undo is instant and the
  // learning never records a change that was taken back.
  type Snapshot = { kind: 'swap' | 'remove'; look: AskPreviewResult['looks'][number]; edits: AskLookEdits }
  const [history, setHistory] = useState<Record<number, Snapshot[]>>({})
  // Bumped on every edit and undo, so a re-check that finishes late never
  // overwrites a look that has changed since.
  const versions = useRef<Record<number, number>>({})

  function pushHistory(look: number, kind: Snapshot['kind']) {
    if (!preview) return
    const snap: Snapshot = { kind, look: preview.looks[look], edits: edits[look] ?? { swaps: [], removes: [] } }
    setHistory((h) => ({ ...h, [look]: [...(h[look] ?? []), snap] }))
  }

  function undo(look: number) {
    const stack = history[look]
    if (!stack?.length) return
    const snap = stack[stack.length - 1]
    versions.current[look] = (versions.current[look] ?? 0) + 1
    setHistory((h) => ({ ...h, [look]: stack.slice(0, -1) }))
    setPreview((cur) => cur && { ...cur, looks: cur.looks.map((l, i) => (i === look ? snap.look : l)) })
    setEdits((prev) => { const next = [...prev]; next[look] = snap.edits; return next })
    setChecking((s) => { const n = new Set(s); n.delete(look); return n })
    if (swap?.look === look) setSwap(null)
    setKept(false)
  }

  async function rescore(look: number, items: any[]) {
    if (!preview) return
    const v = (versions.current[look] = (versions.current[look] ?? 0) + 1)
    setChecking((s) => new Set(s).add(look))
    const r = await rescoreAskLook(testMemberId!, { items, notes: preview.looks[look].notes })
    if (versions.current[look] !== v) return
    setChecking((s) => { const n = new Set(s); n.delete(look); return n })
    if (r.error) return
    setPreview((cur) => cur && {
      ...cur,
      looks: cur.looks.map((l, i) => (i === look ? {
        ...l,
        score: r.score ?? l.score, high: r.high ?? l.high, reasons: r.reasons ?? l.reasons,
        check: r.check !== undefined ? r.check : l.check, sizes: r.sizes ?? l.sizes,
      } : l)),
    })
  }

  function recordEdit(look: number, apply: (e: AskLookEdits) => AskLookEdits) {
    setEdits((prev) => {
      const next = [...prev]
      next[look] = apply(next[look] ?? { swaps: [], removes: [] })
      return next
    })
  }

  async function useOption(look: number, piece: number, opt: AskSwapOption) {
    if (!preview) return
    pushHistory(look, 'swap')
    const out = preview.looks[look].items[piece] as any
    const items = preview.looks[look].items.map((it: any, j: number) => (j === piece ? opt.lookItem : it))
    setPreview({ ...preview, looks: preview.looks.map((l, i) => (i === look ? { ...l, items } : l)) })
    recordEdit(look, (e) => ({ ...e, swaps: [...e.swaps, { slot: out?.slot ?? null, out, in: opt.lookItem }] }))
    setSwap(null)
    setKept(false)
    await rescore(look, items)
  }

  async function removePiece(look: number, piece: number) {
    if (!preview) return
    pushHistory(look, 'remove')
    const out = preview.looks[look].items[piece] as any
    const items = preview.looks[look].items.filter((_: any, j: number) => j !== piece)
    setPreview({ ...preview, looks: preview.looks.map((l, i) => (i === look ? { ...l, items } : l)) })
    recordEdit(look, (e) => ({ ...e, removes: [...e.removes, { slot: out?.slot ?? null, out }] }))
    if (swap?.look === look) setSwap(null)
    setKept(false)
    await rescore(look, items)
  }

  const testing = !!testMemberId

  // THE BRIEF. She picks in her words; each richer occasion rides on one the
  // composer knows, and everything else travels with the request as the brief
  // her stylist reads.
  const [kind, setKind] = useState('')
  const [where, setWhere] = useState<string | null>(null)
  const [when, setWhen] = useState<string | null>(null)
  const [feel, setFeel] = useState<string | null>(null)
  const [weather, setWeather] = useState<string | null>(null)
  const [limits, setLimits] = useState<string[]>([])
  const [around, setAround] = useState('')
  const [budget, setBudget] = useState<string | null>(null)
  const [refine, setRefine] = useState(false)
  const [formOpen, setFormOpen] = useState(true)
  const [moreKinds, setMoreKinds] = useState(false)
  // PLAN FOR SOMETHING IN HER CALENDAR: picking an event fills the brief.
  const [cal, setCal] = useState<CalendarPanelView | null>(null)
  const [calOpen, setCalOpen] = useState(false)
  const [calBusy, setCalBusy] = useState(false)
  const [eventId, setEventId] = useState<string | null>(null)
  async function openCalendar() {
    if (calOpen) { setCalOpen(false); return }
    setCalOpen(true)
    if (!cal) setCal(await loadCalendarPanel(testMemberId))
  }
  async function syncCalendar() {
    setCalBusy(true)
    await syncMyCalendar(testMemberId).catch(() => undefined)
    setCal(await loadCalendarPanel(testMemberId))
    setCalBusy(false)
  }
  function planFor(ev: CalendarPanelView['events'][number]) {
    const k = askKindForEvent(ev.title, ev.occasion)
    pickKind(k)
    setMoreKinds(!!ASK_KINDS.find((x) => x.id === k)?.more)
    const start = new Date(ev.starts_at)
    const h = start.getHours()
    setWhen(ev.all_day ? 'Day' : h < 15 ? 'Day' : h < 18 ? 'Day into night' : h < 21 ? 'Evening' : 'Late')
    const day = start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    setWords(`${ev.title}, ${day}${ev.location ? ` at ${ev.location}` : ''}`)
    setEventId(ev.event_id)
    setCalOpen(false)
  }
  const offered = new Set(occasionIds?.length ? occasionIds : CLIENT_OCCASIONS.map((o) => o.id as string))
  const kinds = ASK_KINDS.filter((k) => (k.needs ? offered.has(k.needs) : offered.has(k.occasion)))
  const picked = ASK_KINDS.find((k) => k.id === kind) ?? null
  const wheres = whereFor(picked, offered)
  const brief = [
    picked?.label, where, when, feel && `feel ${feel.toLowerCase()}`, weather,
    ...limits, around.trim() && `built around ${around.trim()}`, budget, words.trim(),
  ].filter(Boolean).join(' · ')
  // THE SIMPLE ASK: the question MYRA asked back, and her answer.
  const [follow, setFollow] = useState<string | null>(null)
  const [answer, setAnswer] = useState('')
  const wheresFor = whereFor(ASK_KINDS.find((k) => k.id === (kind || askKindFromWords(words))) ?? null, offered).slice(0, 4)
  /** Tap an occasion (kindId), answer the question (reply), or press go. */
  function go(kindId?: string, reply?: string) {
    const id = kindId ?? (kind || askKindFromWords(words) || '')
    const k = ASK_KINDS.find((x) => x.id === id)
    if (!k) { setError('Tap the occasion, or say a little more.'); return }
    setError(null)
    if (kindId) pickKind(kindId)
    const said = [words.trim(), reply?.trim()].filter(Boolean).join(' · ')
    if (reply === undefined && !follow) {
      const q = askFollowUp(k.id, said)
      if (q) { setKind(k.id); setFollow(q); return }
    }
    const tod = when ?? askWhenFor(k.id, said)
    const clim = climate ?? askClimateFromWords(said)
    setOccasion(k.occasion); setClimate(clim)
    const full = [k.label, tod, clim === 'hot' ? 'somewhere hot' : clim === 'cold' ? 'cold weather' : null, said].filter(Boolean).join(' · ')
    void submit(k.occasion, clim, full)
  }

  // Words from a Looks search: start at once when the occasion reads from them.
  const autoWent = useRef(false)
  useEffect(() => {
    if (autoWent.current || !initialWords.trim()) return
    autoWent.current = true
    if (askKindFromWords(initialWords)) go()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function pickKind(id: string) {
    const k = ASK_KINDS.find((x) => x.id === id)!
    setKind(id); setOccasion(k.occasion); setWhere(null)
  }
  function pickWeather(w: string | null) {
    setWeather(w)
    setClimate(w === 'Hot' ? 'hot' : w === 'Cold' ? 'cold' : w === 'Mild' ? 'temperate' : null)
  }

  // Esc closes the pop-out; the page behind stays put.
  useEffect(() => {
    if (!formOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeForm() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formOpen])
  const closeForm = () => (preview ? setFormOpen(false) : onDone())

  async function submit(occ: string = occasion, clim: string | null = climate, said: string = brief) {
    setBusy(true)
    setError(null)
    setKept(false)
    setAccepted(new Set())
    setSwap(null)
    setEdits([])
    setHistory({})
    if (testing) {
      const r = await previewAskForMember(testMemberId!, occ, clim)
      if (r.error) setError(r.error)
      else { setPreview(r); setFormOpen(false) }
    } else {
      const r = await requestLooks(occ, clim, said)
      if (r.error) setError(r.error)
      // Sent: the sheet closes at once and the occasion shows as styling in the
      // Occasions row; her looks never leave the page (Chloe, 2026-12-02).
      else { setSent(true); if (eventId) void planMyEvent(eventId, testMemberId).catch(() => undefined); onDone() }
    }
    setBusy(false)
  }

  if (sent) return null

  const pill = (on: boolean) =>
    `text-[clamp(19px,1.1vw,28px)] px-[1.1em] py-[0.55em] rounded-full transition-colors ${on ? 'bg-[#0B0C0E] text-white' : 'bg-[#F4F4F2] text-[#0B0C0E] hover:bg-[#E9E9E6]'}`
  const step = 'text-[clamp(20px,1.2vw,30px)] text-[#1a1a1a]'
  const optional = <span className="ml-3 text-[clamp(16px,0.9vw,22px)] text-[#7C838B]">optional</span>
  const canSend = !!occasion && !!when && !busy

  return (
    <div className="space-y-6">
      {formOpen && typeof document !== 'undefined' && createPortal(
        <div className="myra-app fixed inset-0 z-[80] !bg-[rgba(43,43,43,0.35)] ![background-image:none] backdrop-blur-[3px] overflow-y-auto" data-lenis-prevent>
          {/* min-h-full centres a short card; a tall one starts at the top and scrolls, never cut off. */}
          <div className="min-h-full flex items-center justify-center px-4 py-8" onMouseDown={(e) => { if (e.target === e.currentTarget) closeForm() }}>
          <div role="dialog" aria-modal="true" aria-label="Ask MYRA"
            className="w-full max-w-[clamp(640px,58vw,1400px)] bg-white rounded-[28px] shadow-[0_30px_60px_-30px_rgba(43,43,43,0.55)] px-[clamp(22px,2.4vw,56px)] py-[clamp(22px,2.2vw,52px)] space-y-[clamp(22px,1.8vw,40px)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="app-h2 !text-[30px] sm:!text-[40px] leading-[1.05]">What are you dressing for?</h2>
                {testing && (
                  <p className="mt-3 app-sub">
                    Test as {firstName}: nothing is sent, saved or learned until you keep a look
                  </p>
                )}
              </div>
              <button type="button" onClick={closeForm} aria-label="Close"
                className="shrink-0 w-[52px] h-[52px] rounded-full bg-[#F4F4F2] text-[26px] text-[#0B0C0E] hover:bg-[#E9E9E6]">×</button>
            </div>

            {/* THE SIMPLE ASK (Chloe, 2026-12-02): type it, or tap the occasion. MYRA reads
                the time of day and the weather from the words; one question back at most. */}
            <form onSubmit={(e) => { e.preventDefault(); go() }}
              className="flex items-center gap-2 rounded-full bg-[#F4F4F2] pl-5 pr-1.5 py-1.5 border-2 border-transparent focus-within:border-[#C9C9C9]">
              <SearchIcon className="w-5 h-5 shrink-0 text-[#5B5F66]" />
              <input value={words} onChange={(e) => { setWords(e.target.value); setFollow(null); setKind('') }} autoFocus
                placeholder="Dinner in Soho, a wedding in June…"
                aria-label="What are you dressing for?"
                className="myra-guide-text min-w-0 flex-1 bg-transparent py-2.5 text-[17px] sm:text-[19px] text-[#0B0C0E] outline-none placeholder:text-[#8A8F95]" />
              <button type="submit" disabled={busy || (!words.trim() && !kind)} aria-label="Create looks"
                className="shrink-0 w-[46px] h-[46px] rounded-full bg-[#0B0C0E] text-white grid place-items-center disabled:opacity-30">
                <ArrowIcon className="w-5 h-5" />
              </button>
            </form>

            {/* One question back, answered in a word or a tap. */}
            {follow && (
              <div className="rounded-[22px] bg-[#F7F7F5] px-5 py-5">
                <p className="text-[19px] sm:text-[21px] font-semibold text-[#0B0C0E]">{follow}</p>
                {wheresFor.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {wheresFor.map((w) => <button key={w} type="button" onClick={() => go(undefined, w)} className={pill(false).replace('bg-[#F4F4F2]', 'bg-white')}>{w}</button>)}
                  </div>
                )}
                <form onSubmit={(e) => { e.preventDefault(); go(undefined, answer) }} className="mt-3 flex items-center gap-2">
                  <input value={answer} onChange={(e) => setAnswer(e.target.value)} autoFocus placeholder={follow.startsWith('Where are you heading') ? 'Lisbon, the Alps…' : 'A local spot, somewhere smart…'}
                    className="myra-guide-text min-w-0 flex-1 rounded-full bg-white px-5 py-3 text-[17px] outline-none border-2 border-transparent focus:border-[#C9C9C9]" />
                  <button type="submit" disabled={busy} className="app-pill-dark shrink-0">{busy ? 'Sending…' : 'Go'}</button>
                </form>
                <button type="button" onClick={() => go(undefined, '')} disabled={busy} className="mt-3 text-[15px] text-[#5B5F66] underline underline-offset-4">Skip</button>
              </div>
            )}

            {!follow && (
              <section>
                <div className="flex flex-wrap gap-2.5">
                  {kinds.filter((k) => !k.more || moreKinds || kind === k.id).map((k) => (
                    <button key={k.id} type="button" disabled={busy} onClick={() => go(k.id)} className={pill(kind === k.id)}>{k.label}</button>
                  ))}
                  {kinds.some((k) => k.more) && (
                    <button type="button" onClick={() => setMoreKinds(!moreKinds)}
                      className="text-[clamp(17px,1.1vw,24px)] px-[1.1em] py-[0.55em] rounded-full border-2 border-dashed border-[#C9C9C6] text-[#55534E] hover:text-[#0B0C0E]">
                      {moreKinds ? '− Fewer' : '+ More occasions'}
                    </button>
                  )}
                </div>
              </section>
            )}

            <div>
              <button type="button" onClick={openCalendar}
                className="myra-silver-button !w-auto !inline-flex items-center gap-3 px-[1.3em] !py-[0.6em] text-[clamp(19px,1.1vw,28px)] tracking-[0.04em]">
                <svg viewBox="0 0 24 24" className="w-[1.1em] h-[1.1em]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
                  <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" />
                </svg>
                Plan for something in my calendar
              </button>
              {calOpen && (
                <div className="mt-4 rounded-[20px] bg-[#F7F7F5] px-5 py-5">
                  {!cal ? (
                    <p className="text-[clamp(18px,1vw,24px)] text-[#5B5F66]">Opening your calendar…</p>
                  ) : cal.error ? (
                    <p className="text-[clamp(18px,1vw,24px)] text-[#7C838B]">{cal.error}</p>
                  ) : !cal.connections.length ? (
                    <div className="flex flex-wrap items-center gap-4">
                      <p className="text-[clamp(18px,1vw,24px)] text-[#55534E]">Connect your Apple Calendar and MYRA lists what is coming up.</p>
                      <AppleCalendarConnect testMemberId={testMemberId} textClass="text-[clamp(18px,1vw,24px)]" onDone={async (m) => { if (/^Connected/.test(m)) { setCal(await loadCalendarPanel(testMemberId)) } else { setCal((c) => (c ? { ...c, error: m } : c)) } }} />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-[clamp(18px,1vw,24px)] text-[#5B5F66]">Coming up: pick one and MYRA fills in the brief.</p>
                        <button type="button" disabled={calBusy} onClick={syncCalendar} className={pill(false).replace('bg-[#F4F4F2]', 'bg-white')}>{calBusy ? 'Syncing…' : 'Sync calendar'}</button>
                      </div>
                      {cal.events.filter((e) => e.status !== 'ignored').length ? (
                        <div className="flex flex-wrap gap-2.5">
                          {cal.events.filter((e) => e.status !== 'ignored').slice(0, 12).map((e) => (
                            <button key={e.event_id} type="button" onClick={() => planFor(e)} className={pill(eventId === e.event_id).replace('bg-[#F4F4F2]', 'bg-white')}>
                              <span className="myra-guide-text">{e.title}</span>
                              <span className="ml-2 opacity-60">{new Date(e.starts_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[clamp(18px,1vw,24px)] text-[#55534E]">Nothing worth dressing for in the next few weeks. Sync to check again.</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {busy && !testing && <p className="text-[17px] text-[#5B5F66]">Sending to MYRA…</p>}
            {testing && (
              <p className="text-[15px] text-[#7C838B]">Test: the composer uses the occasion and the weather read from the words.</p>
            )}
            {error && <p className="text-[18px] text-[#B83A3A]">{error}</p>}
          </div>
          </div>
        </div>,
        document.body,
      )}

      {preview && (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setFormOpen(true)} className="myra-silver-button !w-auto px-[1.6em] text-[20px] tracking-[0.08em]">Change the brief</button>
          <button type="button" onClick={() => void submit()} disabled={busy} className="text-[20px] px-7 py-3.5 rounded-full bg-white text-[#0B0C0E] shadow-[0_8px_18px_-12px_rgba(43,43,43,0.5)]">{busy ? 'Composing…' : 'Run the test again'}</button>
          <button type="button" onClick={onDone} className="text-[20px] px-7 py-3.5 rounded-full bg-white text-[#0B0C0E] shadow-[0_8px_18px_-12px_rgba(43,43,43,0.5)]">Close</button>
        </div>
      )}
      {!formOpen && error && <p className="text-[20px] text-[#B83A3A]">{error}</p>}

      {preview && (
        <div className="space-y-5 pt-2">
          <div>
            <h2 className="app-h2">What MYRA would make</h2>
            <p className="app-sub mt-2">
              {preview.looks.length} looks · {preview.looks.filter((l) => l.check?.verdict === 'works').length} pass MYRA&rsquo;s eye ·{' '}
              {preview.scoreUsable
                ? 'each % is Claude looking at the photos together — colours, pieces, her rules — and every piece checked in her size'
                : 'the look check did not run — % is from her history only and is not yet reliable'}
            </p>
            {(preview.hiddenByCheck ?? 0) > 0 && (
              <p className="text-[18px] text-[#7C838B] mt-3">
                {preview.hiddenByCheck} more look{preview.hiddenByCheck === 1 ? ' was' : 's were'} composed and not shown — the check caught: {preview.hiddenIssues?.join(' · ')}
              </p>
            )}
          </div>
          {preview.looks.map((l, i) => (
            <div key={i} className="rounded-[14px] overflow-hidden bg-[#EDEBE7]">
              <div className="flex items-center justify-between gap-4 flex-wrap px-5 py-4 border-b border-[#C3BFB8]">
                <div className="flex items-center gap-4">
                  <p className="text-[20px] text-[#0B0C0E]">LOOK {i + 1}</p>
                  <button
                    onClick={() => {
                      setKept(false)
                      setAccepted((prev) => {
                        const next = new Set(prev)
                        if (next.has(i)) next.delete(i); else next.add(i)
                        return next
                      })
                    }}
                    className={`text-[18px] tracking-[0.08em] px-4 py-2 border transition-colors ${accepted.has(i) ? 'bg-[#0B0C0E] border-[#0B0C0E] text-white' : 'border-[#5B5F66] text-[#0B0C0E] hover:border-[#0B0C0E]'}`}
                  >
                    {accepted.has(i) ? '✓ ACCEPTED' : 'ACCEPT THIS LOOK'}
                  </button>
                  {(history[i]?.length ?? 0) > 0 && (
                    <button
                      onClick={() => undo(i)}
                      className="text-[18px] tracking-[0.08em] px-4 py-2 border border-[#5B5F66] text-[#0B0C0E] hover:border-[#0B0C0E] transition-colors rounded-full"
                      title="Put the look back as it was before your last change"
                    >
                      ↶ UNDO {history[i][history[i].length - 1].kind === 'swap' ? 'SWAP' : 'REMOVE'}
                    </button>
                  )}
                </div>
                <p className={`text-[20px] ${checking.has(i) ? 'text-[#5B5F66]' : l.check?.verdict === 'clashes' ? 'text-[#B83A3A]' : l.high ? 'text-[#0B0C0E]' : 'text-[#7C838B]'}`}>
                  {checking.has(i)
                    ? 'Checking the look…'
                    : `${Math.round(l.score * 100)}% · ${l.check
                      ? l.check.verdict === 'works' ? 'Passes MYRA’s eye' : l.check.verdict === 'borderline' ? 'One piece needs a look' : 'Clashes'
                      : l.high ? 'High confidence' : 'Not checked'}`}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-[6px] p-[6px]">
                {l.items.map((it: any, j: number) => (
                  <div key={j}>
                    <div className="relative aspect-[3/4] bg-[#DADBDE] overflow-hidden rounded-[14px]">
                      {it.image_url && (
                        <FallbackImage src={it.image_url} thumbWidth={500} alt={it.product_name} className="absolute inset-0 w-full h-full object-cover" />
                      )}
                    </div>
                    <div className="px-3 py-2.5">
                      <p className="text-[15px] font-medium text-[#5B5F66] truncate">
                        {it.brand}{it.item_type ? ` · ${String(it.item_type).replace(/_/g, ' ')}` : ''}
                      </p>
                      <p className="text-[20px] text-[#0B0C0E] leading-tight line-clamp-2">{it.product_name}</p>
                      {typeof it.price_gbp === 'number' && !it.owned && (
                        <p className="text-[20px] text-[#55534E]">£{Math.round(it.price_gbp)}</p>
                      )}
                      {it.owned && <p className="text-[18px] text-[#7C838B]">Already hers</p>}
                      {!it.owned && it.item_id && l.sizes?.[it.item_id] && (
                        <p className={`text-[18px] ${l.sizes[it.item_id].verdict === 'in_size' ? 'text-[#0B0C0E]' : l.sizes[it.item_id].verdict === 'not_in_size' ? 'text-[#B83A3A]' : 'text-[#7C838B]'}`}>
                          {l.sizes[it.item_id].verdict === 'in_size'
                            ? `In her size${l.sizes[it.item_id].label ? ` · ${l.sizes[it.item_id].label}` : ''}`
                            : l.sizes[it.item_id].verdict === 'not_in_size' ? 'Not in her size' : 'Size not confirmed'}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                        {it.slot && (
                          <button
                            onClick={() => openSwap(i, j)}
                            className={`text-[16px] font-medium underline underline-offset-4 ${swap?.look === i && swap?.piece === j ? 'text-[#0B0C0E]' : 'text-[#7C838B]'}`}
                          >
                            {swap?.look === i && swap?.piece === j ? 'Close' : '⇄ Swap'}
                          </button>
                        )}
                        <button
                          onClick={() => removePiece(i, j)}
                          className="text-[16px] font-medium underline underline-offset-4 text-[#B83A3A]"
                        >
                          ✕ Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Swap options for the open piece — the same ranking as ⇄ SWAP
                  on a composed look. Choosing one replaces it here only. */}
              {swap?.look === i && (
                <div className="border-t border-[#C3BFB8] px-[6px] pb-[6px]">
                  <p className="text-[20px] text-[#0B0C0E] px-2 pt-4 pb-3">
                    Swap {l.items[swap.piece]?.product_name} for:
                  </p>
                  {/* Search + brand, type and colour — the item picker's filters. */}
                  <div className="px-2 pb-4 space-y-3">
                    <div className="flex flex-wrap gap-3">
                      <input
                        value={swapQ}
                        onChange={(e) => setSwapQ(e.target.value)}
                        placeholder="Search pieces — brand, name, colour"
                        className="flex-1 min-w-[240px] text-[20px] bg-white border border-[#5B5F66] px-4 py-2.5 placeholder:text-[#8C8A85] focus:outline-none focus:border-[#0B0C0E] rounded-full"
                      />
                      <select
                        value={swapBrand}
                        onChange={(e) => setSwapBrand(e.target.value)}
                        className="text-[20px] bg-white border border-[#5B5F66] px-3 py-2.5 focus:outline-none rounded-full"
                      >
                        <option value="">All brands</option>
                        {swap.brands.map((b) => <option key={b.name} value={b.name}>{b.name} ({b.count})</option>)}
                      </select>
                    </div>
                    {swap.types.length > 1 && (
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => setSwapType('')} className={`text-[16px] px-3 py-1.5 border ${!swapType ? 'bg-[#0B0C0E] border-[#0B0C0E] text-white' : 'border-[#7C838B] text-[#0B0C0E]'} rounded-full`}>All types</button>
                        {swap.types.map((ty) => (
                          <button key={ty} onClick={() => setSwapType(swapType === ty ? '' : ty)} className={`text-[16px] px-3 py-1.5 border ${swapType === ty ? 'bg-[#0B0C0E] border-[#0B0C0E] text-white' : 'border-[#7C838B] text-[#0B0C0E]'} rounded-full`}>
                            {PICKER_TYPES.find((p) => p.value === ty)?.label ?? ty.replace(/_/g, ' ')}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {PICKER_COLOURS.map((c) => (
                        <button
                          key={c.value}
                          onClick={() => setSwapColour(swapColour === c.value ? '' : c.value)}
                          title={c.label}
                          className={`flex items-center gap-2 text-[16px] px-3 py-1.5 border rounded-full ${swapColour === c.value ? 'border-[#0B0C0E] bg-white' : 'border-[#C3BFB8]'}`}
                        >
                          <span className="w-4 h-4 rounded-full border border-[#9B978F]" style={{ background: c.swatch }} />
                          {c.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[18px] text-[#55534E]">
                      {swap.options === null ? 'Finding pieces…' : swap.options.length ? `${swap.options.length} piece${swap.options.length === 1 ? '' : 's'} she can wear here` : 'Nothing matches — clear a filter.'}
                    </p>
                  </div>
                  {swap.options && swap.options.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-[6px]">
                      {swap.options.map((o) => (
                        <button key={o.item_id} onClick={() => useOption(i, swap.piece, o)} className="group text-left">
                          <div className="relative aspect-[3/4] bg-[#DADBDE] overflow-hidden rounded-[14px] transition-opacity group-hover:opacity-85">
                            {o.image_url && <FallbackImage src={o.image_url} thumbWidth={400} alt={o.product_name} className="absolute inset-0 w-full h-full object-cover" />}
                          </div>
                          <div className="px-2.5 py-2">
                            <p className="text-[15px] font-medium text-[#5B5F66] truncate">{o.brand_name}{o.item_type ? ` · ${String(o.item_type).replace(/_/g, ' ')}` : ''}</p>
                            <p className="text-[18px] text-[#0B0C0E] leading-tight line-clamp-2">{o.product_name}</p>
                            {typeof o.price_gbp === 'number' && <p className="text-[18px] text-[#55534E]">£{Math.round(o.price_gbp)}</p>}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {l.reasons.length > 0 && (
                <p className="text-[18px] text-[#55534E] px-5 py-4 border-t border-[#C3BFB8]">
                  WHY: {l.reasons.join(' · ')}
                </p>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-4">
            <button
              disabled={busy || kept || accepted.size === 0}
              onClick={async () => {
                setBusy(true)
                const keptIdx = preview.looks.map((_, i) => i).filter((i) => accepted.has(i))
                const chosen = keptIdx.map((i) => ({ items: preview.looks[i].items, notes: preview.looks[i].notes }))
                const chosenEdits = keptIdx.map((i) => edits[i] ?? { swaps: [], removes: [] })
                // What MYRA made and you did not take is a lesson as much as what you kept.
                const passedOver = preview.looks.filter((_, i) => !accepted.has(i)).map((l) => ({ items: l.items, notes: l.notes }))
                // Kept looks get a light Higgsfield shoot straight away.
                const r = await keepAskPreview(testMemberId!, occasion, climate, words, chosen, chosenEdits, true, passedOver)
                setBusy(false)
                if (r.error) setError(r.error)
                else setKept(true)
              }}
              className="text-[20px] px-7 py-3.5 border border-[#0B0C0E] text-[#0B0C0E] hover:bg-[#0B0C0E] hover:text-white transition-colors disabled:opacity-40 rounded-full"
            >
              {kept
                ? `Kept ${accepted.size} — light shoot${accepted.size === 1 ? '' : 's'} started, in DELIVERIES as a draft`
                : accepted.size
                  ? `Keep ${accepted.size} accepted look${accepted.size === 1 ? '' : 's'} and shoot ${accepted.size === 1 ? 'it' : 'them'}`
                  : 'Accept a look to keep it'}
            </button>
            <p className="text-[18px] text-[#5B5F66]">Only accepted looks are kept, each with a light Higgsfield shoot — one picture, which lands on the draft in DELIVERIES in a few minutes. Swaps and removals on a kept look teach the composer, as on a delivery. She still sees nothing until you send.</p>
            {swapError && <p className="text-[20px] text-[#B83A3A] w-full">{swapError}</p>}
          </div>
        </div>
      )}
    </div>
  )
}

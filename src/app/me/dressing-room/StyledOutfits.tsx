'use client'

// STYLED — outfits MYRA put together from what she already owns. The grid
// shows first (the pieces' own pictures); a whole outfit is made on her avatar
// only when she taps it (lib/avatar/try-on, MYRA's layer pipeline).

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import FallbackImage from '@/components/FallbackImage'
import { loadWardrobeStyled, tryOnMyOutfit, type StyledOutfit, type StyledShelf } from './styled-actions'
import type { TryOn } from '@/lib/avatar/try-on'

const POLL_MS = 8_000

export default function StyledOutfits({ testMemberId, open }: { testMemberId?: string; open: boolean }) {
  const [shelf, setShelf] = useState<StyledShelf | null>(null)
  const [chosen, setChosen] = useState<StyledOutfit | null>(null)
  const asked = useRef(false)

  // First open: read what is kept, and ask for more once if the shelf is short.
  useEffect(() => {
    if (!open || asked.current) return
    asked.current = true
    loadWardrobeStyled(testMemberId, { ask: true }).then(setShelf).catch(() => setShelf({ outfits: [], working: false, needsWardrobe: false, error: 'MYRA could not read your styled outfits just now' }))
  }, [open, testMemberId])

  // While MYRA is building, read again now and then (never asking twice).
  useEffect(() => {
    if (!open || !shelf?.working) return
    const t = setTimeout(() => { loadWardrobeStyled(testMemberId).then(setShelf).catch(() => {}) }, POLL_MS)
    return () => clearTimeout(t)
  }, [open, shelf, testMemberId])

  if (!shelf) return <p className="app-sub text-center py-10">Reading your wardrobe…</p>
  if (shelf.error) return <p className="app-body text-center text-[#B83A3A] py-6">{shelf.error}</p>
  if (shelf.needsWardrobe) {
    return (
      <section className="app-card px-6 py-10 text-center space-y-4">
        <p className="app-body text-[#4A4E57]">Add a few of your pieces and MYRA styles them into outfits here.</p>
        {!testMemberId && <Link href="/me/wardrobe" className="app-pill-dark">Add your pieces</Link>}
      </section>
    )
  }

  return (
    <div className="space-y-4">
      {shelf.working && <p className="app-sub text-center">Styling more from your wardrobe…</p>}
      {!shelf.outfits.length && !shelf.working && (
        <p className="app-body text-center text-[#4A4E57] py-6">No outfits yet — check back soon.</p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shelf.outfits.map((o) => (
          <button key={o.styled_way_id} type="button" onClick={() => setChosen(o)} className="app-card overflow-hidden text-left p-0" aria-label="See this outfit on your avatar">
            <OutfitTiles outfit={o} />
          </button>
        ))}
      </div>
      {chosen && <OnAvatar outfit={chosen} testMemberId={testMemberId} onClose={() => setChosen(null)} />}
    </div>
  )
}

/** The pieces themselves: the hero large, the rest beside it. */
function OutfitTiles({ outfit }: { outfit: StyledOutfit }) {
  const pieces = outfit.items.slice(0, 4)
  return (
    <div className="grid grid-cols-2 gap-px bg-[#EEEFF1] aspect-[3/4]">
      {pieces.map((p, i) => (
        <div key={p.item_id ?? p.product_name} className={`relative bg-white ${pieces.length === 3 && i === 0 ? 'row-span-2' : ''} ${pieces.length === 2 ? 'row-span-2' : ''}`}>
          <FallbackImage src={p.image_url ?? ''} alt={p.product_name ?? ''} className="absolute inset-0 h-full w-full object-cover" />
        </div>
      ))}
    </div>
  )
}

function OnAvatar({ outfit, testMemberId, onClose }: { outfit: StyledOutfit; testMemberId?: string; onClose: () => void }) {
  const ids = outfit.items.map((i) => i.item_id).filter((x): x is string => !!x)
  const [t, setT] = useState<TryOn>({ state: 'idle' })
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (testMemberId) { setT({ state: 'failed', message: 'Avatars are not made for test members' }); return }
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = (r: TryOn) => {
      if (!live) return
      setT(r)
      if (r.state === 'making') timer = setTimeout(() => { tryOnMyOutfit(ids).then(poll).catch(() => poll({ state: 'failed', message: 'That did not work — try again' })) }, 4_000)
    }
    tryOnMyOutfit(ids, true).then(poll).catch(() => poll({ state: 'failed', message: 'That did not work — try again' }))
    return () => { live = false; if (timer) clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outfit.styled_way_id, round])

  return (
    <div className="fixed inset-0 z-[80] bg-white flex flex-col" data-lenis-prevent role="dialog" aria-label="Outfit on your avatar">
      <div className="flex items-center justify-between px-5 pt-[calc(env(safe-area-inset-top)+12px)] pb-3">
        <p className="app-h2 !text-[20px]">On you</p>
        <button type="button" onClick={onClose} className="app-circle" aria-label="Close">×</button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+96px)] space-y-5">
        <div className="relative mx-auto w-full max-w-[420px] aspect-[3/4] rounded-[20px] bg-[#F4F5F6] overflow-hidden grid place-items-center">
          {t.state === 'ready' && t.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={t.image_url} alt="This outfit on your avatar" className="absolute inset-0 h-full w-full object-cover" />
          ) : t.state === 'no_avatar' ? (
            <div className="text-center px-6 space-y-4">
              <p className="app-body text-[#4A4E57]">Make your avatar first, then see this outfit on you.</p>
              <Link href="/me/avatar" className="app-pill-dark">Make my avatar</Link>
            </div>
          ) : t.state === 'unwearable' ? (
            <p className="app-body text-[#4A4E57] text-center px-6">Nothing here your avatar can wear.</p>
          ) : t.state === 'failed' ? (
            <div className="text-center px-6 space-y-4">
              <p className="app-body text-[#4A4E57]">{t.message ?? 'That did not work.'}</p>
              {!testMemberId && <button type="button" className="app-pill" onClick={() => { setT({ state: 'making' }); setRound((r) => r + 1) }}>Try again</button>}
            </div>
          ) : (
            <p className="app-sub text-center px-6">
              Dressing your avatar{t.total ? ` · ${t.done ?? 0} of ${t.total}` : '…'}
            </p>
          )}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {outfit.items.map((p) => (
            <div key={p.item_id ?? p.product_name} className="space-y-1">
              <div className="relative aspect-[3/4] rounded-[12px] overflow-hidden bg-[#F4F5F6]">
                <FallbackImage src={p.image_url ?? ''} alt={p.product_name ?? ''} className="absolute inset-0 h-full w-full object-cover" />
              </div>
              {p.brand && <p className="text-[13px] font-semibold truncate">{p.brand}</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

'use client'

// ONE OF HER PIECES — how it has been styled, and new ways to wear it:
// STYLE THIS for an occasion, or FIND SKIRTS TO GO WITH IT. Outfits come from
// the same composer and look check as a delivery; nothing is saved.

import { useState } from 'react'
import Link from 'next/link'
import FallbackImage from '@/components/FallbackImage'
import OutfitCard from '@/components/me/ComposedLookCard'
import type { OwnedPieceView, StyledLook } from '@/app/admin/private-stylist/actions'
import { styleMyPiece } from './actions'
import WaysToWear from '@/components/me/WaysToWear'
import { useWaysReady } from '@/components/me/ways-watch'

export default function PieceClient({
  view, testMemberId, onBack,
}: {
  view: OwnedPieceView
  testMemberId?: string
  onBack?: () => void
}) {
  const piece = view.piece
  const [asked, setAsked] = useState<string | null>(null)
  const [results, setResults] = useState<StyledLook[] | null>(null)
  const [hidden, setHidden] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ways, setWays] = useState(false)
  const waysReady = useWaysReady(piece?.item_id)

  async function run(label: string, opts: { occasion?: string; withType?: string }) {
    if (!piece) return
    setAsked(label)
    setBusy(true)
    setError(null)
    setResults(null)
    const r = await styleMyPiece(piece.item_id, opts, testMemberId)
    setBusy(false)
    setResults(r.looks)
    setHidden(r.hidden ?? 0)
    if (r.error) setError(r.error)
  }

  const back = onBack
    ? <button onClick={onBack} className="text-[22px] text-[#3A3D42] underline underline-offset-4">← Your dressing room</button>
    : <Link href="/me/dressing-room" className="text-[22px] text-[#3A3D42] underline underline-offset-4">← Your dressing room</Link>

  return (
    <div className={`myra-pearl relative -mx-6 sm:-ml-8 sm:-mr-10 min-h-screen ${testMemberId ? '' : '-my-10'}`}>
      <div className="w-full px-6 sm:px-10 py-10 max-w-[1600px] mx-auto space-y-14">
        {back}
        {!piece ? (
          <p className="text-[22px] text-[#B83A3A]">{view.error ?? 'That piece is not in your wardrobe.'}</p>
        ) : (
          <>
            <section className="grid grid-cols-1 md:grid-cols-[minmax(0,420px)_1fr] gap-8 items-start">
              <div className="relative aspect-[3/4] bg-[#DADBDE] overflow-hidden rounded-[14px]">
                {piece.image_url && <FallbackImage src={piece.image_url} thumbWidth={900} alt={piece.product_name} className="absolute inset-0 w-full h-full object-cover" />}
              </div>
              <div className="space-y-4">
                <p className="app-sub">Your own piece</p>
                <h1 className="text-[clamp(28px,4vw,56px)] text-[#3A3D42] leading-[1.1]">{piece.product_name}</h1>
                <p className="text-[22px] text-[#5B5F66]">
                  {piece.styled_in ? `Styled in ${piece.styled_in} look${piece.styled_in === 1 ? '' : 's'} so far.` : 'Not styled yet — try it below.'}
                </p>
                <button
                  type="button"
                  onClick={() => setWays(true)}
                  className="text-[22px] px-6 py-3.5 rounded-full bg-[#3A3D42] text-white"
                >
                  Ways to wear it{waysReady ? ' · ready' : ''}
                </button>
              </div>
            </section>
            {ways && (
              <WaysToWear
                itemId={piece.item_id}
                piece={{ item_id: piece.item_id, product_name: piece.product_name, image_url: piece.image_url, brand: null }}
                testMemberId={testMemberId}
                onClose={() => setWays(false)}
              />
            )}

            {/* STYLE THIS */}
            <section className="space-y-5">
              <h2 className="app-h2">Style this</h2>
              <p className="text-[22px] text-[#3A3D42]">What are you wearing it for?</p>
              <div className="flex flex-wrap gap-3">
                {view.occasions.map((o) => (
                  <button
                    key={o.id}
                    disabled={busy}
                    onClick={() => run(o.label, { occasion: o.id })}
                    className={`text-[22px] px-6 py-3.5 border transition-colors disabled:opacity-50 ${asked === o.label ? 'bg-[#3A3D42] border-[#3A3D42] text-white' : 'border-[#3A3D42] text-[#3A3D42] hover:bg-[#3A3D42] hover:text-white'} rounded-full`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {view.finders.length > 0 && (
                <>
                  <p className="text-[22px] text-[#3A3D42] pt-2">Or find something to go with it:</p>
                  <div className="flex flex-wrap gap-3">
                    {view.finders.map((f) => {
                      const label = `Find ${f.label} to go with it`
                      return (
                        <button
                          key={f.itemType}
                          disabled={busy}
                          onClick={() => run(label, { withType: f.itemType })}
                          className={`text-[22px] px-6 py-3.5 border transition-colors disabled:opacity-50 ${asked === label ? 'bg-[#3A3D42] border-[#3A3D42] text-white' : 'border-[#3A3D42] text-[#3A3D42] hover:bg-[#3A3D42] hover:text-white'} rounded-full`}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}

              {busy && <p className="text-[22px] text-[#5B5F66]">Putting outfits together and checking them…</p>}
              {error && <p className="text-[22px] text-[#B83A3A]">{error}</p>}
              {results && results.length > 0 && (
                <div className="space-y-3">
                  <p className="app-sub">{asked}</p>
                  {view.test && hidden > 0 && (
                    <p className="text-[18px] text-[#7C838B]">{hidden} more outfit{hidden === 1 ? ' was' : 's were'} composed and not shown — they failed the look check or her size.</p>
                  )}
                  <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                    {results.map((l, i) => <OutfitCard key={i} look={l} heroId={piece.item_id} />)}
                  </div>
                </div>
              )}
            </section>

            {/* HOW IT HAS BEEN STYLED */}
            <section className="space-y-5">
              <h2 className="app-h2">How it&rsquo;s been styled</h2>
              {view.styled.length === 0 ? (
                <p className="text-[22px] text-[#5B5F66]">No looks with this piece yet.</p>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                  {view.styled.map((l) => <OutfitCard key={l.look_id ?? ''} look={l} heroId={piece.item_id} />)}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}

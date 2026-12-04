'use client'

// ONE STUDIO OUTFIT, OPENED — its picture, then every piece in it.
//
// A studio outfit (the outfit table, what the feed shows) used to be a closed
// picture wherever it appeared under a piece. Now it opens: the pieces are laid
// out under the picture, each with its heart, and tapping a piece opens the
// WAYS TO WEAR IT sheet for that piece — the other studio outfits it is in,
// then MYRA's own ways for her. Chloe, 2026-11-08: "click on the outfit and
// click on say the skirt and then see the other outfits associated with the
// skirt underneath. All clickable, all saveable."
//
// Nothing is composed or judged here: the pieces are the outfit's own rows.

import { useState } from 'react'
import FallbackImage from '@/components/FallbackImage'
import SaveOutfit from '@/components/me/SaveOutfit'
import SavePieceHeart from '@/components/me/SavePieceHeart'
import WaysToWear from '@/components/me/WaysToWear'
import { BackIcon } from '@/components/me/AppIcons'
import type { LookItem } from '@/lib/pilot-stylist'
import type { WaysPiece } from '@/app/me/ways/actions'

const T = 'text-[19px] xl:text-[22px] 2xl:text-[26px]'
const T_SMALL = 'text-[17px] xl:text-[20px] 2xl:text-[23px]'

export interface SheetLook {
  image_url?: string | null
  items: LookItem[]
  why?: string
  occasion_id?: string | null
  occasion_label?: string | null
}

export default function StudioLookSheet({ look, heroId, testMemberId, onClose }: {
  look: SheetLook
  /** The piece this outfit was reached from, ringed among the pieces. */
  heroId?: string
  testMemberId?: string
  onClose: () => void
}) {
  // The piece she tapped: its own WAYS TO WEAR IT sheet opens over this one.
  const [waysFor, setWaysFor] = useState<WaysPiece | null>(null)
  // A dead picture drops its piece tile; the piece it was reached from leads.
  const [gone, setGone] = useState<Set<string>>(() => new Set())
  const [lookGone, setLookGone] = useState(false)
  const pieces = look.items
    .filter((it) => it.item_id && it.image_url && !gone.has(it.item_id))
    .sort((a, b) => Number(b.item_id === heroId) - Number(a.item_id === heroId))

  return (
    // Stops above the phone's tab bar, so every room is still a tap away.
    <div data-lenis-prevent className="fixed inset-x-0 top-0 bottom-[calc(68px+env(safe-area-inset-bottom))] sm:bottom-0 z-[130] overflow-y-auto myra-pearl" role="dialog" aria-label="Outfit from the studio">
      <div className="w-full px-6 sm:px-10 pt-[calc(40px+env(safe-area-inset-top,0px))] pb-10 max-w-[1700px] mx-auto space-y-8">
        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[15px] font-medium text-[#5B5F66]">From the studio</p>
            {look.occasion_label && <p className={`${T} text-[#0B0C0E] leading-tight`}>{look.occasion_label}</p>}
          </div>
          <button type="button" onClick={onClose} className="text-[16px] text-[#3A3D42] inline-flex items-center gap-1 flex-none"><BackIcon className="w-5 h-5" />Back</button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,520px)_1fr] gap-8 xl:gap-12 items-start">
          {look.image_url && !lookGone ? (
            <div className="relative aspect-[3/4] bg-[#E4E2DD] rounded-[14px] overflow-hidden">
              <FallbackImage src={look.image_url} thumbWidth={1100} alt="" onGone={() => setLookGone(true)} className="absolute inset-0 w-full h-full object-cover object-top" />
            </div>
          ) : (
            <div className="aspect-[3/4] bg-[#DADBDE] rounded-[14px] flex items-center justify-center">
              <p className="text-[15px] text-[#5B5F66]">Being photographed</p>
            </div>
          )}

          <div className="space-y-5">
            <p className="text-[15px] font-medium text-[#5B5F66]">The pieces · {pieces.length}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {pieces.map((it) => {
                const id = it.item_id as string
                return (
                  <div key={id} className="relative">
                    <button
                      type="button"
                      onClick={() => setWaysFor({ item_id: id, product_name: it.product_name, brand: it.brand ?? null, image_url: it.image_url ?? null, url: it.url ?? null, price_gbp: it.price_gbp ?? null })}
                      className="block w-full text-left"
                      aria-label={`${it.brand} ${it.product_name} — see it in other outfits`}
                    >
                      <div className="relative aspect-[3/4] bg-[#EEEFF1] rounded-[14px] overflow-hidden">
                        <FallbackImage src={it.image_url} thumbWidth={500} alt={it.product_name} onGone={() => setGone((g) => new Set(g).add(id))} className="absolute inset-0 w-full h-full object-cover" />
                      </div>
                      <div className="pt-2.5 pb-2">
                        <p className="text-[15px] xl:text-[17px] font-medium text-[#5B5F66] line-clamp-1">{it.brand}</p>
                        <p className={`${T_SMALL} text-[#0B0C0E] leading-tight line-clamp-2`}>{it.product_name}</p>
                        {typeof it.price_gbp === 'number' && !it.owned && <p className="text-[15px] xl:text-[17px] text-[#5B5F66] mt-1">£{Math.round(it.price_gbp)}</p>}
                        <p className="text-[15px] xl:text-[17px] text-[#3A3D42] underline underline-offset-4 mt-2">More ways to wear it</p>
                      </div>
                    </button>
                    {!it.owned && <SavePieceHeart itemId={id} className="absolute top-2 right-2" />}
                  </div>
                )
              })}
            </div>

            <SaveOutfit
              items={look.items}
              why={look.why ?? 'From the studio'}
              occasion={look.occasion_id ?? null}
              testMemberId={testMemberId}
              label="Save look"
              pictureUrl={look.image_url ?? null}
            />
          </div>
        </div>
      </div>

      {waysFor && (
        // What the studio already made with it shows at once; MYRA composes
        // only when she asks (Chloe, 2026-11-08: "it should only build outfits
        // once the user clicks on build the outfits").
        <WaysToWear itemId={waysFor.item_id} piece={waysFor} testMemberId={testMemberId} autoStart={false} startLabel="Build outfits with it" onClose={() => setWaysFor(null)} />
      )}
    </div>
  )
}

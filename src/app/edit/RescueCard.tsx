'use client'

import { useState } from 'react'
import { findSomethingSimilar, pickAlternative } from './stock-actions'
import { SOLD_BADGE } from '@/lib/second-hand'
import { formatGbp } from '@/lib/currency'
import ShopLink from '@/components/ShopLink'

// Sentence case for a label kept in capitals as data.
const sc = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s)
// A dead picture takes its tile with it.
const hideTile = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const tile = e.currentTarget.closest('[data-tile]') as HTMLElement | null
  ;(tile ?? e.currentTarget).style.display = 'none'
}
import type { SavedOutfitRescue, AlternativeCard } from '@/lib/rescue'

export interface RescueOutfit {
  outfit_id: string
  image_url: string | null
  aesthetic_label: string | null
  soldItem: { item_id: string; product_name: string; brand_name: string | null; image_url: string | null } | null
}

/**
 * A saved look whose one-of-one piece has sold.
 *
 * What this card deliberately does NOT do: grey the hero out, or quietly drop
 * the look from her wardrobe. She saved it; it stays, in full colour, with the
 * sold piece struck through and everything else still shoppable.
 *
 * The restyled hero shown here is the CANONICAL restyle — one render, shared by
 * everyone who saved this look. Tapping "find me something similar" is what
 * unlocks the personal layer: 2-4 alternatives in her size, as item cards with
 * their own product photography. No render happens for those unless she keeps
 * one, and then it's cached for the next person who picks the same piece.
 */
export default function RescueCard({
  outfit,
  rescue,
  onOpen,
}: {
  outfit: RescueOutfit
  rescue: SavedOutfitRescue
  onOpen?: () => void
}) {
  const [alternatives, setAlternatives] = useState<AlternativeCard[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [chosen, setChosen] = useState<string | null>(rescue.chosen_alternative_id)

  const hero = rescue.chosen_image_url ?? rescue.restyled_image_url ?? outfit.image_url
  const isRestyled = Boolean(rescue.chosen_image_url ?? rescue.restyled_image_url)

  async function engage() {
    if (alternatives) { setAlternatives(null); return }
    setLoading(true)
    setAlternatives(await findSomethingSimilar(rescue.rescue_id))
    setLoading(false)
  }

  async function keep(alt: AlternativeCard) {
    setChosen(alt.alternative_id)
    await pickAlternative(rescue.rescue_id, alt.alternative_id)
  }

  return (
    <div className="normal-case [&_*]:normal-case bg-white rounded-[12px] border border-[#E2E0DB] overflow-hidden">
      <div className="relative">
        <button onClick={onOpen} className="block w-full aspect-[3/4] bg-[#DADBDE]">
          {/* Full colour, never dimmed — the look she saved is still the look. */}
          {hero ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={hero} alt="" className="w-full h-full object-cover object-top" onError={(e) => { e.currentTarget.style.display = 'none' }} />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[15px] font-medium text-[#5B5F66]">Being photographed</span>
          )}
        </button>
        <span className="absolute top-2.5 left-2.5 bg-[#0B0C0E] text-white text-[13px] font-semibold rounded-full px-2.5 py-1 leading-none">
          {sc(SOLD_BADGE)}
        </span>
        {isRestyled && (
          <span className="absolute bottom-2.5 left-2.5 bg-white/92 text-[#0B0C0E] text-[13px] font-semibold rounded-full px-2.5 py-1 leading-none">
            Restyled with an available piece
          </span>
        )}
      </div>

      <div className="px-3.5 py-3">
        {outfit.aesthetic_label && (
          <p className="text-[16px] font-semibold text-[#0B0C0E] mb-2">{outfit.aesthetic_label}</p>
        )}

        {/* The sold piece: struck through, still named. Pretending it was never
            there would make the look she saved unrecognisable. */}
        {outfit.soldItem && (
          <div data-tile className="flex items-center gap-2.5 mb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={outfit.soldItem.image_url ?? ''}
              alt=""
              onError={(e) => { e.currentTarget.style.display = 'none' }}
              className="w-[34px] h-[45px] object-cover rounded-[6px] bg-[#DADBDE]"
            />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#5B5F66] truncate">
                {outfit.soldItem.brand_name ?? 'Brand'}
              </p>
              <p className="text-[15px] text-[#5B5F66] line-through truncate">{outfit.soldItem.product_name}</p>
              <p className="text-[13px] text-[#7C838B]">No longer available</p>
            </div>
          </div>
        )}

        {rescue.state === 'queued_for_review' || rescue.state === 'failed' ? (
          <p className="text-[15px] text-[#5B5F66] leading-relaxed">
            We&rsquo;ll restyle this when we find the right replacement.
          </p>
        ) : !isRestyled && rescue.state !== 'ready' ? (
          <p className="text-[15px] text-[#5B5F66] leading-relaxed">Restyling this look now.</p>
        ) : null}

        <button
          onClick={engage}
          disabled={loading}
          className="mt-2 text-[15px] font-semibold text-[#0B0C0E] underline underline-offset-4 hover:opacity-70 transition-opacity disabled:opacity-40"
        >
          {loading ? 'Looking…' : alternatives ? 'Hide options' : 'Find me something similar'}
        </button>

        {alternatives && alternatives.length === 0 && (
          <p className="text-[15px] text-[#5B5F66] mt-2">Nothing in your size yet — we&rsquo;ll keep looking.</p>
        )}

        {alternatives && alternatives.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {alternatives.map((alt) => (
              <div key={alt.alternative_id} data-tile className="border border-[#E2E0DB] rounded-[10px] overflow-hidden bg-white">
                <div className="aspect-[3/4] bg-[#DADBDE]">
                  {/* Its own product photography — no render was paid for here. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={alt.rendered_image_url || alt.image_url || ''} alt="" onError={hideTile} className="w-full h-full object-cover" />
                </div>
                <div className="px-2 py-1.5">
                  <p className="text-[13px] font-semibold text-[#5B5F66] truncate">{alt.brand_name ?? 'Brand'}</p>
                  <p className="text-[14px] leading-[1.25] text-[#0B0C0E] line-clamp-2">{alt.product_name}</p>
                  <p className="text-[14px] text-[#0B0C0E] mt-0.5">{formatGbp(alt.price, alt.currency) || '—'}</p>
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <button
                      onClick={() => keep(alt)}
                      className={`text-[14px] font-semibold underline underline-offset-2 ${
                        chosen === alt.alternative_id ? 'text-[#5B5F66]' : 'text-[#0B0C0E] hover:opacity-70'
                      }`}
                    >
                      {chosen === alt.alternative_id ? 'Kept' : 'Keep this'}
                    </button>
                    {alt.retailer_url && (
                      <ShopLink
                        item={{
                          item_id: alt.item_id,
                          retailer_url: alt.retailer_url,
                          product_name: alt.product_name,
                          brand: { name: alt.brand_name },
                        }}
                        outfitId={rescue.outfit_id}
                        className="text-[14px] font-semibold text-[#0B0C0E] underline underline-offset-2 hover:opacity-70"
                      >
                        Shop
                      </ShopLink>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

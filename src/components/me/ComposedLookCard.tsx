'use client'

// ONE COMPOSED OUTFIT, the way MYRA draws it.
//
// Lifted out of the dressing room so every surface that shows a freshly
// composed look — her piece styled, a piece she kept while browsing — draws
// the same card: its model photo when MYRA has one, and the outfit laid out
// as its pieces when she has not (the board the piece sheet draws). A styled
// look is never drawn as nothing: until 2026-12-13 an unshot look returned
// null here, so For You said READY and opened on an empty sheet — and model
// photos of her styled ways are only ever made on Chloe's Mac.

import { useState } from 'react'
import FallbackImage from '@/components/FallbackImage'
import SaveOutfit from '@/components/me/SaveOutfit'
import StudioLookSheet from '@/components/me/StudioLookSheet'
import BuiltOutfit from '@/app/me/dressing-room/BuiltOutfit'
import type { StyledLook } from '@/app/admin/private-stylist/actions'

type CardLook = StyledLook & { styled_way_id?: string; saved_look_id?: string | null; outfit_id?: string }

export default function ComposedLookCard({ look, heroId, saveable, testMemberId }: {
  look: CardLook
  heroId?: string
  /** A kept way: offer SAVE LOOK, which keeps it among her looks and has MYRA make its picture. */
  saveable?: boolean
  testMemberId?: string
}) {
  // A studio outfit opens: its pieces, each a way into more outfits (StudioLookSheet).
  const studio = !!look.outfit_id
  const [open, setOpen] = useState(false)
  const [gone, setGone] = useState(false)
  const shot = !!look.image_url && !gone
  // Nothing to draw at all: no photo and no pieces.
  if (!shot && !look.items?.length) return null
  const picture = !shot ? (
    // No model photo (yet): the outfit as its pieces, each one hers to swap or open.
    <div className="px-4 pt-4">
      <BuiltOutfit items={look.items} heroId={heroId ?? ''} why={look.why ?? ''} testMemberId={testMemberId} />
    </div>
  ) : (
    <div className="relative aspect-[3/4] bg-[#E4E2DD] overflow-hidden rounded-[14px]">
      <FallbackImage src={look.image_url as string} thumbWidth={700} alt="" onGone={() => setGone(true)} className="absolute inset-0 w-full h-full object-cover object-top" />
    </div>
  )
  return (
    <article className="bg-white/85 shadow-[0_2px_14px_rgba(11,12,14,0.08)] rounded-[18px] overflow-hidden">
      {studio ? (
        <button type="button" onClick={() => setOpen(true)} className="block w-full text-left" aria-label="Open this outfit and its pieces">
          {picture}
        </button>
      ) : picture}
      {/* The outfit speaks for itself; how many of her own pieces are in it does not. */}
      <div className="px-5 py-4">
        {look.occasion_label && (
          <p className="app-sub mb-1">{look.occasion_label}</p>
        )}
        {studio ? (
          <button type="button" onClick={() => setOpen(true)} className="text-[21px] xl:text-[24px] text-[#0B0C0E] underline underline-offset-4 text-left">
            {look.items.length} pieces — see them
          </button>
        ) : look.items.some((it) => it.owned) ? (
          <p className="text-[21px] xl:text-[24px] text-[#5B5F66]">
            {look.items.filter((it) => it.owned).length} of your own
          </p>
        ) : null}
        {saveable && look.styled_way_id && (
          <div className="mt-4">
            <SaveOutfit
              items={look.items}
              why={look.why}
              occasion={look.occasion_id ?? null}
              testMemberId={testMemberId}
              label="Save look"
              styledWayId={look.styled_way_id}
              pictureUrl={look.image_url}
              initialLookId={look.saved_look_id ?? null}
            />
          </div>
        )}
      </div>
      {open && <StudioLookSheet look={look} heroId={heroId} testMemberId={testMemberId} onClose={() => setOpen(false)} />}
    </article>
  )
}

'use client'

// FOR YOU (redesign 2026-11-29, Chloe's mockups): "Find it. Try it. Style it.
// Save." — four doors in a bento (try it on her avatar, ask in her own words,
// her price drops, outfits from what she owns), then WHAT'S NEW FOR YOU: what
// MYRA did with the pieces she kept while she shopped (ShopBrain).

import { useEffect, useState } from 'react'
import Link from 'next/link'
import ShopBrain from './ShopBrain'
import SaveScreenshot from '@/components/me/SaveScreenshot'
import FallbackImage from '@/components/FallbackImage'
import { MicIcon, PersonIcon, SearchIcon, SparkleIcon, TagIcon } from '@/components/me/AppIcons'
import { countMySaleBrands } from './sale-actions'
import type { ForYouView } from './for-you-actions'
import type { ShopBrainView } from './shop-brain-actions'

const shopBrainHasContent = (v: ShopBrainView) => v.saved.length > 0 || v.similar.length > 0 || v.fromBrands.length > 0

export default function ForYouClient({ view, testMemberId, shopBrain, studioCover = null }: {
  view: ForYouView
  /** A studio outfit shot on a model, for TRY IT when none of her looks has a shoot. */
  studioCover?: string | null
  testMemberId?: string
  /** Her shop section, already gathered on the server behind the mirror.
   *  null: it was not back in time, so the section fetches it itself. */
  shopBrain?: ShopBrainView | null
}) {
  // No curtain any more (Chloe, 2026-12-02): the four doors show at once and
  // her shop section fills in below when it is back.
  const [brain, setBrain] = useState<'loading' | 'empty' | 'content'>(
    shopBrain ? (shopBrainHasContent(shopBrain) ? 'content' : 'empty') : 'loading',
  )
  // Price drops in her size: read by ShopBrain, shown on the SAVE tile.
  const [drops, setDrops] = useState<number | null>(null)
  // How many of her brands those drops come from — the number on the price
  // tag up top (Chloe, 2026-12-04: "578 price drops but only 60 at the top?").
  const [saleBrands, setSaleBrands] = useState(0)
  useEffect(() => { void countMySaleBrands(testMemberId).then(setSaleBrands).catch(() => undefined) }, [testMemberId])


  const [greeting, setGreeting] = useState('Hello')
  useEffect(() => {
    const h = new Date().getHours()
    setGreeting(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')
  }, [])

  // Real pictures only: her newest shot look leads TRY IT; the pieces of her
  // looks fill STYLE IT.
  const tryCover = view.looks.find((l) => l.image_url && !l.pieces.some((p) => p.image_url === l.image_url))?.image_url ?? studioCover
  const stylePieces = Array.from(new Map(
    view.looks.flatMap((l) => l.pieces).filter((i) => i.image_url).sort((x, y) => Number(y.owned) - Number(x.owned)).map((i) => [i.image_url as string, i]),
  ).values()).slice(0, 3)

  return (
    <div className={`relative -mx-6 sm:-ml-8 sm:-mr-10 min-h-screen ${testMemberId ? '' : '-my-4 sm:-my-6'}`}>
      <div className="w-full px-5 sm:px-10 pb-16 pt-4 sm:pt-8">
        <p className="app-sub">{view.firstName ? `${greeting}, ${view.firstName}` : greeting}</p>
        <h1 className="app-h1 mt-1.5">Find it. Try it.<br />Style it. <span className="app-soft">Save.</span></h1>

        {/* THE FOUR DOORS */}
        <div className="mt-6 sm:mt-8 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* TRY IT — tall, the picture filling it. */}
          <Link href="/me/avatar" className="app-photo group relative row-span-2 lg:col-span-2 min-h-[330px] sm:min-h-[420px] lg:min-h-[560px] 2xl:min-h-[680px] block">
            {tryCover && <FallbackImage src={tryCover} thumbWidth={1400} alt="" className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-700 [@media(hover:hover)]:group-hover:scale-[1.03]" />}
            <span className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" aria-hidden />
            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/80 backdrop-blur px-3 py-1.5 text-[15px] font-semibold text-[#0B0C0E]">
              <PersonIcon className="w-4 h-4" />Try it on
            </span>
            <span className="absolute left-4 right-4 bottom-4 text-white">
              <span className="block text-[20px] sm:text-[24px] lg:text-[clamp(24px,2.2vw,40px)] font-extrabold tracking-[-0.02em] leading-[1.1]">See it on you before you buy</span>
            </span>
          </Link>

          {/* FIND IT — ask in her own words. */}
          <Link href="/me/browse" className="app-card flex flex-col p-4 sm:p-5 lg:p-7 min-h-[160px]">
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-[#3A3D42]"><SearchIcon className="w-4 h-4" />Find it</span>
            <span className="block mt-2.5 text-[18px] sm:text-[21px] lg:text-[clamp(21px,1.7vw,34px)] font-bold tracking-[-0.02em] leading-[1.15]">Ask in your own words</span>
            <span className="mt-auto pt-3 flex items-center justify-between gap-2 rounded-full bg-white px-3 py-2 text-[15px] text-[#3A3D42] shadow-[0_2px_8px_-4px_rgba(0,0,0,0.25)]">
              <span className="truncate">“silk skirt for dinner”</span><MicIcon className="w-4 h-4 shrink-0" />
            </span>
          </Link>

          {/* SAVE — her price drops, in ink. */}
          <Link href="/me/sale" className="app-card-dark flex flex-col p-4 sm:p-5 lg:p-7 min-h-[160px]">
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-white/85"><TagIcon className="w-4 h-4" />Save</span>
            {drops ? (
              <>
                <span className="block mt-auto pt-3 text-[44px] sm:text-[56px] lg:text-[clamp(56px,5vw,96px)] font-extrabold tracking-[-0.04em] leading-none">{drops}</span>
                <span className="block mt-1.5 text-[15px] leading-snug text-white/85">price {drops === 1 ? 'drop' : 'drops'} in your size{saleBrands > 0 ? `, across ${saleBrands} of your brands` : ' today'}</span>
              </>
            ) : (
              <span className="block mt-auto pt-3 text-[18px] sm:text-[21px] font-bold tracking-[-0.02em] leading-[1.15]">
                {drops === null ? 'Reading your brands’ sales…' : 'Sales at your brands'}
              </span>
            )}
          </Link>

          {/* STYLE IT — outfits built around what she owns. */}
          <Link href="/me/dressing-room" className="app-card col-span-2 flex items-center gap-4 p-4 sm:p-5 lg:p-7 min-h-[150px]">
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-1.5 text-[15px] font-semibold text-[#3A3D42]"><SparkleIcon className="w-4 h-4" />Style it</span>
              <span className="block mt-2.5 text-[18px] sm:text-[21px] lg:text-[clamp(21px,1.7vw,34px)] font-bold tracking-[-0.02em] leading-[1.15]">Outfits built around what you already own</span>
            </span>
            {stylePieces.length > 0 && (
              <span className="flex shrink-0">
                {stylePieces.map((p, i) => (
                  <span key={i} className={`relative w-[62px] h-[96px] sm:w-[84px] sm:h-[124px] lg:w-[clamp(110px,8vw,170px)] lg:h-[clamp(160px,11.5vw,250px)] rounded-[16px] overflow-hidden bg-white shadow-[0_6px_16px_-8px_rgba(0,0,0,0.3)] ${i ? '-ml-3' : ''}`}>
                    <FallbackImage src={p.image_url as string} thumbWidth={240} alt="" className="absolute inset-0 w-full h-full object-cover" />
                  </span>
                ))}
              </span>
            )}
          </Link>
        </div>

        {/* WHAT'S NEW FOR YOU — what MYRA made of the pieces she kept. */}
        <div className={brain === 'content' ? 'mt-12 sm:mt-16' : 'mt-6'}>
          {brain === 'content' && (
            <div className="flex items-end justify-between gap-4 mb-5">
              <h2 className="app-h2">What’s new for you.</h2>
              <SaveScreenshot testMemberId={testMemberId} variant="quiet" className="!text-[15px] !tracking-normal shrink-0">Save a screenshot</SaveScreenshot>
            </div>
          )}
          <ShopBrain testMemberId={testMemberId} initialView={shopBrain ?? undefined} hideSale onSale={setDrops} onReady={(has) => setBrain(has ? 'content' : 'empty')} />
          {brain !== 'content' && (
            <div className="flex justify-center">
              <SaveScreenshot testMemberId={testMemberId} variant="quiet" className="!text-[15px] !tracking-normal">Save a screenshot of a piece</SaveScreenshot>
            </div>
          )}
        </div>

        {view.error && <p className="text-[17px] text-[#B83A3A] text-center mt-6">{view.error}</p>}
      </div>
    </div>
  )
}

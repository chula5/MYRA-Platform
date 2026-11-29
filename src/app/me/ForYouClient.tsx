'use client'

// FOR YOU (redesign 2026-11-29, Chloe's mockups): "Find it. Try it. Style it.
// Save." — four doors in a bento (try it on her avatar, ask in her own words,
// her price drops, outfits from what she owns), then WHAT'S NEW FOR YOU: what
// MYRA did with the pieces she kept while she shopped (ShopBrain).

import { useEffect, useState } from 'react'
import Link from 'next/link'
import MirrorCurtain from '@/components/me/MirrorCurtain'
import ShopBrain from './ShopBrain'
import SaveScreenshot from '@/components/me/SaveScreenshot'
import FallbackImage from '@/components/FallbackImage'
import { MicIcon, PersonIcon, SearchIcon, SparkleIcon, TagIcon } from '@/components/me/AppIcons'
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
  // The mirror holds the screen until her shop section is back (a beat at
  // least, a few seconds at most), then lifts on the whole page.
  const [curtain, setCurtain] = useState<'waiting' | 'leaving' | 'gone'>('waiting')
  const [brain, setBrain] = useState<'loading' | 'empty' | 'content'>(
    shopBrain ? (shopBrainHasContent(shopBrain) ? 'content' : 'empty') : 'loading',
  )
  const [beatPassed, setBeatPassed] = useState(false)
  const [waitedEnough, setWaitedEnough] = useState(false)
  // Price drops in her size: read by ShopBrain, shown on the SAVE tile.
  const [drops, setDrops] = useState<number | null>(null)

  useEffect(() => {
    let live = true
    const beat = setTimeout(() => { if (live) setBeatPassed(true) }, 700)
    const most = setTimeout(() => { if (live) setWaitedEnough(true) }, 2500)
    return () => { live = false; clearTimeout(beat); clearTimeout(most) }
  }, [])
  const ready = waitedEnough || (brain !== 'loading' && beatPassed)
  useEffect(() => { if (curtain === 'waiting' && ready) setCurtain('leaving') }, [ready, curtain])
  useEffect(() => {
    if (curtain !== 'leaving') return
    const t = setTimeout(() => setCurtain('gone'), 760)
    return () => clearTimeout(t)
  }, [curtain])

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
      {curtain !== 'gone' && <MirrorCurtain leaving={curtain === 'leaving'} />}
      <div className="w-full px-5 sm:px-10 pb-16 pt-4 sm:pt-8">
        <p className="app-sub">{view.firstName ? `${greeting}, ${view.firstName}` : greeting}</p>
        <h1 className="app-h1 mt-1.5">Find it. Try it.<br />Style it. <span className="app-soft">Save.</span></h1>

        {/* THE FOUR DOORS */}
        <div className="mt-6 sm:mt-8 grid grid-cols-2 gap-3 sm:gap-4 max-w-[980px]">
          {/* TRY IT — tall, the picture filling it. */}
          <Link href="/me/avatar" className="app-photo group relative row-span-2 min-h-[330px] sm:min-h-[420px] block">
            {tryCover && <FallbackImage src={tryCover} thumbWidth={700} alt="" className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />}
            <span className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" aria-hidden />
            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/80 backdrop-blur px-3 py-1.5 text-[14px] font-semibold text-[#0B0C0E]">
              <PersonIcon className="w-4 h-4" />Try it
            </span>
            <span className="absolute left-4 right-4 bottom-4 text-white">
              <span className="block text-[20px] sm:text-[24px] font-extrabold tracking-[-0.02em] leading-[1.1]">See it on you before you buy</span>
              <span className="block mt-1 text-[14px] sm:text-[15px] text-white/85">On your own avatar</span>
            </span>
          </Link>

          {/* FIND IT — ask in her own words. */}
          <Link href="/me/browse" className="app-card flex flex-col p-4 sm:p-5 min-h-[160px]">
            <span className="flex items-center gap-1.5 text-[14px] font-semibold text-[#3A3D42]"><SearchIcon className="w-4 h-4" />Find it</span>
            <span className="block mt-2.5 text-[18px] sm:text-[21px] font-bold tracking-[-0.02em] leading-[1.15]">Ask in your own words</span>
            <span className="mt-auto pt-3 flex items-center justify-between gap-2 rounded-full bg-white px-3 py-2 text-[13px] sm:text-[14px] text-[#3A3D42] shadow-[0_2px_8px_-4px_rgba(0,0,0,0.25)]">
              <span className="truncate">“silk skirt for dinner”</span><MicIcon className="w-4 h-4 shrink-0" />
            </span>
          </Link>

          {/* SAVE — her price drops, in ink. */}
          <Link href="/me/sale" className="app-card-dark flex flex-col p-4 sm:p-5 min-h-[160px]">
            <span className="flex items-center gap-1.5 text-[14px] font-semibold text-white/85"><TagIcon className="w-4 h-4" />Save</span>
            {drops ? (
              <>
                <span className="block mt-auto pt-3 text-[44px] sm:text-[56px] font-extrabold tracking-[-0.04em] leading-none">{drops}</span>
                <span className="block mt-1.5 text-[14px] sm:text-[15px] leading-snug text-white/85">price {drops === 1 ? 'drop' : 'drops'} in your size today</span>
              </>
            ) : (
              <span className="block mt-auto pt-3 text-[18px] sm:text-[21px] font-bold tracking-[-0.02em] leading-[1.15]">
                {drops === null ? 'Reading your brands’ sales…' : 'Sales at your brands'}
              </span>
            )}
          </Link>

          {/* STYLE IT — outfits built around what she owns. */}
          <Link href="/me/dressing-room" className="app-card col-span-2 flex items-center gap-4 p-4 sm:p-5 min-h-[150px]">
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-1.5 text-[14px] font-semibold text-[#3A3D42]"><SparkleIcon className="w-4 h-4" />Style it</span>
              <span className="block mt-2.5 text-[18px] sm:text-[21px] font-bold tracking-[-0.02em] leading-[1.15]">Outfits built around what you already own</span>
            </span>
            {stylePieces.length > 0 && (
              <span className="flex shrink-0">
                {stylePieces.map((p, i) => (
                  <span key={i} className={`relative w-[62px] h-[96px] sm:w-[84px] sm:h-[124px] rounded-[16px] overflow-hidden bg-white shadow-[0_6px_16px_-8px_rgba(0,0,0,0.3)] ${i ? '-ml-3' : ''}`}>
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

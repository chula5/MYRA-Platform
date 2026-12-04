'use client'

// YOUR SEARCHES — the searches she kept in Browse, and what MYRA has found for
// each since (lib/saved-search: re-run every hour as new pieces come in).
// Opening one goes to Browse with what is new first; letting one go stops the looking.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import FallbackImage from '@/components/FallbackImage'
import { listMySearches, removeSearch, type SavedSearchView } from '@/app/me/browse/saved-search-actions'

const CARD = 'bg-white/85 shadow-[0_2px_14px_rgba(43,43,43,0.08)] rounded-[18px]'

export default function SavedSearches({ testMemberId }: { testMemberId?: string }) {
  const [searches, setSearches] = useState<SavedSearchView[] | null>(null)
  // Pieces whose picture is gone at the shop: never shown as an empty tile.
  const [noPicture, setNoPicture] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    let live = true
    listMySearches(testMemberId).then((r) => { if (live) setSearches(r.searches) }).catch(() => { if (live) setSearches([]) })
    return () => { live = false }
  }, [testMemberId])

  async function forget(id: string) {
    setSearches((cur) => (cur ?? []).filter((s) => s.id !== id))
    await removeSearch(id, testMemberId).catch(() => { /* gone from view either way */ })
  }

  if (searches === null) return null
  if (!searches.length) {
    return (
      <section className={`${CARD} px-6 sm:px-8 py-10 text-center`}>
        <p className="text-[21px] xl:text-[24px] 2xl:text-[28px] text-[#3A3D42]">
          No searches kept yet. Search in Browse — a navy cami, wide-leg trousers — and tap SAVE THIS SEARCH. MYRA keeps looking and puts what she finds here.
        </p>
        <Link href="/me/browse" className="inline-block mt-6 text-[19px] xl:text-[22px] px-7 py-3.5 bg-[#3A3D42] text-white rounded-full">Go to Browse</Link>
      </section>
    )
  }

  return (
    <div className="space-y-6">
      {searches.map((s) => (
        <section key={s.id} className={`${CARD} px-5 sm:px-7 py-6`}>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <p className="text-[20px] xl:text-[24px] text-[#3A3D42] mr-auto">
              “{s.query}”
              {s.fresh > 0 && <span className="ml-3 align-middle text-[15px] xl:text-[17px] rounded-full bg-[#7C838B] text-white px-3 py-1">{s.fresh} NEW</span>}
            </p>
            <Link
              href={`/me/browse?saved=${encodeURIComponent(s.id)}`}
              className="text-[16px] xl:text-[19px] rounded-full bg-[#3A3D42] text-white px-6 py-3"
            >
              {s.fresh > 0 ? 'See what’s new' : 'Open'}
            </Link>
            <button
              type="button"
              onClick={() => void forget(s.id)}
              className="text-[16px] xl:text-[19px] text-[#5B5F66] underline underline-offset-4"
            >
              Stop looking
            </button>
          </div>
          {s.shopNote && <p className="text-[15px] xl:text-[17px] text-[#7C838B] -mt-1 mb-4">{s.shopNote}</p>}
          {s.pieces.some((p) => p.image_url && !noPicture.has(p.item_id)) ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-6 gap-3">
              {s.pieces.filter((p) => p.image_url && !noPicture.has(p.item_id)).slice(0, 6).map((p) => (
                <Link key={p.item_id} href={`/me/browse?saved=${encodeURIComponent(s.id)}`} className="block bg-white rounded-[14px] overflow-hidden shadow-[0_1px_8px_rgba(43,43,43,0.06)]">
                  <div className="relative aspect-[3/4] bg-[#F3F2F0] overflow-hidden">
                    {p.image_url && <FallbackImage src={p.image_url} thumbWidth={400} alt={p.product_name} onExhausted={() => setNoPicture((cur) => new Set(cur).add(p.item_id))} className="absolute inset-0 w-full h-full object-cover" />}
                    {p.fresh && <span className="absolute top-2 left-2 rounded-full bg-[#7C838B] text-white px-2.5 py-0.5 text-[13px] ">New</span>}
                  </div>
                  <div className="px-2.5 py-2">
                    {p.brand && <p className="text-[15px] text-[#5B5F66] truncate">{p.brand}</p>}
                    {p.price_gbp != null && <p className="text-[15px] xl:text-[17px] text-[#3A3D42]">£{Math.round(p.price_gbp)}</p>}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-[18px] xl:text-[21px] text-[#3A3D42]">MYRA is looking. New pieces land here as the shops bring them in.</p>
          )}
        </section>
      ))}
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  getWardrobe,
  toggleSaveOutfit,
  toggleSaveItem,
  type WardrobeOutfit,
  type WardrobeItem,
} from './save-actions'
import ShopLink from '@/components/ShopLink'
import RescueCard from './RescueCard'
import { getWardrobeRescues, dismissAlerts, type WardrobeRescue } from './stock-actions'
import { ALERT_COPY, type UserAlert } from '@/lib/stock-alert-copy'
import Link from 'next/link'

// A dead picture takes its tile with it.
function hideTile(e: React.SyntheticEvent<HTMLImageElement>) {
  const tile = e.currentTarget.closest('[data-tile]') as HTMLElement | null
  ;(tile ?? e.currentTarget).style.display = 'none'
}

function fmtPrice(price: string | null, currency: string | null): string {
  if (!price) return ''
  const sym: Record<string, string> = { GBP: '£', USD: '$', EUR: '€', AUD: 'A$', CAD: 'C$', JPY: '¥' }
  const s = sym[currency ?? 'GBP'] ?? ''
  const clean = String(price).replace(/\.00$/, '')
  return s ? `${s}${clean}` : clean
}

function HangerIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 4.5a1.6 1.6 0 0 0-1.6 1.6c0 .9.7 1.5 1.6 1.9L21 13H3l9-5" />
    </svg>
  )
}

export default function Wardrobe() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [outfits, setOutfits] = useState<WardrobeOutfit[]>([])
  const [items, setItems] = useState<WardrobeItem[]>([])
  const [rescues, setRescues] = useState<WardrobeRescue[]>([])
  const [alerts, setAlerts] = useState<UserAlert[]>([])

  async function load() {
    setLoading(true)
    const [w, r] = await Promise.all([getWardrobe(), getWardrobeRescues()])
    setOutfits(w.outfits)
    setItems(w.items)
    setRescues(r.rescues)
    setAlerts(r.alerts)
    setLoading(false)
  }

  useEffect(() => { load() }, [])
  useEffect(() => { if (open) load() }, [open])
  // Open from the header "MY WARDROBE" button (or anywhere).
  useEffect(() => {
    const openIt = () => setOpen(true)
    window.addEventListener('myra:open-wardrobe', openIt)
    return () => window.removeEventListener('myra:open-wardrobe', openIt)
  }, [])

  const count = outfits.length + items.length
  // A saved look whose one-of-one has sold is never dropped — it moves out of
  // the rail and into its own rescue card at the top of the wardrobe.
  const rescuedIds = new Set(rescues.map((r) => r.outfit.outfit_id))
  const railOutfits = outfits.filter((o) => !rescuedIds.has(o.outfit_id))
  const unseenAlerts = alerts.filter((a) => !a.seen_at)

  async function removeOutfit(id: string) {
    setOutfits((o) => o.filter((x) => x.outfit_id !== id))
    await toggleSaveOutfit(id)
  }
  async function removeItem(id: string) {
    setItems((i) => i.filter((x) => x.item_id !== id))
    await toggleSaveItem(id)
  }

  return (
    <>
      {/* Right-edge handle */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          aria-label="Open my wardrobe"
          className="fixed right-0 top-1/2 -translate-y-1/2 z-[55] flex flex-col items-center gap-3 bg-white border border-r-0 border-[#E2E0DB] rounded-l-[18px] px-4 py-6 shadow-[-4px_0_14px_rgba(0,0,0,0.07)] hover:pr-5 transition-all duration-300"
        >
          <HangerIcon className="w-7 h-7 text-[#4A4E57]" />
          <span className="normal-case text-[16px] font-semibold text-[#3A3D42] [writing-mode:vertical-rl] rotate-180">Wardrobe</span>
          {count > 0 && (
            <span className="text-[15px] text-white bg-[#B83A3A] rounded-full min-w-[26px] h-[26px] px-1.5 flex items-center justify-center leading-none">
              {count}
            </span>
          )}
        </button>
      )}

      {/* Backdrop + sliding panel */}
      <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`}>
        <div
          onClick={() => setOpen(false)}
          className={`absolute inset-0 bg-black/30 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        />
        <aside
          className={`normal-case [&_*]:normal-case absolute right-0 top-0 h-full w-[min(390px,92vw)] bg-[#FAFAF8] shadow-2xl flex flex-col transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
        >
          {/* Wardrobe top frame */}
          <div className="bg-[#0B0C0E] text-white px-5 h-12 flex items-center justify-between flex-shrink-0">
            <span className="text-[16px] font-semibold inline-flex items-center gap-2">
              <HangerIcon className="w-4 h-4" /> My wardrobe
            </span>
            <button onClick={() => setOpen(false)} aria-label="Close" className="text-white/70 hover:text-white text-[20px] leading-none">×</button>
          </div>

          <div data-lenis-prevent className="flex-1 overflow-y-auto px-5 py-5">
            {loading ? (
              <p className="text-[15px] font-medium text-[#5B5F66] py-16 text-center">Opening your wardrobe…</p>
            ) : count === 0 ? (
              <div className="py-16 text-center">
                <HangerIcon className="w-7 h-7 text-[#7C838B] mx-auto mb-4" />
                <p className="text-[15px] font-medium text-[#5B5F66] leading-relaxed max-w-[260px] mx-auto">
                  Your wardrobe is empty. Tap the <span className="text-[#B83A3A]">♥</span> on an outfit or on any piece in Shop the look to hang it here.
                </p>
              </div>
            ) : (
              <>
                {/* ── STOCK ALERTS — in-app, scoped to her size ── */}
                {unseenAlerts.length > 0 && (
                  <div className="mb-6 rounded-[12px] border border-[#DADBDE] bg-[#EEEFF1] p-3.5">
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <p className="text-[15px] font-semibold text-[#0B0C0E]">In your size</p>
                      <button
                        onClick={async () => {
                          setAlerts((a) => a.map((x) => ({ ...x, seen_at: new Date().toISOString() })))
                          await dismissAlerts()
                        }}
                        className="text-[15px] font-medium text-[#5B5F66] hover:text-[#0B0C0E] transition-colors"
                      >
                        Dismiss
                      </button>
                    </div>
                    <div className="space-y-2">
                      {unseenAlerts.slice(0, 5).map((a) => (
                        <div key={a.alert_id} data-tile className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={a.image_url ?? ''}
                            alt=""
                            onError={(e) => { e.currentTarget.style.display = 'none' }}
                            className="w-[30px] h-[40px] object-cover rounded-[5px] bg-[#DADBDE]"
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-[#5B5F66] truncate">
                              {a.brand_name ?? 'Brand'}
                            </p>
                            <p className="text-[15px] text-[#0B0C0E] truncate">{a.product_name ?? 'A piece you saved'}</p>
                            <p className="text-[14px] text-[#3A3D42]">{ALERT_COPY[a.kind](a.size_label)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <Link
                      href="/settings/sizes"
                      className="inline-block mt-2.5 text-[15px] font-medium text-[#3A3D42] underline underline-offset-4"
                    >
                      Change your sizes
                    </Link>
                  </div>
                )}

                {/* ── RESCUED LOOKS — a one-of-one in them has sold ── */}
                {rescues.length > 0 && (
                  <div className="mb-7">
                    <p className="text-[15px] font-semibold text-[#0B0C0E] mb-1">Restyled for you · {rescues.length}</p>
                    <p className="text-[15px] text-[#5B5F66] leading-relaxed mb-3">
                      An item in a look you saved has sold — here&rsquo;s how we&rsquo;d restyle it.
                    </p>
                    <div className="space-y-3">
                      {rescues.map((r) => (
                        <RescueCard
                          key={r.rescue.rescue_id}
                          outfit={r.outfit}
                          rescue={r.rescue}
                          onOpen={() => { setOpen(false); router.push(`/edit/${r.outfit.outfit_id}`) }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* ── TOP COMPARTMENT: saved looks, hanging on the rail ── */}
                <div className="mb-7">
                  <p className="text-[15px] font-semibold text-[#0B0C0E] mb-3">Saved looks · {railOutfits.length}</p>
                  {railOutfits.length === 0 ? (
                    <p className="text-[15px] text-[#5B5F66] leading-relaxed py-3">
                      {rescues.length > 0
                        ? 'Every other saved look is being restyled above.'
                        : <>No saved looks yet — tap <span className="text-[#B83A3A]">♥</span> on an outfit.</>}
                    </p>
                  ) : (
                    <div className="relative">
                      {/* the rail */}
                      <div className="absolute left-1 right-1 top-0 h-[2px] bg-gradient-to-r from-[#7C838B] via-[#3A3D42] to-[#7C838B] rounded-full" />
                      <div className="grid grid-cols-3 gap-2.5 pt-0">
                        {railOutfits.filter((o) => !!o.image_url).map((o) => (
                          <div key={o.outfit_id} data-tile className="relative group">
                            {/* hanger stem from the rail */}
                            <div className="w-[1px] h-2.5 bg-[#7C838B] mx-auto" />
                            <button
                              onClick={() => { setOpen(false); router.push(`/edit/${o.outfit_id}`) }}
                              className="block w-full aspect-[3/4] overflow-hidden bg-[#DADBDE]"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={o.image_url ?? ''} alt="" onError={hideTile} className="w-full h-full object-cover object-top" />
                            </button>
                            <button
                              onClick={() => removeOutfit(o.outfit_id)}
                              aria-label="Remove"
                              className="absolute top-2.5 right-1 w-4 h-4 rounded-full bg-white/90 text-[#3A3D42] text-[13px] leading-none flex items-center justify-center opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity shadow-sm"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* divider between the two wardrobe compartments */}
                <div className="border-t border-dashed border-[#E2E0DB]" />

                {/* ── BOTTOM COMPARTMENT: saved items, on the shelf ── */}
                <div className="mt-6">
                  <p className="text-[15px] font-semibold text-[#0B0C0E] mb-2">Saved pieces · {items.length}</p>
                  <div className="h-[3px] bg-gradient-to-r from-[#DADBDE] to-[#C9CBCF] rounded-full mb-3" />
                  {items.length === 0 ? (
                    <p className="text-[15px] text-[#5B5F66] leading-relaxed py-1">
                      No saved pieces yet — tap <span className="text-[#B83A3A]">♥</span> on a piece in Shop the look.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {items.map((it) => (
                        <div key={it.item_id} data-tile className="flex items-stretch gap-2.5 bg-white rounded-[12px] border border-[#E2E0DB] p-2">
                          <div className="relative w-[40px] h-[54px] flex-shrink-0 rounded-[8px] overflow-hidden bg-[#DADBDE]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={it.image_url ?? ''} alt="" onError={hideTile} className="w-full h-full object-cover" />
                          </div>
                          <div className="flex-1 min-w-0 flex flex-col">
                            <p className="text-[13px] font-semibold text-[#5B5F66] truncate">{it.brand_name ?? 'Brand'}</p>
                            <p className={`text-[14px] leading-[1.25] line-clamp-2 ${it.sold ? 'text-[#7C838B] line-through' : 'text-[#0B0C0E]'}`}>
                              {it.product_name}
                            </p>
                            {it.sold ? (
                              <p className="text-[13px] font-medium text-[#5B5F66] mt-0.5">One of one · now sold</p>
                            ) : it.unique ? (
                              <p className="text-[13px] font-medium text-[#3A3D42] mt-0.5">One of one</p>
                            ) : null}
                            <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                              <span className="text-[14px] text-[#0B0C0E]">{fmtPrice(it.price, it.currency)}</span>
                              {it.retailer_url && !it.sold && (
                                <ShopLink
                                  item={{ item_id: it.item_id, retailer_url: it.retailer_url, product_name: it.product_name, brand: { name: it.brand_name } }}
                                  className="bg-[#0B0C0E] text-white text-[13px] font-semibold px-2.5 py-1 rounded-full hover:opacity-85 transition-opacity"
                                >
                                  Shop
                                </ShopLink>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => removeItem(it.item_id)}
                            aria-label="Remove"
                            className="self-start text-[#7C838B] hover:text-[#0B0C0E] text-[18px] leading-none"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </>
  )
}

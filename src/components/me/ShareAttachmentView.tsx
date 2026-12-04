'use client'

// WHAT WAS SHARED — an outfit, a piece, or a link, drawn inside a chat bubble
// the way the rest of MYRA draws them: the outfit's model photo (a calm grey
// "Being photographed" frame until it has one); a piece as its tile; a link as
// its address. A dead picture drops out rather than leaving an empty box.

import { useState } from 'react'
import FallbackImage from '@/components/FallbackImage'
import { ArrowUpRightIcon } from '@/components/me/AppIcons'
import type { ShareAttachment } from '@/app/me/sharing/actions'

const price = (n: number | null | undefined) => (typeof n === 'number' && n > 0 ? `£${Math.round(n)}` : '')

export default function ShareAttachmentView({ attachment: a, compact = false }: { attachment: ShareAttachment; compact?: boolean }) {
  const [picGone, setPicGone] = useState(false)
  if (a.kind === 'look') {
    const aspect = compact ? 'aspect-[4/5]' : 'aspect-[3/4]'
    return (
      <div className="rounded-[16px] overflow-hidden bg-white">
        {a.image_url && !picGone ? (
          <div className={`relative ${aspect} bg-[#E4E2DD]`}>
            <FallbackImage src={a.image_url} thumbWidth={700} alt="" onGone={() => setPicGone(true)} className="absolute inset-0 w-full h-full object-cover object-top" />
          </div>
        ) : (
          <div className={`${aspect} bg-[#DADBDE] flex items-center justify-center`}>
            <p className="text-[15px] text-[#5B5F66]">Being photographed</p>
          </div>
        )}
        <div className="px-4 py-3">
          {a.occasion_label && <p className="text-[15px] font-medium text-[#5B5F66] mb-1">{a.occasion_label}</p>}
          <ul className="space-y-1">
            {a.items.slice(0, compact ? 4 : 8).map((it, i) => (
              <li key={i} className="myra-guide-text normal-case flex items-baseline justify-between gap-3 text-[16px] sm:text-[17px] text-[#0B0C0E]">
                {it.url ? (
                  <a href={it.url} target="_blank" rel="noreferrer" className="min-w-0 truncate underline-offset-4 hover:underline">
                    <span className="text-[#5B5F66]">{it.brand}</span>{it.brand ? ' · ' : ''}{it.product_name}
                  </a>
                ) : (
                  <span className="min-w-0 truncate"><span className="text-[#5B5F66]">{it.brand}</span>{it.brand ? ' · ' : ''}{it.product_name}</span>
                )}
                <span className="shrink-0 text-[#5B5F66]">{price(it.price_gbp)}</span>
              </li>
            ))}
            {a.items.length > (compact ? 4 : 8) && <li className="myra-guide-text normal-case text-[15px] text-[#7C838B]">and {a.items.length - (compact ? 4 : 8)} more</li>}
          </ul>
        </div>
      </div>
    )
  }
  if (a.kind === 'piece') {
    const inner = (
      <>
        {a.image_url && !picGone && (
          <div className="relative w-[96px] sm:w-[120px] shrink-0 aspect-[3/4] bg-[#EEEFF1]">
            <FallbackImage src={a.image_url} thumbWidth={300} alt={a.product_name} onGone={() => setPicGone(true)} className="absolute inset-0 w-full h-full object-cover" />
          </div>
        )}
        <div className="min-w-0 px-4 py-3 self-center">
          {a.brand && <p className="text-[15px] font-medium text-[#5B5F66] truncate">{a.brand}</p>}
          <p className="myra-guide-text normal-case text-[17px] sm:text-[18px] text-[#0B0C0E] leading-snug line-clamp-2">{a.product_name}</p>
          {price(a.price_gbp) && <p className="myra-guide-text normal-case text-[16px] text-[#5B5F66] mt-1">{price(a.price_gbp)}</p>}
          {a.url && <p className="text-[15px] font-medium text-[#0B0C0E] mt-2 inline-flex items-center gap-1">See it <ArrowUpRightIcon className="w-4 h-4" /></p>}
        </div>
      </>
    )
    const cls = 'flex rounded-[16px] overflow-hidden bg-white text-left'
    return a.url ? <a href={a.url} target="_blank" rel="noreferrer" className={cls}>{inner}</a> : <div className={cls}>{inner}</div>
  }
  // A link.
  let host = ''
  try { host = new URL(a.url).hostname.replace(/^www\./, '') } catch { /* shown as given */ }
  return (
    <a href={a.url} target="_blank" rel="noreferrer" className="flex rounded-[16px] overflow-hidden bg-white">
      {a.image_url && !picGone && (
        <div className="relative w-[96px] shrink-0 aspect-square bg-[#EEEFF1]">
          <FallbackImage src={a.image_url} thumbWidth={300} alt="" onGone={() => setPicGone(true)} className="absolute inset-0 w-full h-full object-cover" />
        </div>
      )}
      <div className="min-w-0 px-4 py-3 self-center">
        <p className="myra-guide-text normal-case text-[17px] sm:text-[18px] text-[#0B0C0E] leading-snug line-clamp-2">{a.title || a.url}</p>
        {host && <p className="text-[15px] text-[#5B5F66] mt-1 truncate">{host} <ArrowUpRightIcon className="inline w-4 h-4 -mt-0.5" /></p>}
      </div>
    </a>
  )
}

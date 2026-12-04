'use client'

import Image from 'next/image'
import Link from 'next/link'
import type { Outfit } from '@/types/database'

export interface LookbookSection {
  lookbook_id: string
  title: string
  slug: string
  outfits: Outfit[]
}

interface LookbookProps {
  lookbooks: LookbookSection[]
}

export default function Lookbook({ lookbooks }: LookbookProps) {
  const visible = lookbooks.filter((lb) => lb.outfits.length > 0)
  if (!visible.length) return null

  return (
    <section className="bg-white pt-8 pb-0">
      {visible.map((lb, sectionIndex) => (
        <div key={lb.lookbook_id} className={sectionIndex > 0 ? 'mt-20' : ''}>
          {/* Section heading */}
          <p className="text-left text-[14px] tracking-[0.099em] text-[#4A4E57] mb-6 px-1">
            {lb.title.toUpperCase()}
          </p>

          {/* Alternating rows */}
          <div className="flex flex-col gap-[6px]">
            {buildRows(lb.outfits).map((row, rowIndex) =>
              row.mode === 'A' ? (
                <ThreePanelRow key={rowIndex} items={row.items} />
              ) : (
                <DualPanelRow key={rowIndex} items={row.items} />
              )
            )}
          </div>
        </div>
      ))}
    </section>
  )
}

// ── Row builder ───────────────────────────────────────────────

function buildRows(outfits: Outfit[]): { mode: 'A' | 'B'; items: Outfit[] }[] {
  const rows: { mode: 'A' | 'B'; items: Outfit[] }[] = []
  let i = 0
  let modeToggle = true // true = prefer Mode A (3), false = Mode B (2)

  while (i < outfits.length) {
    const remaining = outfits.length - i
    if (modeToggle && remaining >= 3) {
      rows.push({ mode: 'A', items: outfits.slice(i, i + 3) })
      i += 3
    } else {
      rows.push({ mode: 'B', items: outfits.slice(i, i + 2) })
      i += 2
    }
    modeToggle = !modeToggle
  }

  return rows
}

// ── Mode A — Three equal panels ───────────────────────────────

function ThreePanelRow({ items }: { items: Outfit[] }) {
  return (
    <div className="grid grid-cols-3 gap-[6px]">
      {items.filter((outfit) => outfit.image_url).map((outfit) => (
        <Link
          key={outfit.outfit_id}
          href={`/outfit/${outfit.outfit_id}`}
          className="block group"
        >
          <div className="relative w-full aspect-[3/4] overflow-hidden">
            <Image
              src={outfit.image_url as string}
              alt={outfit.aesthetic_label}
              fill
              className="object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
              sizes="(max-width: 768px) 33vw, 33vw"
            />
          </div>
          <p className="mt-3 text-[10px] tracking-[0.068em] text-[#4A4E57] px-1">
            {(outfit as any).celebrity_name || outfit.occasion_tags?.[0] || 'THE EDIT'}
          </p>
        </Link>
      ))}
    </div>
  )
}

// ── Mode B — Dual panel ───────────────────────────────────────

function DualPanelRow({ items }: { items: Outfit[] }) {
  return (
    <div className="grid grid-cols-2 gap-[6px]">
      {items.filter((outfit) => outfit.image_url).map((outfit) => (
        <Link
          key={outfit.outfit_id}
          href={`/outfit/${outfit.outfit_id}`}
          className="block group"
        >
          <div className="relative w-full aspect-[3/4] overflow-hidden">
            <Image
              src={outfit.image_url as string}
              alt={outfit.aesthetic_label}
              fill
              className="object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
              sizes="(max-width: 768px) 50vw, 50vw"
            />
          </div>
          <p className="mt-3 text-[10px] tracking-[0.068em] text-[#4A4E57] px-1">
            {(outfit as any).celebrity_name || outfit.occasion_tags?.[0] || outfit.aesthetic_label}
          </p>
        </Link>
      ))}
    </div>
  )
}


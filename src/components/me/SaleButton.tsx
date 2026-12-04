'use client'

// THE SALE — a price tag in the top corner beside her WARDROBE heart (Chloe,
// 2026-11-06). The badge is how many of her brands are on sale right now;
// tapping it opens /me/sale, her sale pieces in a stylist's order.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { countMySaleBrands } from '@/app/me/sale-actions'
import { TagIcon } from './AppIcons'

// One read per visit: the count moves hourly at most.
let counted: Promise<number> | null = null

export default function SaleButton({ showLabel = true }: { showLabel?: boolean }) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let live = true
    if (!counted) counted = countMySaleBrands().catch(() => 0)
    void counted.then((n) => { if (live) setCount(n) })
    return () => { live = false }
  }, [])

  return (
    <Link href="/me/sale" aria-label={count ? `Sale — ${count} of your brands on sale` : 'Sale'} className="app-circle shrink-0">
      <TagIcon />
      {count > 0 && <span aria-hidden className="app-badge">{count}</span>}
    </Link>
  )
}

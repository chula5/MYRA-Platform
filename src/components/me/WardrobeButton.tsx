'use client'

// HER WARDROBE — a heart in the top corner beside SHARING (Chloe, 2026-11-01:
// the tab down the right edge took too much of the screen). On the Looks room
// it opens the drawer in place; anywhere else it takes her to the saved shelf
// in the Dressing Room. Only ever her own saves: the count comes from the
// drawer (which reads the signed-in member) or from her own saved pieces.

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getSavedItemIds } from '@/app/edit/save-actions'
import { HeartIcon } from './AppIcons'

export default function WardrobeButton({ showLabel = true }: { showLabel?: boolean }) {
  const router = useRouter()
  const [count, setCount] = useState(0)
  // Set while a drawer is mounted on the page and reporting its own count.
  const drawer = useRef(false)

  useEffect(() => {
    let live = true
    const look = () => {
      if (drawer.current) return
      void getSavedItemIds().then((ids) => { if (live && !drawer.current) setCount(ids.length) }).catch(() => {})
    }
    look()
    const onCount = (e: Event) => {
      const n = (e as CustomEvent<number | null>).detail
      // null = the drawer has gone (she left the Looks room).
      drawer.current = n != null
      if (n != null) setCount(n)
      else look()
    }
    window.addEventListener('myra:wardrobe-count', onCount)
    window.addEventListener('myra:item-saved', look)
    return () => {
      live = false
      window.removeEventListener('myra:wardrobe-count', onCount)
      window.removeEventListener('myra:item-saved', look)
    }
  }, [])

  function open() {
    if (drawer.current) window.dispatchEvent(new CustomEvent('myra:open-wardrobe'))
    else router.push('/me/dressing-room?tab=saved')
  }

  return (
    <button type="button" onClick={open} aria-label={count ? `My wardrobe — ${count}` : 'My wardrobe'} className="app-circle shrink-0">
      <HeartIcon />
      {count > 0 && <span aria-hidden className="app-badge">{count}</span>}
    </button>
  )
}

'use client'

import { useEffect } from 'react'

// iOS Safari only applies :active styles once a touchstart listener exists on
// the document. A passive no-op is enough — it never delays scrolling.
export default function TouchActive() {
  useEffect(() => {
    const noop = () => {}
    document.addEventListener('touchstart', noop, { passive: true })
    return () => document.removeEventListener('touchstart', noop)
  }, [])
  return null
}

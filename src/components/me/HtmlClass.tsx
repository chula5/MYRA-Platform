'use client'

import { useEffect } from 'react'

// Marks <html> while the app (/me) is on screen, so rules that need the root
// (no rubber-band overscroll) work where `html:has(.myra-app)` is unsupported.
export default function HtmlClass({ name = 'myra-app-html' }: { name?: string }) {
  useEffect(() => {
    const el = document.documentElement
    el.classList.add(name)
    return () => el.classList.remove(name)
  }, [name])
  return null
}

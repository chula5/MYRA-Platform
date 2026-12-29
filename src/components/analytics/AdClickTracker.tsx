'use client'

// Notes an arrival from a paid ad, on whichever page the ad opened. Mounted
// once in the root layout. See lib/ad-attribution for what is kept and why.

import { useEffect } from 'react'
import { recordLandingEvent } from '@/app/actions/landing-analytics'
import { AD_COOKIE, AD_WINDOW_DAYS, adTouchFromParams, encodeAdTouch } from '@/lib/ad-attribution'

const SEEN_KEY = 'myra_ad_seen'

export default function AdClickTracker() {
  useEffect(() => {
    try {
      const url = new URL(window.location.href)
      const touch = adTouchFromParams(url.searchParams, url.pathname)
      if (!touch) return
      // The team's own browsers are left out, as they are from page views.
      if (url.pathname.startsWith('/admin') || localStorage.getItem('myra_is_admin') === '1') return

      const packed = encodeAdTouch(touch)
      // Last ad wins, and is remembered for the taps and logins that follow.
      document.cookie = `${AD_COOKIE}=${encodeURIComponent(packed)}; path=/; max-age=${AD_WINDOW_DAYS * 86400}; SameSite=Lax`

      // One arrival per ad click: a refresh or a second page is not a new click.
      const once = url.searchParams.get('fbclid') || packed
      if (sessionStorage.getItem(SEEN_KEY) === once) return
      sessionStorage.setItem(SEEN_KEY, once)
      void recordLandingEvent('ad_click', packed)
    } catch {
      /* analytics never breaks a page */
    }
  }, [])
  return null
}

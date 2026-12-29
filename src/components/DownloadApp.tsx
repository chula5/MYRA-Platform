'use client'

// DOWNLOAD THE APP — the website's two invitations to the iPhone app.
//
//  · AppBanner (phones): a strip above the nav with the icon and DOWNLOAD,
//    straight to the App Store. iPhones only — there is no Android app to send
//    anyone to.
//  · DownloadAppButton (desktop): a pill in the nav whose card opens by itself
//    shortly after arrival. A computer cannot install the app, so the card
//    carries a QR code for her phone beside the App Store link.
//
// Closing either is remembered for a week; the desktop pill always stays, so
// the card can be opened again. Neither is ever drawn inside the app itself.

import { useEffect, useRef, useState } from 'react'
import { inNativeApp } from '@/components/me/AppFirstOpen'
import { trackLandingClick } from '@/components/analytics/LandingTracker'
import { APP_STORE_URL } from '@/lib/site'
import { appStoreUrl, readAdCookie } from '@/lib/ad-attribution'

const DISMISSED_KEY = 'myra:app-prompt-closed'
const QUIET_FOR_MS = 7 * 24 * 60 * 60 * 1000
const OPENS_AFTER_MS = 1200

function recentlyClosed(): boolean {
  try { return Date.now() - Number(localStorage.getItem(DISMISSED_KEY) || 0) < QUIET_FOR_MS } catch { return false }
}
function rememberClosed() {
  try { localStorage.setItem(DISMISSED_KEY, String(Date.now())) } catch { /* private browsing */ }
}

/** The App Store link, naming the ad campaign that brought her when Apple's
 *  campaign links are switched on (lib/ad-attribution). Plain link until then. */
function useAppStoreHref(): string {
  const [href, setHref] = useState(APP_STORE_URL)
  useEffect(() => {
    const ad = readAdCookie()
    setHref(appStoreUrl(ad ? `${ad.source}-${ad.campaign ?? 'ad'}` : null))
  }, [])
  return href
}

const PILL =
  'inline-flex items-center justify-center rounded-full bg-[#0A0A0A] text-white leading-none whitespace-nowrap hover:opacity-85 transition-opacity duration-300'

/** Phones: sits as the nav's first row. Its height is published as
 *  --myra-app-banner so the nav can slide it away and pages can clear it. */
export function AppBanner() {
  const [show, setShow] = useState(false)
  const storeHref = useAppStoreHref()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setShow(/iPhone|iPod/.test(navigator.userAgent) && !inNativeApp() && !recentlyClosed())
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!show || !el) return
    const root = document.documentElement
    const measure = () => root.style.setProperty('--myra-app-banner', `${el.offsetHeight}px`)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { ro.disconnect(); root.style.removeProperty('--myra-app-banner') }
  }, [show])

  if (!show) return null

  return (
    <div ref={ref} className="md:hidden flex items-center gap-3 bg-[#F4F4F6] border-b border-[#DEDEE2] pl-1 pr-4 py-3 fade-in">
      <button
        type="button"
        aria-label="Close"
        onClick={() => { rememberClosed(); setShow(false) }}
        className="shrink-0 w-11 h-11 flex items-center justify-center text-[#6B6B6B]"
      >
        <CloseIcon />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/myra-192.png" alt="" className="shrink-0 w-[52px] h-[52px] rounded-[12px] shadow-[0_4px_14px_rgba(0,0,0,0.12)]" />
      <div className="flex-1 min-w-0 text-[#2B2B2B]">
        <p className="text-[17px] leading-tight tracking-[0.06em]">MYRA</p>
        <p className="mt-1 text-[15px] leading-tight text-[#6B6B6B] whitespace-nowrap">Free app</p>
      </div>
      <a
        href={storeHref}
        onClick={() => trackLandingClick('app_download_click')}
        className={`${PILL} shrink-0 h-11 px-4 text-[15px] tracking-[0.06em]`}
      >
        DOWNLOAD
      </a>
    </div>
  )
}

/** Desktop: the nav pill and the card that drops from it. */
export function DownloadAppButton() {
  const [open, setOpen] = useState(false)
  const storeHref = useAppStoreHref()

  // Opens once by itself, unless she closed it this week or has already
  // scrolled on into the page.
  useEffect(() => {
    if (inNativeApp() || recentlyClosed()) return
    const t = setTimeout(() => {
      if (window.innerWidth >= 768 && window.scrollY < window.innerHeight * 0.5) setOpen(true)
    }, OPENS_AFTER_MS)
    return () => clearTimeout(t)
  }, [])

  // It belongs to the opening screen: reading on tucks it away (the pill
  // stays). Measured from where it opened, so it can be opened anywhere.
  useEffect(() => {
    if (!open) return
    const from = window.scrollY
    const onScroll = () => { if (Math.abs(window.scrollY - from) > window.innerHeight * 0.6) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  function close() { rememberClosed(); setOpen(false) }

  return (
    <div className="relative hidden md:block">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="download-app-card"
        aria-label="Download app"
        onClick={() => (open ? close() : setOpen(true))}
        className={`${PILL} gap-[0.6em] px-[1.3em] py-[0.85em] text-[clamp(15px,1.15vw,30px)] tracking-[0.1em]`}
      >
        <DownloadIcon />
        {/* Tablets: the short label keeps the wordmark centred. */}
        <span><span className="hidden lg:inline">DOWNLOAD </span>APP</span>
      </button>

      {open && (
        <div
          id="download-app-card"
          role="region"
          aria-label="Download the MYRA app"
          className="absolute right-0 top-full mt-4 w-[clamp(400px,29vw,640px)] rounded-[24px] bg-white text-[#2B2B2B] shadow-[0_18px_60px_rgba(0,0,0,0.16)] p-6 fade-in"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="absolute top-3 right-3 w-11 h-11 rounded-full flex items-center justify-center hover:bg-[#F4F4F6] transition-colors duration-300"
          >
            <CloseIcon />
          </button>
          <div className="flex items-center gap-4 pr-12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/myra-192.png" alt="" className="shrink-0 w-[64px] h-[64px] rounded-[15px] shadow-[0_4px_14px_rgba(0,0,0,0.12)]" />
            <p className="text-[clamp(20px,1.5vw,30px)] leading-tight tracking-[0.04em]">MYRA FOR IPHONE</p>
          </div>
          <div className="mt-5 flex items-center gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/app-store-qr.svg" alt="QR code for MYRA on the App Store" className="shrink-0 w-[132px] h-[132px]" />
            <p className="text-[clamp(19px,1.3vw,26px)] leading-snug text-[#4A4E57]">
              Point your phone&rsquo;s camera here to get the app.
            </p>
          </div>
          <a
            href={storeHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackLandingClick('app_download_click')}
            className={`${PILL} mt-5 w-full py-[1.1em] text-[clamp(17px,1.2vw,24px)] tracking-[0.14em]`}
          >
            DOWNLOAD ON THE APP STORE
          </a>
        </div>
      )}
    </div>
  )
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <line x1="4" y1="4" x2="16" y2="16" />
      <line x1="16" y1="4" x2="4" y2="16" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg className="w-[1.2em] h-[1.2em]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 4v11M7.5 11L12 15.5 16.5 11M5 20h14" />
    </svg>
  )
}

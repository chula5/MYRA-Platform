// AD ATTRIBUTION — what MYRA itself can know about a paid ad.
//
// A download happens inside the App Store, where MYRA has no eyes. What the
// website CAN see is the step before it: someone arriving from an ad. Meta adds
// `fbclid` to every ad link, and the ad's own "URL parameters" box can add the
// campaign and ad names (utm_campaign / utm_content / utm_id).
//
// That arrival is kept as a landing_event row of type `ad_click`, with the
// campaign packed into the row's free-text `path` ("ad:src=meta&c=…"), so no
// new table or column is needed. The same string is mirrored into a cookie, so
// when the same browser later taps DOWNLOAD or makes a login, the server can
// note which ad it came from (`ad_download_tap`, `ad_signup`). Those are extra
// rows: the ordinary `app_download_click` / `account_signup` rows are written
// exactly as before, so no existing count changes.
//
// Pure and dependency-free: used by the browser tracker, the server action and
// the admin page.

import { APP_STORE_URL } from '@/lib/site'

export const AD_COOKIE = 'myra_ad'
export const AD_PREFIX = 'ad:'
/** How long a tap on DOWNLOAD or a new login still counts for the ad. */
export const AD_WINDOW_DAYS = 30

export interface AdTouch {
  /** 'meta' for Facebook / Instagram; otherwise the utm_source as written. */
  source: string
  campaign: string | null
  campaignId: string | null
  adset: string | null
  ad: string | null
  /** The page the ad opened. */
  landing: string | null
}

const META_SOURCES = /^(fb|ig|facebook|instagram|meta|an|audience[_ -]?network|messenger|threads)$/i

function tidy(v: string | null | undefined, max = 80): string | null {
  // Meta leaves "{{campaign.name}}" unfilled when a link is previewed, not served.
  const s = (v ?? '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
  return s || null
}

/** The ad behind a URL's query string, or null when it did not come from an ad. */
export function adTouchFromParams(params: URLSearchParams, landing = '/'): AdTouch | null {
  const utmSource = tidy(params.get('utm_source'), 40)
  const fromMeta = params.has('fbclid') || (utmSource ? META_SOURCES.test(utmSource) : false)
  if (!fromMeta && !utmSource) return null
  // A plain utm_source with no paid marker is a newsletter or a bio link, not an ad.
  const medium = (params.get('utm_medium') ?? '').toLowerCase()
  if (!fromMeta && !/paid|cpc|ppc|ads?$/.test(medium)) return null
  return {
    source: fromMeta ? 'meta' : utmSource!.toLowerCase(),
    campaign: tidy(params.get('utm_campaign')),
    campaignId: tidy(params.get('utm_id'), 30),
    adset: tidy(params.get('utm_term')),
    ad: tidy(params.get('utm_content')),
    landing: tidy(landing, 60),
  }
}

/** Pack a touch into the landing_event `path` / cookie string. */
export function encodeAdTouch(t: AdTouch): string {
  const p = new URLSearchParams()
  p.set('src', t.source)
  if (t.campaign) p.set('c', t.campaign)
  if (t.campaignId) p.set('cid', t.campaignId)
  if (t.adset) p.set('set', t.adset)
  if (t.ad) p.set('ad', t.ad)
  if (t.landing) p.set('p', t.landing)
  return (AD_PREFIX + p.toString()).slice(0, 400)
}

export function decodeAdTouch(path: string | null | undefined): AdTouch | null {
  if (!path || !path.startsWith(AD_PREFIX)) return null
  try {
    const p = new URLSearchParams(path.slice(AD_PREFIX.length))
    const source = tidy(p.get('src'), 40)
    if (!source) return null
    return {
      source,
      campaign: tidy(p.get('c')),
      campaignId: tidy(p.get('cid'), 30),
      adset: tidy(p.get('set')),
      ad: tidy(p.get('ad')),
      landing: tidy(p.get('p'), 60),
    }
  } catch {
    return null
  }
}

/** Apple's campaign token: 40 characters at most, plain letters and digits. */
export function appleCampaignToken(name: string | null | undefined): string {
  const s = (name ?? '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .toLowerCase()
    .slice(0, 40)
  return s || 'website'
}

/**
 * The App Store link, carrying Apple's campaign tokens when MYRA's App Store
 * provider id is known. Apple then counts downloads per campaign itself, in
 * App Store Connect → Analytics → Acquisition → Campaigns. Without the
 * provider id Apple ignores the campaign name, so the plain link is returned.
 */
export function appStoreUrl(campaign?: string | null, providerId = process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_ID): string {
  const pt = (providerId ?? '').replace(/\D/g, '')
  if (!pt) return APP_STORE_URL
  return `${APP_STORE_URL}?pt=${pt}&ct=${appleCampaignToken(campaign)}&mt=8`
}

// ── Browser side ────────────────────────────────────────────────────────────

/** The ad this browser last arrived from, if it was within the window. */
export function readAdCookie(cookieHeader?: string | null): AdTouch | null {
  const raw = cookieHeader ?? (typeof document !== 'undefined' ? document.cookie : '')
  const m = raw.match(new RegExp(`(?:^|;\\s*)${AD_COOKIE}=([^;]+)`))
  if (!m) return null
  try {
    return decodeAdTouch(decodeURIComponent(m[1]))
  } catch {
    return null
  }
}

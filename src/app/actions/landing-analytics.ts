'use server'

import { cookies, headers } from 'next/headers'
import { AD_COOKIE, AD_PREFIX, decodeAdTouch } from '@/lib/ad-attribution'
import { createAdminClient } from '@/lib/supabase-server'

export type LandingEventType =
  | 'pageview'
  | 'cta_click'
  | 'instagram_click'
  | 'tiktok_click'
  | 'waitlist_signup'
  | 'account_signup'
  | 'occasion_click'
  | 'item_click'
  | 'outfit_view'
  | 'style_item'
  | 'source_items'
  | 'similar_looks'
  | 'explore_styles'
  | 'app_download_click'
  // Paid ads (lib/ad-attribution): the arrival, and the tap or login that followed it.
  | 'ad_click'
  | 'ad_download_tap'
  | 'ad_signup'

function cleanRef(ref?: string | null): string | null {
  return ref ? ref.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || null : null
}

/** What a later tap or login is called when the same browser came from an ad. */
const AD_FOLLOW_ON: Partial<Record<LandingEventType, LandingEventType>> = {
  app_download_click: 'ad_download_tap',
  account_signup: 'ad_signup',
  waitlist_signup: 'ad_signup',
}

/** The ad this browser arrived from, as packed by AdClickTracker; null if none. */
function adFromCookie(): string | null {
  try {
    const raw = cookies().get(AD_COOKIE)?.value
    const packed = raw ? decodeURIComponent(raw).slice(0, 400) : ''
    return decodeAdTouch(packed) ? packed : null
  } catch {
    return null
  }
}

function getCountry(): string | null {
  try {
    const h = headers()
    return h.get('x-vercel-ip-country') || h.get('cf-ipcountry') || null
  } catch {
    return null
  }
}

export async function recordLandingEvent(
  eventType: LandingEventType,
  path: string = '/',
  ref?: string | null,
) {
  try {
    const admin = createAdminClient()
    // An ad row must carry a readable ad; anything else under that name is dropped.
    if (eventType === 'ad_click' && !decodeAdTouch(path)) return
    if (eventType === 'ad_download_tap' || eventType === 'ad_signup') return
    path = String(path ?? '/').slice(0, 400)
    if (eventType !== 'ad_click' && path.startsWith(AD_PREFIX)) path = '/'
    const { error } = await admin
      .from('landing_event')
      .insert({ event_type: eventType, path, ref: cleanRef(ref), country: getCountry() } as any)
    // The same tap or login, noted once more against the ad that brought her.
    const followOn = AD_FOLLOW_ON[eventType]
    const ad = followOn ? adFromCookie() : null
    if (followOn && ad) {
      await admin.from('landing_event').insert({ event_type: followOn, path: ad, country: getCountry() } as any)
    }
    // If the ref/country columns don't exist yet (migration not run), retry
    // without them so core tracking keeps working.
    if (error) {
      await admin.from('landing_event').insert({ event_type: eventType, path } as any)
    }
  } catch {
    // Analytics should never break the page — silently swallow all errors.
  }
}

// Log a free-text search query (occasion or brand, e.g. "summer wedding",
// "jacquemus dress") so admins can see what people are searching for. Reuses
// landing_event with event_type 'search'; the query lives in `path`.
export async function recordSearchQuery(query: string, ref?: string | null, resultCount?: number | null) {
  try {
    const q = query.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 120)
    if (!q) return
    const admin = createAdminClient()
    const rc = typeof resultCount === 'number' ? resultCount : null
    const { error } = await admin
      .from('landing_event')
      .insert({ event_type: 'search', path: q, ref: cleanRef(ref), country: getCountry(), result_count: rc } as any)
    // If result_count/ref columns don't exist yet, retry without them.
    if (error) await admin.from('landing_event').insert({ event_type: 'search', path: q } as any)
  } catch {
    // never break browsing
  }
}

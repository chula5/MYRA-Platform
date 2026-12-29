// META ADS → APP DOWNLOADS, the reads. Everything the admin section shows, and
// where each number comes from. The sums live in meta-downloads-core.
//
// SERVER ONLY (service-role reads, and the Meta token). Never throws: a part
// that cannot be read comes back empty and says so.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { metaAdAccountId, metaMissingEnv } from '@/lib/networks/meta-ads'
import { summariseMetaDownloads, type AdEventRow, type MetaDownloadsSummary, type MetaSpendDay } from '@/lib/meta-downloads-core'

export type MetaLink =
  | { state: 'connected'; accountName: string | null }
  | { state: 'no_key' }
  | { state: 'expired'; when: string | null }
  | { state: 'refused'; message: string }
  | { state: 'unreachable' }

export interface MetaDownloadsData extends MetaDownloadsSummary {
  days: number
  meta: MetaLink
  /** When Meta's figures were last brought in; null if never. */
  lastSyncedAt: string | null
  spendDaysRead: number
  /** Every tap on DOWNLOAD on the website, from an ad or not. */
  allDownloadTaps: number
  /** People first seen inside the iPhone app in the window — from any source. */
  newPeopleInApp: number
  /** The sign-on log's first day: nobody is "new" before it. */
  appLogSince: string | null
  appleProviderId: string | null
}

let linkMemo: { at: number; link: MetaLink } | null = null

/** Asks Meta one small question, so "connected" means the key works today. */
async function checkMetaLink(): Promise<MetaLink> {
  if (metaMissingEnv().length) return { state: 'no_key' }
  if (linkMemo && Date.now() - linkMemo.at < 5 * 60_000) return linkMemo.link
  let link: MetaLink
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/act_${metaAdAccountId()}?fields=name&access_token=${encodeURIComponent(process.env.META_ACCESS_TOKEN!)}`,
      { signal: AbortSignal.timeout(4000), cache: 'no-store' },
    )
    const body: any = await res.json().catch(() => ({}))
    if (body?.error) {
      const msg = String(body.error.message ?? '')
      if (body.error.code === 190) {
        // "…expired on Thursday, 08-Oct-26 10:41:31 PDT." → "8 Oct 2026"
        const m = msg.match(/expired on \w+, (\d{2})-(\w{3})-(\d{2})/)
        link = { state: 'expired', when: m ? `${Number(m[1])} ${m[2]} 20${m[3]}` : null }
      } else {
        link = { state: 'refused', message: msg.slice(0, 160) }
      }
    } else {
      link = { state: 'connected', accountName: body?.name ?? null }
    }
  } catch {
    link = { state: 'unreachable' }
  }
  linkMemo = { at: Date.now(), link }
  return link
}

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>): Promise<T[]> {
  const out: T[] = []
  try {
    for (let from = 0; from < 50_000; from += 1000) {
      const { data, error } = await page(from, from + 999)
      if (error) break
      out.push(...((data ?? []) as T[]))
      if (!data || data.length < 1000) break
    }
  } catch { /* a missing table reads as empty */ }
  return out
}

export async function getMetaDownloads(days = 30): Promise<MetaDownloadsData> {
  const admin = createAdminClient() as any
  const since = new Date()
  since.setUTCDate(since.getUTCDate() - days)
  const sinceIso = since.toISOString()

  const [meta, spend, events, tapCount, signOns, lastSyncedAt] = await Promise.all([
    checkMetaLink(),
    readAll<MetaSpendDay>((from, to) =>
      admin.from('ad_spend_daily')
        .select('spend_date, campaign_id, campaign_name, spend_gbp, clicks, raw')
        .eq('platform', 'meta').gte('spend_date', sinceIso.slice(0, 10))
        .order('spend_date', { ascending: true }).range(from, to)),
    readAll<AdEventRow>((from, to) =>
      admin.from('landing_event')
        .select('event_type, path, occurred_at')
        .in('event_type', ['ad_click', 'ad_download_tap', 'ad_signup'])
        .gte('occurred_at', sinceIso)
        .order('occurred_at', { ascending: true }).range(from, to)),
    admin.from('landing_event').select('*', { count: 'exact', head: true })
      .eq('event_type', 'app_download_click').gte('occurred_at', sinceIso)
      .then((r: any) => r.count ?? 0, () => 0),
    // The whole app log, oldest first: "new" means her first row falls in the window.
    readAll<{ at: string; email: string | null; auth_user_id: string | null; member_id: string | null }>((from, to) =>
      admin.from('member_sign_on')
        .select('at, email, auth_user_id, member_id')
        .eq('device', 'iphone app')
        .order('at', { ascending: true }).range(from, to)),
    admin.from('ad_spend_daily').select('synced_at').eq('platform', 'meta')
      .order('synced_at', { ascending: false }).limit(1).maybeSingle()
      .then((r: any) => r.data?.synced_at ?? null, () => null),
  ])

  // One person can appear by email on one row and by login on the next.
  const emailOf = new Map<string, string>()
  for (const r of signOns) {
    const email = r.email?.trim().toLowerCase()
    if (!email) continue
    if (r.auth_user_id) emailOf.set(r.auth_user_id, email)
    if (r.member_id) emailOf.set(r.member_id, email)
  }
  const firstSeen = new Map<string, string>()
  for (const r of signOns) {
    const who = r.email?.trim().toLowerCase() || emailOf.get(r.auth_user_id ?? '') || emailOf.get(r.member_id ?? '') || r.auth_user_id || r.member_id
    if (who && !firstSeen.has(who)) firstSeen.set(who, r.at)
  }
  const newPeopleInApp = Array.from(firstSeen.values()).filter((at) => at >= sinceIso).length

  return {
    ...summariseMetaDownloads(spend, events),
    days,
    meta,
    lastSyncedAt,
    spendDaysRead: spend.length,
    allDownloadTaps: tapCount,
    newPeopleInApp,
    appLogSince: signOns[0]?.at ?? null,
    appleProviderId: (process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_ID ?? '').replace(/\D/g, '') || null,
  }
}

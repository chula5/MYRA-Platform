// META ADS → APP DOWNLOADS, the sums. Pure: no database, no network.
//
// Three different parties each see one part of an ad's journey, and this file
// keeps them apart rather than adding them up:
//   · META sees the ad: spend, clicks, and — only if the app tells it — installs.
//   · MYRA's website sees an arrival from an ad, a tap on DOWNLOAD, a new login.
//   · APPLE sees the download itself.
// A campaign row is one campaign as each of them saw it. "Downloads" is filled
// only from a party that counts downloads; a tap on DOWNLOAD is never promoted
// into one.

import { decodeAdTouch, type AdTouch } from '@/lib/ad-attribution'

export interface MetaSpendDay {
  spend_date: string
  campaign_id: string
  campaign_name: string | null
  spend_gbp: number
  clicks: number
  raw?: { actions?: { action_type?: string; value?: string | number }[] } | null
}

export interface AdEventRow {
  event_type: string
  path: string
  occurred_at: string
}

// Meta reports an install under several names that overlap (omni = app + web),
// so take the first one present and never sum them.
const INSTALL_ACTIONS = ['mobile_app_install', 'app_install', 'omni_app_install']

function action(raw: MetaSpendDay['raw'], type: string): number | null {
  const hit = raw?.actions?.find((a) => a?.action_type === type)
  return hit ? Number(hit.value ?? 0) : null
}

/** Installs Meta attributes to this day's spend; null when it reported none at all. */
export function metaInstalls(raw: MetaSpendDay['raw']): number | null {
  for (const t of INSTALL_ACTIONS) {
    const n = action(raw, t)
    if (n !== null) return n
  }
  return null
}

/** Clicks on the ad's link (not likes or profile taps); null when Meta did not split them out. */
export function metaLinkClicks(raw: MetaSpendDay['raw']): number | null {
  return action(raw, 'link_click')
}

export interface CampaignRow {
  key: string
  name: string
  campaignId: string | null
  /** Meta's side — null when Meta has not been read for this campaign. */
  spend: number | null
  metaClicks: number | null
  /** True when metaClicks is link clicks; false when it is every kind of click. */
  metaClicksAreLinkClicks: boolean
  metaInstalls: number | null
  /** MYRA's side. */
  arrivals: number
  downloadTaps: number
  signups: number
  ads: { name: string; arrivals: number; downloadTaps: number; signups: number }[]
  costPerDownload: number | null
}

export interface MetaDownloadsSummary {
  campaigns: CampaignRow[]
  totals: {
    spend: number | null
    metaClicks: number | null
    metaInstalls: number | null
    arrivals: number
    downloadTaps: number
    signups: number
    costPerDownload: number | null
  }
  /** Arrivals whose link named its campaign — the tags are in place when > 0. */
  taggedArrivals: number
}

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')

export const UNTAGGED = 'AD LINK WITH NO CAMPAIGN NAME'

function blank(key: string, name: string, campaignId: string | null): CampaignRow {
  return {
    key, name, campaignId,
    spend: null, metaClicks: null, metaClicksAreLinkClicks: true, metaInstalls: null,
    arrivals: 0, downloadTaps: 0, signups: 0, ads: [], costPerDownload: null,
  }
}

export function summariseMetaDownloads(spend: MetaSpendDay[], events: AdEventRow[]): MetaDownloadsSummary {
  const rows = new Map<string, CampaignRow>()
  const byId = new Map<string, string>()
  const byName = new Map<string, string>()

  for (const d of spend) {
    const id = d.campaign_id && d.campaign_id !== '(account)' ? String(d.campaign_id) : null
    const key = id ?? `name:${norm(d.campaign_name)}`
    let row = rows.get(key)
    if (!row) {
      row = blank(key, d.campaign_name ?? 'UNNAMED CAMPAIGN', id)
      rows.set(key, row)
      if (id) byId.set(id, key)
      if (d.campaign_name) byName.set(norm(d.campaign_name), key)
    }
    row.spend = (row.spend ?? 0) + Number(d.spend_gbp ?? 0)
    const link = metaLinkClicks(d.raw)
    if (link === null) row.metaClicksAreLinkClicks = false
    row.metaClicks = (row.metaClicks ?? 0) + (link ?? Number(d.clicks ?? 0))
    const installs = metaInstalls(d.raw)
    if (installs !== null) row.metaInstalls = (row.metaInstalls ?? 0) + installs
  }

  let taggedArrivals = 0
  for (const e of events) {
    const t: AdTouch | null = decodeAdTouch(e.path)
    if (!t || t.source !== 'meta') continue
    const key =
      (t.campaignId && byId.get(t.campaignId)) ||
      (t.campaign && byName.get(norm(t.campaign))) ||
      (t.campaign || t.campaignId ? `site:${norm(t.campaign) || t.campaignId}` : 'untagged')
    let row = rows.get(key)
    if (!row) {
      row = blank(key, t.campaign ?? (t.campaignId ? `CAMPAIGN ${t.campaignId}` : UNTAGGED), t.campaignId)
      rows.set(key, row)
    }
    const adName = t.ad ?? 'AD NOT NAMED'
    let ad = row.ads.find((a) => a.name === adName)
    if (!ad) row.ads.push((ad = { name: adName, arrivals: 0, downloadTaps: 0, signups: 0 }))
    if (e.event_type === 'ad_click') {
      row.arrivals++; ad.arrivals++
      if (t.campaign || t.campaignId) taggedArrivals++
    } else if (e.event_type === 'ad_download_tap') {
      row.downloadTaps++; ad.downloadTaps++
    } else if (e.event_type === 'ad_signup') {
      row.signups++; ad.signups++
    }
  }

  const campaigns = Array.from(rows.values())
  for (const r of campaigns) {
    r.costPerDownload = r.spend !== null && r.metaInstalls ? r.spend / r.metaInstalls : null
    r.ads.sort((a, b) => b.arrivals - a.arrivals)
  }
  campaigns.sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0) || b.arrivals - a.arrivals)

  const add = (pick: (r: CampaignRow) => number | null): number | null => {
    const seen = campaigns.map(pick).filter((n): n is number => n !== null)
    return seen.length ? seen.reduce((a, b) => a + b, 0) : null
  }
  const spendTotal = add((r) => r.spend)
  const installTotal = add((r) => r.metaInstalls)
  return {
    campaigns,
    totals: {
      spend: spendTotal,
      metaClicks: add((r) => r.metaClicks),
      metaInstalls: installTotal,
      arrivals: campaigns.reduce((s, r) => s + r.arrivals, 0),
      downloadTaps: campaigns.reduce((s, r) => s + r.downloadTaps, 0),
      signups: campaigns.reduce((s, r) => s + r.signups, 0),
      costPerDownload: spendTotal !== null && installTotal ? spendTotal / installTotal : null,
    },
    taggedArrivals,
  }
}

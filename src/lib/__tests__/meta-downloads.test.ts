import { describe, expect, it } from 'vitest'
import { adTouchFromParams, appStoreUrl, appleCampaignToken, decodeAdTouch, encodeAdTouch } from '@/lib/ad-attribution'
import { metaInstalls, summariseMetaDownloads, UNTAGGED } from '@/lib/meta-downloads-core'

const q = (s: string) => new URLSearchParams(s)

describe('ad attribution', () => {
  it('reads a Meta ad link, with or without campaign tags', () => {
    expect(adTouchFromParams(q('fbclid=abc'), '/')).toMatchObject({ source: 'meta', campaign: null })
    const t = adTouchFromParams(q('utm_source=ig&utm_campaign=Launch+UK&utm_content=Mirror+video&utm_id=123'), '/press')!
    expect(t).toMatchObject({ source: 'meta', campaign: 'Launch UK', ad: 'Mirror video', campaignId: '123', landing: '/press' })
    expect(decodeAdTouch(encodeAdTouch(t))).toEqual(t)
  })

  it('does not call an ordinary link an ad', () => {
    expect(adTouchFromParams(q('ref=tdfb'))).toBeNull()
    expect(adTouchFromParams(q('utm_source=newsletter&utm_medium=email'))).toBeNull()
    expect(adTouchFromParams(q('utm_source=google&utm_medium=cpc'))).toMatchObject({ source: 'google' })
  })

  it('drops the placeholders Meta leaves in a previewed link', () => {
    expect(adTouchFromParams(q('fbclid=x&utm_campaign={{campaign.name}}'))!.campaign).toBeNull()
  })

  it('only adds Apple campaign tokens when the provider id is known', () => {
    expect(appStoreUrl('meta-Launch UK', '')).not.toContain('?')
    expect(appStoreUrl('meta-Launch UK', '1234567')).toMatch(/\?pt=1234567&ct=meta-launch-uk&mt=8$/)
    expect(appleCampaignToken('x'.repeat(60))).toHaveLength(40)
  })
})

describe('meta downloads summary', () => {
  const day = (id: string, name: string, spend: number, actions?: any[]) => ({
    spend_date: '2026-12-01', campaign_id: id, campaign_name: name, spend_gbp: spend, clicks: 50, raw: actions ? { actions } : {},
  })
  const ev = (event_type: string, qs: string) => ({ event_type, path: `ad:${qs}`, occurred_at: '2026-12-01T10:00:00Z' })

  it('never sums the overlapping install names', () => {
    expect(metaInstalls({ actions: [{ action_type: 'omni_app_install', value: '7' }, { action_type: 'mobile_app_install', value: '7' }] })).toBe(7)
    expect(metaInstalls({ actions: [{ action_type: 'link_click', value: '9' }] })).toBeNull()
  })

  it('joins the website to Meta by campaign id, then by name', () => {
    const s = summariseMetaDownloads(
      [
        day('111', 'Launch UK', 40, [{ action_type: 'link_click', value: '30' }, { action_type: 'mobile_app_install', value: '8' }]),
        day('222', 'Retarget', 10),
      ],
      [
        ev('ad_click', 'src=meta&cid=111&c=renamed&ad=Video+A'),
        ev('ad_click', 'src=meta&c=launch+uk&ad=Video+B'),
        ev('ad_download_tap', 'src=meta&c=Launch+UK&ad=Video+B'),
        ev('ad_signup', 'src=meta&c=Retarget'),
        ev('ad_click', 'src=meta'),
        ev('ad_click', 'src=google&c=Launch+UK'),
      ],
    )
    const launch = s.campaigns.find((c) => c.campaignId === '111')!
    expect(launch).toMatchObject({ spend: 40, metaClicks: 30, metaInstalls: 8, arrivals: 2, downloadTaps: 1, costPerDownload: 5 })
    expect(launch.ads.map((a) => a.name).sort()).toEqual(['Video A', 'Video B'])
    const retarget = s.campaigns.find((c) => c.campaignId === '222')!
    // No install action from Meta: unknown, not zero — and no cost per download.
    expect(retarget).toMatchObject({ metaInstalls: null, costPerDownload: null, signups: 1, metaClicksAreLinkClicks: false, metaClicks: 50 })
    expect(s.campaigns.find((c) => c.name === UNTAGGED)!.arrivals).toBe(1)
    expect(s.totals).toMatchObject({ spend: 50, metaInstalls: 8, arrivals: 3, downloadTaps: 1, signups: 1 })
    expect(s.taggedArrivals).toBe(2)
  })

  it('reports nothing from Meta as unknown, not zero', () => {
    const s = summariseMetaDownloads([], [ev('ad_click', 'src=meta&c=A')])
    expect(s.totals).toMatchObject({ spend: null, metaInstalls: null, metaClicks: null, costPerDownload: null, arrivals: 1 })
  })
})

// META ADS → APP DOWNLOADS — the section at the top of Analytics.
//
// The rule of this section: every number says who counted it, and a stand-in
// is never called a download. Meta's count, MYRA's count and Apple's count sit
// side by side; nothing is added across them. Black and silver only.

import { getMetaDownloads, type MetaDownloadsData } from '@/lib/meta-downloads'
import type { CampaignRow } from '@/lib/meta-downloads-core'
import { appStoreUrl } from '@/lib/ad-attribution'
import SyncButton from '@/components/admin/SyncButton'
import CopyLine from './CopyLine'

const INK = '#0A0A0A'
const SILVER = '#7C838B'

const AD_LINK_TAGS =
  'utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{adset.name}}&utm_id={{campaign.id}}'

const n = (v: number) => v.toLocaleString('en-GB')
const gbp = (v: number) => `£${v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function metaLine(d: MetaDownloadsData): { ok: boolean; text: string } {
  switch (d.meta.state) {
    case 'connected':
      return { ok: true, text: `CONNECTED TO META${d.meta.accountName ? ` · ${d.meta.accountName.toUpperCase()}` : ''}` }
    case 'expired':
      return { ok: false, text: `META'S ACCESS KEY EXPIRED${d.meta.when ? ` ON ${d.meta.when.toUpperCase()}` : ''} — NOTHING HAS COME IN FROM META SINCE` }
    case 'no_key':
      return { ok: false, text: 'NOT CONNECTED TO META — NO ACCESS KEY' }
    case 'refused':
      return { ok: false, text: `META REFUSED THE ACCESS KEY — ${d.meta.message.toUpperCase()}` }
    default:
      return { ok: false, text: 'META DID NOT ANSWER JUST NOW — TRY AGAIN IN A MINUTE' }
  }
}

export default async function MetaDownloads() {
  const d = await getMetaDownloads(30)
  const link = metaLine(d)
  const t = d.totals
  const metaRead = d.spendDaysRead > 0
  const hasInstalls = t.metaInstalls !== null
  const tagged = d.taggedArrivals > 0

  return (
    <section className="mb-14 w-full border border-[#DCDEE1] bg-white rounded-[16px] p-6 md:p-9" style={{ color: INK }}>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-[1100px]">
          <h2 className="text-[30px] leading-tight tracking-[0.05em]">META ADS → APP DOWNLOADS</h2>
          <p className="mt-2 text-[20px] tracking-[0.06em]" style={{ color: SILVER }}>LAST {d.days} DAYS</p>
          <p className="mt-4 text-[20px] leading-relaxed">
            A download happens inside the App Store, so MYRA cannot see it directly. Only Meta or Apple can count it.
            Each number below says who counted it. A tap on a Download button is shown as a tap, never as a download.
          </p>
        </div>
        <div className="shrink-0">
          <SyncButton target="meta" label="BRING IN META'S FIGURES" days={60} />
        </div>
      </div>

      <p className="mt-6 flex items-start gap-3 text-[20px] tracking-[0.04em]">
        <Dot on={link.ok} />
        <span>
          {link.text}
          {d.lastSyncedAt && <span style={{ color: SILVER }}> · LAST BROUGHT IN {day(d.lastSyncedAt).toUpperCase()}</span>}
        </span>
      </p>

      {/* The real number first, then what led up to it. */}
      <div className="mt-8 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Tile
          label="DOWNLOADS FROM ADS"
          value={hasInstalls ? n(t.metaInstalls!) : 'NOT COUNTED YET'}
          source="META'S COUNT"
          note={hasInstalls
            ? 'Installs Meta matched to an ad.'
            : 'Meta can only count a download once the app itself reports it. That needs a new app build — see step 3 below.'}
          strong
        />
        <Tile
          label="SPENT ON ADS"
          value={t.spend !== null ? gbp(t.spend) : '—'}
          source="META'S COUNT"
          note={metaRead ? undefined : 'Nothing from Meta in this period.'}
        />
        <Tile
          label="COST PER DOWNLOAD"
          value={t.costPerDownload !== null ? gbp(t.costPerDownload) : '—'}
          source="SPEND ÷ META'S DOWNLOADS"
          note={t.costPerDownload === null ? 'Needs both a spend figure and a download count.' : undefined}
        />
        <Tile
          label="CLICKS ON THE ADS"
          value={t.metaClicks !== null ? n(t.metaClicks) : '—'}
          source="META'S COUNT"
          note={metaRead ? undefined : 'Nothing from Meta in this period.'}
        />
        <Tile
          label="ARRIVED ON THE WEBSITE FROM AN AD"
          value={n(t.arrivals)}
          source="MYRA'S COUNT"
          note="Only ads that open the website. An ad that opens the App Store directly never passes through here."
        />
        <Tile
          label="THEN TAPPED DOWNLOAD"
          value={n(t.downloadTaps)}
          source="MYRA'S COUNT · A STAND-IN, NOT A DOWNLOAD"
          note={`She was sent to the App Store; whether she installed is not known. All Download taps on the website, ad or not: ${n(d.allDownloadTaps)}.`}
        />
        <Tile
          label="SIGNED UP ON THE WEBSITE AFTER AN AD"
          value={n(t.signups)}
          source="MYRA'S COUNT"
          note="Same browser, within 30 days of the ad. Sign-ups made inside the app are not included."
        />
        <Tile
          label="NEW PEOPLE IN THE APP"
          value={n(d.newPeopleInApp)}
          source="MYRA'S COUNT · EVERY SOURCE, NOT ONLY ADS"
          note={`People seen in the iPhone app for the first time, once they give their email at the door. It cannot be tied to an ad.${d.appLogSince ? ` Counted since ${day(d.appLogSince)}.` : ''}`}
        />
      </div>

      <h3 className="mt-12 text-[24px] tracking-[0.05em]">BY CAMPAIGN</h3>
      {d.campaigns.length === 0 ? (
        <p className="mt-3 text-[20px] leading-relaxed" style={{ color: SILVER }}>
          No campaign has been seen yet in the last {d.days} days: nothing has come in from Meta, and nobody has
          arrived on the website from an ad link. Rows appear here by themselves as soon as either happens.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto" data-lenis-prevent>
          <table className="w-full min-w-[1100px] border-collapse text-left">
            <thead>
              <tr className="align-bottom">
                <Th>CAMPAIGN</Th>
                <Th who="META">SPENT</Th>
                <Th who="META">CLICKS ON THE AD</Th>
                <Th who="MYRA">ARRIVED ON THE WEBSITE</Th>
                <Th who="MYRA · STAND-IN">TAPPED DOWNLOAD</Th>
                <Th who="META">DOWNLOADS</Th>
                <Th who="MYRA">SIGNED UP ON THE WEBSITE</Th>
                <Th who="SPEND ÷ DOWNLOADS">COST PER DOWNLOAD</Th>
              </tr>
            </thead>
            <tbody>
              {d.campaigns.map((c) => <Campaign key={c.key} c={c} />)}
            </tbody>
          </table>
          <p className="mt-4 text-[18px] leading-relaxed" style={{ color: SILVER }}>
            A dash means that party has not reported the number — it is unknown, not zero.
          </p>
        </div>
      )}

      <h3 className="mt-12 text-[24px] tracking-[0.05em]">TO GET TRUE DOWNLOAD COUNTS</h3>
      <ol className="mt-4 grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Step
          n={1}
          done={d.meta.state === 'connected'}
          title="RECONNECT META"
          doneText="Meta is connected. Spend and clicks come in when you press BRING IN META'S FIGURES."
        >
          MYRA reads spend and clicks from Meta with an access key, and that key has stopped working. A new one is
          made in Meta Business Settings → System users → Generate token, with permission to read ads (ads_read)
          and set to never expire. Send it over and it goes into MYRA&rsquo;s settings; nothing else changes.
        </Step>
        <Step
          n={2}
          done={tagged}
          title="NAME THE CAMPAIGN IN EVERY AD LINK"
          doneText="Ad links are arriving with their campaign names. Every new ad needs the same line: Ads Manager → the ad → Tracking → URL parameters."
          keep={<CopyLine text={AD_LINK_TAGS} />}
        >
          For ads that open the website. In Meta Ads Manager, open each ad → Tracking → URL parameters, and paste
          the line below exactly as it is. Meta fills in the names itself. MYRA then shows arrivals, Download taps
          and sign-ups for each campaign and each ad.
        </Step>
        <Step
          n={3}
          done={hasInstalls}
          title="LET THE APP REPORT INSTALLS TO META"
          doneText="Meta is reporting installs."
        >
          This is the only way Meta can count a download and show it per ad — here and in Ads Manager. It means
          adding Meta&rsquo;s own code to the iPhone app, which is a new app build (build 13) and an App Store
          review. It also needs the app registered at developers.facebook.com, which gives a Meta App ID to send
          over. Until then this column stays empty rather than guessed.
        </Step>
        <Step
          n={4}
          done={Boolean(d.appleProviderId)}
          title="OR LET APPLE COUNT, WITH A CAMPAIGN LINK"
          doneText="Apple campaign links are on. Read the counts in App Store Connect → Analytics → Acquisition → Campaigns."
        >
          Needs no app build. Apple counts downloads for any App Store link that carries a campaign name, and shows
          them in App Store Connect → Analytics → Acquisition → Campaigns (only once a campaign has at least 5
          downloads). It needs MYRA&rsquo;s provider ID: App Store Connect → Analytics → the MYRA app → Generate
          Campaign Link shows it as <span className="font-mono normal-case">pt=</span> followed by a number. Send that number
          over. Apple&rsquo;s counts stay in App Store Connect for now; they are not pulled into this page yet.
        </Step>
      </ol>
      {d.appleProviderId && (
        <div className="mt-6">
          <p className="text-[20px] tracking-[0.04em]">APP STORE LINK FOR AN AD THAT OPENS THE APP STORE DIRECTLY</p>
          <p className="mt-1 text-[18px] leading-relaxed" style={{ color: SILVER }}>
            Change the last word to the campaign&rsquo;s own name (letters, numbers and dashes, 40 at most).
          </p>
          <CopyLine text={appStoreUrl('meta-campaign-name', d.appleProviderId)} />
        </div>
      )}
    </section>
  )
}

function Dot({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className="mt-[0.45em] inline-block h-[13px] w-[13px] shrink-0 rounded-full border-2"
      style={{ borderColor: INK, background: on ? INK : 'transparent' }}
    />
  )
}

function Tile({ label, value, source, note, strong = false }: { label: string; value: string; source: string; note?: string; strong?: boolean }) {
  const words = !/\d|—/.test(value)
  return (
    <div className="rounded-[14px] border p-6" style={{ borderColor: strong ? INK : '#DCDEE1', borderWidth: strong ? 2 : 1 }}>
      <p className="text-[20px] leading-snug tracking-[0.06em]">{label}</p>
      <p className="mt-4 leading-none tracking-[0.02em]" style={{ fontSize: words ? 30 : 48, color: words ? SILVER : INK }}>{value}</p>
      <p className="mt-4 text-[17px] tracking-[0.08em]" style={{ color: SILVER }}>{source}</p>
      {note && <p className="mt-2 text-[18px] leading-relaxed">{note}</p>}
    </div>
  )
}

function Th({ children, who }: { children: React.ReactNode; who?: string }) {
  return (
    <th className="border-b-2 border-[#0A0A0A] py-3 pr-6 font-normal">
      <span className="block text-[19px] leading-snug tracking-[0.05em]">{children}</span>
      {who && <span className="mt-1 block text-[16px] tracking-[0.08em]" style={{ color: SILVER }}>{who}</span>}
    </th>
  )
}

function Td({ children, muted = false }: { children: React.ReactNode; muted?: boolean }) {
  return <td className="py-4 pr-6 align-top text-[22px]" style={{ color: muted ? SILVER : INK }}>{children}</td>
}

const dash = (v: number | null, f: (x: number) => string = n) => (v === null ? '—' : f(v))

function Campaign({ c }: { c: CampaignRow }) {
  const namedAds = c.ads.filter((a) => a.name !== 'AD NOT NAMED' || c.ads.length > 1)
  return (
    <>
      <tr className="border-t border-[#DCDEE1]">
        <td className="py-4 pr-6 align-top text-[22px] tracking-[0.03em]">{c.name.toUpperCase()}</td>
        <Td muted={c.spend === null}>{dash(c.spend, gbp)}</Td>
        <Td muted={c.metaClicks === null}>
          {dash(c.metaClicks)}
          {c.metaClicks !== null && !c.metaClicksAreLinkClicks && (
            <span className="block text-[16px]" style={{ color: SILVER }}>EVERY KIND OF CLICK</span>
          )}
        </Td>
        <Td>{n(c.arrivals)}</Td>
        <Td>{n(c.downloadTaps)}</Td>
        <Td muted={c.metaInstalls === null}>{dash(c.metaInstalls)}</Td>
        <Td>{n(c.signups)}</Td>
        <Td muted={c.costPerDownload === null}>{dash(c.costPerDownload, gbp)}</Td>
      </tr>
      {namedAds.map((a) => (
        <tr key={a.name}>
          <td className="pb-3 pl-6 pr-6 text-[19px]" style={{ color: SILVER }}>AD · {a.name.toUpperCase()}</td>
          <td /><td />
          <td className="pb-3 pr-6 text-[19px]" style={{ color: SILVER }}>{n(a.arrivals)}</td>
          <td className="pb-3 pr-6 text-[19px]" style={{ color: SILVER }}>{n(a.downloadTaps)}</td>
          <td />
          <td className="pb-3 pr-6 text-[19px]" style={{ color: SILVER }}>{n(a.signups)}</td>
          <td />
        </tr>
      ))}
    </>
  )
}

function Step({ n: num, done, title, doneText, keep, children }: { n: number; done: boolean; title: string; doneText: string; keep?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="rounded-[14px] border border-[#DCDEE1] p-6">
      <p className="flex items-start gap-3 text-[20px] tracking-[0.05em]">
        <Dot on={done} />
        <span>
          {num}. {title}
          <span className="ml-3" style={{ color: SILVER }}>{done ? 'DONE' : 'TO DO'}</span>
        </span>
      </p>
      <div className="mt-3 text-[19px] leading-relaxed">{done ? doneText : children}</div>
      {keep}
    </li>
  )
}

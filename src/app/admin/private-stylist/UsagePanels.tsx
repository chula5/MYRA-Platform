'use client'

// WHAT SHE DID WITH IT — pieces, brands, searches, emails, retention.
//
// The numbers above this say whether she came. These say what she did once
// she was there, by name: the brands she clicked through to, the pieces she
// opened and saved, the words she searched with, which emails brought her
// back, and — week by week — whether she keeps coming.

import { useEffect, useState } from 'react'
import { loadDiscoverySheets, loadUsage } from './journey-actions'
import { SERIES, STATUS } from '@/components/admin/charts/palette'
import { fmtNumber, fmtPct } from '@/components/admin/charts/format'
import { CLICK_SOURCE, type ClickSource } from '@/lib/journey'
import type { JourneyUsage, UsageRank, UsageRow } from '@/lib/journey-usage'
import type { DiscoveryLine, Ratio } from '@/lib/journey-discovery'
import { xlsxBlob } from '@/lib/xlsx-lite'

/** MYRA reaching out gets the colour; her own finds stay quiet grey. */
const GROUP_COLOUR = { myra: SERIES[0], asked: SERIES[1], her: '#C9C7C2' } as const
const GROUP_LABEL = { myra: 'MYRA REACHED OUT FIRST', asked: 'MYRA’S PICK, ON HER ASK', her: 'SHE FOUND IT HERSELF' } as const
const CALENDAR_STATUS: Record<string, string> = { suggested: 'SUGGESTED', planning: 'PLANNING AN OUTFIT', ignored: 'NOT THIS ONE' }

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase() : '—'
const stamp = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).toUpperCase()
const hostOf = (url: string | null | undefined) => {
  try { return url ? new URL(url).host.replace(/^www\./, '') : '' } catch { return '' }
}

/** The thing itself: the retailer's page in a new tab, and the piece in MYRA's library. */
function Where({ url, admin }: { url?: string | null; admin?: string | null }) {
  if (!url && !admin) return null
  return (
    <>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-[#7C838B] hover:text-[#0A0A0A] transition-colors normal-case">
          {' · '}{hostOf(url)} ↗
        </a>
      )}
      {admin && (
        <a href={admin} className="text-[#7C838B] hover:text-[#0A0A0A] transition-colors">
          {' · '}IN MYRA →
        </a>
      )}
    </>
  )
}

export default function UsagePanels({
  memberId, days, onPick,
}: {
  memberId: string
  days: number
  onPick: (id: string) => void
}) {
  const [data, setData] = useState<JourneyUsage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const everyone = !memberId

  useEffect(() => {
    let live = true
    setError(null)
    loadUsage(memberId || null, days)
      .then((d) => { if (live) setData(d) })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)) })
    return () => { live = false }
  }, [memberId, days])

  if (error) return <p className="text-[20px] tracking-[0.1em] text-[#B83A3A]">COULD NOT READ WHAT SHE DID — {error.toUpperCase()}</p>
  if (!data) return <p className="text-[20px] tracking-[0.1em] text-[#A8A8A4]">READING WHAT SHE DID…</p>

  return (
    <div className="space-y-6">
      <AtAGlance data={data} />

      <Discovery data={data} everyone={everyone} memberId={memberId} />

      <Retention data={data} everyone={everyone} onPick={onPick} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Prompted data={data} everyone={everyone} />
        <SavedLooks data={data} everyone={everyone} />
        <Calendar data={data} everyone={everyone} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Box title="BRANDS SHE CLICKED THROUGH TO" note={`${fmtNumber(data.clickTotal)} CLICKS TO A RETAILER · FROM THE OUTBOUND LOG`}>
          <Ranks rows={data.clickedBrands} colour={SERIES[2]} empty="NO CLICK-THROUGHS IN THIS WINDOW" />
        </Box>
        <Box title="BRANDS SHE OPENED" note="PIECES OPENED, BY BRAND">
          <Ranks rows={data.openedBrands} colour={SERIES[0]} empty="NO PIECES OPENED YET" />
        </Box>
        <Box title="BRANDS SHE SAVED" note="SAVED IN HER ROOMS OR FROM THE MIRROR">
          <Ranks rows={data.savedBrands} colour={SERIES[1]} empty="NOTHING SAVED IN THIS WINDOW" />
        </Box>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Box title="PIECES SHE CLICKED THROUGH TO" note="EACH CLICK TO A RETAILER, BY PIECE">
          <Pieces rows={data.clickedPieces} everyone={everyone} empty="SHE HAS NOT LEFT FOR A RETAILER IN THIS WINDOW" />
        </Box>
        <Box title="PIECES SHE OPENED" note="A PIECE PAGE OR ITS WAYS TO WEAR">
          <Pieces rows={data.openedPieces} everyone={everyone} empty="NO PIECES OPENED YET — RECORDED FROM 21 OCT 2026" />
        </Box>
        <Box title="PIECES SHE SAVED" note="NEWEST SAVE LAST SEEN">
          <Pieces rows={data.savedPieces} everyone={everyone} empty="NOTHING SAVED IN THIS WINDOW" />
        </Box>
        <Box title="LOOKS SHE OPENED" note="BY THE OCCASION THEY WERE STYLED FOR">
          <Pieces rows={data.openedLooks} everyone={everyone} empty="NO LOOKS OPENED YET — RECORDED FROM 21 OCT 2026" />
        </Box>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Box title="WHAT SHE SEARCHED FOR AND ASKED" note={`${fmtNumber(data.searchTotal)} SEARCH${data.searchTotal === 1 ? '' : 'ES'} · ${fmtNumber(data.questionTotal)} QUESTION${data.questionTotal === 1 ? '' : 'S'} · HER OWN WORDS, NEWEST FIRST`}>
          {!data.searches.length && <Empty>NO SEARCHES OR QUESTIONS IN THIS WINDOW</Empty>}
          <div className="max-h-[520px] overflow-y-auto" data-lenis-prevent>
            {data.searches.map((s, i) => (
              <div key={`${s.at}-${i}`} className="py-3 border-b border-[#F2F2F0] last:border-0">
                <p className="text-[20px] tracking-[0.02em] text-[#0A0A0A] normal-case">“{s.text}”</p>
                <p className="text-[20px] tracking-[0.06em] text-[#A8A8A4] mt-1">
                  {s.kind === 'question' ? 'ASKED' : 'SEARCHED'} · {stamp(s.at)}{everyone && s.member ? ` · ${s.member.toUpperCase()}` : ''}
                </p>
              </div>
            ))}
          </div>
        </Box>
        <Emails data={data} everyone={everyone} />
      </div>
    </div>
  )
}

// ── Retention ───────────────────────────────────────────────────────────────

function Retention({ data, everyone, onPick }: { data: JourneyUsage; everyone: boolean; onPick: (id: string) => void }) {
  const r = data.retention
  const max = Math.max(1, ...r.members.flatMap((m) => m.weeks))
  const rate = (n: number) => (r.everVisited ? fmtPct(n / r.everVisited, 0) : '—')

  return (
    <Box title="RETENTION" note="ALL TIME — WHETHER SHE KEEPS COMING BACK, NOT JUST THIS WINDOW">
      {everyone && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
          <Fact label="HAVE A LOGIN" value={fmtNumber(r.withLogin)} />
          <Fact label="EVER CAME IN" value={fmtNumber(r.everVisited)} sub={r.withLogin ? `${fmtPct(r.everVisited / r.withLogin, 0)} OF LOGINS` : undefined} />
          <Fact label="CAME BACK ANOTHER DAY" value={fmtNumber(r.cameBack)} sub={`${rate(r.cameBack)} OF THOSE WHO CAME`} />
          <Fact label="ACTIVE LAST 7 DAYS" value={fmtNumber(r.active7)} sub={`${rate(r.active7)} OF THOSE WHO CAME`} />
          <Fact label="ACTIVE LAST 30 DAYS" value={fmtNumber(r.active30)} sub={`${rate(r.active30)} OF THOSE WHO CAME`} />
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px]">
          <thead>
            <tr className="border-b border-[#E2E0DB]">
              <th className="text-left text-[20px] tracking-[0.1em] text-[#A8A8A4] font-normal pb-3">MEMBER</th>
              {r.weekLabels.map((w) => (
                <th key={w} className="text-center text-[20px] tracking-[0.06em] text-[#A8A8A4] font-normal pb-3">{w}</th>
              ))}
              <th className="text-right text-[20px] tracking-[0.1em] text-[#A8A8A4] font-normal pb-3">DAYS IN</th>
              <th className="text-right text-[20px] tracking-[0.1em] text-[#A8A8A4] font-normal pb-3">FIRST · LAST</th>
            </tr>
          </thead>
          <tbody>
            {r.members.map((m) => (
              <tr key={m.memberId} className="border-b border-[#F2F2F0] last:border-0">
                <td className="py-3 pr-4">
                  <button onClick={() => onPick(m.memberId)} className="text-[20px] tracking-[0.06em] text-[#0A0A0A] hover:text-[#7C838B] transition-colors text-left">
                    {m.name.toUpperCase()}
                  </button>
                </td>
                {m.weeks.map((n, i) => (
                  <td key={i} className="py-3 px-1 text-center">
                    {/* A filled square is a week she came; its depth is how often. */}
                    <span
                      title={`${n} visit${n === 1 ? '' : 's'}`}
                      className="inline-flex items-center justify-center w-11 h-11 text-[18px]"
                      style={{
                        background: n ? SERIES[0] : '#F2F2F0',
                        opacity: n ? 0.35 + 0.65 * (n / max) : 1,
                        color: n ? '#FFFFFF' : '#C9C7C2',
                      }}
                    >
                      {n || '·'}
                    </span>
                  </td>
                ))}
                <td className="py-3 text-right text-[20px] tracking-[0.05em] text-[#4A4E57]">{fmtNumber(m.daysActive)}</td>
                <td className="py-3 text-right text-[20px] tracking-[0.05em] text-[#4A4E57]">
                  {m.firstVisit ? `${day(m.firstVisit)} · ${day(m.lastVisit)}` : 'NEVER CAME IN'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[20px] tracking-[0.06em] text-[#C9C7C2] mt-4">
        VISITS PER WEEK, LAST EIGHT WEEKS · A VISIT ENDS AFTER 30 MINUTES AWAY (FROM 21 OCT 2026; BEFORE THAT THE IPHONE APP COUNTED A RETURN AS THE SAME VISIT)
      </p>
    </Box>
  )
}

// ── At a glance ─────────────────────────────────────────────────────────────

function AtAGlance({ data }: { data: JourneyUsage }) {
  const share = data.clickTotal ? fmtPct(data.promptedTotal / data.clickTotal, 0) : '—'
  const connected = data.calendar.connections.filter((c) => c.status === 'connected').length
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
      <Fact label="CLICK-THROUGHS" value={fmtNumber(data.clickTotal)} sub={`LAST ${data.days} DAYS`} />
      <Fact label="STARTED BY MYRA" value={fmtNumber(data.promptedTotal)} sub={`${share} OF CLICK-THROUGHS · UNASKED`} />
      <Fact label="SAVED OUTFITS" value={fmtNumber(data.savedLookTotal)} />
      <Fact label="SAVED PIECES" value={fmtNumber(data.savedPieceTotal)} />
      <Fact label="SEARCHES" value={fmtNumber(data.searchTotal)} sub={`${fmtNumber(data.questionTotal)} QUESTIONS ASKED`} />
      <Fact
        label="CALENDAR EVENTS"
        value={fmtNumber(data.calendar.events.length)}
        sub={connected ? `${fmtNumber(data.calendar.planned)} PLANNING AN OUTFIT` : 'NO CALENDAR CONNECTED'}
      />
    </div>
  )
}

// ── Discovery ───────────────────────────────────────────────────────────────

const NEW_BRAND_STATE = { named: 'SINCE ADDED TO HER BRANDS', returned: 'CAME BACK TO IT ANOTHER DAY', ruled_out: 'SINCE MARKED NOT FOR HER', once: 'ONCE SO FAR' } as const
const ACT_LABEL = { tap: 'OPENED A PIECE IN A LOOK', click: 'CLICKED THROUGH TO A RETAILER', save: 'SAVED A PIECE' } as const

/** Did MYRA show her something she was not already looking for — and was it any good. */
function Discovery({ data, everyone, memberId }: { data: JourneyUsage; everyone: boolean; memberId: string }) {
  const d = data.discovery
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const part = (r: Ratio) => (r.total ? `${fmtPct(r.fresh / r.total, 0)} · ${fmtNumber(r.fresh)} OF ${fmtNumber(r.total)}` : 'NONE IN THIS WINDOW')
  const liked = (r: { yes: number; no: number }) => (r.yes + r.no ? fmtPct(r.yes / (r.yes + r.no), 0) : '—')
  const stuck = d.adoption.named + d.adoption.returned
  const stretched = d.stretch.category + d.stretch.colour + d.stretch.price

  async function download() {
    setSaving(true)
    setFailed(null)
    try {
      const sheets = await loadDiscoverySheets(memberId || null, data.days)
      const blob = await xlsxBlob(sheets)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `myra-discovery-${data.days}-days-${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="border border-[#E2E0DB] p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-[1100px]">
          <p className="text-[20px] tracking-[0.14em] text-[#6B6B6B]">DISCOVERY</p>
          <p className="text-[20px] tracking-[0.06em] text-[#C9C7C2] mt-1">
            A NEW BRAND IS ONE SHE HAD NOT NAMED, DOES NOT OWN AND HAD NOT RULED OUT. IT IS DISCOVERED WHEN SHE CLICKS ONE OF ITS PIECES INSIDE A LOOK · NOT NAMING A BRAND IS NOT PROOF SHE DID NOT KNOW IT
          </p>
        </div>
        <button onClick={download} disabled={saving} className="shrink-0 border border-[#0A0A0A] px-5 py-3 text-[20px] tracking-[0.1em] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white transition-colors disabled:opacity-40">
          {saving ? 'PREPARING THE FILE…' : 'DOWNLOAD EXCEL'}
        </button>
      </div>
      {failed && <p className="text-[20px] tracking-[0.06em] text-[#B83A3A] mt-3">COULD NOT MAKE THE FILE — {failed.toUpperCase()}</p>}

      {/* ── New brands ── */}
      <Sub>NEW BRANDS</Sub>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        {everyone
          ? <Fact label="DISCOVERY RATE" value={d.rate.clickedInLook ? fmtPct(d.rate.found / d.rate.clickedInLook, 0) : '—'} sub={`${fmtNumber(d.rate.found)} OF THE ${fmtNumber(d.rate.clickedInLook)} MEMBERS WHO CLICKED A PIECE IN A LOOK`} />
          : <Fact label="DISCOVERED A NEW BRAND" value={d.rate.found ? 'YES' : 'NOT YET'} sub={d.rate.clickedInLook ? 'SHE HAS CLICKED PIECES IN A LOOK' : 'SHE HAS NOT CLICKED A PIECE IN A LOOK'} />}
        <Fact label="NEW BRANDS DISCOVERED" value={fmtNumber(d.brandCount)} sub={`LAST ${data.days} DAYS`} />
        <Fact label="DISCOVERY SHARE" value={d.share.lookClicks.total ? fmtPct(d.share.lookClicks.fresh / d.share.lookClicks.total, 0) : '—'} sub={`OF CLICKS ON A PIECE IN A LOOK · ${fmtNumber(d.share.lookClicks.fresh)} OF ${fmtNumber(d.share.lookClicks.total)}`} />
        <Fact label="BRAND ADOPTION" value={fmtNumber(stuck)} sub={`${fmtNumber(d.adoption.named)} ADDED TO HER BRANDS · ${fmtNumber(d.adoption.returned)} CAME BACK TO · ${fmtNumber(d.adoption.ruledOut)} RULED OUT`} />
        <Fact label="FIRST ORDERS AT A NEW BRAND" value={fmtNumber(d.orders.fresh)} sub={d.orders.total ? `OF ${fmtNumber(d.orders.total)} ORDERS TRACED TO HER CLICK` : 'NO ORDER HAS BEEN TRACED TO A MEMBER’S CLICK YET'} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        <div>
          <Small>SHARE GOING TO NEW BRANDS</Small>
          <Line label="CLICKS ON A PIECE IN A LOOK" value={part(d.share.lookClicks)} />
          <Line label="ALL CLICK-THROUGHS TO A RETAILER" value={part(d.share.clicks)} />
          <Line label="SAVED PIECES" value={part(d.share.saves)} />
          <Line label="COMMISSION" value={d.share.commissionGbp.total ? `${fmtPct(d.share.commissionGbp.fresh / d.share.commissionGbp.total, 0)} · £${d.share.commissionGbp.fresh.toFixed(2)} OF £${d.share.commissionGbp.total.toFixed(2)}` : 'NONE TRACED YET'} />
        </div>
        <div className="lg:col-span-2 max-h-[460px] overflow-y-auto" data-lenis-prevent>
          {!d.brands.length && <Empty>NO NEW BRAND DISCOVERED IN THIS WINDOW — EVERY PIECE SHE CLICKED IN A LOOK WAS FROM A BRAND SHE HAD ALREADY NAMED</Empty>}
          {d.brands.map((b) => (
            <div key={b.key} className="flex items-baseline justify-between gap-4 py-3 border-b border-[#F2F2F0] last:border-0">
              <div className="min-w-0">
                <p className="text-[20px] tracking-[0.06em] text-[#0A0A0A] truncate">
                  {b.brand.toUpperCase()}{everyone && b.member ? ` · ${b.member.toUpperCase()}` : ''}
                </p>
                <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mt-1">
                  <span className="inline-block w-2 h-2 rounded-full mr-2 translate-y-[-2px]" style={{ background: GROUP_COLOUR[b.group] }} aria-hidden />
                  FIRST {day(b.first)} · {b.why}
                </p>
                <p className="text-[20px] tracking-[0.05em] mt-1" style={{ color: b.state === 'once' ? '#C9C7C2' : b.state === 'ruled_out' ? '#B83A3A' : STATUS.good }}>{NEW_BRAND_STATE[b.state]}</p>
              </div>
              <p className="text-[20px] tracking-[0.05em] text-[#4A4E57] shrink-0 text-right">
                {[b.taps && `${b.taps} OPENED`, b.clicks && `${b.clicks} CLICKED THROUGH`, b.saves && `${b.saves} SAVED`, b.orders && `${b.orders} ORDERED`].filter(Boolean).join(' · ')}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Things she was not looking for ── */}
      <Sub>THINGS SHE WAS NOT LOOKING FOR</Sub>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div>
          <Small>UNPROMPTED AGAINST SEARCHED</Small>
          {d.sources.map((s) => {
            const total = s.myra + s.asked + s.her
            return (
              <div key={s.kind} className="py-2.5 border-b border-[#F2F2F0] last:border-0">
                <div className="flex justify-between gap-3">
                  <p className="text-[20px] tracking-[0.05em] text-[#0A0A0A]">{ACT_LABEL[s.kind]}</p>
                  <p className="text-[20px] tracking-[0.05em] text-[#4A4E57]">{fmtNumber(total)}</p>
                </div>
                {total > 0 && (
                  <div className="flex h-[6px] bg-[#F2F2F0] mt-1.5">
                    {(['myra', 'asked', 'her'] as const).map((g) => (
                      <div key={g} className="h-full" style={{ width: `${(s[g] / total) * 100}%`, background: GROUP_COLOUR[g] }} />
                    ))}
                  </div>
                )}
                <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mt-1.5">
                  {fmtNumber(s.myra)} MYRA UNASKED · {fmtNumber(s.asked)} ON HER ASK · {fmtNumber(s.her)} HERSELF
                </p>
              </div>
            )
          })}
        </div>
        <div>
          <Small>OUTFIT PULL-THROUGH · {fmtNumber(d.pullThrough.total)}</Small>
          <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mb-2">
            CAME INTO A LOOK FOR ONE PIECE, ACTED ON ANOTHER{d.pullThrough.of ? ` · OF ${fmtNumber(d.pullThrough.of)} WHERE THE PIECE SHE CAME FOR IS KNOWN` : ''}
          </p>
          <Lines rows={d.pullThrough.rows} everyone={everyone} empty="NONE YET — THE PIECE SHE CAME FOR IS RECORDED FROM 14 DEC 2026" />
        </div>
        <div>
          <Small>CATEGORY STRETCH · {fmtNumber(d.stretch.rows.length)}</Small>
          <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mb-2">
            {stretched
              ? `${fmtNumber(d.stretch.category)} FIRST IN A CATEGORY · ${fmtNumber(d.stretch.colour)} A COLOUR · ${fmtNumber(d.stretch.price)} A PRICE BAND · ${fmtNumber(d.stretch.fromLook)} INTRODUCED BY A LOOK`
              : 'HER FIRST PIECE IN A CATEGORY, COLOUR OR PRICE BAND · COUNTED ONCE SHE HAS FIVE PIECES OF HISTORY'}
          </p>
          <Lines rows={d.stretch.rows} everyone={everyone} empty="NOTHING NEW TO HER IN THIS WINDOW" />
        </div>
      </div>
      <div className="mt-6">
        <Small>TASTE DISTANCE · {fmtNumber(d.distance.measured)} PIECES MEASURED</Small>
        <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mb-3">
          HOW FAR EACH PIECE SHE ACTED ON SITS FROM HER TASTE · 0 IS EXACTLY HER, 1 IS NOTHING LIKE HER · MEASURED AGAINST HER TASTE TODAY
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {d.distance.rows.map((r) => (
            <Fact key={r.label} label={r.label} value={r.avg === null ? '—' : r.avg.toFixed(2)} sub={`${fmtNumber(r.n)} PIECE${r.n === 1 ? '' : 'S'}`} />
          ))}
        </div>
      </div>

      {/* ── Whether the discovery is good ── */}
      <Sub>WHETHER THE DISCOVERY IS GOOD</Sub>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <Fact label="YES TO LOOKS WITH A NEW BRAND" value={liked(d.looks.fresh)} sub={`${fmtNumber(d.looks.fresh.yes)} YES · ${fmtNumber(d.looks.fresh.no)} NO`} />
        <Fact label="YES TO LOOKS OF BRANDS SHE KNEW" value={liked(d.looks.familiar)} sub={`${fmtNumber(d.looks.familiar.yes)} YES · ${fmtNumber(d.looks.familiar.no)} NO`} />
        <Fact label="NOT FOR ME ON NEW BRANDS" value={fmtNumber(d.looks.fresh.no + d.adoption.ruledOut)} sub={`${fmtNumber(d.looks.fresh.no)} LOOKS SHE SAID NO TO · ${fmtNumber(d.adoption.ruledOut)} BRANDS RULED OUT`} />
        <Fact label="BRANDS TO DISCOVER EMAIL" value={d.email.sent ? `${fmtNumber(d.email.clickedMembers)} OF ${fmtNumber(d.email.sent)}` : '—'} sub={d.email.sent ? `CLICKED IT · ${fmtNumber(d.email.clicks)} CLICKS` : 'NONE SENT IN THIS WINDOW'} />
        <Fact label="THEN ACTED ON A NEW BRAND" value={fmtNumber(d.email.followed)} sub="WITHIN 28 DAYS OF CLICKING THAT EMAIL" />
      </div>
      <p className="text-[20px] tracking-[0.06em] text-[#C9C7C2] mt-4">
        THE FEED HAS NO DISCOVERY SLOTS TO SCORE, SO LOOKS WITH A NEW BRAND STAND IN FOR THEM · THE LOOK A PIECE WAS CLICKED IN IS RECORDED FROM 14 DEC 2026; BEFORE THAT IT IS READ FROM THE ROOM SHE WAS IN
      </p>
    </div>
  )
}

function Sub({ children }: { children: React.ReactNode }) {
  return <p className="text-[20px] tracking-[0.14em] text-[#0A0A0A] border-t border-[#E2E0DB] pt-5 mt-7 mb-4">{children}</p>
}

function Small({ children }: { children: React.ReactNode }) {
  return <p className="text-[20px] tracking-[0.1em] text-[#0A0A0A] mb-2">{children}</p>
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 border-b border-[#F2F2F0] last:border-0">
      <p className="text-[20px] tracking-[0.05em] text-[#4A4E57]">{label}</p>
      <p className="text-[20px] tracking-[0.05em] text-[#0A0A0A] text-right">{value}</p>
    </div>
  )
}

function Lines({ rows, everyone, empty }: { rows: DiscoveryLine[]; everyone: boolean; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="max-h-[360px] overflow-y-auto" data-lenis-prevent>
      {rows.map((r, i) => (
        <div key={`${r.at}-${i}`} className="py-3 border-b border-[#F2F2F0] last:border-0">
          <p className="text-[20px] tracking-[0.04em] text-[#0A0A0A] truncate">{r.label.toUpperCase()}</p>
          <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mt-1">
            {r.detail} · {day(r.at)}{everyone && r.member ? ` · ${r.member.toUpperCase()}` : ''}
          </p>
        </div>
      ))}
    </div>
  )
}

// ── What started each click-through ─────────────────────────────────────────

function Prompted({ data, everyone }: { data: JourneyUsage; everyone: boolean }) {
  const max = Math.max(1, ...data.clickSources.map((s) => s.value))
  const groups = (['myra', 'asked', 'her'] as const).map((g) => ({
    g, rows: data.clickSources.filter((s) => CLICK_SOURCE[s.source].group === g),
  }))
  return (
    <Box title="WHAT STARTED EACH CLICK-THROUGH" note="UNASKED = AN EMAIL, AN EVENT PICK OR A LOOK MYRA SENT BEFORE SHE LOOKED">
      {!data.clickTotal && <Empty>NO CLICK-THROUGHS IN THIS WINDOW</Empty>}
      {data.clickTotal > 0 && (
        <div className="space-y-5">
          {groups.map(({ g, rows }) => (
            <div key={g}>
              <p className="text-[20px] tracking-[0.1em] mb-2" style={{ color: g === 'her' ? '#7C838B' : '#0A0A0A' }}>
                {GROUP_LABEL[g]} · {fmtNumber(rows.reduce((a, r) => a + r.value, 0))}
              </p>
              <div className="space-y-2.5">
                {rows.map((r) => (
                  <div key={r.source}>
                    <div className="flex justify-between gap-3">
                      <p className="text-[20px] tracking-[0.05em] text-[#4A4E57] truncate">{CLICK_SOURCE[r.source].label}</p>
                      <p className="text-[20px] tracking-[0.05em] text-[#4A4E57]">{fmtNumber(r.value)}</p>
                    </div>
                    <div className="h-[6px] bg-[#F2F2F0] mt-1.5">
                      <div className="h-full" style={{ width: `${(r.value / max) * 100}%`, background: GROUP_COLOUR[g] }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <div className="max-h-[360px] overflow-y-auto border-t border-[#E2E0DB] pt-3" data-lenis-prevent>
            {data.clicks.map((c, i) => (
              <ClickLine key={`${c.at}-${i}`} source={c.source} label={c.label} why={c.why} at={c.at} member={everyone ? c.member : ''} url={c.url} admin={c.admin} />
            ))}
          </div>
        </div>
      )}
    </Box>
  )
}

function ClickLine({ source, label, why, at, member, url, admin }: { source: ClickSource; label: string; why: string; at: string; member: string; url?: string | null; admin?: string | null }) {
  const g = CLICK_SOURCE[source].group
  return (
    <div className="py-3 border-b border-[#F2F2F0] last:border-0">
      <p className="text-[20px] tracking-[0.04em] text-[#0A0A0A] truncate">
        {url
          ? <a href={url} target="_blank" rel="noopener noreferrer" className="hover:text-[#7C838B] transition-colors">{label.toUpperCase()}</a>
          : label.toUpperCase()}
      </p>
      <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mt-1">
        <span className="inline-block w-2 h-2 rounded-full mr-2 translate-y-[-2px]" style={{ background: GROUP_COLOUR[g] }} aria-hidden />
        {why} · {stamp(at)}{member ? ` · ${member.toUpperCase()}` : ''}
        <Where url={url} admin={admin} />
      </p>
    </div>
  )
}

// ── Saved outfits ───────────────────────────────────────────────────────────

function SavedLooks({ data, everyone }: { data: JourneyUsage; everyone: boolean }) {
  return (
    <Box title="OUTFITS SHE SAVED" note={`${fmtNumber(data.savedLookTotal)} · A LOOK SHE SAID YES TO, OR A WAY TO WEAR SHE KEPT`}>
      {!data.savedLooks.length && <Empty>NO OUTFITS SAVED IN THIS WINDOW</Empty>}
      <div className="max-h-[620px] overflow-y-auto" data-lenis-prevent>
        {data.savedLooks.map((l) => (
          <div key={l.lookId} className="py-3 border-b border-[#F2F2F0] last:border-0">
            <p className="text-[20px] tracking-[0.04em] text-[#0A0A0A] normal-case leading-snug">{l.label}</p>
            <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mt-1">
              {l.source} · {day(l.at)}{everyone && l.member ? ` · ${l.member.toUpperCase()}` : ''}
            </p>
          </div>
        ))}
      </div>
    </Box>
  )
}

// ── Calendar ────────────────────────────────────────────────────────────────

function Calendar({ data, everyone }: { data: JourneyUsage; everyone: boolean }) {
  const c = data.calendar
  const note = c.connections.length
    ? c.connections.map((x) => `${everyone && x.member ? `${x.member.toUpperCase()} · ` : ''}${x.status.toUpperCase()}${x.lastSynced ? ` · SYNCED ${day(x.lastSynced)}` : ''}`).join(' / ')
    : 'NO CALENDAR CONNECTED'
  return (
    <Box title="CALENDAR EVENTS" note={`${fmtNumber(c.events.length)} LOGGED · ${note}`}>
      {!c.events.length && <Empty>{c.connections.length ? 'NOTHING WORTH DRESSING FOR IN THIS WINDOW' : 'SHE HAS NOT CONNECTED A CALENDAR'}</Empty>}
      <div className="max-h-[620px] overflow-y-auto" data-lenis-prevent>
        {c.events.map((e, i) => (
          <div key={`${e.at}-${i}`} className="py-3 border-b border-[#F2F2F0] last:border-0">
            <p className="text-[20px] tracking-[0.04em] text-[#0A0A0A] normal-case truncate">{e.title}</p>
            <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mt-1">
              {day(e.at)} · {CALENDAR_STATUS[e.status] ?? e.status.toUpperCase()}
              {e.occasion ? ` · ${e.occasion.replace(/_/g, ' ').toUpperCase()}` : ''}
              {e.picks ? ` · ${e.picks} OPTION${e.picks === 1 ? '' : 'S'} SENT, ${e.pickClicks} CLICKED` : ''}
              {everyone && e.member ? ` · ${e.member.toUpperCase()}` : ''}
            </p>
          </div>
        ))}
      </div>
    </Box>
  )
}

// ── Emails ──────────────────────────────────────────────────────────────────

function Emails({ data, everyone }: { data: JourneyUsage; everyone: boolean }) {
  return (
    <Box title="CLICK-THROUGHS FROM EMAILS" note="SENT IN THIS WINDOW, AND HOW MANY SHE FOLLOWED · TRACKED FROM 21 OCT 2026">
      {!data.emails.length && <Empty>NO MEMBER EMAILS IN THIS WINDOW</Empty>}
      {data.emails.map((e) => (
        <div key={e.kind} className="flex items-baseline justify-between gap-4 py-3 border-b border-[#F2F2F0] last:border-0">
          <p className="text-[20px] tracking-[0.06em] text-[#0A0A0A]">{e.label}</p>
          <p className="text-[20px] tracking-[0.05em] text-[#4A4E57] text-right">
            {fmtNumber(e.sent)} SENT · <span style={{ color: e.clicks ? STATUS.good : undefined }}>{fmtNumber(e.clicks)} CLICKED</span>
            {e.scannerClicks ? <span className="text-[#C9C7C2]"> · {e.scannerClicks} BY A MAIL SCANNER</span> : null}
          </p>
        </div>
      ))}
      {data.emailClicksRecent.length > 0 && (
        <div className="mt-5">
          <p className="text-[20px] tracking-[0.12em] text-[#6B6B6B] mb-2">LATEST CLICKS</p>
          {data.emailClicksRecent.map((c, i) => (
            <p key={`${c.at}-${i}`} className="text-[20px] tracking-[0.05em] text-[#4A4E57] py-2 border-b border-[#F2F2F0] last:border-0">
              {stamp(c.at)} · {c.label}{everyone && c.member ? ` · ${c.member.toUpperCase()}` : ''}
              <span className="text-[#A8A8A4]"> → {c.target.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}</span>
            </p>
          ))}
        </div>
      )}
    </Box>
  )
}

// ── Shared ──────────────────────────────────────────────────────────────────

function Box({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="border border-[#E2E0DB] p-6">
      <p className="text-[20px] tracking-[0.14em] text-[#6B6B6B]">{title}</p>
      {note && <p className="text-[20px] tracking-[0.06em] text-[#C9C7C2] mt-1 mb-5">{note}</p>}
      {children}
    </div>
  )
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="border border-[#F2F2F0] px-4 py-3">
      <p className="text-[20px] tracking-[0.1em] text-[#A8A8A4]">{label}</p>
      <p className="text-[30px] tracking-[0.02em] text-[#0A0A0A] mt-1 leading-none">{value}</p>
      {sub && <p className="text-[20px] tracking-[0.06em] text-[#A8A8A4] mt-2">{sub}</p>}
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[20px] tracking-[0.08em] text-[#7C838B]">{children}</p>
}

function Ranks({ rows, colour, empty }: { rows: UsageRank[]; colour: string; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  const max = Math.max(...rows.map((r) => r.value))
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="flex justify-between gap-3">
            <p className="text-[20px] tracking-[0.06em] text-[#0A0A0A] truncate">{r.label}</p>
            <p className="text-[20px] tracking-[0.05em] text-[#4A4E57]">{fmtNumber(r.value)}</p>
          </div>
          <div className="h-[6px] bg-[#F2F2F0] mt-1.5">
            <div className="h-full" style={{ width: `${(r.value / max) * 100}%`, background: colour }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function Pieces({ rows, everyone, empty }: { rows: UsageRow[]; everyone: boolean; empty: string }) {
  if (!rows.length) return <Empty>{empty}</Empty>
  return (
    <div className="max-h-[520px] overflow-y-auto" data-lenis-prevent>
      {rows.map((r) => (
        <div key={r.key} className="flex items-baseline justify-between gap-4 py-3 border-b border-[#F2F2F0] last:border-0">
          <div className="min-w-0">
            <p className="text-[20px] tracking-[0.04em] text-[#0A0A0A] truncate">
              {r.url
                ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="hover:text-[#7C838B] transition-colors">{r.label.toUpperCase()}</a>
                : r.label.toUpperCase()}
            </p>
            <p className="text-[20px] tracking-[0.05em] text-[#A8A8A4] mt-1">
              LAST {day(r.last)}{everyone && r.who?.length ? ` · ${r.who.map((w) => w.toUpperCase()).join(', ')}` : ''}
              <Where url={r.url} admin={r.admin} />
            </p>
          </div>
          <p className="text-[20px] tracking-[0.05em] text-[#4A4E57] shrink-0">×{fmtNumber(r.value)}</p>
        </div>
      ))}
    </div>
  )
}

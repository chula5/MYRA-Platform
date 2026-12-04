'use client'

// FIND WHAT YOU'VE BOUGHT — connect an inbox, let MYRA read the past year of
// order and return emails, and add the pieces she kept to the wardrobe one by one.

import { useEffect, useRef, useState } from 'react'
import FallbackImage from '@/components/FallbackImage'
import ServiceMark from '@/components/me/ServiceMark'
import {
  addFoundPiece, disconnectInbox, keepReturned, loadEmailPanel, notMine, removeReturned,
  scanAgain, scanNow,
  type EmailPanelView,
} from './email-actions'


/** Why a piece did not go into the wardrobe, in her words — never the raw error. */
function findTrouble(e: string): string {
  if (/no product photo/i.test(e)) return 'MYRA could not find a photo of this piece. Try again, or put it aside.'
  if (/usage limit|rate.?limit|overloaded|credit|\b(429|5\d\d)\b|timeout|timed out|fetch failed/i.test(e)) return 'MYRA was too busy to read this photo last time. Try again.'
  return 'MYRA could not read this photo last time. Try again.'
}

export default function EmailFinds({ testMemberId, onAdded, onCount }: { testMemberId?: string; onAdded?: () => void; onCount?: (n: number) => void }) {
  const [view, setView] = useState<EmailPanelView | null>(null)
  // Finds whose photo would not load in this browser — hidden, not shown grey.
  const [broken, setBroken] = useState<string[]>([])
  // The room's FOUND IN EMAIL tab shows how many are waiting to be looked through.
  useEffect(() => { if (view) onCount?.(view.finds.filter((f) => !broken.includes(f.find_id)).length + view.returned.length) }, [view, broken, onCount])
  const [picked, setPicked] = useState<string[]>([])
  // One key per button in flight: adding a piece never blocks the next card.
  const [busy, setBusy] = useState<string[]>([])
  const working = (key: string) => busy.includes(key)
  const [msg, setMsg] = useState<string | null>(null)
  const scanning = useRef(false)

  const refresh = async () => setView(await loadEmailPanel(testMemberId))

  // The button at the top of the Dressing Room: read every connected inbox again.
  useEffect(() => {
    const onSync = async () => {
      const connected = (view?.connections ?? []).filter((c) => c.status !== 'disconnected')
      if (!connected.length) return
      setMsg('Reading new order emails…')
      for (const c of connected) await scanAgain(c.connection_id, testMemberId)
      await refresh()
    }
    window.addEventListener('myra:email-sync', onSync)
    return () => window.removeEventListener('myra:email-sync', onSync)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, testMemberId])

  useEffect(() => {
    void refresh()
    // Messages from the Google round trip.
    const q = new URLSearchParams(window.location.search)
    if (q.get('email_connected')) setMsg('Gmail connected — reading the past year of order emails.')
    if (q.get('email_error')) setMsg(q.get('email_error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testMemberId])

  const running = !!view?.connections.some((c) => c.scan && (c.scan.status === 'queued' || c.scan.status === 'running'))

  // While a scan is going, keep it moving and keep the counts fresh.
  useEffect(() => {
    if (!running || scanning.current) return
    let live = true
    const tick = async () => {
      scanning.current = true
      while (live) {
        const r = await scanNow(testMemberId)
        const v = await loadEmailPanel(testMemberId)
        if (!live) break
        setView(v)
        if (!v.connections.some((c) => c.scan && (c.scan.status === 'queued' || c.scan.status === 'running')) || (r.remaining ?? 0) === 0) break
        // Another tab or the cron has the scan — look again shortly rather than spinning.
        if (!r.read) await new Promise((res) => setTimeout(res, 5000))
      }
      scanning.current = false
    }
    void tick()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, testMemberId])

  async function act(key: string, fn: () => Promise<{ error?: string }>, done?: string) {
    setBusy((b) => [...b, key])
    const r = await fn()
    setBusy((b) => b.filter((k) => k !== key))
    setMsg(r.error ?? done ?? null)
    await refresh()
  }

  const togglePick = (findId: string) =>
    setPicked((p) => (p.includes(findId) ? p.filter((x) => x !== findId) : [...p, findId]))

  /** Everything ticked, added or put aside in one go; the cards go at once. */
  async function decideMany(findIds: string[], mine: boolean) {
    const chosen = (view?.finds ?? []).filter((f) => findIds.includes(f.find_id))
    if (!chosen.length) return
    setView((v) => (v ? { ...v, finds: v.finds.filter((f) => !findIds.includes(f.find_id)) } : v))
    setPicked([])
    setMsg(mine ? `Adding ${chosen.length} piece${chosen.length === 1 ? '' : 's'} to your dressing room…` : `${chosen.length} put aside.`)
    let failed = 0
    for (const f of chosen) {
      const r = mine ? await addFoundPiece(f.find_id, testMemberId) : await notMine(f.find_id, testMemberId)
      if (r.error) failed++
    }
    setMsg(failed ? `${failed} could not be added — they are back below.` : mine ? `${chosen.length} added to your dressing room.` : `${chosen.length} put aside.`)
    await refresh()
    if (mine) onAdded?.()
  }

  /**
   * Take the card away at once and do the work behind it, so she can keep
   * going down the grid. A piece that fails comes back on the next refresh.
   */
  async function decide(f: EmailPanelView['finds'][number], fn: () => Promise<{ error?: string }>, done: string) {
    setView((v) => (v ? { ...v, finds: v.finds.filter((x) => x.find_id !== f.find_id) } : v))
    setMsg(done)
    const r = await fn()
    if (r.error) { setMsg(r.error); await refresh(); return }
    onAdded?.()
  }

  /**
   * A piece whose first add failed (the photo could not be read: MYRA busy,
   * out of credit, a page that would not load). Stays on its card and is
   * tried again in place, so she sees it work rather than vanish.
   */
  async function retry(f: EmailPanelView['finds'][number]) {
    const key = `retry-${f.find_id}`
    setBusy((b) => [...b, key])
    const r = await addFoundPiece(f.find_id, testMemberId)
    setBusy((b) => b.filter((k) => k !== key))
    setMsg(r.error ? `${f.product_name}: ${findTrouble(r.error)}` : `${f.product_name} is in your wardrobe.`)
    await refresh()
    if (!r.error) onAdded?.()
  }

  if (!view) return null
  if (!view.memberId) return null
  const plain = (e: string | null | undefined) =>
    /EMAIL_SECRET_ENCRYPTION_KEY/.test(e ?? '') ? 'Not set up yet.'
      // Google's "invalid_grant / Bad Request": the key Google gave MYRA has expired or been revoked. Nothing to pay for — connect again.
      : /invalid_grant|Bad Request/i.test(e ?? '') ? 'Signed out — connect again.' : e
  // Only pieces with a photo that loads are shown (Chloe, 2026-10-25).
  const withPhoto = view.finds.filter((f) => !!f.image_url && !broken.includes(f.find_id))
  const returnPath = testMemberId ? '/admin/private-stylist' : '/me/dressing-room'
  const gmailHref = `/api/email/google/start?return=${encodeURIComponent(returnPath)}${testMemberId ? `&member=${testMemberId}` : ''}`

  const live = view.connections.filter((c) => c.status !== 'disconnected')

  // Chloe, 2026-12-02: "remove all the words". One line per inbox, Read again,
  // a quiet Disconnect, Connect Gmail when there is none — then the pieces.
  return (
    <section id="email-finds" className="w-full space-y-5 scroll-mt-6">
      {view.test && <p className="app-sub">Testing: this is her real inbox and wardrobe.</p>}
      {view.error && <p className="app-body text-[#B83A3A]">{view.error}</p>}
      {msg && <p className="app-sub">{msg}</p>}

      {live.map((c) => (
        <div key={c.connection_id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <ServiceMark service="gmail" size="sm" />
          <p className="app-body min-w-0 truncate">{c.email}</p>
          <p className="app-sub w-full sm:w-auto">
            {c.status === 'error' ? <span className="text-[#B83A3A]">{plain(c.error)}</span>
              : c.scan && (c.scan.status === 'queued' || c.scan.status === 'running')
                ? (c.scan.phase === 'list' ? 'Reading…' : `Reading ${c.scan.read} of ${c.scan.total}`)
                : c.scan?.status === 'failed' ? <span className="text-[#B83A3A]">Stopped — try again</span>
                  : c.last_scanned_at ? `Read ${new Date(c.last_scanned_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : null}
          </p>
          <div className="flex items-center gap-2 w-full">
            {c.status === 'error' && c.provider === 'gmail' && view.gmailReady ? (
              <a href={gmailHref} className="app-pill-dark !text-[15px]">Connect again</a>
            ) : (
              <button type="button" disabled={working(`scan-${c.connection_id}`)} onClick={() => act(`scan-${c.connection_id}`, () => scanAgain(c.connection_id, testMemberId), 'Reading new order emails…')} className="app-pill !text-[15px] disabled:opacity-40">Read again</button>
            )}
            <button type="button" disabled={working(`disc-${c.connection_id}`)} onClick={() => { if (confirm(`Disconnect ${c.email}? Pieces already found stay here.`)) void act(`disc-${c.connection_id}`, () => disconnectInbox(c.connection_id, testMemberId), 'Disconnected.') }} className="ml-auto text-[15px] text-[#7C838B] underline underline-offset-4 disabled:opacity-40">Disconnect</button>
          </div>
        </div>
      ))}

      {!live.length && view.gmailReady && (
        <a href={gmailHref} className="app-pill-dark !pl-2 inline-flex items-center gap-2"><ServiceMark service="gmail" size="sm" />Connect Gmail</a>
      )}

      {/* Pieces in the dressing room that an email says went back */}
      {view.returned.length > 0 && (
        <div className="space-y-3">
          <p className="app-h2 !text-[18px]">Sent back</p>
          {view.returned.map((f) => (
            <div key={f.find_id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <p className="app-body min-w-0">{f.product_name}{f.brand_name ? ` · ${f.brand_name}` : f.retailer ? ` · ${f.retailer}` : ''}</p>
              <button type="button" disabled={working(`rm-${f.find_id}`)} onClick={() => act(`rm-${f.find_id}`, () => removeReturned(f.find_id, testMemberId), `${f.product_name} is out of your dressing room.`)} className="app-pill-dark !text-[15px] disabled:opacity-40">Remove</button>
              <button type="button" disabled={working(`keep-${f.find_id}`)} onClick={() => act(`keep-${f.find_id}`, () => keepReturned(f.find_id, testMemberId))} className="app-pill !text-[15px] disabled:opacity-40">I kept it</button>
            </div>
          ))}
        </div>
      )}

      {/* Found pieces — the ones with a picture, as cards */}
      {withPhoto.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="app-h2 !text-[18px] mr-auto">Found · {withPhoto.length}</p>
            <button type="button" onClick={() => setPicked(picked.length === withPhoto.length ? [] : withPhoto.map((f) => f.find_id))} className="app-chip !text-[15px]">
              {picked.length === withPhoto.length ? 'Clear' : 'Select all'}
            </button>
          </div>
          {picked.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => decideMany(picked, true)} className="app-pill-dark !text-[15px]">Add {picked.length}</button>
              <button type="button" onClick={() => decideMany(picked, false)} className="app-pill !text-[15px]">Not mine</button>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3 w-full">
            {withPhoto.map((f) => (
              <div key={f.find_id} className={`app-card flex flex-col overflow-hidden !p-0 ${picked.includes(f.find_id) ? '-translate-y-1 shadow-[0_16px_32px_-12px_rgba(20,22,26,0.5)]' : ''}`}>
                <div className="relative aspect-[3/4] bg-[#F4F5F6] overflow-hidden">
                  <button type="button" onClick={() => togglePick(f.find_id)} aria-pressed={picked.includes(f.find_id)} aria-label="Pick" className={`absolute top-2 left-2 z-10 grid h-7 w-7 place-items-center rounded-full border ${picked.includes(f.find_id) ? 'bg-[#3A3D42] border-[#3A3D42] text-white' : 'bg-white/90 border-[#C9CCD1] text-transparent'}`}>✓</button>
                  {/* A photo that stops loading takes its card with it — never a grey box. */}
                  <FallbackImage src={f.image_url} thumbWidth={500} alt={f.product_name} onExhausted={() => setBroken((x) => [...x, f.find_id])} className="absolute inset-0 w-full h-full object-cover" />
                </div>
                <div className="px-3 py-3 flex flex-col gap-1 flex-1">
                  {(f.brand_name ?? f.retailer) && <p className="text-[15px] font-semibold truncate">{f.brand_name ?? f.retailer}</p>}
                  <p className="text-[15px] text-[#3A3D42] leading-snug line-clamp-2">{f.product_name}</p>
                  {f.error && f.error !== 'Return started' && (
                    <p className="text-[15px] text-[#7C838B]">{working(`retry-${f.find_id}`) ? 'Reading again…' : 'Could not read the photo'}</p>
                  )}
                  <div className="mt-auto pt-2 flex items-center gap-2">
                    {f.error && f.error !== 'Return started' ? (
                      <button type="button" disabled={working(`retry-${f.find_id}`)} onClick={() => retry(f)} className="app-pill-dark !text-[15px] !px-3 !py-1.5 disabled:opacity-40">Try again</button>
                    ) : (
                      <button type="button" onClick={() => decide(f, () => addFoundPiece(f.find_id, testMemberId), `${f.product_name} added.`)} className="app-pill-dark !text-[15px] !px-3 !py-1.5">Add</button>
                    )}
                    <button type="button" onClick={() => decide(f, () => notMine(f.find_id, testMemberId), `${f.product_name} put aside.`)} className="ml-auto text-[15px] text-[#7C838B] underline underline-offset-4">Not mine</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

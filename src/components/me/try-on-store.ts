'use client'

// TRY IT ON — what her avatar is being dressed in, kept outside any one
// button so the picture carries on being made when she closes the piece and
// keeps browsing. The button on a piece and the chip in the corner (TryOnTray)
// both read from here.
//
// A tap ALWAYS starts the picture. (Until 2026-12-13 a phone's tap was lost:
// iOS fires mouseenter just before click, the button's quiet "is there one
// already?" check was still in flight, and the real ask was dropped behind it —
// the button said "Putting it on you…" for ever and nothing was being made.)

import { useSyncExternalStore } from 'react'
import { tryOnMyPiece } from '@/app/me/avatar/try-on-actions'
import type { TryOn } from '@/lib/avatar/try-on'

const POLL_MS = 2000
const WAIT_MS = 4 * 60_000
const FAILED: TryOn = { state: 'failed', message: 'That did not work. Try again.' }

/** The one she is waiting for: what the chip in the corner shows. */
export interface TryOnWaiting { itemId: string; name: string | null }

interface Snapshot {
  byItem: Map<string, TryOn>
  waiting: TryOnWaiting | null
  /** The finished picture to show full screen, when she asks to see it. */
  showing: string | null
}

let snap: Snapshot = { byItem: new Map(), waiting: null, showing: null }
const EMPTY: Snapshot = { byItem: new Map(), waiting: null, showing: null }
const listeners = new Set<() => void>()
const polling = new Set<string>()
const checking = new Set<string>()
/** Buttons on screen per piece: a picture that lands while she is still looking at its piece opens by itself. */
const mounted = new Map<string, number>()

function set(next: Partial<Snapshot>) { snap = { ...snap, ...next }; listeners.forEach((l) => l()) }
function keep(itemId: string, st: TryOn) { const byItem = new Map(snap.byItem); byItem.set(itemId, st); set({ byItem }) }

/** The state as it stands, outside React. */
export const getTryOns = (): Snapshot => snap

export function useTryOns(): Snapshot {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => snap, () => EMPTY)
}

export function watchPiece(itemId: string): () => void {
  mounted.set(itemId, (mounted.get(itemId) ?? 0) + 1)
  return () => { const n = (mounted.get(itemId) ?? 1) - 1; if (n > 0) mounted.set(itemId, n); else mounted.delete(itemId) }
}

/** Does MYRA already have her in this piece? Free: it never starts a picture, and never undoes one being made. */
export async function peekTryOn(itemId: string): Promise<void> {
  if (snap.byItem.has(itemId) || checking.has(itemId) || polling.has(itemId)) return
  checking.add(itemId)
  try {
    const st = await tryOnMyPiece(itemId, false)
    // She tapped while this was in flight: the tap's answer stands.
    if (polling.has(itemId)) return
    if (st.state === 'ready') keep(itemId, st)
    else if (st.state === 'making') { keep(itemId, st); void poll(itemId) }
  } catch { /* a quiet look that fails changes nothing */ } finally { checking.delete(itemId) }
}

/** Her tap: make the picture now, and keep at it wherever she goes next. */
export function startTryOn(itemId: string, name: string | null = null): void {
  const now = snap.byItem.get(itemId)
  if (now?.state === 'ready') { showTryOn(itemId); return }
  set({ waiting: { itemId, name } })
  if (polling.has(itemId)) return
  keep(itemId, { state: 'making' })
  void poll(itemId, true)
}

async function poll(itemId: string, start = false): Promise<void> {
  if (polling.has(itemId)) return
  polling.add(itemId)
  try {
    let st: TryOn = start ? await tryOnMyPiece(itemId, true).catch(() => FAILED) : (snap.byItem.get(itemId) ?? { state: 'making' })
    keep(itemId, st)
    const until = Date.now() + WAIT_MS
    while (st.state === 'making' && Date.now() < until) {
      await new Promise((ok) => setTimeout(ok, POLL_MS))
      st = await tryOnMyPiece(itemId, false).catch((): TryOn => ({ state: 'making' }))
      if (st.state === 'idle') st = FAILED
      keep(itemId, st)
    }
    if (st.state === 'making') keep(itemId, { state: 'failed', message: 'That took too long. Try again.' })
    // Still looking at the piece: the picture opens. Gone elsewhere: the chip says it is ready.
    if (st.state === 'ready' && st.image_url && snap.waiting?.itemId === itemId && mounted.has(itemId)) showTryOn(itemId)
  } finally { polling.delete(itemId) }
}

export function showTryOn(itemId: string): void {
  const st = snap.byItem.get(itemId)
  if (st?.state !== 'ready' || !st.image_url) return
  set({ showing: st.image_url, waiting: snap.waiting?.itemId === itemId ? null : snap.waiting })
}
export function closeTryOn(): void { set({ showing: null }) }
export function dismissWaiting(): void { set({ waiting: null }) }

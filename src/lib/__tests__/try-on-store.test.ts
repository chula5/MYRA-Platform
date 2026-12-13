import { describe, it, expect, vi, beforeEach } from 'vitest'

// The server's answers, scripted per test.
const calls: { itemId: string; start: boolean }[] = []
let answer: (itemId: string, start: boolean) => Promise<any>
vi.mock('@/app/me/avatar/try-on-actions', () => ({
  tryOnMyPiece: (itemId: string, start = false) => { calls.push({ itemId, start }); return answer(itemId, start) },
}))

const tick = (ms = 0) => new Promise((ok) => setTimeout(ok, ms))

describe('try it on', () => {
  beforeEach(() => { calls.length = 0; vi.resetModules() })

  it('a tap starts the picture even while the quiet check is still in flight (the phone bug of 2026-12-13)', async () => {
    const store = await import('@/components/me/try-on-store')
    let releasePeek: (v: any) => void = () => {}
    answer = (_id, start) => start ? Promise.resolve({ state: 'making' }) : new Promise((ok) => { releasePeek = ok })
    void store.peekTryOn('a')            // iOS: mouseenter, just before the click
    store.startTryOn('a', 'Jumper')      // the tap
    await tick()
    expect(calls.some((c) => c.start)).toBe(true)
    releasePeek({ state: 'idle' })       // the quiet answer lands late: it must not undo the tap
    await tick()
    expect(store.getTryOns().byItem.get('a')?.state).toBe('making')
    expect(store.getTryOns().waiting).toEqual({ itemId: 'a', name: 'Jumper' })
  })

  it('carries on after she leaves the piece, and the chip waits with the picture', async () => {
    vi.useFakeTimers()
    const store = await import('@/components/me/try-on-store')
    let n = 0
    answer = async (_id, start) => (start ? { state: 'making' } : ++n >= 2 ? { state: 'ready', image_url: 'https://x/on-you.jpg' } : { state: 'making' })
    store.startTryOn('b', 'Coat')
    await vi.advanceTimersByTimeAsync(6000)
    vi.useRealTimers()
    expect(calls.filter((c) => c.start).length).toBe(1)
    expect(calls.filter((c) => !c.start).length).toBe(2)
    // No button for the piece is on screen, so nothing opened by itself: asking to see it shows the picture.
    expect(store.getTryOns().byItem.get('b')?.state).toBe('ready')
    expect(store.getTryOns().showing).toBeNull()
    expect(store.getTryOns().waiting?.itemId).toBe('b')
    store.showTryOn('b')
    expect(store.getTryOns().showing).toBe('https://x/on-you.jpg')
    expect(store.getTryOns().waiting).toBeNull()
  })
})

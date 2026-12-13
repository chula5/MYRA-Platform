import { describe, it, expect, vi } from 'vitest'
import { onePersonOnly, readOnePersonReply } from '../one-person'

const one = async () => ({ ok: true, people: 1 })
const two = async () => ({ ok: false, people: 2 })
const down = async () => ({ ok: false, people: null, error: 'API down' })

describe('one model, once', () => {
  it('reads only a clear yes as a yes', () => {
    expect(readOnePersonReply('{"people":1,"single_photo":true}').ok).toBe(true)
    expect(readOnePersonReply('{"people":2,"single_photo":true}').ok).toBe(false)
    expect(readOnePersonReply('{"people":1,"single_photo":false}').ok).toBe(false)
    expect(readOnePersonReply('one person').ok).toBe(false)
  })
  it('passes a good picture straight through', async () => {
    const shoot = vi.fn(async () => ({ imageUrl: 'a' }))
    expect((await onePersonOnly(shoot, { check: one })).imageUrl).toBe('a')
    expect(shoot).toHaveBeenCalledTimes(1)
  })
  it('shoots again once, then gives up with no picture and no job to recover', async () => {
    const shoot = vi.fn(async () => ({ imageUrl: 'a', providerJobIds: ['j'] }))
    const r = await onePersonOnly(shoot, { check: two })
    expect(shoot).toHaveBeenCalledTimes(2)
    expect(r.imageUrl).toBeUndefined()
    expect((r as any).providerJobIds).toBeUndefined()
    expect((r as any).error).toMatch(/one model/)
  })
  it('keeps only the one-person frames of a batch', async () => {
    const r = await onePersonOnly(async () => ({ imageUrl: 'bad', imageUrls: ['bad', 'good'] }), { check: async (u) => (u === 'good' ? one() : two()) })
    expect(r).toMatchObject({ imageUrl: 'good', imageUrls: ['good'] })
  })
  it('does not show, or pay again for, a picture nobody could count', async () => {
    const shoot = vi.fn(async () => ({ imageUrl: 'a' }))
    expect((await onePersonOnly(shoot, { check: down })).imageUrl).toBeUndefined()
    expect(shoot).toHaveBeenCalledTimes(1)
  })
  it('never makes a second paid picture when told not to', async () => {
    const shoot = vi.fn(async () => ({ imageUrl: 'a' }))
    await onePersonOnly(shoot, { check: two, retry: false })
    expect(shoot).toHaveBeenCalledTimes(1)
  })
})

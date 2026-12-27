import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// background.js is a plain service worker: read the one pure function out of it.
const src = readFileSync('extension/background.js', 'utf8')
const from = src.indexOf('function settleLooks')
const settleLooks = new Function(`${src.slice(from, src.indexOf('\n}\n', from) + 2)}; return settleLooks`)()
const look = (...ids: string[]) => ({ items: ids.map((item_id) => ({ item_id })) })

describe('the checked looks land without taking any away', () => {
  it('keeps every look she is reading, in its place, and adds new ones underneath', () => {
    const { looks } = settleLooks([look('a', 'b'), look('a', 'c')], [look('a', 'd'), { ...look('c', 'a'), why: 'checked' }])
    expect(looks.map((l: any) => l.items.map((i: any) => i.item_id).sort().join(''))).toEqual(['ab', 'ac', 'ad'])
    expect(looks[0].unsure).toBe(true)
    expect(looks[1].why).toBe('checked')
    expect(looks[1].unsure).toBeUndefined()
  })
  it('keeps them when nothing passed, and when the check never ran', () => {
    expect(settleLooks([look('a')], []).looks).toHaveLength(1)
    const down = settleLooks([look('a')], null)
    expect(down.looks).toHaveLength(1)
    expect(down.note).toBeTruthy()
  })
})

import { describe, expect, it } from 'vitest'
import { chooseVaried, mixedFillers } from '@/lib/ask-variety'

const opt = (id: string, s: number, loud = false) => ({ id, s, loud })

describe('mixedFillers', () => {
  it('is the best n when the shelf has no more than n', () => {
    const shelf = [opt('a', 0.9), opt('b', 0.8), opt('c', 0.7)]
    expect(mixedFillers(shelf, 6, (x) => x.loud).map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })

  it('keeps places for statement pieces when the best are all quiet', () => {
    const shelf = [opt('q1', 0.9), opt('q2', 0.8), opt('q3', 0.7), opt('q4', 0.6), opt('l1', 0.5, true), opt('q5', 0.4), opt('l2', 0.3, true)]
    const out = mixedFillers(shelf, 4, (x) => x.loud)
    expect(out.filter((x) => x.loud).map((x) => x.id)).toEqual(['l1', 'l2'])
    // The best quiet ones stay; the weakest gave up their places.
    expect(out.filter((x) => !x.loud).map((x) => x.id)).toEqual(['q1', 'q2'])
    expect(out.map((x) => x.s)).toEqual([...out.map((x) => x.s)].sort((a, b) => b - a))
  })

  it('keeps places for quiet pieces when the best all speak', () => {
    const shelf = [opt('l1', 0.9, true), opt('l2', 0.8, true), opt('l3', 0.7, true), opt('l4', 0.6, true), opt('q1', 0.5), opt('q2', 0.4)]
    const out = mixedFillers(shelf, 4, (x) => x.loud)
    expect(out.filter((x) => !x.loud).map((x) => x.id)).toEqual(['q1', 'q2'])
    expect(out).toHaveLength(4)
  })

  it('offers what the shelf has when it has only one of a kind', () => {
    const shelf = [opt('q1', 0.9), opt('q2', 0.8), opt('q3', 0.7), opt('l1', 0.2, true)]
    const out = mixedFillers(shelf, 3, (x) => x.loud)
    expect(out.map((x) => x.id)).toEqual(['q1', 'q2', 'l1'])
  })
})

describe('chooseVaried', () => {
  const look = (...ids: string[]) => ({ ids })
  const pick = (looks: { ids: string[] }[], count: number, maxUses = 2) =>
    chooseVaried(looks, count, maxUses, (l) => l.ids, (l) => [...l.ids].sort().join('|')).map((l) => l.ids.join('+'))

  it('shows each piece once while there are looks that share nothing', () => {
    // Best first, as the composer hands them over: the top looks all wear top t1.
    const looks = [look('t1', 'b1'), look('t1', 'b2'), look('t2', 'b1'), look('t2', 'b2'), look('t3', 'b3')]
    expect(pick(looks, 3)).toEqual(['t1+b1', 't2+b2', 't3+b3'])
  })

  it('then repeats as little as it can, and never past the cap', () => {
    const looks = [look('t1', 'b1'), look('t1', 'b2'), look('t2', 'b1'), look('t2', 'b2')]
    // Two looks share nothing; the next two repeat both their pieces, each piece at its second use.
    expect(pick(looks, 6)).toEqual(['t1+b1', 't2+b2', 't1+b2', 't2+b1'])
    expect(pick(looks, 6, 1)).toEqual(['t1+b1', 't2+b2'])
  })

  it('prefers one repeated piece to two', () => {
    const looks = [look('t1', 'b1'), look('t1', 'b1', 's1'), look('t1', 'b2'), look('t2', 'b3')]
    expect(pick(looks, 3)).toEqual(['t1+b1', 't2+b3', 't1+b2'])
  })

  it('never shows the same look twice', () => {
    const looks = [look('t1', 'b1'), look('b1', 't1')]
    expect(pick(looks, 2)).toEqual(['t1+b1'])
  })
})

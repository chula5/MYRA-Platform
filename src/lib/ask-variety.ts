// What makes the looks the sentence composer builds for one anchor different
// from each other, and able to pass the house rules. Pure: no library, no
// database. (2026-12-24: every look of an anchor wore the same two tops and
// the same two trousers, and six quiet options could never make the one
// statement the house asks for.)

/**
 * The options MYRA offers for a slot it is filling: the best `n` by score, with
 * `reserve` places kept for pieces that speak (a statement) and for pieces that
 * stay quiet, where the shelf has them. `sorted` is best first; so is the result.
 */
export function mixedFillers<T extends { s: number }>(sorted: T[], n: number, speaks: (x: T) => boolean, reserve = 2): T[] {
  const out = sorted.slice(0, n)
  if (sorted.length <= n) return out
  for (const want of [true, false]) {
    const need = Math.min(reserve, sorted.filter((x) => speaks(x) === want).length)
    let have = out.filter((x) => speaks(x) === want).length
    for (const next of sorted.slice(n)) {
      if (have >= need) break
      if (speaks(next) !== want) continue
      // The weakest of the other kind gives up its place, while that kind keeps its own reserve.
      const others = out.filter((x) => speaks(x) !== want).length
      if (others <= reserve) break
      let drop = -1
      for (let i = out.length - 1; i >= 0; i--) if (speaks(out[i]) !== want) { drop = i; break }
      if (drop === -1) break
      out[drop] = next
      have++
    }
  }
  return out.sort((x, y) => y.s - x.s)
}

/**
 * `count` looks chosen one at a time from `ordered` (best first): each next
 * look is the first that repeats the fewest pieces already shown. So a piece is
 * in one look while there are others to offer, and in no more than `maxUses`.
 * `swappable` are the pieces of a look that had alternatives (a piece that is
 * the only one of its kind may repeat freely); `keyOf` tells two looks apart.
 */
export function chooseVaried<T>(ordered: T[], count: number, maxUses: number, swappable: (look: T) => string[], keyOf: (look: T) => string): T[] {
  const uses = new Map<string, number>()
  const seen = new Set<string>()
  const chosen: T[] = []
  while (chosen.length < count) {
    let best: T | null = null
    let bestRepeats = Infinity
    for (const look of ordered) {
      if (seen.has(keyOf(look))) continue
      const ids = swappable(look)
      if (ids.some((id) => (uses.get(id) ?? 0) >= maxUses)) continue
      const repeats = ids.filter((id) => (uses.get(id) ?? 0) > 0).length
      if (repeats < bestRepeats) { best = look; bestRepeats = repeats; if (repeats === 0) break }
    }
    if (!best) break
    seen.add(keyOf(best))
    for (const id of swappable(best)) uses.set(id, (uses.get(id) ?? 0) + 1)
    chosen.push(best)
  }
  return chosen
}

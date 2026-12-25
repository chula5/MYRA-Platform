// The "Look 2: BRAND, BRAND" lines of a caption, kept true when an outfit is changed. Pure.

const LINE = /^Look (\d+):.*$/gm

/** The caption with one look's brands corrected; as it was when it does not credit every photograph in order. */
export function creditLook(caption: string | null | undefined, photo: number, photos: number, brands: (string | null)[]): string {
  const text = caption ?? ''
  const numbers = Array.from(text.matchAll(LINE)).map((m) => Number(m[1]))
  const names = Array.from(new Set(brands.filter((b): b is string => !!b).map((b) => b.toUpperCase())))
  if (!names.length || numbers.length !== photos || numbers.some((n, i) => n !== i + 1)) return text
  return text.replace(LINE, (line, n) => (Number(n) === photo + 1 ? `Look ${n}: ${names.join(', ')}` : line))
}

/**
 * A brand post's caption lists its brands, a line each. When the post's brands change, one that is on
 * no page any more gives its line to one that came (or loses it), and any other that came goes under
 * the last. A caption that does not list them is left alone.
 */
export function brandsInCaption(caption: string | null | undefined, was: string[], now: string[]): string {
  const key = (s: string) => s.trim().toLowerCase()
  const text = caption ?? ''
  const listed = (line: string, names: string[]) => names.some((n) => key(n) === key(line))
  const lines = text.split('\n')
  if (!lines.some((l) => listed(l, was))) return text
  const came = now.filter((n) => !listed(n, was) && !lines.some((l) => key(l) === key(n))).map((n) => n.toUpperCase())
  const out: string[] = []
  let last = -1
  for (const line of lines) {
    const stays = !listed(line, was) || listed(line, now)
    const next = stays ? line : came.shift()
    if (next === undefined) continue
    out.push(next)
    if (listed(line, was)) last = out.length
  }
  if (last >= 0) out.splice(last, 0, ...came)
  return out.join('\n')
}

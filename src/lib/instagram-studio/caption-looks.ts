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

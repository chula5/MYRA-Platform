// INSTAGRAM STUDIO — what a post is about, in words. Pure, so it can be tested and imported anywhere.

const FILLER = new Set(('a an the and or of for in with around about some more my our me us i we you can could would please want need like make made create do give get show find build put '
  + 'post posts spot spots carousel instagram insta grid option options idea ideas outfit outfits look looks already new on it them to be is that this those these project edit three ways').split(' '))
const stem = (w: string) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)
const wordsOf = (s: unknown) => String(s ?? '').toLowerCase().replace(/[\u2019']/g, '').split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w)).map(stem)

/** The subject on its own: "can you make a post around silk coats" → "silk coats". */
export const plainSubject = (s: string): string => s.toLowerCase().split(/\s+/).filter((w) => !FILLER.has(w.replace(/[^a-z0-9]/g, ''))).join(' ').replace(/[?.!,]+$/, '').trim()

/** A project of that name: every word of the shorter is in the longer, and the subject is all there ("Silk coats", "SATIN & SILK COATS"). */
export function sameSubject(title: unknown, subject: string): boolean {
  const have = new Set(wordsOf(title)), want = wordsOf(subject)
  return want.length > 0 && want.every((w) => have.has(w)) && have.size <= want.length + 2
}

// The feed's own gender words, and the only rule the scan reads them with.
//
// A plain module with no imports, on purpose: brand-watch.ts pulls in the
// Supabase client and cannot be loaded by the jiti scripts, and a bench that
// measures a copy of this rule would be measuring a rule nobody runs.
//
// Read on structured fields only — product type, tags, title, handle — never
// body copy, where a women's piece can mention menswear in passing.

export const WOMEN_RE = /\b(women|womens|women's|woman|femme|femmes|ladies|damen|donna|mujer|w(?:ss|aw|fw)\d{2})\b/i
export const MEN_RE = /\b(men|mens|men's|man|menswear|homme|hommes|herren|uomo|hombre|m(?:ss|aw|fw)\d{2})\b/i

// Children's ranges. Boden names them only in the handle (girls-…, boys-…,
// baby-…) and queued 190 kids pieces whose titles never said so. Plural
// girls/boys only, so "boy-fit" and "girlfriend" stay; "baby" stops short of
// the colours (baby blue, baby pink) and the babydoll dress. No "junior":
// Linnea Lund's Junior Cardigan is a women's piece.
export const KIDS_RE = /\b(kids?|girls|boys|babies|baby(?![\s-]*(?:blue|pink|doll|alpaca|cashmere|cord|soft))|toddlers?|infants?|newborns?|child|children|childrens|children's|enfants?)\b/i

// Some shops never say it in words: the product code says it. A.P.C. codes end -H23491 for men's
// and -F23491 for women's (M is both); Isabel Marant writes H where her pieces have F; Acne Studios
// B where hers have A; Harris Wharf London C. 258 A.P.C. men's pieces reached the library this way
// (2026-12-24). Every code here was checked against the photographs first: Joseph's JM looks like
// one, and is on skirts; Lemaire has "-men-" in the address of a dress.
const MEN_CODES: [shop: RegExp, code: RegExp][] = [
  [/(^|\.)apcstore\.co\.uk$|(^|\.)apc\.fr$/, /-h\d{5}$/i],
  [/(^|\.)isabelmarant\.com$/, /^[a-z]{2}\d{4}h[a-z]/i],
  [/(^|\.)acnestudios\.com$/, /^b[a-z0-9]\d{4}-/i],
  [/(^|\.)harriswharflondon\.com$/, /^c[a-z]\d{4}[a-z]{3}-/i],
]
// Mos Mosh's men's line is MMG and then the name: MMGWarren. MMGinah is hers, a name that starts with G.
const MOS_MOSH_MEN = /^(?:ReLoved - )?MMG[A-Z]/

/** The shop's own code, or a men's section in the address, says this piece is a man's. */
export function mensByAddress(url: string | null | undefined, title?: string | null): boolean {
  let at: URL
  try { at = new URL(String(url ?? '')) } catch { return false }
  const parts = at.pathname.toLowerCase().replace(/\.html?$/, '').split('/').filter(Boolean)
  if (parts.some((p) => /^(men|mens|homme|hommes|man|uomo|herren|hombre|menswear)$/.test(p)) && !parts.some((p) => /^(women|womens|femme|femmes|woman|donna|damen|mujer|womenswear)$/.test(p))) return true
  if (/(^|\.)mosmosh\.com$/.test(at.hostname) && MOS_MOSH_MEN.test(title ?? '')) return true
  const last = parts[parts.length - 1] ?? ''
  return MEN_CODES.some(([shop, code]) => shop.test(at.hostname) && code.test(last))
}

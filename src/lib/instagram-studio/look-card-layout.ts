// INSTAGRAM STUDIO — the LOOK CARD: where things go on it. No server code here, so the admin
// page and the tests can use it.
//
// A look card is a template that is a printed card of photographs (a lookbook page hanging
// from a clip hanger) with a heading above the photographs and a name at the foot. The
// picture model is asked for the card with that paper left blank, and MYRA prints on it
// afterwards: the look number, the real logo, the brands. So the lettering is always exact,
// which a picture model's own lettering never quite is.
//
// To print in the right place the card has to be found in a picture nobody laid out by hand:
// findCard reads the paper (the bright, colourless part of the picture) and returns the two
// blank strips and the photographs' left and right edges, all as fractions of the picture.

import type { PhotoPiece } from '@/lib/review-photos'

export interface Raster { data: Uint8Array; width: number; height: number; channels: number }
export interface Strip { top: number; bottom: number }
export interface Card {
  /** The photographs' left and right edges, which the lettering lines up with. */
  left: number
  right: number
  /** The blank paper above the photographs, and below them. */
  header: Strip
  footer: Strip
  /** The lower photographs, when they sit in from the upper ones: the paper either side of them is where the pieces are named. */
  lower?: { top: number; bottom: number; left: number; right: number } | null
}

/** The card as it sits in the template Chloe sent (2026-12-20); used when a picture cannot be read. */
export const USUAL_CARD: Card = { left: 0.112, right: 0.865, header: { top: 0.105, bottom: 0.186 }, footer: { top: 0.858, bottom: 0.948 }, lower: { top: 0.592, bottom: 0.853, left: 0.227, right: 0.745 } }

const median = (values: number[]) => { const s = values.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }

/**
 * Which pixels are the card's paper: bright, nearly colourless, and of the paper's own tint.
 * The tint is what tells cream paper from a pale studio backdrop lit by flash (MYRA's grey
 * room is as bright as paper but cool where the paper is warm). Null when nothing in the middle is bright.
 */
export function paperOf(r: Raster): Uint8Array | null {
  const { data, width: w, height: h, channels: c } = r
  const luma = new Float32Array(w * h)
  const chroma = new Uint8Array(w * h)
  const warmth = new Int16Array(w * h)
  for (let i = 0, p = 0; i < w * h; i++, p += c) {
    const R = data[p], G = data[p + 1], B = data[p + 2]
    luma[i] = 0.299 * R + 0.587 * G + 0.114 * B
    chroma[i] = Math.max(R, G, B) - Math.min(R, G, B)
    warmth[i] = R - B
  }
  // The paper is the brightest tenth of the middle of the picture.
  const middle: number[] = []
  for (let y = Math.floor(h * 0.08); y < Math.floor(h * 0.97); y++) for (let x = Math.floor(w * 0.15); x < Math.floor(w * 0.85); x++) middle.push(y * w + x)
  if (!middle.length) return null
  const lumas = middle.map((i) => luma[i]).sort((a, b) => a - b)
  const bright = lumas[Math.floor(lumas.length * 0.9)]
  if (bright < 150) return null
  const tint = median(middle.filter((i) => luma[i] >= bright).map((i) => warmth[i]))
  const mask = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) mask[i] = luma[i] >= bright - 26 && chroma[i] <= 56 && Math.abs(warmth[i] - tint) <= 10 ? 1 : 0
  return mask
}

/** Runs of `want` along one row between two columns, bridging gaps of a pixel or two. */
function runs(mask: Uint8Array, w: number, y: number, from: number, to: number, want: 0 | 1): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = []
  let start = -1, last = -1
  for (let x = from; x < to; x++) {
    if (mask[y * w + x] !== want) continue
    if (start >= 0 && x - last > 3) { out.push({ start, end: last + 1 }); start = -1 }
    if (start < 0) start = x
    last = x
  }
  if (start >= 0) out.push({ start, end: last + 1 })
  return out
}

/** The card in a picture, or null when it cannot be made out. Words already printed on the strips do not hide them. */
export function findCard(r: Raster): Card | null {
  const { width: w, height: h } = r
  const mask = paperOf(r)
  if (!mask) return null

  // The card's sides: where the paper starts and ends on the rows that are most paper.
  const rows = Array.from({ length: h }, (_, y) => { let n = 0; for (let x = 0; x < w; x++) n += mask[y * w + x]; return { y, n } })
  const fullest = rows.slice().sort((a, b) => b.n - a.n).slice(0, Math.max(3, Math.round(h * 0.06)))
  const spans = fullest.map(({ y }) => runs(mask, w, y, 0, w, 1).sort((a, b) => (b.end - b.start) - (a.end - a.start))[0]).filter(Boolean)
  if (!spans.length) return null
  const cardLeft = median(spans.map((s) => s.start)), cardRight = median(spans.map((s) => s.end))
  const cardWidth = cardRight - cardLeft
  if (cardWidth < w * 0.4) return null

  // A row is blank paper when most of it, between the card's sides, is paper.
  const open = rows.map(({ y }) => { let n = 0; for (let x = cardLeft; x < cardRight; x++) n += mask[y * w + x]; return n >= cardWidth * 0.62 })
  const strips: Strip[] = []
  for (let y = 0; y < h; y++) {
    if (!open[y]) continue
    const lastStrip = strips[strips.length - 1]
    if (lastStrip && y - lastStrip.bottom <= h * 0.02) lastStrip.bottom = y + 1
    else strips.push({ top: y, bottom: y + 1 })
  }
  const deep = strips.filter((s) => s.bottom - s.top >= h * 0.025)
  const centre = (s: Strip) => (s.top + s.bottom) / 2
  // Above the photographs: the lowest strip in the top of the picture. Below them: the deepest in the bottom.
  const header = deep.filter((s) => centre(s) < h * 0.45).pop()
  const footer = deep.filter((s) => centre(s) > h * 0.6).sort((a, b) => (b.bottom - b.top) - (a.bottom - a.top))[0]
  if (!header || !footer) return null

  // The photographs' edges, read just under the heading strip.
  const lefts: number[] = [], rights: number[] = []
  for (let y = Math.round(header.bottom + h * 0.015); y < Math.min(h, Math.round(header.bottom + h * 0.05)); y++) {
    const photos = runs(mask, w, y, cardLeft, cardRight, 0).filter((p) => p.end - p.start >= cardWidth * 0.15)
    if (photos.length) { lefts.push(photos[0].start); rights.push(photos[photos.length - 1].end) }
  }
  let left = lefts.length ? median(lefts) : cardLeft + cardWidth * 0.045
  let right = rights.length ? median(rights) : cardRight - cardWidth * 0.045
  if (right - left < cardWidth * 0.5) { left = cardLeft + cardWidth * 0.045; right = cardRight - cardWidth * 0.045 }

  // The lower photographs: their outer edges just above the foot, and how far up the blank
  // paper beside them runs. A pale dress inside a photograph reads as paper, so the edges are
  // the first and last thing on the row that is not, however short.
  const thingsOn = (y: number) => runs(mask, w, y, Math.round(left), Math.round(right), 0).filter((p) => p.end - p.start >= cardWidth * 0.02)
  const ls: number[] = [], rs: number[] = []
  for (let y = Math.round(footer.top - h * 0.1); y < Math.round(footer.top - h * 0.02); y++) {
    const things = thingsOn(y)
    if (things.length) { ls.push(things[0].start); rs.push(things[things.length - 1].end) }
  }
  let lower: Card['lower'] = null
  if (ls.length) {
    const ll = median(ls), lr = median(rs)
    const blank = (y: number, from: number, to: number) => { for (let x = Math.round(from); x < Math.round(to); x++) if (!mask[y * w + x]) return false; return true }
    // Blank on both sides: the middle third of each gutter is paper.
    const beside = (y: number) => blank(y, left + (ll - left) / 3, left + ((ll - left) * 2) / 3) && blank(y, lr + (right - lr) / 3, lr + ((right - lr) * 2) / 3)
    let top = Math.round(footer.top - h * 0.02)
    if (ll - left >= 3 && right - lr >= 3 && beside(top)) {
      while (top - 1 > header.bottom && beside(top - 1)) top--
      lower = { top: top / h, bottom: footer.top / h, left: ll / w, right: lr / w }
    }
  }

  return { left: left / w, right: right / w, header: { top: header.top / h, bottom: header.bottom / h }, footer: { top: footer.top / h, bottom: footer.bottom / h }, lower }
}

// ─── what is printed ─────────────────────────────────────────────────────────

export const lookHeading = (n: number) => `LOOK ${n}`

/** "20", "look 20", "LOOK 20" → 20: she is setting the number. Anything else is her own heading. */
export function readLookNumber(typed: string | null | undefined): number | null {
  const m = typed?.trim().match(/^(?:look\s*)?(\d{1,4})$/i)
  return m ? Number(m[1]) : null
}

/** The outfit's brands in the order the pieces come (the anchor first), each once, in capitals. */
export function brandsOf(pieces: Pick<PhotoPiece, 'brand'>[], most = 6): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const p of pieces) {
    const brand = p.brand?.trim().replace(/\s+/g, ' ').toUpperCase()
    if (!brand || seen.has(brand)) continue
    seen.add(brand)
    out.push(brand)
  }
  return out.slice(0, most)
}

/** What a piece is, in a word, read from its name (the last garment word in it), else from its place in the outfit. */
const KINDS: [RegExp, string][] = [
  [/\b(dress|gown)\b/, 'DRESS'], [/\bjumpsuit\b/, 'JUMPSUIT'], [/\bplaysuit\b/, 'PLAYSUIT'],
  [/\b(coat|trench|parka|overcoat)\b/, 'COAT'], [/\b(jacket|bomber)\b/, 'JACKET'], [/\bblazer\b/, 'BLAZER'], [/\b(gilet|waistcoat|vest)\b/, 'WAISTCOAT'],
  [/\bcardigan\b/, 'CARDIGAN'], [/\b(jumper|sweater|pullover|knit)\b/, 'KNIT'], [/\bshirt\b/, 'SHIRT'], [/\bblouse\b/, 'BLOUSE'], [/\b(t-shirt|tee)\b/, 'T-SHIRT'],
  [/\b(cami|camisole)\b/, 'CAMI'], [/\b(top|bodysuit|tank)\b/, 'TOP'],
  [/\b(trousers?|pants?|chinos?|culottes)\b/, 'TROUSERS'], [/\bjeans\b/, 'JEANS'], [/\bshorts\b/, 'SHORTS'], [/\bskirt\b/, 'SKIRT'], [/\bleggings\b/, 'LEGGINGS'],
  [/\bboots?\b/, 'BOOTS'], [/\b(heels?|pumps?|slingbacks?|stilettos?)\b/, 'HEELS'], [/\b(flats?|ballerinas?|ballet)\b/, 'FLATS'], [/\bloafers?\b/, 'LOAFERS'],
  [/\bsandals?\b/, 'SANDALS'], [/\bmules?\b/, 'MULES'], [/\bslides?\b/, 'SLIDES'], [/\b(trainers?|sneakers?)\b/, 'TRAINERS'], [/\bshoes?\b/, 'SHOES'],
  [/\b(bag|tote|clutch|pouch|satchel|crossbody)\b/, 'BAG'], [/\bbelt\b/, 'BELT'], [/\b(scarf|stole)\b/, 'SCARF'], [/\b(hat|cap|beanie|beret)\b/, 'HAT'],
  [/\bearrings?\b/, 'EARRINGS'], [/\b(necklace|pendant|choker)\b/, 'NECKLACE'], [/\b(bracelet|bangle|cuff)\b/, 'BRACELET'], [/\bring\b/, 'RING'],
  [/\bsunglasses\b/, 'SUNGLASSES'], [/\bgloves\b/, 'GLOVES'],
]
const SLOTS: Record<string, string> = { top: 'TOP', bottom: 'BOTTOM', shoe: 'SHOES', bag: 'BAG', outerwear: 'JACKET', jewellery: 'JEWELLERY', dress: 'DRESS' }

export function pieceKind(piece: Pick<PhotoPiece, 'name' | 'slot'>): string | null {
  const name = (piece.name ?? '').toLowerCase()
  let best: { at: number; label: string } | null = null
  for (const [word, label] of KINDS) {
    const all = Array.from(name.matchAll(new RegExp(word.source, 'g')))
    const at = all.length ? all[all.length - 1].index ?? -1 : -1
    if (at >= 0 && (!best || at > best.at)) best = { at, label }
  }
  return best?.label ?? SLOTS[piece.slot] ?? null
}

/** Each piece with its brand, from the top of the outfit down (the order of KINDS): what is printed beside the photographs. */
export function creditsOf(pieces: Pick<PhotoPiece, 'name' | 'slot' | 'brand'>[], most = 6): { kind: string | null; brand: string }[] {
  const seen = new Set<string>()
  const out: { kind: string | null; brand: string }[] = []
  for (const p of pieces) {
    const brand = p.brand?.trim().replace(/\s+/g, ' ').toUpperCase()
    if (!brand) continue
    const kind = pieceKind(p)
    const key = `${kind}|${brand}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ kind, brand })
  }
  const place = (kind: string | null) => { const at = KINDS.findIndex(([, label]) => label === kind); return at < 0 ? KINDS.length : at }
  return out.slice(0, most).map((c, i) => ({ c, i })).sort((a, b) => place(a.c.kind) - place(b.c.kind) || a.i - b.i).map((x) => x.c)
}

/** What the picture model is told about a look card, in place of the usual line about wording. */
export const CARD_PROMPT = [
  'The template is a printed card of photographs. Keep its layout: the same number of photographs, in the same places and sizes, each showing what the template\'s shows (the whole figure, the close portrait, the details), with the model and the outfit from IMAGE 2 in every one. The whole card is in the picture, as in the template: its foot and both its sides are inside the frame with the background showing past them, and the blank paper under the lower photographs is as deep as the template\'s.',
  'Print nothing on the card. The paper above the photographs and the paper below them are clean, blank and evenly lit, exactly as in the template, and there are no words, numbers, logos or watermarks anywhere in the picture. MYRA prints the look number, its logo and the brands on afterwards.',
]

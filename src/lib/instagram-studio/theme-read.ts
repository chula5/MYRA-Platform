// INSTAGRAM STUDIO — how the week's reading becomes THEMES: the brief the reader is given and
// how its reply is checked. Nothing here touches the server, so the tests can read it.
//
// Chloe, 2026-12-21, on the first list: "I need more themes… and the titles are quite boring.
// They need to be interesting and intriguing, unique and special. And remember we can do other
// posts like niche brands as well, and icons: if it's Kate Moss styled, pull a picture of a Kate
// Moss outfit and style it… style it three ways, a cool item in the inventory that's relatively
// new, maybe from a cool brand that gets mentioned from the research. Like how to style leopard."
//
// So a pull now asks for about forty ideas across more kinds of post:
//   the plain kinds   a trend, a colour, a detail, an occasion, how to wear something
//   NICHE BRANDS      a label from MYRA's own library she should know (one, or a few together)
//   ICONS             a woman whose style is a reference, and one outfit of hers to recreate
//   NEW PIECES        a piece that has just arrived in the library, styled three ways
// and the title is no longer the name of the trend: the small line under it says what the post
// is, so the title is free to make someone stop.

import { isSecondHand } from '@/lib/second-hand'
import type { NewPiece, ThemeMeta } from './theme-types'
export type { NewPiece }

export const KICKERS = ['THE EDIT', 'TREND REPORT', 'HOW TO WEAR', '3 WAYS TO STYLE', 'OCCASION', 'THE COLOUR', 'NEW SEASON', 'THE DETAIL', 'YOU NEED TO KNOW', 'GET THE LOOK'] as const
export const THEMES_PER_PULL = 40
export const TITLE_MAX = 32

export interface Headline { source: string; title: string; link: string }
export interface LibraryContext {
  /** Labels with enough pieces to dress a post from; `inNews` when this week's headlines name them. */
  brands: { name: string; pieces: number; inNews: boolean }[]
  newPieces: NewPiece[]
}

/** What makes a title, said once so the feed reader and her own typed ideas are held to the same thing. */
export const TITLE_RULES = `THE TITLE is the two to five words on the cover: capitals, at most ${TITLE_MAX - 2} characters. The small line under it already says what kind of post this is and the brief says what is in it, so the title never has to explain. Its one job is to make a woman who reads Vogue and three fashion Substacks stop and want the next slide. She is never educated and never sold to.
- Never the name of the garment, colour, cloth or trend on its own or with THE in front. THE VELVET DRESS, CHOCOLATE BROWN, SUEDE SEASON, THE FITTED JACKET are labels, not titles.
- Write it as one of these, and vary which: an hour or a place ("TABLE FOR TWO, 9PM", "GATE 14, 6AM", "THE LIFT AT CLARIDGE'S"); something a person says ("WHERE IS THAT FROM", "I'LL KEEP MY COAT ON"); a verdict with a point of view ("NOBODY REMEMBERS THE DRESS", "BLACK WAS THE EASY ANSWER"); an instruction with an edge ("WEAR IT TO THE OFFICE FIRST"); a number with stakes ("ONE SKIRT, FOUR DINNERS"); an insider's aside ("THE ONE THE BUYERS KEPT").
- Specific beats clever: an hour, a room, a street, a year, a detail. Declarative, a little oblique, confident.
- Banned words and shapes: IS BACK, ARE BACK, SEASON, SORTED, ALERT, OBSESSED, ERA, CORE, GIRL, VIBES, MUST-HAVE, CHIC, ELEVATED, TIMELESS, EFFORTLESS, STAPLE, ICONIC, THE NEW BLACK, "BUT MAKE IT", "YOUR GUIDE TO", "HOW TO", song or film title puns, question marks, exclamation marks, emoji.
- No two titles in one reply built the same way, and never reuse the examples above.`

export const READER = `You plan Instagram posts for MYRA, a private styling service that posts complete outfits made from its own library of womenswear (contemporary and designer labels). Each post is a carousel: a cover with a short title, then photographs of outfits on that theme.

You are given today's date, this week's headlines from fashion magazines and fashion newsletters, what has already been suggested, the labels in MYRA's library, and pieces that have just arrived in it. Write the ideas for the next fortnight of posts. Kinds of post:

1. PLAIN THEMES, something a woman could be dressed in this month:
   - a garment, cloth or print having a moment ("fur", "the barn jacket", "leopard", "suede")
   - a colour ("purple", "chocolate brown", "butter yellow")
   - how to wear something tricky (kicker HOW TO WEAR: leopard, tights with colour, a knit over the shoulders)
   - one kind of piece three ways (kicker 3 WAYS TO STYLE, "kind": "three_ways")
   - an occasion in the next three weeks, from the calendar as well as the headlines (in Britain): parties, Christmas Day, New Year's Eve, the cold, going back to work, a winter city break, a January dinner
2. NICHE BRANDS (kicker YOU NEED TO KNOW): a label from LIBRARY BRANDS that a well-dressed woman may not know yet but fashion insiders rate. Never a high-street chain, never a famous house. One label on its own, or three to five that belong together (the Copenhagen ones, the ones doing tailoring properly). Give "brands": the names exactly as listed. Prefer labels marked * (named in this week's headlines).
3. ICONS (kicker GET THE LOOK): a woman whose way of dressing is a reference (Kate Moss, Carolyn Bessette Kennedy, Jane Birkin, Bianca Jagger, Sade, Françoise Hardy, Diana, and those in this week's headlines whose style is the story). One specific, well-documented outfit or habit of hers that MYRA can recreate from its library. Give "icon": her name, and "look": one line naming that outfit so a picture of it can be found ("leopard coat, black skinny jeans and ankle boots, London 2005"). The post dresses the look; it is never news about her.
4. NEW PIECES (kicker 3 WAYS TO STYLE, "kind": "three_ways"): one piece from NEW PIECES with real character (a print, a cloth, a cut) that outfits can be built around, best of all one that carries a trend from the headlines or comes from a label marked *. Give "piece": its number.

Skip: celebrity, royal or designer news as news; red carpets; beauty, hair, fragrance; sales, discounts and gift guides; homeware; menswear; bridal; anything that is not something to wear. Several headlines about one trend are one theme. Never invent a trend the headlines do not carry; calendar themes, icons, brands and new pieces need no headline. Nothing already suggested, whether under the same title or about the same thing, and no near-duplicates of each other.

${TITLE_RULES}
- For an icon, her first name or surname and something exact ("KATE, GLASTONBURY 2005", "WHAT CAROLYN WORE TO WORK"). For a label, do not just print its name: say why she should care ("THREE WOMEN IN COPENHAGEN").

For each theme:
- "title": as above.
- "kicker": one of: ${KICKERS.join(', ')}.
- "brief": what the stylists are asked for, in plain words: one or two garments an outfit is built around, with a colour, cloth or print if that is the theme: "faux fur coats and jackets", "purple dresses and knitwear", "leopard coat", "gold and metallic party dresses". Garments only from: coat, trench coat, jacket, blazer, knitwear, cardigan, shirt, blouse, top, trousers, jeans, skirt, midi skirt, shorts, dress, midi dress, mini dress, maxi dress, slip dress, boots, heels, flats, trainers, bag. For an occasion: the occasion, a colon, then three different outfits for it separated by semicolons, each one or two garments from the list with a colour or cloth: "New Year's Day lunch: knitwear and a midi skirt; silk blouse and trousers; velvet blazer and jeans". For an icon, her outfit in those words: "slip dress and a leather jacket". For brands and new pieces, leave it empty.
- "kind": "three_ways" when the post is one piece styled three ways, else "looks".
- "angle": one line, at most 110 characters, on why this, why now: plainly, in your own words, with a point of view. No hype, no exclamation marks, British spelling.
- "headline": the number of the headline it rests on most, or 0.
- and "brands", or "icon" and "look", or "piece", for those kinds.

Reply with JSON only: {"themes":[{"title":"…","kicker":"…","brief":"…","kind":"looks","angle":"…","headline":3}]}. Write ${THEMES_PER_PULL} themes, the strongest first: about 14 plain themes with at least 5 from the calendar and 3 HOW TO WEAR, 7 niche brands, 8 icons, and 11 new pieces (fewer of a kind only when the lists do not hold enough).`

export const SHAPER = `Chloe has typed an idea for an Instagram post for MYRA, a styling service that posts complete outfits. Turn it into a theme.

${TITLE_RULES}
- Keep her own words where they already do that.

- "title": as above.
- "kicker": one of: ${KICKERS.join(', ')}.
- "brief": what the stylists are asked for, plainly: one or two garments with a colour, cloth or print ("faux fur coats and jackets", "leopard coat"), or, for an occasion, the occasion, a colon, then three outfits for it separated by semicolons ("New Year's Eve party: sequin mini dress and heels; velvet blazer and trousers; satin slip dress").
- "kind": "three_ways" if she means one piece styled several ways, else "looks".
- If the idea is a woman whose style is the reference: "icon": her name, "look": one line naming the outfit, kicker GET THE LOOK, and the brief is that outfit in garment words.
Reply with JSON only: {"themes":[{"title":"…","kicker":"…","brief":"…","kind":"looks"}]}`

// ─── what the reader is shown ────────────────────────────────────────────────

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const keyOf = (title: string) => fold(title).replace(/[^a-z0-9]+/g, ' ').trim()
export const tidy = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Labels whose names are also ordinary words or first names: a headline using the word is not about them. */
const COMMON_WORD_BRANDS = new Set(['joseph', 'toast', 'mother', 'frame', 'theory', 'mango', 'jigsaw', 'nocturne', 'boss', 'next', 'guess', 'coach', 'vince', 'office', 'mint', 'seen', 'aspect', 'hush', 'iris', 'kate', 'anna', 'emma', 'rose', 'lily', 'bella', 'mary', 'jane'])

/** Is this label named in the headlines? Whole words only, accents and case aside. */
export function namedIn(brand: string, foldedHeadlines: string): boolean {
  const name = fold(brand).replace(/[^a-z0-9&+ ]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (name.length < 4 || COMMON_WORD_BRANDS.has(name)) return false
  let at = foldedHeadlines.indexOf(name)
  while (at !== -1) {
    const before = foldedHeadlines[at - 1], after = foldedHeadlines[at + name.length]
    if (!(before && /[a-z0-9]/.test(before)) && !(after && /[a-z0-9]/.test(after))) return true
    at = foldedHeadlines.indexOf(name, at + 1)
  }
  return false
}

/** Garments a post can be built around three ways (review-projects `waysFor`): never shoes, bags or jewellery. */
const ANCHOR_TYPE = /coat|trench|jacket|blazer|gilet|cape|knitwear|shirt|blouse|dress|skirt|trousers|jeans/
/** Words in a product's name that say it has character. */
const CHARACTER = /leopard|zebra|animal|snake|jacquard|velvet|sequin|fringe|embroider|suede|shearling|fur\b|satin|lace|check|tartan|plaid|stripe|polka|metallic|leather|crochet|bead|feather|taffeta|tweed|boucl|floral|brocade|organza|cape|corduroy|pony|patchwork|quilted|lam[eé]\b/i
/** Vintage and one-off listings: gone by the time the post is up. */
const ONE_OFF = /\b(19|20)\d0s\b|vintage|pre-?loved|pre-?owned|second-?hand/i
export const NEW_PIECE_DAYS = 21
const NEW_PIECES_SHOWN = 70
const MIN_PRICE = 90

export interface LibraryItem { item_id: string; product_name?: string | null; item_type?: string | null; image_url?: string | null; created_at?: string | null; stock_status?: string | null; stock_type?: string | null; source?: string | null; price_gbp?: number | null; price?: number | string | null; brand?: { name?: string | null } | null }

const priceOf = (it: LibraryItem) => Number(it.price_gbp ?? it.price ?? 0) || 0

/**
 * From the library: the labels worth naming (enough pieces to dress a post) and the new pieces
 * worth showing the reader: in stock, a garment, not a bargain-bin listing, at most two a label,
 * those from labels in the news and those with character in their names first.
 */
export function libraryContext(items: LibraryItem[], headlines: Headline[], nowMs = Date.now()): LibraryContext {
  const text = fold(headlines.map((h) => h.title).join(' \n '))
  const count = new Map<string, number>()
  // Pre-loved and vintage sellers are not labels to introduce, and their one-offs are gone before a post is up.
  items = items.filter((it) => !isSecondHand(it as any))
  for (const it of items) { const b = it.brand?.name?.trim(); if (b && b !== '?') count.set(b, (count.get(b) ?? 0) + 1) }
  const news = new Set(Array.from(count.keys()).filter((b) => namedIn(b, text)))
  const brands = Array.from(count.entries()).filter(([, n]) => n >= 25).map(([name, pieces]) => ({ name, pieces, inNews: news.has(name) })).sort((a, b) => a.name.localeCompare(b.name))

  const ageDays = (it: LibraryItem) => (it.created_at ? (nowMs - new Date(it.created_at).getTime()) / 86_400_000 : Infinity)
  const scored = items
    .filter((it) => it.brand?.name && it.brand.name !== '?' && it.image_url && it.product_name && it.stock_status === 'in_stock'
      && ageDays(it) <= NEW_PIECE_DAYS && priceOf(it) >= MIN_PRICE && ANCHOR_TYPE.test(String(it.item_type ?? '')) && it.product_name.length <= 70 && !ONE_OFF.test(it.product_name))
    .map((it) => ({ it, score: (news.has(it.brand!.name!) ? 4 : 0) + (CHARACTER.test(it.product_name!) ? 3 : 0) + Math.max(0, 1 - ageDays(it) / NEW_PIECE_DAYS) }))
    .sort((a, b) => b.score - a.score)
  const perBrand = new Map<string, number>()
  const seen = new Set<string>()
  const newPieces: NewPiece[] = []
  for (const { it } of scored) {
    const brand = it.brand!.name!.trim()
    const key = `${fold(brand)}|${keyOf(it.product_name!)}`
    if (seen.has(key) || (perBrand.get(brand) ?? 0) >= 2) continue
    seen.add(key)
    perBrand.set(brand, (perBrand.get(brand) ?? 0) + 1)
    newPieces.push({ item_id: it.item_id, name: it.product_name!.trim(), brand, item_type: String(it.item_type), image_url: it.image_url!, price: `£${Math.round(priceOf(it)).toLocaleString('en-GB')}` })
    if (newPieces.length >= NEW_PIECES_SHOWN) break
  }
  return { brands, newPieces }
}

/** The message the reader is sent. */
export function readerMessage(input: { today: string; known: { title: string; brief: string }[]; headlines: Headline[]; library: LibraryContext }): string {
  const { library } = input
  return [
    `Today is ${input.today}.`,
    `Already suggested (do not repeat, rephrase or cover again):\n${input.known.slice(0, 220).map((k) => `${k.title} (${k.brief})`).join('; ') || 'nothing yet'}`,
    `Headlines:\n${input.headlines.map((h, i) => `${i + 1}. [${h.source}] ${h.title}`).join('\n')}`,
    `LIBRARY BRANDS (* = named in this week's headlines):\n${library.brands.map((b) => `${b.inNews ? '*' : ''}${b.name}`).join(', ') || 'none'}`,
    `NEW PIECES (arrived in the last three weeks):\n${library.newPieces.map((p, i) => `P${i + 1}. ${p.brand}: ${p.name} (${p.item_type.replace(/_/g, ' ')}, ${p.price})`).join('\n') || 'none'}`,
  ].join('\n\n')
}

// ─── reading the reply ───────────────────────────────────────────────────────

export function parseThemes(raw: string): any[] {
  const first = raw.indexOf('{'), last = raw.lastIndexOf('}')
  if (first === -1 || last <= first) return []
  try { const t = JSON.parse(raw.slice(first, last + 1)).themes; return Array.isArray(t) ? t : [] } catch { return [] }
}

export type ThemeRow = {
  key: string; title: string; brief: string; kicker: string; kind: 'looks' | 'three_ways'; angle: string | null
  source: 'feed' | 'calendar'; source_name: string | null; link: string | null; meta: ThemeMeta | null
}

const kickerOf = (v: unknown, otherwise: string) => { const k = tidy(v, 30).toUpperCase(); return (KICKERS as readonly string[]).includes(k) ? k : otherwise }

/**
 * The reply, checked: a label must be one in the library (spelled as the library spells it), a
 * piece must be one that was shown, an icon needs her name and an outfit in garment words.
 * Anything already suggested, or repeated within the reply, is left out.
 */
export function rowsFromReply(themes: any[], ctx: { headlines: Headline[]; library: LibraryContext; knownKeys: Set<string> }): ThemeRow[] {
  const seen = new Set(ctx.knownKeys)
  const brandByKey = new Map(ctx.library.brands.map((b) => [fold(b.name), b.name]))
  const usedPieces = new Set<string>()
  const rows: ThemeRow[] = []
  for (const t of themes) {
    const title = tidy(t?.title, TITLE_MAX + 8).toUpperCase().replace(/[!?]+$/g, '')
    const key = keyOf(title)
    if (!title || !key || seen.has(key)) continue
    const from = ctx.headlines[Number(t?.headline) - 1]
    let brief = tidy(t?.brief, 200)
    let kind: 'looks' | 'three_ways' = t?.kind === 'three_ways' ? 'three_ways' : 'looks'
    let kicker = kickerOf(t?.kicker, 'THE EDIT')
    let meta: ThemeMeta | null = null

    const pieceNo = Number(String(t?.piece ?? '').replace(/^p/i, ''))
    const brands = (Array.isArray(t?.brands) ? t.brands : typeof t?.brands === 'string' ? [t.brands] : [])
      .map((b: unknown) => brandByKey.get(fold(tidy(b, 60)))).filter((b: unknown): b is string => !!b)
    const icon = tidy(t?.icon, 60)
    if (t?.piece !== undefined && t?.piece !== null && t?.piece !== '') {
      const piece = ctx.library.newPieces[pieceNo - 1]
      if (!piece || usedPieces.has(piece.item_id)) continue
      usedPieces.add(piece.item_id)
      meta = { format: 'piece', item: piece }
      brief = `${piece.brand} ${piece.name}`.slice(0, 140)
      kind = 'three_ways'
      kicker = '3 WAYS TO STYLE'
    } else if (brands.length) {
      const unique = Array.from(new Set<string>(brands)).slice(0, 5)
      meta = { format: 'brand', brands: unique }
      brief = unique.join('; ')
      kind = 'looks'
      kicker = 'YOU NEED TO KNOW'
    } else if (Array.isArray(t?.brands) && t.brands.length) {
      continue // labels that are not in the library cannot be dressed
    } else if (icon) {
      if (!brief) continue
      meta = { format: 'icon', icon, look: tidy(t?.look, 160) || brief }
      kind = 'looks'
      kicker = 'GET THE LOOK'
    }
    if (!brief) continue
    seen.add(key)
    rows.push({
      key, title, brief, kicker, kind,
      angle: tidy(t?.angle, 160) || null,
      source: from ? 'feed' : 'calendar', source_name: from?.source ?? null, link: from?.link ?? null,
      meta,
    })
  }
  return rows
}

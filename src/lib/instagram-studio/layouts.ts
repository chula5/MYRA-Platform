// INSTAGRAM STUDIO — READY TEMPLATES: the post layouts Chloe designed (sent 2026-12-21: "add
// these as templates… all the templates can be changeable with outfit photos… obviously the
// items need changing, and the text in English, in Archivo… the one with the phone can be
// interchangeable for MYRA mobile views").
//
// Unlike her uploaded templates (a picture a model remakes), these are laid out by MYRA
// itself: the outfit photographs are dropped into the layout's places as they are, the words
// are set in Archivo capitals and the logo is the real file. Nothing is generated, so the
// outfit is always exact, the words are always spelt right, and a picture takes a second.
//
// The choices live on the slide (PostImage.layout), so it can always be drawn again.
// No server code here, so the page can import it. Drawing is layout-draw.ts.

export type LayoutId =
  | 'photo' | 'beside' | 'halves' | 'card' | 'four' | 'four-captions' | 'six' | 'edit-five' | 'hero-four'
  | 'fold-out' | 'polaroid' | 'glass' | 'phone' | 'shop-look' | 'binder' | 'across' | 'prints'
  | 'logo-big' | 'logo-soft' | 'logo-four'
  | 'ways-row' | 'ways-wall' | 'ways-sheet' | 'ways-paper' | 'ways-one'
  | 'wardrobe' | 'wardrobe-ring' | 'wardrobe-found' | 'wardrobe-style'
  | 'brand-cover' | 'brand-name' | 'brand-side' | 'brand-collage' | 'brand-over' | 'brand-four'

export interface LayoutDef {
  id: LayoutId
  label: string
  /** What it is, for the picker. */
  about: string
  /** Places for outfit photographs. A layout draws with fewer: the ones it has go round again. */
  photos: number
  /** The fewest photographs it is worth making with. */
  min: number
  /** Places for pieces (their shop pictures, brand, name and price). */
  pieces: number
  /** The small line and the title it carries until she writes her own. */
  kicker: string
  title: string
  /** What the two lines are called on the page; empty when the layout has no such line. */
  kickerLabel: string
  titleLabel: string
  /** A caption under each row of photographs (four-captions). */
  captions?: [string, string]
  /** It shows a phone: the screen is hers to choose. */
  screen?: boolean
  /** One photograph a slide: choosing several makes a carousel, a slide each. */
  each?: boolean
  /** Its words name the piece: "BRAND / PIECE" in captions[0], from the photograph's own look. */
  names?: boolean
  /** Its title counts the slides: LOOK 1, LOOK 2. */
  numbered?: boolean
  /** One piece in three outfits: its photographs must all show the same piece (sharedPiece). */
  ways?: boolean
  /** The wardrobe post (WARDROBE_POST): a cover photograph, then three slides set like the app's first screens. */
  wardrobe?: boolean
  /** A slide about a brand, made from the brand's own pictures (BRAND POSTS), not from our photos. */
  brand?: boolean
  /** Offered on the page. The others wait until each has been drawn and looked at. */
  live?: boolean
}

/** "WINTER 2026": what the small line says until she changes it. */
export function seasonNow(d = new Date()): string {
  const m = d.getMonth()
  const name = m < 2 || m === 11 ? 'WINTER' : m < 5 ? 'SPRING' : m < 8 ? 'SUMMER' : 'AUTUMN'
  return `${name} ${d.getFullYear()}`
}

export const LAYOUTS: LayoutDef[] = [
  { id: 'photo', label: 'One photo', about: 'The photograph, the logo top left, two lines bottom left', photos: 1, min: 1, pieces: 0, kicker: 'NEW IN', title: 'THE CHECK JACKET', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', live: true },
  // Asked for 2026-12-26 with her old text carousels: "make them better and visual".
  { id: 'beside', label: 'Big words and a look', about: 'A big headline with one full look standing under it, hair to shoes', photos: 1, min: 1, pieces: 0, kicker: 'THURSDAY, 7PM', title: 'WHERE ARE YOU GOING?', kickerLabel: 'SMALL LINE', titleLabel: 'BIG TITLE', live: true },
  { id: 'halves', label: 'Two halves', about: 'Two photographs side by side, front and back', photos: 2, min: 2, pieces: 0, kicker: 'NEW IN', title: 'THE WIDE LEG', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', live: true },
  { id: 'card', label: 'Close-up card', about: 'The photograph as a card on its own close-up', photos: 1, min: 1, pieces: 0, kicker: 'THE EDIT', title: 'THE LEOPARD COAT', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', live: true },
  { id: 'four', label: 'Four', about: 'Four looks, two by two, the words underneath', photos: 4, min: 4, pieces: 0, kicker: 'A NEW APPROACH', title: 'SARTORIAL STAPLES', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', live: true },
  { id: 'four-captions', label: 'Four with captions', about: 'Four looks, a caption set on each row', photos: 4, min: 4, pieces: 0, kicker: '', title: '', kickerLabel: '', titleLabel: '', captions: ['A WHITE SHIRT. / AND NOTHING ELSE MATTERS.', 'A NEW APPROACH / TO SARTORIAL STAPLES.'], live: true },
  { id: 'six', label: 'Six', about: 'Six looks, three by two, a line above and below', photos: 6, min: 6, pieces: 0, kicker: 'SPRING SUMMER', title: 'LIMITED EDITION', kickerLabel: 'LINE BELOW', titleLabel: 'LINE ABOVE', live: true },
  { id: 'edit-five', label: 'The edit', about: 'A big title, one tall look and four small', photos: 5, min: 5, pieces: 0, kicker: 'THE EDIT', title: 'EASY ON', kickerLabel: 'SMALL LINE', titleLabel: 'BIG TITLE', live: true },
  { id: 'hero-four', label: 'One and four', about: 'One look in the middle, four along the foot', photos: 5, min: 5, pieces: 0, kicker: 'THE EDIT', title: 'SERVING SLEEVES', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', live: true },
  { id: 'fold-out', label: 'Fold-out', about: 'Six looks on two folded strips of prints', photos: 6, min: 6, pieces: 0, kicker: 'WINTER', title: 'THE PUFFER EDIT', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', live: true },
  { id: 'polaroid', label: 'Polaroid', about: 'Two photographs on one instant print, a line in rose', photos: 2, min: 2, pieces: 0, kicker: '', title: 'MERRY CHRISTMAS', kickerLabel: 'SMALL LINE', titleLabel: 'THE LINE', live: true },
  { id: 'glass', label: 'App panels', about: 'A photograph with SAVED and STYLED FOR YOU panels of looks', photos: 11, min: 5, pieces: 0, kicker: 'THE MYRA APP', title: 'YOUR WARDROBE ASSISTANT', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', live: true },
  { id: 'phone', label: 'Phone in hand', about: 'The app on a phone in front of the rail', photos: 1, min: 0, pieces: 0, kicker: 'THE APP', title: 'YOUR STYLE, SORTED', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', screen: true, live: true },
  { id: 'shop-look', label: 'Shop the look', about: 'The look on the left, its pieces with brand and price on the right', photos: 1, min: 1, pieces: 4, kicker: '', title: '', kickerLabel: '', titleLabel: '', live: true },
  { id: 'binder', label: 'Binder page', about: 'One piece on a ring-binder page, three small lines at the foot', photos: 0, min: 0, pieces: 1, kicker: '', title: 'THE ONE TO KNOW', kickerLabel: 'PRICE, IF NOT ITS OWN', titleLabel: 'THE LINE', live: true },
  // Sent 2026-12-22: a lookbook page with the name set across the figure, and four prints on a board.
  { id: 'across', label: 'Name across', about: 'One full look, the logo and a line set across her, the piece named at the foot', photos: 1, min: 1, pieces: 0, kicker: '', title: 'THE EDIT', kickerLabel: 'SMALL LINE, BOTTOM LEFT', titleLabel: 'BESIDE THE LOGO', each: true, names: true, live: true },
  { id: 'prints', label: 'Four prints', about: 'Four white-edged prints on a board: a detail, the hem, the whole look, close up', photos: 4, min: 1, pieces: 0, kicker: '', title: 'THE DETAILS', kickerLabel: 'SMALL LINE', titleLabel: 'LINE AT THE FOOT', live: true },
  // Sent 2026-12-22: a figure on near-white with the house's name huge across her, and the same washed with light.
  { id: 'logo-big', label: 'Big logo', about: 'One full look on near-white, the logo huge across her, a few small words beside her head', photos: 1, min: 1, pieces: 0, kicker: '', title: 'LOOK 1', kickerLabel: 'SECOND LINE', titleLabel: 'FIRST LINE', each: true, names: true, numbered: true, live: true },
  { id: 'logo-soft', label: 'Big logo, soft light', about: 'One full look washed with light, the logo across her and nothing else', photos: 1, min: 1, pieces: 0, kicker: '', title: '', kickerLabel: '', titleLabel: '', each: true, live: true },
  { id: 'logo-four', label: 'Look sheet', about: 'Four numbered looks on near-white, the logo across two of them', photos: 4, min: 4, pieces: 0, kicker: '', title: '', kickerLabel: 'LINE UNDER EACH NUMBER', titleLabel: '', live: true },
  // Asked for 2026-12-24: "a midi skirt shown in three outfits… like style in 3 ways".
  // She kept the look sheet and side by side, and took the others off the page the same day.
  { id: 'ways-row', label: '3 ways, side by side', about: 'One piece in three outfits, side by side, numbered', photos: 3, min: 3, pieces: 0, kicker: 'STYLE IT 3 WAYS', title: '', kickerLabel: 'SMALL LINE', titleLabel: 'THE PIECE', ways: true, live: true },
  { id: 'ways-wall', label: '3 ways, big words', about: 'The three outfits along one white wall, 3 WAYS huge across them', photos: 3, min: 3, pieces: 0, kicker: '3 WAYS', title: '', kickerLabel: 'BIG WORDS', titleLabel: 'THE PIECE', ways: true },
  { id: 'ways-sheet', label: '3 ways, look sheet', about: 'One slide: the piece on its own, then the three outfits, each with its occasion if you like', photos: 3, min: 3, pieces: 1, kicker: 'STYLE IT 3 WAYS', title: '', kickerLabel: 'SMALL LINE', titleLabel: 'THE PIECE', ways: true, live: true },
  { id: 'ways-paper', label: '3 ways, on paper', about: 'The piece cut out on creased paper beside three prints of the outfits', photos: 3, min: 3, pieces: 1, kicker: 'STYLE IT 3 WAYS', title: '', kickerLabel: 'SMALL LINE', titleLabel: 'THE PIECE', ways: true },
  { id: 'ways-one', label: '3 ways, a slide each', about: 'Three slides: a big number, the outfit, and what the piece is worn with', photos: 3, min: 3, pieces: 4, kicker: '', title: '', kickerLabel: '', titleLabel: 'THE PIECE', each: true, ways: true },
  // Asked for 2026-12-26: "a post around how easy it is to upload your wardrobe", in the shape of an
  // app's first screens: a picture panel, a bold title, a line and a button. One tile makes all four.
  { id: 'wardrobe', label: 'Upload your wardrobe', about: 'Four slides: your photograph as the cover, its pieces in a ring, the app finding them, then browse and style with the App Store badge', photos: 1, min: 1, pieces: 0, kicker: 'ONE PHOTO AT A TIME', title: 'UPLOAD YOUR WARDROBE', kickerLabel: 'SMALL LINE', titleLabel: 'COVER TITLE', wardrobe: true, live: true },
  { id: 'wardrobe-ring', label: 'Pieces in a ring', about: 'The pieces MYRA pulled out, in a ring of circles', photos: 0, min: 0, pieces: 8, kicker: 'FROM EVERY PHOTO YOU ADD', title: 'MYRA PULLS OUT THE PIECES', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', wardrobe: true },
  { id: 'wardrobe-found', label: 'One app screen', about: 'A screen of the app, close up', photos: 0, min: 0, pieces: 0, kicker: 'AND IT\u2019S IN YOUR WARDROBE', title: 'JUST SAY YES', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', screen: true, wardrobe: true },
  { id: 'wardrobe-style', label: 'Two screens and the badge', about: 'The wardrobe and a second screen, with the App Store badge', photos: 0, min: 0, pieces: 0, kicker: 'DOWNLOAD THE MYRA APP', title: 'BROWSE AND STYLE YOUR WARDROBE', kickerLabel: 'SMALL LINE', titleLabel: 'TITLE', screen: true, wardrobe: true },
  // Brand slides, sent the same day: for "5 niche brands", "on our radar".
  { id: 'brand-cover', label: 'Cover', about: 'The first slide: the title big over a photograph, or on rose when it has none', photos: 1, min: 0, pieces: 0, kicker: 'YOU NEED TO KNOW', title: '5 NICHE BRANDS', kickerLabel: 'SMALL LINE', titleLabel: 'BIG TITLE', brand: true },
  { id: 'brand-name', label: 'Name in the middle', about: 'One of their pictures, the name in the middle', photos: 1, min: 1, pieces: 0, kicker: '', title: '', kickerLabel: 'SMALL LINE UNDER IT', titleLabel: 'BRAND', brand: true },
  { id: 'brand-side', label: 'Name at the side', about: 'One of their pictures as it is, the name small at the left', photos: 1, min: 1, pieces: 0, kicker: '', title: '', kickerLabel: 'SMALL LINE UNDER IT', titleLabel: 'BRAND', brand: true },
  { id: 'brand-collage', label: 'Collage on paper', about: 'Two of their pictures on creased paper, their pieces cut out over them', photos: 2, min: 1, pieces: 3, kicker: '', title: '', kickerLabel: 'SMALL LINE UNDER IT', titleLabel: 'BRAND', brand: true },
  { id: 'brand-over', label: 'Pieces on a picture', about: 'One of their pictures edge to edge, their pieces cut out on top', photos: 1, min: 1, pieces: 3, kicker: '', title: '', kickerLabel: 'SMALL LINE UNDER IT', titleLabel: 'BRAND', brand: true },
  { id: 'brand-four', label: 'Four pictures', about: 'Four pictures two by two: one brand, or a name on each', photos: 4, min: 2, pieces: 0, kicker: '', title: '', kickerLabel: '', titleLabel: 'BRAND', brand: true },
]
/** The ones on the page. */
export const LIVE_LAYOUTS = LAYOUTS.filter((l) => l.live)
/** The slides a brand post is made of. */
export const BRAND_LAYOUTS = LAYOUTS.filter((l) => l.brand)
export const isBrandLayout = (id: unknown) => BRAND_LAYOUTS.some((l) => l.id === id)

export const layoutDef = (id: unknown): LayoutDef | null => LAYOUTS.find((l) => l.id === id) ?? null
export const layoutExample = (id: LayoutId) => `/instagram/layouts/examples/${id}.jpg`

/** What the phone can show: the logo (as she drew it), a screen of the app, or a photograph. */
export const PHONE_SCREENS = [
  { id: 'logo', label: 'The logo' },
  { id: '01', label: 'A look' },
  { id: '02', label: 'Looks' },
  { id: '06', label: 'Browse' },
  { id: '07', label: 'Stylists' },
  { id: '08', label: 'Events' },
  { id: 'found', label: 'Found in your photos' },
  { id: 'wardrobe', label: 'Wardrobe' },
  { id: 'styled', label: 'Styled with yours' },
  { id: 'photo', label: 'A photograph' },
] as const
/** One of those, or the address of a screen saved under PHONE SCREENS. */
export type PhoneScreen = (typeof PHONE_SCREENS)[number]['id'] | `https://${string}`
/** A screen from the saved library (phone-library.ts), and nothing else on the web. */
export const isSavedScreen = (v: unknown): v is `https://${string}` => typeof v === 'string' && v.length < 600 && /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v\d+\/instagram-phone-screens\/[^/?#]+$/.test(v)
/** The slides after the wardrobe post's cover, in order. */
export const WARDROBE_POST: LayoutId[] = ['wardrobe-ring', 'wardrobe-found', 'wardrobe-style']
export const isWardrobeLayout = (id: unknown) => !!layoutDef(id)?.wardrobe
/** What a template's phone may show: the wardrobe slides take only real screens of the app. */
export const screensFor = (def: LayoutDef) => PHONE_SCREENS.filter((s) => !def.wardrobe || (s.id !== 'logo' && s.id !== 'photo'))
export const phoneScreenUrl = (id: string) => `/instagram/layouts/screens/${id}.webp`

export interface LayoutPiece {
  /** Its shop picture. */
  image: string
  brand: string
  name: string
  price: string
}

export interface PostLayout {
  layout: LayoutId
  /** The photographs, in the order of the layout's places. */
  photos: string[]
  pieces: LayoutPiece[]
  kicker: string | null
  title: string
  /** "line one / line two" for each row (four-captions). */
  captions: string[]
  /** The phone's screen (phone). */
  screen: PhoneScreen
}

export const LAYOUT_SLIDE_NAME = 'Template'
export const LAYOUT_TITLE_MAX = 44
export const LAYOUT_KICKER_MAX = 40
export const LAYOUT_CAPTION_MAX = 80

const words = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const https = (v: unknown) => (typeof v === 'string' && /^https:\/\//i.test(v) ? v.slice(0, 600) : '')

/** Whatever arrives from the page or the database, as a layout that can be drawn. */
export function cleanLayout(raw: unknown): PostLayout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const def = layoutDef(r.layout) ?? LAYOUTS[0]
  const photos = (Array.isArray(r.photos) ? r.photos : []).map(https).filter(Boolean).slice(0, def.photos)
  const pieces = (Array.isArray(r.pieces) ? r.pieces : [])
    .map((p): LayoutPiece => {
      const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
      return { image: https(o.image), brand: words(o.brand, 40), name: words(o.name, 90), price: words(o.price, 16) }
    })
    .filter((p) => p.image)
    .slice(0, def.pieces)
  const screen: PhoneScreen = def.screen && isSavedScreen(r.screen) ? r.screen : screensFor(def).find((s) => s.id === r.screen)?.id ?? (def.id === 'wardrobe-found' ? 'found' : def.id === 'wardrobe-style' ? 'styled' : 'logo')
  return {
    layout: def.id,
    photos,
    pieces,
    kicker: r.kicker === undefined ? def.kicker || (def.id === 'across' || def.id.startsWith('logo-') && def.kickerLabel ? seasonNow() : null) : words(r.kicker, LAYOUT_KICKER_MAX) || null,
    title: r.title === undefined ? def.title : words(r.title, LAYOUT_TITLE_MAX),
    captions: (Array.isArray(r.captions) ? r.captions : def.captions ?? []).map((c) => words(c, LAYOUT_CAPTION_MAX)).slice(0, def.id === 'brand-four' ? 4 : def.id === 'ways-sheet' || def.id === 'ways-row' ? 3 : 2),
    screen,
  }
}

/** The layout as it stands before she changes anything. */
export const startLayout = (id: LayoutId): PostLayout => cleanLayout({ layout: id })

/** Whether it prints the small line and the title at all (these two print only pieces or captions). */
export const layoutHasWords = (def: LayoutDef) => !!(def.kickerLabel || def.titleLabel)

/** The fewest photographs she must choose. A layout of pieces takes them from one look's photograph. */
export const layoutFewest = (def: LayoutDef, screen: PhoneScreen) => (def.screen ? (screen === 'photo' ? 1 : 0) : def.pieces && !def.ways ? 1 : def.min)

/** A look's pieces as a layout prints them: the ones she picked, in her order, or the look's first few. */
export function layoutPicked(def: LayoutDef, pieces: { item_id: string; image_url: string; brand: string | null; name: string; price: string }[], ids: string[] = []): LayoutPiece[] {
  const picked = ids.map((id) => pieces.find((p) => p.item_id === id)).filter((p): p is (typeof pieces)[number] => !!p)
  return (picked.length ? picked : pieces).filter((p) => /^https:\/\//i.test(p.image_url)).slice(0, def.pieces).map((p) => ({ image: p.image_url, brand: p.brand ?? '', name: p.name, price: p.price }))
}

/** The choices in an address, for the preview. */
export const layoutQuery = (l: PostLayout) => `l=${encodeURIComponent(JSON.stringify(l))}`

/** How many photographs she can choose: a slide each up to a carousel, or the layout's places. */
export const layoutTakes = (def: LayoutDef, carousel: number) => (def.each && !def.ways ? carousel : Math.max(1, def.photos))

/** "BRAND / PIECE" for the foot of a picture, from the piece the look was built around. */
export function pieceLine(pieces: { slot: string; brand: string | null; name: string }[]): string {
  const p = pieces.find((x) => x.slot === 'anchor') ?? pieces[0]
  // A stroke in a shop's own name would read as the break between the two lines.
  return p ? [p.brand ?? '', shortName(p.name, p.brand)].map((s) => s.replace(/\s*\/\s*/g, ' ')).join(' / ') : ''
}

/** What a template takes, for under its tile: "6 PHOTOS", "ONE PIECE". */
export function layoutNeeds(def: LayoutDef): string {
  if (def.ways) return 'ONE PIECE, 3 OUTFITS'
  if (def.wardrobe) return '1 PHOTO, 4 SLIDES'
  if (def.each) return 'A SLIDE FOR EACH PHOTO'
  if (def.screen) return 'AN APP SCREEN OR A PHOTO'
  if (def.pieces === 1) return 'ONE PIECE OF A LOOK'
  if (def.pieces) return '1 PHOTO AND ITS PIECES'
  if (def.photos === 1) return '1 PHOTO'
  return def.min === def.photos ? `${def.photos} PHOTOS` : `${def.min} TO ${def.photos} PHOTOS`
}

/** Where a post's pictures may come from: MYRA's own store, or a brand's own (Shopify) shop. */
export const isPictureAddress = (u: string) => /^https:\/\/(res\.cloudinary\.com|cdn\.shopify\.com)\//i.test(u)

/** Why this cannot be drawn yet, in her words; null when it can. */
export function layoutWants(l: PostLayout): string | null {
  const def = layoutDef(l.layout)
  if (!def) return 'Choose a template'
  if (def.id === 'phone') return l.screen === 'photo' && !l.photos.length ? 'Choose the photograph for the screen' : null
  // A brand post's cover stands without a photograph (the title on rose).
  if (def.photos && def.id !== 'brand-cover' && !l.photos.length) return def.photos === 1 ? 'Choose a photograph' : 'Choose its photographs'
  if (def.brand) return def.id === 'brand-cover' || l.title || l.captions.some(Boolean) ? null : 'Write the brand\u2019s name'
  if (def.pieces && !def.ways && !l.pieces.length) return def.pieces === 1 ? 'Choose the piece' : 'Choose a photograph with its pieces'
  return null
}

/** The words a slide is known by in the carousel strip. */
export const layoutWords = (l: PostLayout): string => (l.layout === 'beside' ? [l.title, l.kicker?.replace(/ \/ /g, ' ')] : [l.kicker, l.title]).filter(Boolean).join(' · ') || l.captions.filter(Boolean).join(' · ')

// ─── which template suits a set of photographs ───────────────────────────────

/** A price as it prints: "£549", never "549.00 GBP". Empty when there is none worth printing. */
export function printPrice(price: string): string {
  const n = Number(String(price).replace(/[^0-9.]/g, ''))
  if (!Number.isFinite(n) || n <= 0) return ''
  return `£${Math.round(n).toLocaleString('en-GB')}`
}

/** A piece's name without its brand in front, short enough for a label: "Shiny effect leather jacket". */
export function shortName(name: string, brand: string | null): string {
  let n = name.replace(/\s+/g, ' ').trim()
  if (brand && n.toLowerCase().startsWith(brand.toLowerCase())) n = n.slice(brand.length).replace(/^[\s\-–:|]+/, '')
  // "… for Women", "… - Black", "… | Brand" add nothing on a label
  n = n.replace(/\s+(for|pour)\s+(women|woman|her|femme)\b.*$/i, '').replace(/\s+[|–-]\s+.*$/, '').trim()
  n = n.replace(/^(women|woman|ladies)['\u2019]?s?\s+/i, '').replace(/\s+in\s+\d+\s?%.*$/i, '').trim()
  // Too long: what it comes with goes first ("… Jacket with Stand Collar").
  if (n.split(' ').length > 6) n = n.replace(/\s+(with|in)\s.*$/i, '')
  const w = n.split(' ').slice(0, 6)
  // Never left hanging on a joining word: "… Jacket with" is "… Jacket".
  if (n.split(' ').length > 6) while (w.length > 1 && /^(in|with|and|of|for|from|the|a|on|to|&|\+|-|\|)$/i.test(w[w.length - 1])) w.pop()
  return w.join(' ')
}

/** The templates worth offering for this many photographs, the fullest first. */
export function layoutsFor(count: number): LayoutDef[] {
  return LAYOUTS.filter((l) => !l.brand && !l.ways && !l.wardrobe && l.photos > 0 && l.min <= count).sort((a, b) => b.min - a.min)
}

// ─── one piece, three ways ───────────────────────────────────────────────────

interface WornPiece { item_id: string; image_url: string; brand: string | null; name: string; price: string; slot: string }

/** The library can hold one piece twice (two shops, two imports), so it is known by its name. */
export const samePiece = (p: { brand: string | null; name: string }) => shortKey(p.name)
const shortKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** What a post is made about first: a skirt before the belt that was worn with it each time. */
const LEAD = [/^(bottom|dress|one)/, /^(outer|coat|jacket)/, /^top/, /^shoe/, /^bag/]
const lead = (p: WornPiece) => { const i = LEAD.findIndex((r) => r.test(p.slot)); return i < 0 ? LEAD.length : i }

/** The one piece every one of these outfits has; null when they have none in common. */
export function sharedPiece<P extends WornPiece>(outfits: P[][]): P | null {
  if (!outfits.length) return null
  const [first, ...rest] = outfits
  const all = first.filter((p) => samePiece(p) && rest.every((o) => o.some((q) => samePiece(q) === samePiece(p))))
  // The piece a look was built round is what it is about, whatever else came along.
  const rank = (p: P) => (outfits.every((o) => o.some((q) => q.slot === 'anchor' && samePiece(q) === samePiece(p))) ? -1 : lead(p))
  return all.sort((a, b) => rank(a) - rank(b))[0] ?? null
}

const NOUN = 'skirt|trousers?|jeans|pants?|shorts|dress|coat|jacket|blazer|cardigan|jumper|sweater|knit|shirt|blouse|tee|t-shirt|vest|waistcoat|boots?|heels?|loafers?|pumps?|bag|tote|clutch|belt|scarf'
const CLOTH = 'sequin|leather|suede|satin|silk|denim|wool|cashmere|velvet|lace|tulle|tweed|faux fur|shearling|knitted|pleated|linen|cotton|corduroy|check|striped?'
const LENGTH = 'mini|midi|maxi|wide leg|straight leg|trench|puffer|pencil'
const SLOT_NOUN: [RegExp, RegExp][] = [
  [/^bottom/, /skirt|trouser|jean|pant|short/i], [/^(dress|one)/, /dress/i], [/^(outer|coat|jacket)/, /coat|jacket|blazer/i],
  [/^top/, /cardigan|jumper|sweater|knit|shirt|blouse|tee|vest/i], [/^shoe/, /boot|heel|loafer|pump/i], [/^bag/, /bag|tote|clutch/i],
]

/**
 * "THE SEQUIN MIDI SKIRT": the piece in the words she would use. From its shop name; when that
 * says nothing ("Braylin - Camel"), from the project it was styled in, if that names such a piece.
 */
export function waysTitle(p: WornPiece, project = ''): string {
  const read = (text: string, must?: RegExp): string => {
    const t = text.toLowerCase().replace(/sequin(ed|s|-embellished)?/g, 'sequin').replace(/-/g, ' ')
    const re = new RegExp(`\\b((?:[\\p{L}]+ ){0,4})(${NOUN})\\b`, 'gu')
    for (const m of Array.from(t.matchAll(re)).reverse()) {
      if (must && !must.test(m[2])) continue
      const cloth = m[1].match(new RegExp(`\\b(${CLOTH})\\b`))?.[1], length = m[1].match(new RegExp(`\\b(${LENGTH})\\b`))?.[1]
      return `THE ${[cloth, length, m[2]].filter(Boolean).join(' ')}`.toUpperCase()
    }
    return ''
  }
  const kind = SLOT_NOUN.find(([slot]) => slot.test(p.slot))?.[1]
  return read(p.name) || (kind ? read(project, kind) : '') || 'ONE PIECE'
}

/** What the piece is worn with in one outfit, for its slide. */
export const wornWith = (outfit: WornPiece[], shared: WornPiece): LayoutPiece[] =>
  outfit.filter((p) => samePiece(p) !== samePiece(shared) && /^https:\/\//i.test(p.image_url)).slice(0, 4).map((p) => ({ image: p.image_url, brand: p.brand ?? '', name: p.name, price: p.price }))

export interface Ways<T> { piece: WornPiece; title: string; outfits: T[] }
/** Every piece photographed in enough different outfits, the most worn first, one photograph a look. */
export function piecesInWays<T extends { photo: { lookId: string; refused: boolean; pieces: WornPiece[] }; title: string }>(photos: T[], least = 3): Ways<T>[] {
  const by = new Map<string, { piece: WornPiece; outfits: T[] }>()
  for (const t of photos) {
    if (t.photo.refused) continue
    for (const p of t.photo.pieces) {
      const key = samePiece(p)
      if (!key) continue
      const e = by.get(key) ?? { piece: p, outfits: [] }
      if (!e.outfits.some((o) => o.photo.lookId === t.photo.lookId)) e.outfits.push(t)
      by.set(key, e)
    }
  }
  // Only the piece a post would be made about: not the belt that came with the skirt each time.
  return Array.from(by.values()).filter((e) => {
    const s = e.outfits.length >= least ? sharedPiece(e.outfits.map((o) => o.photo.pieces)) : null
    return !!s && samePiece(s) === samePiece(e.piece)
  }).sort((a, b) => b.outfits.length - a.outfits.length).map((e) => ({ ...e, title: waysTitle(e.piece.slot === 'anchor' ? { ...e.piece, slot: '' } : e.piece, e.outfits[0].title) }))
}

// INSTAGRAM STUDIO — the COVER: the first picture of a post, a photograph with the post's
// title set over it in Archivo capitals. Chloe, 2026-12-21: "the front cover needs to be super
// editorial… have a title on it and maybe the MYRA logo… for each post you create 5 options
// with a photo behind… and I can click the cover photo that I want."
//
// Five layouts. The first five were arrangements of mine after covers she sent; she found them
// "too Claude-y" (2026-12-24) and asked for the brand's own, so each is now the lettering of a
// template she already has (layout-draw.ts coverWords):
//   label     the title and, under it, the small line, bottom left; the logo top left
//   headline  the title big at the foot, the small line under it; the logo top left
//   middle    the title in the middle of the picture, the small line under it
//   across    the logo and the title on one line across her
//   side      the title small at the left, the picture left as it is
// Her rule for every pair of lines: the title, bold, on top; the small line, not bold, under it.
// Never a thin line above a title.
//
// The choices live on the slide (PostImage.cover), so a cover can always be drawn again.
// No server code here, so the page can import it. Drawing is cover-draw.ts.

/** The templates' own lockups (layout-draw.ts coverWords): a cover is lettered like the slides after it. */
export type CoverLayout = 'label' | 'headline' | 'middle' | 'across' | 'side'
export type CoverInk = 'auto' | 'white' | 'black'
export type CoverPlace = 'top' | 'middle' | 'low'
/** whole fills the frame (a tall photo loses its foot); full shows her head to toe, the wall carried on to the sides; close comes in on her top half. */
export type CoverCrop = 'whole' | 'full' | 'close'

export const COVER_LAYOUTS: { id: CoverLayout; label: string; note: string }[] = [
  { id: 'label', label: 'Small label', note: 'The title and the small line under it, bottom left' },
  { id: 'headline', label: 'Big headline', note: 'The title big at the foot, the small line under it' },
  { id: 'middle', label: 'Name in the middle', note: 'The title in the middle, the small line under it' },
  { id: 'across', label: 'Name across', note: 'The logo and the title on one line across her' },
  { id: 'side', label: 'Name at the side', note: 'The title small at the left, the picture left as it is' },
]
/** What the five were called before they took the templates' lettering (2026-12-24): a cover saved then still opens. */
const OLD_LAYOUTS: Record<string, CoverLayout> = { centre: 'middle', split: 'headline', tiers: 'headline', corner: 'label' }

export interface PostCover {
  layout: CoverLayout
  /** The photograph behind the words. */
  photo: string
  title: string
  /** The small line: THE EDIT, HOW TO WEAR, OCCASION… */
  kicker: string | null
  logo: boolean
  ink: CoverInk
  /** Where the words sit, on the layouts that can move them (centre, tiers). */
  place: CoverPlace
  crop: CoverCrop
}

/** What a title idea leans on (title-ideas.ts): shown beside it, so she can see why it was offered. */
export const TITLE_ANGLES = [
  { id: 'piece', label: 'The piece', brief: 'the piece an outfit is built around, or the one that makes it' },
  { id: 'cloth', label: 'Cloth and colour', brief: 'the cloth, the colour or the palette the looks share' },
  { id: 'mood', label: 'The mood', brief: 'the feeling or the kind of woman, said obliquely' },
  { id: 'wear', label: 'How to wear it', brief: 'a way of wearing or pairing something that the looks show' },
  { id: 'occasion', label: 'The occasion', brief: 'where these would really be worn' },
  { id: 'season', label: 'Right now', brief: 'the season, the weather or the date' },
  { id: 'trend', label: 'In the magazines', brief: 'something the magazines are writing about that the looks plainly show' },
] as const
export type TitleAngle = (typeof TITLE_ANGLES)[number]['id']
export interface TitleIdea { title: string; kicker: string | null; angle: TitleAngle }

export const COVER_SLIDE_NAME = 'Cover'
export const COVER_TITLE_MAX = 44
export const COVER_KICKER_MAX = 34

const LAYOUT_IDS = COVER_LAYOUTS.map((l) => l.id)
const words = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const oneOf = <T extends string>(v: unknown, all: readonly T[], otherwise: T): T => (typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : otherwise)

/**
 * A slide MYRA has already drawn: a cover, a template, the app slide. They are all filed under
 * instagram-posts; only a plain photograph kept for a post (theme-…) is filed there without words.
 * Never the picture behind a cover: lettering set over lettering (her LEARN THE NAME cover, 2026-12-24).
 */
export const isDrawnSlide = (u: string) => /\/instagram-posts\/(?!theme-)/.test(u)
/** A picture a cover can be set on: one of MYRA's own, or a brand's from its shop, and not a slide with words. */
export const isCoverPicture = (u: string | null | undefined): u is string => !!u && /^https:\/\/(res\.cloudinary\.com|cdn\.shopify\.com)\//i.test(u) && !isDrawnSlide(u)

/** Whatever arrives from the page or the database, as a cover that can be drawn. */
export function cleanCover(raw: unknown): PostCover {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    layout: oneOf(typeof r.layout === 'string' ? OLD_LAYOUTS[r.layout] ?? r.layout : null, LAYOUT_IDS, 'label'),
    photo: typeof r.photo === 'string' && /^https:\/\//i.test(r.photo) ? r.photo.slice(0, 600) : '',
    title: words(r.title, COVER_TITLE_MAX),
    kicker: words(r.kicker, COVER_KICKER_MAX) || null,
    logo: r.logo === true,
    ink: oneOf(r.ink, ['auto', 'white', 'black'] as const, 'auto'),
    place: oneOf(r.place, ['top', 'middle', 'low'] as const, 'middle'),
    // Head to toe unless she chooses otherwise: an outfit photograph is narrower than a cover, and
    // filling the frame with it cut her off at the shin (the shoes are part of the outfit).
    crop: oneOf(r.crop, ['whole', 'full', 'close'] as const, 'full'),
  }
}

/** The same choices as an address's query, for the preview picture, and back again. */
export function coverQuery(cover: PostCover): string {
  return new URLSearchParams({
    layout: cover.layout, photo: cover.photo, title: cover.title, kicker: cover.kicker ?? '', logo: cover.logo ? '1' : '0', ink: cover.ink, place: cover.place, crop: cover.crop,
  }).toString()
}
export function coverFromQuery(q: URLSearchParams): PostCover {
  return cleanCover({ layout: q.get('layout'), photo: q.get('photo'), title: q.get('title'), kicker: q.get('kicker'), logo: q.get('logo') === '1', ink: q.get('ink'), place: q.get('place'), crop: q.get('crop') })
}

/**
 * The five covers to choose from: one of each layout over the pictures she has, so no two
 * options are the same picture in the same place when there is more than one to go round.
 * The logo is on where the template it comes from carries one.
 */
export function coverOptions(base: Pick<PostCover, 'title' | 'kicker' | 'ink' | 'place' | 'crop'> & { logo?: boolean | null }, photos: string[]): PostCover[] {
  if (!photos.length) return []
  return COVER_LAYOUTS.map((l, i) => ({
    ...base,
    layout: l.id,
    photo: photos[i % photos.length],
    logo: base.logo ?? (l.id !== 'middle' && l.id !== 'side'),
  }))
}

/** The title in two, as evenly as its words allow: "MIDI SKIRTS ARE BACK" → MIDI SKIRTS / ARE BACK. */
export function halves(title: string): [string, string] {
  const w = title.split(' ').filter(Boolean)
  if (w.length < 2) return [w[0] ?? '', '']
  let best = 1, gap = Infinity
  for (let i = 1; i < w.length; i++) {
    const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length)
    if (d < gap) { gap = d; best = i }
  }
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')]
}

/** Every way of setting the words on up to `most` lines, in reading order. */
export function lineBreaks(title: string, most: number): string[][] {
  const w = title.split(' ').filter(Boolean)
  if (!w.length) return []
  const out: string[][] = []
  const walk = (from: number, lines: string[]) => {
    if (from === w.length) { out.push(lines); return }
    if (lines.length === most) return
    for (let to = from + 1; to <= w.length; to++) walk(to, [...lines, w.slice(from, to).join(' ')])
  }
  walk(0, [])
  return out
}

// ─── where and in what light a cover photograph is taken ─────────────────────

/**
 * The light of a cover photograph is MYRA's feed style and nothing else (Chloe, 2026-12-21:
 * "make sure you are using the MYRA style skill for lighting"). The feed style skill has four
 * light worlds; the lines below are its own Higgsfield prompt language. A cover has a woman in
 * it, so the Flash world keeps the skill's flash and grain and leaves out the two phrases that
 * are about objects (the still life and the product editorial), and Hard Sun leaves out the sea.
 */
export const COVER_LIGHTS = {
  'after-dark': { label: 'After Dark', hint: 'Tungsten, lamp light, deep shadow', light: 'dim tungsten interior, single candle and practical lamp, deep warm shadows, amber highlights, out-of-focus bokeh, 35mm film grain, cinematic night editorial', grade: 'slight warmth' },
  'grey-room': { label: 'Grey Room', hint: 'Black and white, soft light', light: 'black and white, cool grey seamless studio, soft directional light, quiet monochrome fashion editorial, fine grain', grade: 'full black and white' },
  flash: { label: 'Flash', hint: 'Hard flash, crisp shadow', light: 'harsh direct on-camera flash, hard crisp shadow, slightly overexposed highlights, visible 35mm film grain', grade: 'heavy grain' },
  'hard-sun': { label: 'Hard Sun', hint: 'Midday sun, black shadows', light: 'harsh midday sun, crisp black shadows, pale stone, high contrast, sun-bleached film editorial', grade: 'sun-bleached' },
} as const
export type CoverLight = keyof typeof COVER_LIGHTS

/** The grade the feed style lays over every picture. */
export const COVER_GRADE = 'medium film grain, blacks lifted slightly, colour a little muted with the reds kept true, soft highlight roll-off'

/**
 * Where a cover photograph can be taken. The places are the ones on the covers she sent (walnut
 * panelling, a swivel chair, a tan leather sofa, a Paris flat, a stone street, glass brick);
 * each belongs to one of the feed style's light worlds, which is the only thing that lights it.
 * `withheld` is how the face is kept back, as the feed style asks of every figure.
 */
export const COVER_SETS = [
  { id: 'wood', label: 'Wood panelling', light: 'after-dark', prompt: 'standing against floor-to-ceiling walnut wood panelling in a 1970s Milanese lobby, dark stone floor, one opal globe lamp lit on the wall beside her', withheld: 'dark sunglasses' },
  { id: 'chair', label: 'Swivel chair', light: 'after-dark', prompt: 'leaning back in a cream 1970s swivel lounge chair in front of dark walnut veneer panelling, one leg stretched out, a low table lamp lit beside her', withheld: 'dark sunglasses' },
  { id: 'sofa', label: 'Leather sofa', light: 'after-dark', prompt: 'reclining along a low, deep-buttoned tan leather sofa with a chrome tube frame, seen from slightly above, a lamp lit at the far end', withheld: 'her head turned away into shadow' },
  { id: 'grey', label: 'Grey seamless', light: 'grey-room', prompt: 'standing on a cool grey seamless backdrop and floor, her body three-quarters to the camera, one hand in a pocket', withheld: 'in profile, looking away' },
  { id: 'concrete', label: 'Concrete', light: 'grey-room', prompt: 'seated low on a leather armchair in a bare concrete room, legs crossed, a concrete recess in the wall behind', withheld: 'her head turned to the wall' },
  { id: 'flash', label: 'Glass bricks', light: 'flash', prompt: 'standing beside a wall of glass bricks on a black tiled floor, a white plaster wall behind her that takes her shadow', withheld: 'dark sunglasses' },
  { id: 'oxblood', label: 'Oxblood wall', light: 'flash', prompt: 'standing square against a deep saturated oxblood wall, the floor the same colour', withheld: 'her hair across her face, chin down' },
  { id: 'flat', label: 'Paris flat', light: 'hard-sun', prompt: 'in an empty Paris apartment, white panelled walls and worn oak herringbone parquet, sun through tall windows laying long rectangles across the wall, caught mid-step', withheld: 'turned three-quarters away' },
  { id: 'street', label: 'Stone street', light: 'hard-sun', prompt: 'leaning against the pale limestone base of a grand city building, a carved column foot beside her, pavement underfoot', withheld: 'dark sunglasses' },
] as const satisfies readonly { id: string; label: string; light: CoverLight; prompt: string; withheld: string }[]
export type CoverSet = (typeof COVER_SETS)[number]['id']
export const coverSet = (id: unknown) => COVER_SETS.find((s) => s.id === id) ?? null

/** Higgsfield refuses a prompt much over 2,000 characters (2026-06-26); the list of pieces is cut to keep under it. */
export const COVER_PROMPT_LIMIT = 1900
const PIECES_LIMIT = 240
const MODEL = 'a striking fictional female fashion model in her late twenties, slim build, minimal makeup'

/**
 * What Seedream is told for a cover photograph, with the outfit photo as its one reference.
 * The shoot skill's rules hold: a new invented model every time (`subject`, never the woman in
 * the reference, whose face is sent pixelated), every piece exactly as it is, one woman, once.
 */
export function coverShotPrompt(setId: CoverSet, pieces: string[] = [], subject: string = MODEL, hers: { scene?: string; light?: CoverLight } = {}): string {
  const set = coverSet(setId) ?? COVER_SETS[0]
  // Her own setting (cover-brief.ts) takes the place's; the light stays one of the four.
  const lit = hers.light ?? set.light
  const world = COVER_LIGHTS[lit]
  const mono = lit === 'grey-room'
  const all = pieces.join('; ')
  const most = hers.scene ? PIECES_LIMIT - 100 : PIECES_LIMIT
  const worn = all.length <= most ? all : all.slice(0, most).replace(/[;\s]+\S*$/, '')
  return [
    `ONE editorial fashion photograph of ONE woman shown ONCE, the cover of a fashion story: ${subject}, hair neat and done, wearing exactly the outfit in the reference image${worn ? ` (${worn})` : ''}.`,
    'MODEL: a brand-new invented woman who looks clearly different from the person in the reference image. The reference is a CLOTHING GUIDE ONLY: never copy its face, hair, skin, body, pose or background. One consistent skin tone head to toe. Not a real or famous person.',
    `OUTFIT: every garment, shoe and bag exactly as in the reference: cloth, texture, cut, length and details${mono ? '' : ', each in its true colour, never washed out or lightened'}. Add nothing, leave nothing out, restyle nothing.`,
    `SETTING AND POSE: ${hers.scene ? hers.scene.replace(/[.\s]+$/, '') : `she is ${set.prompt}`}. Neutral and unbothered, never smiling, not posing for the camera. Her face is withheld: ${hers.scene ? 'dark sunglasses, or her head turned away' : set.withheld}.`,
    `LIGHT: ${world.light}.`,
    `GRADE: ${COVER_GRADE}, ${world.grade}.`,
    'COMPOSITION: portrait, the whole outfit readable head to toe, calm empty space around her where a title can be set later.',
    'No words, letters, logos, watermarks, borders or frames anywhere. A real photograph with texture, never an advert or a render.',
  ].join('\n')
}

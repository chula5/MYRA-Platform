// INSTAGRAM STUDIO — the APP SLIDE: a slide MYRA lays out itself (nothing is generated), with
// a phone showing the app, a headline in the grid's type and, on an end slide, the App Store
// badge. As a COVER it follows the grid's cover rules instead: the phones are the picture and
// the words are a small label bottom left (or, with no phone, a plain colour slide). The phones are the ones from the App Store screenshots, lifted off their ground
// (public/instagram/app-views). No server code here, so the page can import it.

import { SILVER } from './silver'

export interface AppView {
  id: string
  /** What the screen is, for the picker. */
  label: string
  /** The line it carries when she writes none of her own. */
  line: string
  /** Two phones side by side: drawn wider. */
  wide?: boolean
  /** A finished picture with its own labels: shown whole, never run off the foot. */
  whole?: boolean
}

export const APP_VIEWS: AppView[] = [
  { id: '01', label: 'A look', line: 'OUTFITS, NOT ITEMS' },
  { id: '02', label: 'Looks', line: 'INSPIRATION TO PURCHASE' },
  { id: '03', label: 'For you', line: 'YOUR PERSONAL STYLING ASSISTANT', wide: true },
  { id: '04', label: 'In Safari', line: 'STYLE WHILE YOU SHOP', wide: true, whole: true },
  { id: '05', label: 'Wardrobe', line: 'STYLE WHAT YOU OWN', wide: true },
  { id: '06', label: 'Browse', line: 'STYLE ANY STORE' },
  { id: '07', label: 'Stylists', line: 'CHOOSE YOUR STYLIST' },
  { id: '08', label: 'Events', line: "DRESSED FOR WHAT'S COMING" },
]

/** The grid's rooms (myra-grid-identity): grey is the MYRA silver and takes black type, the others white. */
export const APP_GROUNDS = {
  grey: { label: 'Silver', colour: SILVER, ink: '#111111' },
  rose: { label: 'Rose', colour: '#B46E69', ink: '#FFFFFF' },
  black: { label: 'Black', colour: '#111111', ink: '#FFFFFF' },
} as const
export type AppGround = keyof typeof APP_GROUNDS

export interface AppSlide {
  /** Which phone; null is a plain colour slide (a cover). */
  view: string | null
  ground: AppGround
  /** The small line under the headline. */
  kicker: string | null
  /** The headline; null uses the view's own line. */
  title: string | null
  /** The App Store badge and the logo: the end slide. */
  button: boolean
  /** The post's cover: the phones as the picture, a small label bottom left, nothing else. */
  cover: boolean
}

export const APP_KICKER = 'THE MYRA APP'
export const APP_SLIDE_NAME = 'App slide'
export const DEFAULT_APP_SLIDE: AppSlide = { view: '01', ground: 'grey', kicker: APP_KICKER, title: null, button: true, cover: false }
/** The single phones, in the order a cover fans them out behind the one she chose. */
export const COVER_FAN = ['01', '02', '06', '08', '07']

export const appView = (id: string | null | undefined): AppView | null => APP_VIEWS.find((v) => v.id === id) ?? null
export const appViewUrl = (id: string) => `/instagram/app-views/${id}.webp`

/** The headline the slide will carry. */
export function appSlideTitle(slide: Pick<AppSlide, 'view' | 'title'>): string {
  return (slide.title?.trim() || appView(slide.view)?.line || '').toUpperCase()
}

/** Whatever arrives from the page or the database, as a slide that can be drawn. */
export function cleanAppSlide(raw: unknown): AppSlide {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const words = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null)
  const view = r.view === null ? null : appView(typeof r.view === 'string' ? r.view : null)?.id ?? DEFAULT_APP_SLIDE.view
  const cover = r.cover === true
  return {
    view,
    ground: typeof r.ground === 'string' && r.ground in APP_GROUNDS ? (r.ground as AppGround) : DEFAULT_APP_SLIDE.ground,
    kicker: r.kicker === undefined ? APP_KICKER : words(r.kicker, 40),
    title: words(r.title, 60),
    // A cover carries nothing but its words, so it is never the download slide.
    button: cover ? false : typeof r.button === 'boolean' ? r.button : DEFAULT_APP_SLIDE.button,
    cover,
  }
}

/** The same choices as an address's query, for the preview picture, and back again. */
export function appSlideQuery(slide: AppSlide): string {
  const q = new URLSearchParams({ view: slide.view ?? 'none', ground: slide.ground, button: slide.button ? '1' : '0', cover: slide.cover ? '1' : '0', kicker: slide.kicker ?? '', title: slide.title ?? '' })
  return q.toString()
}
export function appSlideFromQuery(q: URLSearchParams): AppSlide {
  return cleanAppSlide({ view: q.get('view') === 'none' ? null : q.get('view'), ground: q.get('ground'), button: q.get('button') !== '0', cover: q.get('cover') === '1', kicker: q.get('kicker') ?? undefined, title: q.get('title') ?? '' })
}

// ─── fitting the headline ────────────────────────────────────────────────────

/** The grid's big headline: 133px on a 1080 slide, tightened a hundredth of an em, brought down 5px at a time. */
export const TITLE_MAX = 133, TITLE_MIN = 63, TITLE_STEP = 5, TITLE_TRACK = -0.01

/** How wide each Archivo ExtraBold capital sets, in ems (measured), to break lines before drawing. */
const ADVANCE: Record<string, number> = {
  A: 0.746, B: 0.745, C: 0.752, D: 0.755, E: 0.699, F: 0.641, G: 0.815, H: 0.787, I: 0.329, J: 0.63, K: 0.77, L: 0.623, M: 0.914,
  N: 0.787, O: 0.81, P: 0.698, Q: 0.81, R: 0.75, S: 0.697, T: 0.675, U: 0.783, V: 0.729, W: 0.979, X: 0.736, Y: 0.732, Z: 0.682,
  ',': 0.318, '.': 0.318, "'": 0.263, '’': 0.263, '&': 0.816, '?': 0.612, '!': 0.314, '-': 0.333, ':': 0.334, '£': 0.627, ' ': 0.19,
}
const ems = (text: string) => Array.from(text).reduce((sum, ch) => sum + (ADVANCE[ch] ?? (/\d/.test(ch) ? 0.625 : 0.8)) + TITLE_TRACK, 0)

/** The words on as few lines as they need at this size, or null when a word is too wide for it. */
function wrap(words: string[], size: number, maxWidth: number): string[] | null {
  const lines: string[] = []
  for (const word of words) {
    const last = lines[lines.length - 1]
    if (last !== undefined && ems(`${last} ${word}`) * size <= maxWidth) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines.every((l) => ems(l) * size <= maxWidth) ? lines : null
}

/**
 * The headline broken into lines at the largest size that fits, three lines at most. When
 * only a little smaller would save a line (and a word left on its own), that is used instead.
 */
export function fitTitle(text: string, maxWidth: number, maxLines = 3): { size: number; lines: string[] } {
  const words = text.split(' ').filter(Boolean)
  const largest = (most: number, from: number) => {
    for (let size = from; size >= TITLE_MIN; size -= TITLE_STEP) {
      const lines = wrap(words, size, maxWidth)
      if (lines && lines.length <= most) return { size, lines }
    }
    return null
  }
  const first = largest(maxLines, TITLE_MAX)
  if (!first) return { size: TITLE_MIN, lines: (wrap(words, TITLE_MIN, Infinity) ?? words).slice(0, maxLines) }
  const tighter = first.lines.length > 1 ? largest(first.lines.length - 1, first.size) : null
  return tighter && tighter.size >= first.size * 0.85 ? tighter : first
}

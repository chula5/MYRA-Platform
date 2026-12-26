// INSTAGRAM STUDIO — a PHONE PAGE: a screen of the app on a phone, laid over a photograph.
//
// Chloe, 2026-12-26: wardrobe pictures as templates "and have the mobile phone in the middle or
// something, not necessarily a hand holding it"; then "save these mobile photo ones as options…
// they can be used throughout". So the pictures and the screens are a library
// (phone-library.ts) and a page is any two of them, with where the phone stands and the words.
//
// Her rules, kept in the drawing (phone-draw.ts): the photograph is never darkened or redrawn,
// the phone stays small enough to leave it the hero, the title is bold with one lighter line
// under it, in black or white and never both. The choices live on the slide
// (PostImage.phone), so it can always be drawn again. No server code here.
//
// The same page without a phone is a PICTURE + WORDS page (`art`). Chloe, 2026-12-26: "more like
// artsy images to use for single captions, phrases or quotes… some are silver, so mirror-esque…
// maybe just the MYRA logo on the silver glitter shoes". One picture from its own shelf, with a
// line, the logo, or both.

import { SILVER } from './silver'

export type PhoneGround = 'grey' | 'rose' | 'black' | 'white'
export type PhoneInk = 'auto' | 'black' | 'white'
export type PhoneLogo = 'none' | 'small' | 'big'

export interface PhoneSlide {
  /** The photograph behind; null is a plain colour (`ground`). */
  picture: string | null
  ground: PhoneGround
  /** A photograph with a phone already in it (often held in a hand): the four corners of its glass,
   *  clockwise from the top left, as hundredths of the page. The picture is see-through there and
   *  the screen goes in behind it, so fingers stay in front. Then x, y and size mean nothing. */
  slot: number[] | null
  /** The words stand on `ground` above the photograph, which runs edge to edge under them: for a picture too busy to read words on. */
  framed: boolean
  /** Which part of a tall photograph is kept: 0 its top, 100 its foot. */
  crop: number
  /** The app screen on the phone; null leaves the phone out (a cover). */
  screen: string | null
  /** The phone's middle, its top and its width, as hundredths of the page's width, height and width. */
  x: number
  y: number
  size: number
  title: string
  small: string
  /** The big headline, or the grid's label size. */
  big: boolean
  /** Where the words start: hundredths of the page. */
  wordsX: number
  wordsY: number
  ink: PhoneInk
  /** MYRA stands the words in whichever corner they read best in (wordsX and wordsY are then unused). */
  best: boolean
  /** The words stand centred across the page, their middle at wordsY. */
  centre: boolean
  /** A picture with words and never a phone. */
  art: boolean
  /** The MYRA logo: big across the picture (its middle at logoY), or small in a corner. With a
   *  phone on the page it takes the corner it reads best in, clear of the phone and the words. */
  logo: PhoneLogo
  logoY: number
}

/** One picture in the library. */
export interface PhoneAsset { id: string; url: string; label: string; group: string; slot?: number[] }
export interface PhoneLibrary { pictures: PhoneAsset[]; screens: PhoneAsset[]; art: PhoneAsset[] }

export const PHONE_SLIDE_NAME = 'Phone'
export const PHONE_GROUNDS: Record<PhoneGround, string> = { grey: SILVER, rose: '#B46E69', black: '#111111', white: '#FBFBFA' }
export const SCREEN_GROUPS = ['Looks', 'For you', 'Browse', 'A piece', 'Outfits', 'Wardrobe', 'Other'] as const

/** Where a press on LEFT, MIDDLE or RIGHT puts the phone. */
export const PHONE_PLACES = { left: 21, middle: 50, right: 79 } as const
/** The same for the words. The label's margin is the grid's: 90 of 1080. */
export const WORD_PLACES = {
  'top left': { wordsX: 8.3, wordsY: 6.5 }, 'top right': { wordsX: 52, wordsY: 6.5 },
  'bottom left': { wordsX: 8.3, wordsY: 86.5 }, 'bottom right': { wordsX: 52, wordsY: 86.5 },
} as const

export const PHONE_START: PhoneSlide = {
  picture: null, ground: 'grey', slot: null, framed: false, crop: 50, screen: null, x: PHONE_PLACES.middle, y: 9, size: 32,
  title: 'YOUR STYLE, SORTED', small: 'THE MYRA APP', big: false, ...WORD_PLACES['bottom left'], ink: 'auto', best: true,
  centre: false, art: false, logo: 'small', logoY: 50,
}
export const ART_START: PhoneSlide = { ...PHONE_START, art: true, title: '', small: '', logo: 'none' }
export const ART_SLIDE_NAME = 'Picture + words'

/** The small line may run to three short lines; " / " in either line starts a new one. */
export const SMALL_MOST = 72
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').toUpperCase().slice(0, max) : '')
const between = (v: unknown, low: number, high: number, otherwise: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, Math.round(v * 10) / 10)) : otherwise)
/** Only ever a picture in MYRA's own store. */
export const isLibraryPicture = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//.test(v) && v.length < 600

const cleanSlot = (v: unknown): number[] | null => (Array.isArray(v) && v.length === 8 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && n > -30 && n < 130) ? v.map((n: number) => Math.round(n * 100) / 100) : null)
/** The glass's corners travel with the picture as a tag in the store: "slot_3120_1450_…", hundredths of a hundredth. */
export const slotTag = (slot: number[]) => `slot_${slot.map((n) => Math.round(n * 100)).join('_')}`
export function readSlotTag(tags: string[] | undefined): number[] | undefined {
  const tag = tags?.find((x) => x.startsWith('slot_'))
  return tag ? cleanSlot(tag.slice(5).split('_').map((n) => Number(n) / 100)) ?? undefined : undefined
}

/** Whatever arrives from the page or the database, as a page that can be drawn. */
export function cleanPhone(raw: unknown): PhoneSlide {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const s = PHONE_START
  return {
    picture: isLibraryPicture(r.picture) ? r.picture : null,
    ground: typeof r.ground === 'string' && Object.prototype.hasOwnProperty.call(PHONE_GROUNDS, r.ground) ? (r.ground as PhoneGround) : s.ground,
    slot: r.art !== true && isLibraryPicture(r.picture) ? cleanSlot(r.slot) : null,
    framed: r.art !== true && isLibraryPicture(r.picture) && r.framed === true,
    crop: between(r.crop, 0, 100, s.crop),
    screen: r.art !== true && isLibraryPicture(r.screen) ? r.screen : null,
    x: between(r.x, 10, 90, s.x),
    y: between(r.y, -10, 80, s.y),
    size: between(r.size, 20, 60, s.size),
    title: line(r.title, 60),
    small: line(r.small, SMALL_MOST),
    big: r.big === true,
    wordsX: between(r.wordsX, 4, 80, s.wordsX),
    wordsY: between(r.wordsY, 3, 94, s.wordsY),
    ink: r.ink === 'black' || r.ink === 'white' ? r.ink : 'auto',
    best: r.best === true && r.centre !== true,
    centre: r.centre === true,
    art: r.art === true,
    logo: r.logo === 'small' || r.logo === 'big' ? r.logo : 'none',
    logoY: between(r.logoY, 5, 95, s.logoY),
  }
}

/** Why this cannot be drawn yet, in her words; null when it can. */
export const phoneWants = (p: PhoneSlide): string | null => (p.art && !p.picture ? 'Choose a picture first' : !p.picture && !p.screen ? 'Choose a picture or a screen first' : p.slot && !p.screen ? 'Choose the screen for the phone in this picture' : null)
export const phoneWords = (p: PhoneSlide) => [p.title, p.small].map((t) => t.replace(/ \/ /g, ' ')).filter(Boolean).join(' · ')
export const phoneQuery = (p: PhoneSlide) => `p=${encodeURIComponent(JSON.stringify(p))}`

/** One suggestion for a page: the words on it and the caption that goes under the post. */
export interface PhoneIdea { title: string; small: string; caption: string }

// ─── the library's names ─────────────────────────────────────────────────────
// A picture's group and label are its file name ("for-you--sale-skirts-ab12"), so the store
// itself is the list and nothing else has to be kept in step with it.

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export const assetName = (group: string, label: string, stamp: string) => `${slug(group) || 'other'}--${slug(label).slice(0, 50) || 'untitled'}--${stamp}`
export function readAssetName(id: string): { group: string; label: string } {
  const [g = '', l = ''] = (id.split('/').pop() ?? '').split('--')
  const say = (s: string) => { const t = s.replace(/-/g, ' ').trim(); return t ? t[0].toUpperCase() + t.slice(1) : '' }
  // A file name keeps no capitals and no apostrophes; MYRA is always in capitals.
  const proper = (s: string) => s.replace(/\bmyra\b/gi, 'MYRA').replace(/\bnew years eve\b/gi, 'New Year\u2019s Eve').replace(/\bwhats\b/gi, 'What\u2019s')
  return { group: SCREEN_GROUPS.find((x) => slug(x) === g) ?? (say(g) || 'Other'), label: proper(say(l)) || 'Untitled' }
}

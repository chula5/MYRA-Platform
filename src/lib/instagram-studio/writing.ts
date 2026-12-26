// INSTAGRAM STUDIO — WRITING: carousels that are carried by their words.
//
// Chloe, 2026-12-26, with pictures of the text carousels she made before the studio: "take the
// premise of them… use images you've got of the app… make them better and visual… add them as
// templates for draft posts. This can be a section in the admin for writing style text." So each
// one here is a whole post, slide by slide, with its words written and a picture behind every
// slide; she changes what she likes and one press makes it a draft.
//
// Nothing new is drawn for these: a slide is a phone page, a ready template or the app slide, so
// a draft made here can be changed afterwards with everything POSTS already has. Her rules on
// the words: the title bold on top, the small line under it, black or white and never grey, no
// arrows and no "swipe". To the reader as "you". No server code here.

import { cleanAppSlide, type AppSlide } from './app-views'
import { cleanLayout, layoutDef, type PostLayout } from './layouts'
import { WORD_PLACES, cleanPhone, type PhoneSlide } from './phone-slide'
import { LOOKS, VELVET_JACKET, PICTURES, SCREENS, type LookName, type PictureName, type ScreenName } from './writing-pictures'

export type WritingSlide = { phone: PhoneSlide } | { layout: PostLayout } | { app: AppSlide }
export interface WritingPost {
  id: string
  /** What she calls it on the page. */
  name: string
  /** What it says, in a line. */
  about: string
  caption: string
  slides: WritingSlide[]
}

type Ground = PhoneSlide['ground']
const look = (name: LookName, title: string, kicker: string): WritingSlide => ({ layout: cleanLayout({ layout: 'beside', photos: [LOOKS[name].url], title, kicker }) })
const looks = (layout: string, names: LookName[], title: string, kicker: string): WritingSlide => ({ layout: cleanLayout({ layout, photos: names.map((n) => LOOKS[n].url), title, kicker, captions: [] }) })
const shop = (name: LookName): WritingSlide => ({ layout: cleanLayout({ layout: 'shop-look', photos: [LOOKS[name].url], pieces: LOOKS[name].pieces }) })
/** An app screen, big, on a plain colour. */
const screen = (name: ScreenName, ground: Ground, title: string, small: string): WritingSlide => ({ phone: cleanPhone({ screen: SCREENS[name], ground, title, small, big: true, x: 50, y: 34, size: 57, ...WORD_PLACES['top left'], best: false }) })
/** A wardrobe picture with the words on it. */
const picture = (name: PictureName, title: string, small: string, at: Partial<PhoneSlide> = {}): WritingSlide => ({ phone: cleanPhone({ picture: PICTURES[name].url, title, small, big: true, ...WORD_PLACES['top left'], best: false, ...at }) })
/** A picture that already has a phone in it, with the screen on its glass. */
const held = (name: PictureName, on: ScreenName, title: string, small: string, at: Partial<PhoneSlide> = {}): WritingSlide => ({ phone: cleanPhone({ picture: PICTURES[name].url, slot: PICTURES[name].slot, screen: SCREENS[on], title, small, big: true, ...WORD_PLACES['top left'], best: false, ...at }) })
const app = (view: string, ground: AppSlide['ground'], title: string): WritingSlide => ({ app: cleanAppSlide({ view, ground, title, button: true }) })

export const WRITING_POSTS: WritingPost[] = [
  {
    id: 'cost-per-wear', name: 'Cost per wear', about: 'The skirt you wore once, and the sum that fixes it',
    caption: 'The expensive ones are the ones you never wear.\n\nSix outfits from one leather skirt, so it earns its place. Ask MYRA what yours goes with.',
    slides: [
      look('leather-red', 'THE SKIRT YOU\u2019VE WORN ONCE', 'YOU KNOW THE ONE'),
      picture('scarf-wardrobe', '\u00a3550 A WEAR', 'THAT\u2019S THE SUM SO FAR', { framed: true, ground: 'rose', crop: 55 }),
      picture('silk', 'THE SKIRT WAS NEVER THE PROBLEM', 'YOU HAD NOTHING / TO WEAR WITH IT', { framed: true, ground: 'black', crop: 50 }),
      screen('styled-with', 'rose', 'SO ASK WHAT IT GOES WITH', 'MYRA STYLES THE PIECE'),
      looks('six', ['leather-argyle', 'leather-wine', 'leather-satin', 'leather-brown', 'leather-plum', 'leather-red'], 'ONE SKIRT, SIX OUTFITS', 'NO EXCUSES LEFT'),
      look('leather-satin', '50 WEARS. \u00a311 EACH', 'SAME SKIRT, BETTER SUM'),
      app('01', 'black', 'WEAR WHAT YOU BUY'),
    ],
  },
  {
    id: 'saved-posts', name: 'The Pinterest problem', about: 'Hundreds of saves, and still nothing to wear',
    caption: 'A saved picture is a wish. An outfit is a plan.\n\nGive MYRA the picture and it comes back as something you can wear.',
    slides: [
      picture('everything', 'HUNDREDS OF SAVES. NOTHING TO WEAR', 'YOU KNOW WHO YOU ARE', { framed: true, ground: 'grey', crop: 45 }),
      looks('fold-out', ['bias-dress', 'leather-trouser', 'sheer-skirt', 'cords', 'cream-satin', 'lace-dress'], 'SAVED FOR LATER', 'LATER NEVER COMES'),
      look('cream-satin', 'YOU SAVED THE FEELING', 'NOT THE SHOES, / NOT THE SIZE'),
      screen('inspiration', 'grey', 'GIVE MYRA THE PICTURE', 'IT COMES BACK AS OUTFITS'),
      shop('leather-trouser'),
      app('02', 'rose', 'SAVE LESS. WEAR MORE'),
    ],
  },
  {
    id: 'went-quiet', name: 'We went quiet', about: 'Back after a silence, with what was being built',
    caption: 'We went quiet because we were busy.\n\nMYRA is in the App Store. It dresses you in outfits, not items.',
    slides: [
      picture('green-room', 'WE WENT QUIET', 'ON PURPOSE', { framed: true, ground: 'black', crop: 70 }),
      look('new-year', 'NOBODY GETS DRESSED IN ITEMS', 'YOU GET DRESSED IN OUTFITS'),
      held('green-hand', 'feed', 'SO WE BUILT OUTFITS', 'HUNDREDS OF THEM'),
      screen('albie-coat', 'black', 'EVERY PIECE IS REAL', 'WITH A SHOP BEHIND IT'),
      screen('wardrobe', 'rose', 'YOUR OWN CLOTHES COUNT', 'MYRA STYLES THOSE TOO'),
      app('01', 'grey', 'WE\u2019RE BACK'),
    ],
  },
  {
    id: 'gallery-opening', name: 'The gallery opening', about: 'Why you built MYRA: one evening, three hours on Pinterest',
    caption: 'I had a gallery opening and three hours of Pinterest to show for it. Nothing I could buy.\n\nIt happened enough times that I built MYRA.',
    slides: [
      look('sheer-skirt', 'I HAD A GALLERY OPENING', 'THURSDAY EVENING'),
      look('bias-dress', 'I KNEW THE FEELING I WANTED', 'I JUST DIDN\u2019T OWN IT'),
      picture('rail', 'THREE HOURS ON PINTEREST', 'AND NOTHING I COULD BUY', { framed: true, ground: 'rose', crop: 30 }),
      held('street-hand', 'ask', 'SO I BUILT SOMETHING', 'YOU TELL IT WHERE YOU\u2019RE GOING', { framed: true, ground: 'black', crop: 12 }),
      looks('six', ['velvet-navy', 'leather-trouser', 'bias-dress', 'lace-dress', 'new-year', 'sheer-skirt'], 'SIX WAYS TO WALK IN', 'NONE OF THEM A SAVED PIN'),
      app('08', 'black', 'SEE YOU AT THE OPENING'),
    ],
  },
  {
    id: 'dressing-for', name: 'What are you dressing for?', about: 'Four occasions, each with the outfit that answers it',
    caption: 'Nobody ever got dressed for "a midi skirt".\n\nTell MYRA what\u2019s in the diary and start there.',
    slides: [
      look('pom-cardigan', 'WHAT ARE YOU DRESSING FOR?', 'BE SPECIFIC'),
      look('big-coat', 'THE FIRST COLD MORNING', 'FINALLY, THE BIG COAT'),
      look('red-dress', 'A DINNER YOU\u2019RE NERVOUS ABOUT', 'WEAR THE RED'),
      look('teddy', 'SUNDAY LUNCH', 'WITH A WALK / YOU DIDN\u2019T AGREE TO'),
      look('sequins', 'THE PARTY YOU NEARLY SKIPPED', 'SEQUINS. / STAY FOR ONE'),
      screen('event', 'black', 'GIVE MYRA THE DATE', 'IT FINDS THE OUTFIT'),
      app('08', 'grey', 'WHAT\u2019S IN YOUR DIARY?'),
    ],
  },
  {
    id: 'three-questions', name: 'Three questions', about: 'Questions about their wardrobe, to answer in the comments',
    caption: 'Three questions. Answer one in the comments, honestly.\n\n1. What did you wear last time it mattered?\n2. Which piece would you replace tomorrow?\n3. What have you never worn?',
    slides: [
      picture('yellow-room', 'THREE QUESTIONS FOR YOUR WARDROBE', 'ANSWER HONESTLY', { framed: true, ground: 'black', crop: 40 }),
      look('velvet-suit', 'WHAT DID YOU WEAR LAST TIME IT MATTERED?', 'QUESTION ONE'),
      look('print-skirt', 'WHICH PIECE WOULD YOU REPLACE TOMORROW?', 'QUESTION TWO'),
      picture('boa', 'WHAT HAVE YOU NEVER WORN?', 'QUESTION THREE', { framed: true, ground: 'grey', crop: 45 }),
      screen('found', 'rose', 'NOW PUT THEM TO WORK', 'MYRA FINDS YOUR CLOTHES / IN YOUR OWN PHOTOS'),
      app('05', 'grey', 'TELL US IN THE COMMENTS'),
    ],
  },
  {
    id: 'not-for-everyone', name: 'MYRA isn\u2019t for everyone', about: 'Who it is not for, until the slide that is them',
    caption: 'Not everyone needs MYRA.\n\nIf you\u2019ve changed three times and you\u2019re still in a towel, you might.',
    slides: [
      look('lace-dress', 'MYRA ISN\u2019T FOR EVERYONE', 'WE\u2019RE FINE WITH THAT'),
      look('pink-coat', 'IF YOU WANT A TREND REPORT', 'IT ISN\u2019T FOR YOU'),
      picture('pile-street', 'IF YOU BUY FIRST AND THINK LATER', 'IT ISN\u2019T FOR YOU', { framed: true, ground: 'grey', crop: 30 }),
      look('cream-satin', 'IF YOU NEED TELLING WHAT\u2019S IN', 'IT ISN\u2019T FOR YOU'),
      picture('shoes', 'IF YOU\u2019VE CHANGED THREE TIMES', 'COME IN', { framed: true, ground: 'rose', crop: 80 }),
      screen('look', 'grey', 'THIS ONE IS FOR YOU', 'WHOLE OUTFITS, YOUR TASTE'),
      app('02', 'black', 'STILL HERE? GOOD'),
    ],
  },
  {
    id: 'private-stylist', name: 'Meet your private stylist', about: 'What MYRA does, one screen at a time',
    caption: 'A stylist who has seen your wardrobe and never sighs at it.\n\nMYRA is in the App Store.',
    slides: [
      held('mess-hand', 'dinner', 'MEET YOUR PRIVATE STYLIST', 'NOT PUT OFF BY THE MESS', { framed: true, ground: 'black', crop: 25 }),
      screen('ask', 'grey', 'TELL IT THE OCCASION', 'OR JUST THE COLOUR'),
      screen('albie-flats', 'rose', 'IT BUILDS THE WHOLE OUTFIT', 'SHOES INCLUDED'),
      screen('red-cardigan', 'black', 'IT USES WHAT YOU OWN', 'YOUR CARDIGAN, / BETTER COMPANY'),
      screen('try-on', 'grey', 'TRY IT ON FIRST', 'ON YOUR OWN AVATAR'),
      app('07', 'rose', 'YOUR STYLIST IS READY'),
    ],
  },
  {
    id: 'for-the-few', name: 'It used to be for the few', about: 'The private stylist, once a luxury, now in your hand',
    caption: 'Someone who knows your wardrobe, your diary and your taste used to come with a day rate.\n\nNow it comes with an App Store button.',
    slides: [
      look('white-coat', 'PRIVATE STYLISTS WERE FOR THE FEW', 'THE VERY FEW'),
      look('row-coat', 'SOMEONE WHO KNEW YOUR WARDROBE', 'AND HAD OPINIONS'),
      held('red-hand', 'wardrobe', 'NOW IT\u2019S IN YOUR HAND', 'MYRA KNOWS WHAT\u2019S IN THERE', { framed: true, ground: 'black', crop: 20 }),
      looks('fold-out', ['velvet-navy', 'cords', 'olive', 'big-coat', 'leather-trouser', 'red-dress'], 'DRESSED HEAD TO TOE', 'NEVER JUST A TOP'),
      screen('sale', 'rose', 'IT WATCHES THE SALES', 'SO YOU DON\u2019T HAVE TO'),
      app('03', 'grey', 'NOW IT\u2019S FOR YOU'),
    ],
  },
  {
    id: 'how-myra-works', name: 'How MYRA works', about: 'One jacket, from the shop to a whole outfit',
    caption: 'A shop sells you the jacket. MYRA tells you what happens next.\n\nThe Liberowe velvet jacket, three ways.',
    slides: [
      look('velvet-red', 'SHOPS SELL YOU A JACKET', 'MYRA DRESSES YOU IN IT'),
      screen('one-piece', 'grey', 'START WITH ONE PIECE', 'YOURS, OR ONE YOU WANT'),
      { layout: cleanLayout({ layout: 'ways-sheet', photos: (['velvet-red-blue', 'velvet-red-dress', 'velvet-red-black'] as const).map((n) => LOOKS[n].url), pieces: [VELVET_JACKET], title: 'THE VELVET JACKET', kicker: 'STYLE IT 3 WAYS', captions: [] }) },
      screen('swap', 'black', 'NOT SURE ABOUT THE JUMPER?', 'SWAP IT, KEEP THE REST'),
      shop('velvet-red-black'),
      app('06', 'rose', 'STYLE ANY PIECE'),
    ],
  },
  {
    id: 'where-to', name: 'Not what to wear. Where to', about: 'Start with the place, then three of them, dressed',
    caption: 'Start with where you\u2019re going. The outfit gets much easier after that.',
    slides: [
      look('bias-dress', 'FORGET WHAT TO WEAR', 'WHERE ARE YOU GOING?'),
      look('velvet-navy', 'THE GALLERY', 'VELVET, / FLAT SHOES'),
      look('cream-gown', 'BLACK TIE', 'SO WEAR CREAM'),
      look('cords', 'LUNCH THAT BECOMES DINNER', 'GOOD KNIT, / BETTER BOOTS'),
      held('suitcase', 'long-dresses', 'OR SOMEWHERE FURTHER', 'FIND IT BEFORE YOU PACK', { framed: true, ground: 'grey', crop: 100 }),
      app('08', 'grey', 'START WITH THE PLACE'),
    ],
  },
]

export const writingPost = (id: unknown) => WRITING_POSTS.find((p) => p.id === id) ?? null
export const slideKind = (s: WritingSlide) => ('phone' in s ? 'phone' : 'layout' in s ? 'layout' : 'app') as 'phone' | 'layout' | 'app'

/** Whatever arrives from the page, as a slide that can be drawn. */
export function cleanWritingSlide(raw: unknown): WritingSlide | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (r.phone) return { phone: cleanPhone(r.phone) }
  if (r.layout) return { layout: cleanLayout(r.layout) }
  return r.app ? { app: cleanAppSlide(r.app) } : null
}

/** The two lines on a slide, whichever kind it is. The shop-the-look slide carries none. */
export function wordsOf(s: WritingSlide): { title: string; small: string; has: boolean } {
  if ('phone' in s) return { title: s.phone.title, small: s.phone.small, has: true }
  if ('app' in s) return { title: s.app.title ?? '', small: s.app.kicker ?? '', has: true }
  return { title: s.layout.title, small: s.layout.kicker ?? '', has: !!layoutDef(s.layout.layout)?.titleLabel }
}
export function withWords(s: WritingSlide, w: { title?: string; small?: string }): WritingSlide {
  const was = wordsOf(s), title = w.title ?? was.title, small = w.small ?? was.small
  if ('phone' in s) return { phone: { ...s.phone, title, small } }
  if ('app' in s) return { app: { ...s.app, title, kicker: small || null } }
  return was.has ? { layout: { ...s.layout, title, kicker: small || null } } : s
}
/** The most letters each line of a slide takes. */
export const wordLimits = (s: WritingSlide) => ('phone' in s ? { title: 60, small: 72 } : 'app' in s ? { title: 60, small: 40 } : { title: 44, small: 40 })

/** The finished picture of a slide as it is written here, saved with the page so it opens at once. */
export const writingExample = (id: string, index: number) => `/instagram/writing/${id}-${index + 1}.jpg`

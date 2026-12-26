// INSTAGRAM STUDIO — the hashtags at the foot of every caption. Pure.
//
// Chloe, 2026-12-26: every post has them. Instagram takes five on a post (since December 2025),
// so they are chosen for what the post is about: the occasion, the piece, its brand, then what
// people look for. Hers always win: a caption that already has one is left as she wrote it.

import type { StudioPost } from './types'
import { brandKey } from './tags'
import { isBrandLayout } from './layouts'

export const HASHTAG_LIMIT = 5

const TAG = /(^|\s)#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*/gu
export const hashtagsIn = (caption: string | null | undefined): string[] => Array.from((caption ?? '').matchAll(TAG)).map((m) => m[0].trim())

/** The caption without the hashtags that close it, for editing its words or learning from it. */
export const withoutHashtags = (caption: string | null | undefined): string => (caption ?? '').replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trimEnd()

type Rule = [RegExp, string]
/** What the post is for. */
const OCCASIONS: Rule[] = [
  [/christmas (work |office )?party|work christmas/, 'christmaspartyoutfit'], [/christmas/, 'christmasoutfit'], [/new year/, 'nyeoutfit'],
  [/wedding/, 'weddingguestoutfit'], [/\bparty\b/, 'partyoutfit'], [/\bdinner\b/, 'dinneroutfit'], [/\boffice\b|\bfor work\b/, 'workoutfit'],
  [/\bpack(ing)?\b|suitcase|holiday/, 'packingtips'],
]
/** What the post is about, when it is about MYRA or the wardrobe. */
const TOPICS: Rule[] = [
  [/niche brands|on our radar|learn the name|names? (worth|to know)/, 'brandstoknow'], [/accessory|accessories/, 'accessories'],
  [/avatar|try it on/, 'virtualtryon'], [/buy less|before you buy/, 'buylesswearmore'], [/nothing to wear|no outfit/, 'nothingtowear'],
  [/upload|five pieces|your wardrobe|what you own|have the clothes|in there/, 'digitalwardrobe'], [/stylist|wardrobe assistant/, 'personalstylist'],
  [/3 ways|ways to wear/, 'waystowear'], [/pared back|minimal/, 'minimaliststyle'], [/colour|print/, 'colourfulstyle'],
]
/** The piece it leads with. The first that fits is the one, so the exact ones come first. */
const PIECES: Rule[] = [
  [/sequin.*skirt/, 'sequinskirt'], [/sequin.*dress|robe .*sequin/, 'sequindress'], [/leather.*skirt/, 'leatherskirt'], [/satin.*skirt/, 'satinskirt'], [/midi skirt/, 'midiskirt'], [/\bskirt/, 'skirtoutfit'],
  [/barrel/, 'barreltrousers'], [/trouser|\bpants?\b/, 'trouseroutfit'], [/\bjeans\b/, 'jeansoutfit'],
  [/shearling|sheepskin/, 'shearling'], [/faux.?fur/, 'fauxfur'], [/fur trim/, 'furtrim'], [/\bfur\b/, 'winterstyle'],
  [/velvet jacket/, 'velvetjacket'], [/cropped jacket/, 'croppedjacket'], [/jacket|blazer/, 'jacketoutfit'], [/\bcoat/, 'wintercoat'],
  [/mini dress|jacquard mini/, 'minidress'], [/\bdress\b/, 'dressoutfit'], [/cashmere/, 'cashmere'], [/knit|jumper|sweater|cardigan/, 'knitwear'],
  [/\bshoes?\b|\bheels?\b|\bboots?\b|loafer/, 'shoestyle'], [/\bbags?\b/, 'handbags'], [/\bvest\b/, 'wardrobebasics'],
]
/** What people look for whatever the post is; which come first changes from post to post. */
const ALWAYS = ['outfitideas', 'whattowear', 'styleinspiration', 'personalstylist', 'outfitinspiration', 'wardrobestyling']

/** Brands whose name means something else as a hashtag (#toast is breakfast), or is not a brand. */
const NOT_A_TAG = new Set(['unknown', 'sprl', 'fbrq', 'toast', 'joseph', 'tove', 'apc', 'frame', 'jude', 'sir', 'seam', 'metier', 'jigsaw', 'whistles', 'cos', 'maya', 'rites', 'boden', 'bode', 'hai', 'hush', 'terry', 'nocturne', 'cocoon', 'estella', 'advene', 'rumored', 'varley', 'erdem', 'alexis', 'destree', 'arma', 'gb', 'rtw'])

const first = (rules: Rule[], text: string) => rules.find(([r]) => r.test(text))?.[1] ?? null

export function chooseHashtags(post: Pick<StudioPost, 'post_id' | 'project_title' | 'pieces' | 'images' | 'caption'>): string[] {
  const images = post.images ?? [], pieces = post.pieces ?? []
  const words = [post.project_title, ...images.flatMap((s) => [s.text, s.cover?.title, s.layout?.title])].filter(Boolean).join(' . ').toLowerCase()
  const said = withoutHashtags(post.caption).toLowerCase()
  const anchor = pieces.find((p) => p.slot === 'anchor') ?? pieces[0]
  const about = images.map((s) => s.layout).filter((l) => !!l && isBrandLayout(l.layout) && l.layout !== 'brand-cover')
  const names = about.length
    ? about.flatMap((l) => (l!.captions.some(Boolean) ? l!.captions : [l!.title]))
    : [anchor?.brand]
  const brands = Array.from(new Set(names.map(brandKey))).filter((k) => k.length > 2 && !NOT_A_TAG.has(k)).slice(0, about.length ? 3 : 1)
  const topic = first(TOPICS, words) ?? (pieces.length || about.length ? null : first(TOPICS, said))
  const piece = about.length ? null : first(PIECES, (post.project_title ?? '').toLowerCase()) ?? first(PIECES, words) ?? first(PIECES, (anchor?.name ?? '').toLowerCase())
  const turn = Array.from(post.post_id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % ALWAYS.length
  const wanted = [first(OCCASIONS, words), piece, ...brands, topic, ...ALWAYS.slice(turn), ...ALWAYS.slice(0, turn)]
  return Array.from(new Set(wanted.filter((t): t is string => !!t))).slice(0, HASHTAG_LIMIT).map((t) => `#${t}`)
}

/** The caption with these at its foot, inside Instagram's length; as it is when it has some already. */
export function closeWith(caption: string | null | undefined, tags: string[], limit: number): string {
  const text = (caption ?? '').trimEnd()
  if (!tags.length || hashtagsIn(text).length) return caption ?? ''
  const foot = tags.join(' ')
  return text ? `${text.slice(0, limit - foot.length - 2).trimEnd()}\n\n${foot}` : foot
}

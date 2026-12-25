// INSTAGRAM STUDIO — a cover photograph asked for in her own words (cover-ask.ts reads them).
// What such a photograph can be, and what Seedream is told for it. No server code here, so the
// page can import it and it can be tested.
//
// Two kinds: an OUTFIT from the post, shot again (covers.ts coverShotPrompt, her words added as
// the setting), or a STILL LIFE of chosen pieces with nobody in it. The light is one of the feed
// style's four worlds whatever she asks for, in that skill's own wording; the still life takes the
// flat lay lines of the same skill.

import { COVER_GRADE, COVER_LIGHTS, coverSet, coverShotPrompt, isCoverPicture, type CoverCrop, type CoverLight, type CoverSet } from './covers'

/** The most pieces one still life can hold and keep each of them right (the picture-maker takes six references). */
export const STILL_MOST = 6
export const SCENE_MAX = 300

export type CoverShot =
  | { kind: 'outfit'; photo: string; light: CoverLight; set: CoverSet | null; scene: string }
  | { kind: 'still'; pieces: { image_url: string; name: string }[]; light: CoverLight; scene: string }

/** What came of a message: words for the cover, a picture there already to use, or one to take. */
export interface CoverAnswer {
  reply: string
  title?: string
  kicker?: string | null
  crop?: CoverCrop
  /** A picture that exists, ready to go behind the words. */
  use?: string
  /** A photograph to take next (POST shoot). */
  shot?: CoverShot
  error?: string
}
export interface CoverTurn { from: 'her' | 'myra'; text: string }

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const lightOf = (v: unknown, otherwise: CoverLight): CoverLight => (typeof v === 'string' && Object.hasOwn(COVER_LIGHTS, v) ? (v as CoverLight) : otherwise)

/** A shot as it arrives from the page or from Claude, or null when there is nothing to photograph. */
export function cleanShot(raw: unknown): CoverShot | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  const scene = text(r.scene, SCENE_MAX)
  if (r.kind === 'outfit') {
    if (!isCoverPicture(r.photo)) return null
    const set = coverSet(r.set)
    // A place belongs to one light; her own setting takes the light chosen for it.
    return { kind: 'outfit', photo: r.photo, set: set?.id ?? null, light: set && !scene ? set.light : lightOf(r.light, set?.light ?? 'after-dark'), scene }
  }
  if (r.kind === 'still') {
    const seen = new Set<string>()
    const pieces = (Array.isArray(r.pieces) ? r.pieces : [])
      .map((p: any) => ({ image_url: text(p?.image_url, 900).replace(/&amp;/g, '&'), name: text(p?.name, 60) }))
      .filter((p) => /^https:\/\//i.test(p.image_url) && !seen.has(p.image_url) && !!seen.add(p.image_url)).slice(0, STILL_MOST)
    return pieces.length ? { kind: 'still', pieces, light: lightOf(r.light, 'flash'), scene } : null
  }
  return null
}

/** The ground a still life lies on: indoors, plain, and right for its light. */
const GROUND: Record<CoverLight, string> = {
  'after-dark': 'The ground is a dark polished walnut table indoors, bare and clean.',
  'grey-room': 'The ground is smooth seamless grey studio paper, bare and clean.',
  flash: 'The ground is smooth seamless studio paper in one deep saturated oxblood, bare and clean.',
  'hard-sun': 'The ground is a smooth slab of pale limestone, bare and clean.',
}

/** What Seedream is told for a shot. `subject` is the invented model, for an outfit. */
export function shotPrompt(shot: CoverShot, pieces: string[], subject?: string): string {
  if (shot.kind === 'outfit') return coverShotPrompt(shot.set ?? 'wood', pieces, subject, { scene: shot.scene, light: shot.light })
  const world = COVER_LIGHTS[shot.light]
  const one = shot.pieces.length === 1
  const mono = shot.light === 'grey-room'
  return [
    `ONE editorial still life photograph, the cover of a fashion story: ${one ? 'the single piece' : `the ${shot.pieces.length} pieces`} in the reference images, and nothing else. NOBODY is in the picture: no person, hands, legs or mannequin.`,
    `THE PIECES (one reference image each, in this order): ${shot.pieces.map((p, i) => `${i + 1}. ${p.name || 'the piece'}`).join('; ')}. If a reference shows a model or other clothes, take only the named piece from it.`,
    `Every piece exactly as in its reference: shape, cloth, texture, hardware and details${mono ? '' : ', each in its true colour'}. Each appears once (shoes as a pair) and is whole and easy to recognise. COUNT THEM: ${one ? 'one piece' : `${shot.pieces.length} pieces`} and no more. No other clothes, no folded knitwear, shoes, bags, jewellery or props, nothing underneath them but the ground. No brand names or lettering on or inside any piece.`,
    `SETTING: ${shot.scene || (one ? 'the piece alone, shot as sculpture' : `seen from directly overhead, the ${shot.pieces.length} pieces resting close together and overlapping a little, the largest underneath`)}. ${GROUND[shot.light]}`,
    `LIGHT: ${world.light}.`,
    `GRADE: ${COVER_GRADE}, ${world.grade}.`,
    'COMPOSITION: portrait, calm empty ground around the pieces where a title can be set later.',
    'No words, letters, watermarks, borders or frames anywhere. A real photograph with texture, never an advert or a render.',
  ].join('\n')
}

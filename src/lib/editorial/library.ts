// THE EDITORIAL LIBRARY (Chloe, 2026-12-06/07).
//
// Outfit pictures used to come from one studio recipe with a model invented
// from a line of text, so the Looks feed read as one backdrop repeated and the
// faces drifted. Chloe sent the poses and backgrounds she likes and approved a
// roster of models; every outfit picture now takes one SCENE (a pose on a
// background) and one MODEL from here, in rotation.
//
// - Scenes are HER picks, described in words and backed by our own reference
//   picture (public/editorial/scenes/<key>.jpg: a model in plain grey basics),
//   so no brand's campaign photo is ever sent with a request.
// - Models are invented people with a saved face (public/editorial/faces/<key>.jpg)
//   so each looks the same every time she appears. Her rules: a real range of
//   ethnicities including much deeper skin tones, ages 24 to 52, and UK sizes
//   6 to 10 ONLY (10 is the ceiling).
// - EVERY model reads as a real, naturally beautiful agency model (Chloe,
//   2026-12-21 and 24). Two of the first faces had hair "not done at all" and
//   several looked tired; the first remake overcorrected into carved
//   cheekbones and read as AI. So: each description says how her hair is DONE
//   and names no bone structure, and each face picture is an agency digital:
//   soft natural face, rested skin, neat hair, plain daylight. A new model
//   must meet the same bar before her key goes into FACES_MADE.
// - A model whose face picture has not been made yet is skipped by the picker
//   (see FACES_MADE), so the list can run ahead of the pictures.

export type EditorialBackground = { key: string; label: string; text: string }
export type EditorialPose = {
  key: string
  label: string
  /** The pose with no bag in it. */
  text: string
  /** Added when the outfit has a bag: where she carries it. */
  bag: string
  /** Only for outfits with a coat or jacket (hands in its pockets). */
  needsOuterwear?: boolean
}
export type EditorialScene = { key: string; bg: string; pose: string; /** Described in words only: it has no reference picture. */ words?: boolean }
export type EditorialModel = { key: string; age: number; size: 6 | 8 | 10; text: string }

export const BACKGROUNDS: Record<string, EditorialBackground> = {
  cream: {
    key: 'cream', label: 'Warm cream wall',
    text: 'a plain warm cream studio wall with a pale floor; soft directional daylight-like studio light from the left; a soft-edged shadow of the figure on the wall to the right; gentle contrast, natural true colours, fine grain',
  },
  bluegrey: {
    key: 'bluegrey', label: 'Blue-grey paper',
    text: 'a seamless blue-grey paper studio backdrop that curves into the floor with no visible floor line; soft, even, diffused light from the front; only a faint soft shadow at the feet; calm, muted, slightly cool colour',
  },
  ivory: {
    key: 'ivory', label: 'Ivory wall, high key',
    text: 'a bright HIGH-KEY set: a luminous pale ivory-grey wall (neutral, very slightly cool-green, like unbleached paper; never peach or yellow) brightest behind the figure with a soft darker vignette in the corners; a bright near-white floor with a clean floor line low in the frame; strong frontal on-axis light so the figure is evenly and brightly lit with a soft glow, and a faint soft shadow hugging the figure on the wall; deep rich blacks, a faint olive tint in the shadows, soft filmic halation, fine grain',
  },
  whiteflash: {
    key: 'whiteflash', label: 'White studio, hard flash',
    text: 'a clean bright white studio wall and bright white floor meeting in a soft floor line low in the frame, with a faint cool-pink tint in the white; bright high-key HARD direct flash from the front, crisp and clean, luminous skin, clear saturated true colours; ESSENTIAL: a large distinct hard-edged grey cast shadow of the whole figure thrown onto the wall just behind and to the right of her',
  },
  rose: {
    key: 'rose', label: 'Dusty rose backdrop',
    text: 'a seamless dusty-rose pink studio backdrop, wall and floor the same colour with a barely visible floor line; soft, flat, even frontal light; a faint soft shadow at the feet; muted filmic colour with soft contrast and fine grain',
  },
  greyflash: {
    key: 'greyflash', label: 'Grey-white studio, on-camera flash',
    text: 'a plain pale grey-white studio wall that falls off to a darker grey vignette at the edges, with a pale floor; HARD on-camera flash from directly in front, so the figure is brightly and flatly lit with glossy highlights, and a dark hard-edged shadow hugs the outline of the figure on the wall right behind her; snapshot-like, crisp, slightly cool',
  },
}

/**
 * Three outfits on one 3 WAYS look sheet have to read as one shoot, so they never take the rotation's
 * coloured walls and walking poses: one near-white set, standing still and front on.
 */
const SHEET_BACKGROUND: EditorialBackground = {
  key: 'sheet', label: 'Near-white, for look sheets',
  text: 'a seamless near-white studio (#F4F4F4), wall and floor the same tone with no floor line, no corner and no vignette; soft, bright, even light from the front, crisp and clear with true colours and deep blacks; only a faint soft shadow at her feet and nothing on the wall behind her',
}
BACKGROUNDS.sheet = SHEET_BACKGROUND
export const SHEET_SCENES: EditorialScene[] = ['straight', 'baglow', 'onepocket'].map((pose) => ({ key: `sheet-${pose}`, bg: 'sheet', pose, words: true }))

export const POSES: Record<string, EditorialPose> = {
  threequarter: {
    key: 'threequarter', label: 'Three-quarter, head in profile',
    text: 'standing with her body at a three-quarter angle to the camera, feet together, her head turned in profile looking off to the side, arms relaxed',
    bag: 'one hand holds her bag low in front of her',
  },
  straight: {
    key: 'straight', label: 'Straight on, head up',
    text: 'standing straight on to the camera, tall and still, feet together, arms relaxed down at her sides, head up, looking directly at the camera',
    bag: 'her bag is held low in one hand at her side',
  },
  hip: {
    key: 'hip', label: 'Weight on one hip, hands behind',
    text: 'standing facing the camera with her weight on one hip, one leg crossed loosely in front of the other, both hands tucked behind her back, her head turned to the side and slightly down',
    bag: 'her bag hangs from her shoulder or the crook of her arm',
  },
  walk: {
    key: 'walk', label: 'Walking in profile',
    text: 'walking from right to left across the frame in side profile at a relaxed pace, mid-stride, arms relaxed and swinging naturally, back straight, head in profile',
    bag: 'her bag is carried low in the near hand',
  },
  stride: {
    key: 'stride', label: 'Long stride in profile',
    text: 'caught mid-stride walking fast from right to left across the frame, body and head in side profile, a very long confident stride with the front leg extended and the back heel lifting, back straight, arms hanging',
    bag: 'the near hand is low, holding her bag by its handle or strap',
  },
  wide: {
    key: 'wide', label: 'Legs planted wide',
    text: 'standing in front of the wall facing the camera, legs long and planted wide apart with one foot forward, hips tilted, shoulders slightly angled, arms hanging loose, chin down, a cool detached look',
    bag: 'her bag is held low in one hand',
  },
  baglow: {
    key: 'baglow', label: 'Straight on, head tilted',
    text: 'standing straight on to the camera, feet close together, arms hanging relaxed, shoulders relaxed, her head slightly tilted, looking at the camera',
    bag: 'one hand holds her bag low at her side',
  },
  profile: {
    key: 'profile', label: 'Standing in profile, hand in pocket',
    text: 'standing still in full side profile facing right, tall and upright, the near hand at her hip or in her pocket with the elbow bent out behind her, head in profile',
    bag: 'her bag is on her shoulder, tucked under her arm',
  },
  overshoulder: {
    key: 'overshoulder', label: 'Looking back over her shoulder',
    text: 'standing turned three-quarters away from the camera, her back and side towards us, looking back over her shoulder at the camera, arms relaxed down',
    bag: 'her bag is held low in the far hand',
  },
  onepocket: {
    key: 'onepocket', label: 'Straight on, one hand in pocket',
    text: 'standing straight on to the camera, feet close together, one hand in her pocket or resting at her hip and the other arm hanging relaxed, chin level, looking at the camera',
    bag: 'her bag is on her shoulder',
  },
  coatpockets: {
    key: 'coatpockets', label: 'Both hands in coat pockets',
    text: 'standing straight on to the camera, feet close together, both hands pushed into the pockets of her coat or jacket, shoulders slightly hunched forward, chin level, looking at the camera',
    bag: 'her bag hangs from her shoulder',
    needsOuterwear: true,
  },
}

/** A scene = one pose on one background. `key` is also its reference picture's file name. */
export const SCENES: EditorialScene[] = [
  { key: 'cream-threequarter', bg: 'cream', pose: 'threequarter' },
  { key: 'cream-hip', bg: 'cream', pose: 'hip' },
  { key: 'bluegrey-straight', bg: 'bluegrey', pose: 'straight' },
  { key: 'bluegrey-walk', bg: 'bluegrey', pose: 'walk' },
  { key: 'ivory-wide', bg: 'ivory', pose: 'wide' },
  { key: 'ivory-onepocket', bg: 'ivory', pose: 'onepocket' },
  { key: 'whiteflash-stride', bg: 'whiteflash', pose: 'stride' },
  { key: 'rose-baglow', bg: 'rose', pose: 'baglow' },
  { key: 'greyflash-profile', bg: 'greyflash', pose: 'profile' },
  { key: 'greyflash-overshoulder', bg: 'greyflash', pose: 'overshoulder' },
  { key: 'greyflash-onepocket', bg: 'greyflash', pose: 'onepocket' },
  { key: 'greyflash-coatpockets', bg: 'greyflash', pose: 'coatpockets' },
]

export const MODELS: EditorialModel[] = [
  { key: 'm01', age: 27, size: 8, text: 'a Nigerian woman in her late 20s with deep brown skin and very short natural hair cropped close and sharply shaped' },
  { key: 'm02', age: 30, size: 6, text: 'a Korean woman around 30 with fair skin and a sleek, glossy chin-length black bob tucked behind her ears' },
  { key: 'm03', age: 33, size: 10, text: 'an Indian woman in her early 30s with warm brown skin and long dark hair smoothed back into a sleek low bun with a clean centre parting' },
  { key: 'm04', age: 25, size: 10, text: 'a Brazilian woman of mixed heritage in her mid 20s with light brown skin, freckles and shoulder-length dark curls, defined and glossy' },
  { key: 'm05', age: 38, size: 10, text: 'a Scandinavian woman in her late 30s with pale skin and straight ash-blonde hair, smooth and glossy, tucked behind her ears' },
  { key: 'm06', age: 24, size: 8, text: 'an Ethiopian woman in her mid 20s with deep bronze skin and long fine braids pulled neatly back off her face' },
  { key: 'm07', age: 35, size: 10, text: 'a Lebanese woman in her mid 30s with olive skin, strong brows and dark shoulder-length hair in smooth polished waves' },
  { key: 'm08', age: 28, size: 8, text: 'a Japanese woman in her late 20s with light skin and long straight glossy black hair with a clean centre parting' },
  { key: 'm09', age: 43, size: 8, text: 'an Irish woman in her early 40s with fair freckled skin and auburn hair in a sleek low ponytail' },
  { key: 'm10', age: 32, size: 10, text: 'an Afro-Caribbean woman in her early 30s with medium-deep brown skin and hair slicked back into a tight polished bun' },
  { key: 'm11', age: 29, size: 10, text: 'a Mexican woman in her late 20s with tan skin and dark brown hair in a sleek centre-parted low bun' },
  { key: 'm12', age: 52, size: 10, text: 'a woman of mixed Black and European heritage in her early 50s with light brown skin and short natural curls with silver in them, neatly shaped' },
  { key: 'm13', age: 26, size: 8, text: 'a South Sudanese woman in her mid 20s with very deep ebony-black skin, a long neck and a closely shaved head' },
  { key: 'm14', age: 34, size: 8, text: 'a Senegalese woman in her mid 30s with very dark deep-brown skin and a short rounded natural afro, neatly shaped' },
  { key: 'm15', age: 45, size: 10, text: 'a Ghanaian woman in her mid 40s with dark brown skin and shoulder-length twists pulled neatly back off her face' },
  { key: 'm16', age: 31, size: 10, text: 'a Tamil Sri Lankan woman in her early 30s with deep dark-brown skin and long black hair smoothed into a sleek low plait' },
  { key: 'm17', age: 29, size: 6, text: 'a Jamaican woman in her late 20s with dark brown skin and natural hair gathered into a neat high puff, edges smooth' },
  { key: 'm18', age: 52, size: 8, text: 'a Kenyan woman in her early 50s with very dark skin and very short silver-grey natural hair, sharply cropped' },
  { key: 'm19', age: 38, size: 10, text: 'a Black British woman of Nigerian heritage in her late 30s with dark deep-brown skin and long neat locs tied smoothly back' },
  { key: 'm20', age: 36, size: 8, text: 'a Filipina woman in her mid 30s with tan skin and long dark hair, smooth and glossy, worn behind her shoulders' },
  { key: 'm21', age: 47, size: 10, text: 'a Chinese woman in her late 40s with light skin and sleek shoulder-length black hair' },
  { key: 'm22', age: 40, size: 8, text: 'a Persian woman around 40 with olive skin, strong dark brows and dark hair in a sleek low bun' },
  { key: 'm23', age: 29, size: 8, text: 'a Swedish woman in her late 20s with fair skin and long straight pale-blonde hair, smooth and glossy, with a clean centre parting' },
  { key: 'm24', age: 44, size: 10, text: 'a Danish woman in her mid 40s with fair skin and a dark-blonde chin-length bob, blow-dried smooth and sharp' },
  { key: 'm25', age: 33, size: 8, text: 'a French woman in her early 30s with fair skin and shoulder-length brunette hair, blow-dried smooth, with a soft polished fringe' },
  { key: 'm26', age: 48, size: 10, text: 'a French woman in her late 40s with light skin and a sleek collar-length dark-blonde bob, blow-dried smooth and tucked neatly behind her ears' },
  { key: 'm27', age: 36, size: 6, text: 'a Norwegian woman in her mid 30s with pale freckled skin and strawberry-blonde hair pulled back into a sleek, glossy low bun with a clean centre parting' },
]

/**
 * Models whose face picture exists in public/editorial/faces. Only these are
 * cast, so a model can be added to the list above before her picture is made:
 * add her key here when the picture goes in. All 27 are made (2026-12-08).
 */
export const FACES_MADE = new Set(MODELS.map((m) => m.key))

/** How each size is described to the picture model. UK 10 is the ceiling (Chloe, 2026-12-07). */
export const BODY_FOR_SIZE: Record<number, string> = {
  6: 'UK dress size 6: a slender, narrow frame',
  8: 'UK dress size 8: a slim frame',
  10: 'UK dress size 10: a slim-to-average frame with natural proportions',
}

export type EditorialCast = { scene: EditorialScene; model: EditorialModel }
/** What an earlier picture used, read back from a look's shoot_history. */
export type PastCast = { scene?: string | null; model?: string | null }

const OUTERWEAR = /coat|jacket|blazer|trench|parka|gilet|cape|mac\b|anorak|bomber/i
const BAG = /bag|tote|clutch|pouch|purse|backpack|satchel/i

export function outfitHasOuterwear(items: { item_type?: string | null; slot?: string | null; product_name?: string | null }[]): boolean {
  return items.some((it) => OUTERWEAR.test(`${it.item_type ?? ''} ${it.slot ?? ''}`) || OUTERWEAR.test(it.product_name ?? ''))
}
export function outfitHasBag(items: { item_type?: string | null; slot?: string | null; product_name?: string | null }[]): boolean {
  return items.some((it) => BAG.test(`${it.item_type ?? ''} ${it.slot ?? ''}`))
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** A fixed shuffle: the same seed always gives the same order. */
function shuffled<T extends { key: string }>(list: T[], seed: string): T[] {
  return [...list].sort((a, b) => hash(seed + a.key) - hash(seed + b.key))
}

/**
 * Choose the scene and the model for one outfit picture.
 *
 * ROTATION: nothing she has seen lately comes straight back. The last 5 scenes,
 * the last 2 backgrounds and the last 10 models (newest first in `recent`) are
 * held out; when that leaves nothing, the holds are relaxed oldest first.
 * `offset` separates looks shot side by side in one batch, which cannot see
 * each other's choices: look 0 takes the first candidate, look 1 the second.
 */
export function pickCast(
  recent: PastCast[],
  items: { item_type?: string | null; slot?: string | null; product_name?: string | null }[],
  opts: { seed: string; offset?: number },
): EditorialCast {
  const offset = opts.offset ?? 0
  const outer = outfitHasOuterwear(items)
  const eligible = SCENES.filter((s) => outer || !POSES[s.pose].needsOuterwear)

  const pastScenes = recent.map((r) => r.scene).filter(Boolean) as string[]
  const pastBgs = pastScenes.map((k) => SCENES.find((s) => s.key === k)?.bg).filter(Boolean) as string[]
  let scenes: EditorialScene[] = []
  for (const [holdScenes, holdBgs] of [[5, 2], [3, 1], [1, 0], [0, 0]] as const) {
    const usedScenes = new Set(pastScenes.slice(0, holdScenes))
    const usedBgs = new Set(pastBgs.slice(0, holdBgs))
    scenes = eligible.filter((s) => !usedScenes.has(s.key) && !usedBgs.has(s.bg))
    if (scenes.length > offset || (holdScenes === 0 && scenes.length)) break
  }
  const scene = shuffled(scenes, opts.seed)[offset % scenes.length]

  const roster = MODELS.filter((m) => FACES_MADE.has(m.key))
  const pastModels = recent.map((r) => r.model).filter(Boolean) as string[]
  let models: EditorialModel[] = []
  for (const hold of [10, 6, 3, 0]) {
    const used = new Set(pastModels.slice(0, hold))
    models = roster.filter((m) => !used.has(m.key))
    if (models.length > offset || (hold === 0 && models.length)) break
  }
  const model = shuffled(models, opts.seed)[offset % models.length]
  return { scene, model }
}

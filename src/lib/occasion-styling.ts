// AN OUTFIT FOR AN OCCASION, ROUND A PIECE — the occasion recipes used to dress one hero piece.
//
// Chloe, 2026-12-24 (one piece styled three ways): "an option as like the occasions for each
// outfit which might help you with building the outfits".
//
// The recipes (lib/occasion-recipes) say what each role of an occasion is made of. Here they
// narrow what the hero may be worn with, and lean the shortlist to what is most right; the
// Review recipe still composes the look and every house rule still holds. THE OFFICE and THE
// WEEKEND are kept here, not among the member recipes: "work" and "weekend" are words members
// use in searches about something else.
//
// Pure: no I/O.

import { slotForItemType } from '@/lib/composer'
import { fitsSection, neverReason, readOccasion, sectionScore, warmthForMonth, type OccasionModifiers, type RecipeNevers, type RecipePiece, type RecipeSection } from '@/lib/occasion-recipes'

export interface OccasionStyling { label: string; sections: RecipeSection[]; never: Required<RecipeNevers>; modifiers?: OccasionModifiers }

const S = (key: string, types: string[], more: Partial<RecipeSection> = {}): RecipeSection => ({ key, title: '', line: '', types, ...more })
const NEVER_ALWAYS = ['legging', 'leggings', 'jogger', 'joggers', 'hoodie', 'sweatshirt', 'sweatpants', 'tracksuit', 'fuchsia', 'neon', 'slogan', 'pyjama', 'swim', 'bikini', 'men', 'mens']
const NEVER_WINTER = ['linen', 'raffia', 'straw', 'espadrille', 'crochet', 'broderie', 'seersucker', 'gingham', 'resort']
const NEVER_SUMMER = ['velvet', 'tweed', 'shearling', 'mohair', 'chunky', 'roll neck', 'turtleneck', 'corduroy', 'quilted', 'thermal']
const PARTY_WORDS = ['sequin', 'sequinned', 'crystal', 'embellished', 'beaded', 'feather', 'glitter', 'metallic', 'lame', 'sheer', 'corset', 'backless', 'satin platform']

const OWN: Record<string, { sections: RecipeSection[]; words: string[]; types: string[] }> = {
  'THE OFFICE': {
    sections: [
      S('top', ['shirt', 'blouse', 'knitwear'], { words: ['poplin', 'cotton', 'silk', 'crisp', 'shirt', 'cashmere', 'merino', 'fine'], colours: ['white', 'cream', 'blue', 'navy', 'grey', 'black'], plain: true }),
      S('bottom', ['trousers', 'skirt'], { words: ['tailored', 'wool', 'pleated', 'pencil', 'wide leg', 'crepe'] }),
      S('shoe', ['flat', 'heel', 'boot'], { words: ['loafer', 'pump', 'slingback', 'kitten', 'leather', 'pointed', 'ballet'] }),
      S('bag', ['tote', 'structured_bag', 'shoulder_bag'], { words: ['tote', 'leather', 'top handle', 'large'] }),
      S('coat', ['blazer', 'coat', 'trench'], { words: ['tailored', 'wool', 'long'] }),
    ],
    words: PARTY_WORDS, types: ['sneaker', 'shorts', 'corset', 'clutch', 'sandal'],
  },
  'THE WEEKEND': {
    sections: [
      S('top', ['knitwear', 't-shirt', 'shirt'], { words: ['knit', 'jumper', 'cashmere', 'wool', 'cotton', 'stripe', 'striped', 'denim', 'oversized'], plain: true }),
      S('bottom', ['jeans', 'trousers', 'skirt'], { words: ['denim', 'straight', 'wide leg', 'cotton', 'cord'] }),
      S('shoe', ['boot', 'flat', 'sneaker'], { words: ['ankle', 'loafer', 'suede', 'leather', 'ballet', 'trainer', 'sneaker'] }),
      S('bag', ['shoulder_bag', 'crossbody', 'tote'], { words: ['suede', 'crossbody', 'slouchy', 'hobo', 'leather'] }),
      S('coat', ['coat', 'jacket', 'trench'], { words: ['wool', 'suede', 'leather'] }),
    ],
    words: [...PARTY_WORDS, 'stiletto', 'evening'], types: ['clutch', 'heel', 'corset'],
  },
}

/** What to call an occasion on the picture: short, capitals. */
export const occasionLabel = (s: string) => s.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 24)

/** The occasion as roles and nevers, or null when MYRA has no recipe for it. */
export function stylingFor(occasion: string, now = new Date()): OccasionStyling | null {
  const label = occasionLabel(occasion)
  if (!label) return null
  const own = OWN[label] ?? OWN[`THE ${label}`] ?? (/\b(office|work|desk|meeting)\b/i.test(label) && !/part(y|ies)|drinks/i.test(label) ? OWN['THE OFFICE'] : /\bweekend\b/i.test(label) && !/country|cotswold/i.test(label) ? OWN['THE WEEKEND'] : null)
  if (own) {
    const cold = warmthForMonth(now.getMonth() + 1) === 'cold'
    return { label, sections: own.sections, never: { types: own.types, words: [...NEVER_ALWAYS, ...own.words, ...(cold ? NEVER_WINTER : NEVER_SUMMER)], colours: [] } }
  }
  // "With the girls" is how it reads on the picture; the recipe knows it as drinks with the girls.
  const r = readOccasion(label, { now }) ?? (/\bgirls\b/i.test(label) ? readOccasion('drinks with the girls', { now }) : null)
  return r ? { label, sections: r.sections, never: r.never, modifiers: r.modifiers } : null
}

/** The recipes her own asks are held to when MYRA composes for her. Others are read by Browse and Events only. */
const HELD_ASKS = new Set(['beach'])

/**
 * The occasion in a member's ask ("A holiday · Day · somewhere hot · Beach"),
 * for the composer. The composer only knew "travel" and "hot", so the beach
 * itself was lost on the way (Chloe, 2026-12-29).
 */
export function stylingForAsk(words: string | null | undefined): OccasionStyling | null {
  const r = readOccasion(words ?? '')
  return r && HELD_ASKS.has(r.recipe.key) ? { label: r.recipe.title, sections: r.sections, never: r.never, modifiers: r.modifiers } : null
}

/** The same, said to MYRA's eye, so it judges the look for where it will be worn. */
export function askBriefForEye(o: OccasionStyling | null): string | undefined {
  if (!o) return undefined
  return `She asked for this outfit for: ${o.label}. Judge it for that place. A look she could not sensibly wear there (city, office or evening clothes at the beach, a heel on sand) clashes, however well the pieces go together. So does a look whose shoe photo shows something that is not a shoe.`
}

const slotOf = (type: unknown) => slotForItemType(String(type ?? '') as never) as string
/** Filed as a shoe, a bag or a top, and by its own name not one: "Tailored Daddy Bootcut Pants", a phone pouch, "Oriana knitted skirt", "Aurelie Abito Canotta" (abito: a dress). */
export function misfiled(it: RecipePiece): boolean {
  const name = String(it.product_name ?? '')
  if (slotOf(it.item_type) === 'shoe') return /\b(pants?|trousers?|jeans|skirt|dress|shirt|socks?|tights)\b/i.test(name)
  // A BODE beret was worn as a top on three Dries skirts (2026-12-25).
  if (slotOf(it.item_type) !== 'accessory' && /\b(beret|beanie|bonnet|headband|balaclava|mittens?|gloves|bucket hat)\b/i.test(name)) return true
  if (slotOf(it.item_type) === 'top') return /\b(skirt|gonna|jupe|abito|robe|vestido|(?<!shirt[- ])dress(?! shirt)|gown|jumpsuit|trousers?)\b/i.test(name) && !/\b(with|over) (a )?(skirt|dress|trousers?)\b/i.test(name)
  return slotOf(it.item_type) === 'bag' && /\b(phone|card ?holder|wallet|purse strap|key ?ring|charm)\b/i.test(name)
}
/** The occasion's roles for the place this piece would fill. */
const rolesFor = (it: RecipePiece, o: OccasionStyling) => o.sections.filter((s) => s.types.some((t) => slotOf(t) === slotOf(it.item_type)))

/**
 * May this piece stand beside the hero for the occasion?
 *   strict  it fits one of the occasion's roles for its place, cloth, colour and all;
 *   types   it is the right kind of thing (a heel, a clutch), whatever its cloth;
 *   nevers  only what is plainly wrong for it is kept out.
 * A place the occasion says nothing about is free, but for the nevers.
 */
export type Hold = 'strict' | 'types' | 'nevers'
export function suitsOccasion(it: RecipePiece, o: OccasionStyling, hold: Hold): boolean {
  if (neverReason(it, o.never) || misfiled(it)) return false
  if (hold === 'nevers') return true
  const roles = rolesFor(it, o)
  if (!roles.length) return true
  return roles.some((s) => (hold === 'strict' ? fitsSection(it, s) : s.types.includes(String(it.item_type ?? ''))))
}

/** How far the shortlist leans to it: small beside the colour and shape match, enough to break a tie. */
export function occasionPull(it: RecipePiece, o: OccasionStyling): number {
  const best = Math.max(0, ...rolesFor(it, o).filter((s) => fitsSection(it, s)).map((s) => sectionScore(it, s, o.modifiers)))
  return Math.min(0.15, best * 0.15)
}

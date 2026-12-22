// BRAND WORLDS FOR OUTFIT REVIEW PROJECTS.
//
// The worlds ARE the onboarding brand groups (src/app/onboarding/
// brand-groups.ts) — the same list a member picks from and the composer's
// brand families are keyed on. No second list: this file only says which of
// them can start a project (the ones that dress a whole look) and how a
// world is written into a project's brief.
//
// Pure data, safe in a client component (the PROJECTS strip draws the chips).

import { BRAND_GROUPS, type BrandGroup } from '@/app/onboarding/brand-groups'

// Bags, shoes, jewellery and hats finish a look rather than start one;
// second-hand and rental are where a piece comes from, not a style.
const NOT_A_PROJECT_WORLD = new Set(['finish', 'shoes', 'jewellery', 'hats', 'preloved', 'rental'])

/** The worlds a project can be started from, in the onboarding order. */
export const PROJECT_WORLDS: BrandGroup[] = BRAND_GROUPS.filter((g) => !NOT_A_PROJECT_WORLD.has(g.key))

export function projectWorld(key: string | null | undefined): BrandGroup | null {
  return PROJECT_WORLDS.find((g) => g.key === key) ?? null
}

const WORLD_PREFIX = /^\s*world\s*:\s*(.+?)\s*$/i
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** How a tapped world is kept on the project: "World: The minimalists". */
export function worldBrief(g: BrandGroup): string {
  return `World: ${g.name}`
}

/** The world a brief was started from ("World: The minimalists"), else null. */
export function worldOfBrief(brief: string | null | undefined): BrandGroup | null {
  const m = WORLD_PREFIX.exec(brief ?? '')
  if (!m) return null
  const want = plain(m[1])
  return PROJECT_WORLDS.find((g) => plain(g.name) === want || g.key === want.replace(/ /g, '_')) ?? null
}

// How she says a world when she types it rather than taps it.
const ALSO_CALLED: Record<string, string[]> = {
  quiet_luxury: ['minimalist', 'quiet luxury'],
  scandi: ['scandinavian'],
  parisian: ['french girl'],
}
const SMALL_WORDS = new Set(['the', 'and', 'of'])

/**
 * The worlds named in a typed brief ("outfits for the minimalists"), one
 * typo a word allowed. `sameWord` is the caller's typo test, so this file
 * stays free of the search dictionaries.
 */
export function worldsNamedIn(text: string, sameWord: (token: string, word: string) => boolean): BrandGroup[] {
  const tokens = plain(text).split(' ').filter(Boolean)
  const says = (phrase: string) => {
    const words = plain(phrase).split(' ').filter((w) => w && !SMALL_WORDS.has(w))
    if (words.length === 0) return false
    for (let i = 0; i + words.length <= tokens.length; i++) {
      if (words.every((w, k) => sameWord(tokens[i + k], w))) return true
    }
    return false
  }
  return PROJECT_WORLDS.filter((g) => [g.name, ...(ALSO_CALLED[g.key] ?? [])].some(says))
}

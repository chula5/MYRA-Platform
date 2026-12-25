// INSTAGRAM STUDIO — A RUN OF POSTS: one theme carried across five posts.
//
// Chloe, 2026-12-24: "these are great singular ideas but a lot of grids that look coherent
// might do like 5 posts across a theme… would want a variety of the style of posts but it
// needs to be coherent."
//
// Coherent: the five are made from one theme's photographs (one project, so the same light,
// the same models, the same pieces coming back) and their words are written together, as five
// lines of one thought. Varied: each post has a part to play and its own kind of template, so
// no two tiles in the row look alike:
//
//   1 THE OPENER     one photograph with the theme's title on it
//   2 THE LOOKS      several looks on one picture (four, five or six)
//   3 SHOP THE LOOK  one look beside its pieces, with brand and price
//   4 THE PIECE      the one piece the theme turns on, by itself
//   5 THE LOOKBOOK   a carousel, a slide for each look
//
// Each part leads with a different look, so the row never opens twice on the same picture.
// She can change any part's template for another that plays the same part, change its words,
// or leave a part out. Nothing is made until she presses.
//
// No server code here: the page works out a part's picture the same way the server does.

import { cleanLayout, layoutDef, layoutFewest, layoutPicked, pieceLine, type LayoutId, type PostLayout } from './layouts'

export type SeriesRole = 'opener' | 'looks' | 'shop' | 'piece' | 'lookbook'

export interface SeriesPiece { item_id: string; image_url: string; name: string; brand: string | null; price: string; slot: string }
/** One look of the theme's project: its photograph and what is in it. */
export interface SeriesLook { lookId: string; url: string; pieces: SeriesPiece[] }

export interface SeriesPart {
  role: SeriesRole
  /** What it is called on the page. */
  label: string
  /** What it shows, in a line. */
  about: string
  /** The templates that can play this part, the first that fits the photographs is taken. */
  layouts: LayoutId[]
}

export const SERIES_PARTS: SeriesPart[] = [
  { role: 'opener', label: 'THE OPENER', about: 'One photograph with the theme\u2019s title on it', layouts: ['photo', 'card', 'logo-soft'] },
  { role: 'looks', label: 'THE LOOKS', about: 'Several looks on one picture', layouts: ['six', 'edit-five', 'four', 'hero-four', 'fold-out', 'four-captions', 'halves', 'polaroid'] },
  { role: 'shop', label: 'SHOP THE LOOK', about: 'One look beside its pieces, with brand and price', layouts: ['shop-look'] },
  { role: 'piece', label: 'THE PIECE', about: 'The one piece the theme turns on', layouts: ['binder', 'prints', 'card'] },
  { role: 'lookbook', label: 'THE LOOKBOOK', about: 'A carousel, a slide for each look', layouts: ['across', 'logo-big', 'logo-four'] },
]
export const seriesPart = (role: SeriesRole) => SERIES_PARTS.find((p) => p.role === role)!

export interface SeriesPost {
  role: SeriesRole
  layout: LayoutId
  /** Null for a line the template does not print. */
  kicker: string | null
  title: string | null
  /** Left out of the run. */
  off?: boolean
}

export interface SeriesPlan {
  /** Null when the run is made from an Outfit Review project that is not a theme. */
  themeId: string | null
  title: string
  /** One line on what ties the five together. */
  thread: string | null
  posts: SeriesPost[]
  looks: SeriesLook[]
  /** The theme's Outfit Review project; null until MAKE OUTFITS has been pressed. */
  projectId: string | null
  /** Looks picked whose photographs are still being taken. */
  waiting: number
}

/** The most slides a lookbook takes: enough to turn through, short of Instagram's limit. */
const LOOKBOOK_MOST = 8
/** A carousel of one slide is not a lookbook. */
const LOOKBOOK_FEWEST = 2

/** How many looks a template needs before it is worth making in a run. */
export function seriesNeeds(id: LayoutId): number {
  const def = layoutDef(id)
  if (!def) return 99
  return def.each ? LOOKBOOK_FEWEST : layoutFewest(def, 'logo')
}

/** The template a part takes with this many looks: the first of its list that fits, else its first. */
export function seriesLayoutFor(role: SeriesRole, looks: number): LayoutId {
  const list = seriesPart(role).layouts.filter((id) => layoutDef(id)?.live)
  return list.find((id) => seriesNeeds(id) <= looks) ?? list[0]
}

/** Which of a template's two lines the run writes: the others keep what the template sets itself. */
export function seriesLines(id: LayoutId): { kicker: boolean; title: boolean } {
  switch (id) {
    // These print the pieces, the logo or their own numbering: no line of the run's.
    case 'shop-look': case 'logo-soft': case 'logo-big': case 'logo-four': case 'four-captions': return { kicker: false, title: false }
    // One line only: the binder's small line is the piece's price, the lookbook's is the season.
    case 'binder': case 'across': case 'polaroid': return { kicker: false, title: true }
    default: return { kicker: true, title: true }
  }
}

/** A part's place in the row: each leads with a different look. */
const leadOf = (role: SeriesRole) => SERIES_PARTS.findIndex((p) => p.role === role)

export interface SeriesBuilt {
  /** The picture as it will be drawn (a lookbook's first slide). */
  layout: PostLayout
  /** What createLayoutPost is given. */
  words: { layout: LayoutId; kicker?: string | null; title?: string }
  photos: { lookId: string; url: string }[]
  pieceIds: string[]
  slides: number
}

/** A part as it would be made from these looks; null when there are too few. */
export function buildSeriesPost(post: SeriesPost, looks: SeriesLook[], lines = seriesLines(post.layout)): SeriesBuilt | null {
  const def = layoutDef(post.layout)
  if (!def?.live || looks.length < seriesNeeds(post.layout)) return null
  const from = leadOf(post.role) % looks.length
  const turned = [...looks.slice(from), ...looks.slice(0, from)]
  // A template of pieces takes them from one look's photograph; four prints are four views of one look.
  const takes = def.each ? Math.min(turned.length, LOOKBOOK_MOST) : def.pieces || post.layout === 'prints' ? 1 : Math.min(turned.length, def.photos)
  const chosen = turned.slice(0, takes)
  const words: SeriesBuilt['words'] = { layout: post.layout, ...(lines.kicker ? { kicker: post.kicker } : {}), ...(lines.title && post.title ? { title: post.title } : {}) }
  // The piece the look was built around stands for the theme.
  const anchor = chosen[0].pieces.find((p) => p.slot === 'anchor') ?? chosen[0].pieces[0]
  const pieceIds = def.pieces === 1 && anchor ? [anchor.item_id] : []
  const layout = cleanLayout({
    ...words,
    photos: (def.each ? chosen.slice(0, 1) : chosen).map((l) => l.url),
    pieces: def.pieces ? layoutPicked(def, chosen[0].pieces, pieceIds) : [],
    ...(def.names ? { captions: [pieceLine(chosen[0].pieces)] } : {}),
  })
  if (def.pieces && !layout.pieces.length) return null
  return { layout, words, photos: chosen.map((l) => ({ lookId: l.lookId, url: l.url })), pieceIds, slides: def.each ? chosen.length : 1 }
}

/** What a part still waits for, in her words; null when it can be made. */
export function seriesWaits(post: SeriesPost, looks: SeriesLook[]): string | null {
  if (buildSeriesPost(post, looks)) return null
  const needs = seriesNeeds(post.layout)
  if (looks.length < needs) return `NEEDS ${needs} LOOK${needs === 1 ? '' : 'S'} PHOTOGRAPHED${looks.length ? ` · ${looks.length} SO FAR` : ''}`
  return 'ITS LOOK HAS NO PIECE WITH A PICTURE'
}

/** The words a part carries when none have been written for it. */
export function seriesDefaultWords(role: SeriesRole, theme: { title: string; kicker: string | null }): { kicker: string | null; title: string | null } {
  const title = theme.title.toUpperCase()
  switch (role) {
    case 'opener': return { kicker: theme.kicker ?? 'THE EDIT', title }
    case 'looks': return { kicker: title, title: 'HOW TO WEAR IT' }
    case 'shop': return { kicker: null, title: null }
    case 'piece': return { kicker: null, title: 'THE ONE TO KNOW' }
    case 'lookbook': return { kicker: null, title: 'THE EDIT' }
  }
}

/** The run as it stands before anything is written: every part on the template that fits. */
export function startSeries(theme: { title: string; kicker: string | null }, looks: number): SeriesPost[] {
  return SERIES_PARTS.map((p) => ({ role: p.role, layout: seriesLayoutFor(p.role, looks), ...seriesDefaultWords(p.role, theme) }))
}

export const SERIES_TITLE_MAX = 30
export const SERIES_KICKER_MAX = 26

// ── A SERIES: one idea with a name, carried across posts that each have their own subject ──
//
// Chloe, 2026-12-24: "it's like a series though, so an overarching… getting prepared for
// Christmas, or the lead up to NYE. Someone just did Vintagemas, a series of vintage outfits
// before Christmas… you don't want them all to be the same."
//
// How accounts that run series plan them (read 2026-12-24: Later, Buffer, Sprout Social and
// others on a "signature series"): a series has a short NAME of two to four words; a PREMISE
// (why anyone follows it); one thing that stays THE SAME on every post, so it is recognised in
// the grid (here: the name and the number on the cover, in the same place); and one thing
// that CHANGES each time (here: the outfits, and the kind of post). The ones tied to a date
// have a start and an end and go out one a day; all its posts are planned before the first.
//
// So a run (above) is one subject shown five ways, and a series is one idea across several
// subjects: each post takes its photographs from a different theme or Outfit Review project.

/** Where a post of a series takes its outfits from: a theme, or an Outfit Review project. */
export interface SeriesSubject { projectId: string | null; themeId: string | null; title: string; /** Looks photographed, when the series was last read. */ photos: number }

export interface SeriesEpisode {
  key: string
  subject: SeriesSubject
  role: SeriesRole
  layout: LayoutId
  /** Her own small line; null for the series' own ("THE COUNTDOWN · 2 OF 5"). */
  kicker: string | null
  title: string | null
  off?: boolean
}

export interface SeriesIdea {
  id: string
  /** Two to four words, as it is printed on every cover. */
  name: string
  premise: string
  /** What stays the same on every post, and what changes. */
  same: string
  changes: string
  /** When it goes out: "27 to 31 December, one a day". */
  when: string
  episodes: SeriesEpisode[]
}

export const SERIES_NAME_MAX = 18
export const SERIES_EPISODES_MOST = 7

/** The templates a post of a series takes, by the part it plays: the ones that print the series' line come first. */
const ARC_LAYOUTS: Record<SeriesRole, LayoutId[]> = {
  opener: ['photo', 'card'],
  looks: ['four', 'six', 'edit-five', 'hero-four', 'fold-out', 'halves'],
  shop: ['shop-look'],
  piece: ['card', 'prints', 'binder'],
  lookbook: ['across', 'logo-big'],
}
export const arcLayouts = (role: SeriesRole) => ARC_LAYOUTS[role].filter((id) => layoutDef(id)?.live)
/** The template a post of a series takes with this many looks. */
export function arcLayoutFor(role: SeriesRole, looks: number): LayoutId {
  const list = arcLayouts(role)
  return list.find((id) => seriesNeeds(id) <= looks) ?? list[0]
}
/** What a part is called in a series: what it shows, since none of them is "the" opener of one subject. */
export const ARC_LABEL: Record<SeriesRole, string> = { opener: 'ONE LOOK', looks: 'SEVERAL LOOKS', shop: 'SHOP THE LOOK', piece: 'A CLOSER LOOK', lookbook: 'A CAROUSEL' }

/** Which lines a post of a series prints. The series' line goes wherever a template has room for a small one:
 *  the carousel's foot (in place of the season) and the strip above shop the look. */
export function arcLines(id: LayoutId): { kicker: boolean; title: boolean } {
  if (id === 'across') return { kicker: true, title: true }
  if (id === 'shop-look') return { kicker: true, title: false }
  return seriesLines(id)
}

/** The series' own line on a cover: its name and where this post comes in it. */
export function seriesLine(name: string, at: number, of: number): string {
  const full = `${name} · ${at} OF ${of}`
  if (full.length <= SERIES_KICKER_MAX) return full
  const short = `${name} · ${at}/${of}`
  return short.length <= SERIES_KICKER_MAX ? short : `PART ${at} OF ${of}`
}

/** A series' posts as they would be made: each from its own subject's looks, numbered among the ones kept. */
export function buildSeries(idea: SeriesIdea, looksOf: (s: SeriesSubject) => SeriesLook[]): { episode: SeriesEpisode; line: string; built: SeriesBuilt | null; waits: string | null }[] {
  const on = idea.episodes.filter((e) => !e.off)
  return idea.episodes.map((episode) => {
    const at = on.indexOf(episode) + 1
    const line = seriesLine(idea.name, at || 1, on.length || 1)
    if (episode.off) return { episode, line, built: null, waits: null }
    const post: SeriesPost = { role: episode.role, layout: episode.layout, kicker: episode.kicker || line, title: episode.title }
    const looks = looksOf(episode.subject)
    const built = buildSeriesPost(post, looks, arcLines(episode.layout))
    const waits = built ? null : !looks.length ? (episode.subject.projectId ? 'NO PHOTOGRAPHS YET' : 'NEEDS OUTFITS') : seriesWaits(post, looks)
    return { episode, line, built, waits }
  })
}

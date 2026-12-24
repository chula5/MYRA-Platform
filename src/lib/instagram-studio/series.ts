// INSTAGRAM STUDIO — A RUN OF POSTS, the server's side (the plan itself is series-plan.ts).
//
// planSeries   reads the theme and its project's photographs and lays out the five parts; the
//              words of the five are written together by Claude, as one thought said five
//              ways, from the theme, the date and what is really in the looks.
// makeSeries   makes the parts she kept as drafts, in posting order, each through the same
//              door as any ready template (createLayoutPost), so a draft from a run is an
//              ordinary draft: its words, photographs and cover can all still be changed.
// Nothing here photographs anything or touches Outfit Review.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase-server'
import { listProjectPhotos } from '@/lib/review-photos'
import { seasonalIdeas } from './ideas'
import { layoutDef, seasonNow, type LayoutId } from './layouts'
import { SERIES_KICKER_MAX, SERIES_PARTS, SERIES_TITLE_MAX, buildSeriesPost, seriesLines, seriesPart, startSeries, type SeriesLook, type SeriesPlan, type SeriesPost, type SeriesRole } from './series-plan'
import { createLayoutPost } from './store'

const MODEL = 'claude-sonnet-5-5'
const db = () => createAdminClient() as any
/** Looks a run draws on: enough for the fullest template and a lookbook, no more. */
const LOOKS_MOST = 10

/** What a run is about: a theme from the THEMES tab, or an Outfit Review project that already has photographs. */
interface Theme { theme_id: string | null; title: string; /** False for a project: its name is a request to the stylists, not a coverline. */ titled: boolean; kicker: string | null; brief: string; angle: string | null; project_id: string | null }
export interface SeriesOf { themeId?: string; projectId?: string }

const plain = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

async function themeOf(of: SeriesOf): Promise<Theme | null> {
  if (of.themeId) {
    const { data } = await db().from('instagram_theme').select('theme_id, title, kicker, brief, angle, project_id').eq('theme_id', of.themeId).maybeSingle()
    return data ? { ...(data as Omit<Theme, 'titled'>), titled: true } : null
  }
  if (!of.projectId) return null
  const { data } = await db().from('review_project').select('project_id, title, brief').eq('project_id', of.projectId).maybeSingle()
  if (!data) return null
  const title = plain(data.title) || 'Untitled'
  return { theme_id: null, title, titled: false, kicker: 'THE EDIT', brief: plain(data.brief) || title, angle: null, project_id: String(data.project_id) }
}

/** The project's looks, one photograph each (the newest take), in the order they were picked. */
async function looksOf(projectId: string | null): Promise<{ looks: SeriesLook[]; waiting: number }> {
  if (!projectId) return { looks: [], waiting: 0 }
  const { groups } = await listProjectPhotos()
  const group = groups.find((g) => g.projectId === projectId)
  if (!group) return { looks: [], waiting: 0 }
  const seen = new Set<string>()
  const photos = group.photos.filter((p) => !p.refused && !seen.has(p.lookId) && seen.add(p.lookId)).reverse()
  const { count } = await db().from('review_project_look').select('look_id', { count: 'exact', head: true }).eq('project_id', projectId).eq('decision', 'picked').in('shoot_status', ['queued', 'running'])
  return { looks: photos.slice(0, LOOKS_MOST).map((p) => ({ lookId: p.lookId, url: p.url, pieces: p.pieces })), waiting: count ?? 0 }
}

const WRITER = `You write the words on a run of five Instagram posts for MYRA (always in capitals: MYRA), a private styling service that posts complete outfits, every piece already sourced. You write as Chloe, its founder: a sharp fashion editor. Declarative, confident, a little dry. British spelling.

The five posts carry ONE theme across a row of the grid. Each post is a different kind of picture, and each has a part to play. Your words must make the five read as one thought said five ways: someone who sees the row should know at once they belong together, and no two should say the same thing.

How to make them belong together:
- The opener carries the theme's own title. Keep it as given unless it cannot fit. When you are told the run has no title yet, write the opener's title yourself: the coverline for the whole run.
- The others each take ONE angle on the theme and none repeats another: how to wear it, the piece that makes it, what it costs or where it is worn, the detail to notice, the reason now.
- Share a register, not a formula: do not start every title with the same word, and do not number them.
- Never count the looks in the words (no SIX WAYS, EIGHT LOOKS): she may change how many a post shows.
- Name a garment, cloth, colour or label only if it is in the pieces listed.
- The date matters only where these looks would truly be worn for it.
- Never: elevated, timeless, effortless, sustainable, curated, chic, must-have, staple, obsessed, vibes, slay, quiet luxury, AI. No exclamation marks, question marks, hashtags, emoji, quotation marks or prices.

Each line is in capitals. A "title" is a coverline of two to four words, at most ${SERIES_TITLE_MAX} characters. A "kicker" is the small line under it (read after the title, so it never leads into it), at most ${SERIES_KICKER_MAX} characters, and reads as one thought with its title (THE EDIT, HOW TO WEAR, THE DETAIL, THE COLOUR, a month, a day, the season with its year). You are told which lines each post prints: write only those.

Also write "thread": one plain sentence, sentence case, at most 120 characters, saying what ties the five together (for Chloe, not for the posts).

Reply with JSON only: {"thread":"…","posts":{"opener":{"kicker":"…","title":"…"},"looks":{"kicker":"…","title":"…"},"piece":{"title":"…"},"lookbook":{"title":"…"}}}`

const coverWords = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, ' ').replace(/[^A-Za-z0-9À-ÿ'’&,.\- ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max).trim() : '')

/** Cover words that fit: a line too long loses whole words from its end, never half of one. */
function fitted(v: unknown, max: number): string {
  const all = coverWords(v, 200)
  if (all.length <= max) return all
  const words = all.split(' ')
  while (words.length > 1 && (words.join(' ').length > max || /^(THE|A|AN|AND|OF|TO|IN|FOR|WITH|THAT|IS|ON|AT|BY|DOES|&)$/.test(words[words.length - 1]))) words.pop()
  return words.join(' ').slice(0, max).trim()
}

function parse(raw: string): any {
  const first = raw.indexOf('{'), last = raw.lastIndexOf('}')
  if (first === -1 || last <= first) return null
  try { return JSON.parse(raw.slice(first, last + 1)) } catch { return null }
}

/** What each part prints, for the writer: "kicker and title", "title only (beside the logo, short)". */
function printed(post: SeriesPost): string | null {
  const lines = seriesLines(post.layout)
  if (!lines.kicker && !lines.title) return null
  const def = layoutDef(post.layout)
  const note = post.layout === 'across' ? ' The title sits beside the logo: one or two words, at most 14 characters.' : post.layout === 'binder' ? ' The title is one line under a single piece: say why that piece.' : ''
  return `"${post.role}" (${seriesPart(post.role).about.toLowerCase()}; template: ${def?.label ?? post.layout}): write ${lines.kicker && lines.title ? 'kicker and title' : 'title only'}.${note}`
}

/** The words of the five, written together. Leaves the posts as they are when nothing comes back. */
async function writeWords(theme: Theme, posts: SeriesPost[], looks: SeriesLook[], shown: string[]): Promise<{ posts: SeriesPost[]; thread: string | null; error?: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return { posts, thread: null, error: 'The words need the Anthropic key on this server' }
  const now = new Date()
  const wanted = posts.map(printed).filter((p): p is string => !!p)
  const brief = [
    `Today is ${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, in Britain. The season: ${seasonNow(now)}. The five go out over the next week or so.`,
    `On the calendar now: ${seasonalIdeas(now).map((i) => i.title).join(', ')}.`,
    theme.titled
      ? `The theme, as its title reads on the opener: ${theme.title}${theme.kicker ? ` (small line: ${theme.kicker})` : ''}.`
      : `The run has no title yet. Its outfits were made from this request to the stylists: "${theme.title}". Write the opener's title yourself.`,
    `What the outfits were made for: ${theme.brief}.`,
    theme.angle ? `Why now: ${theme.angle}` : '',
    looks.length
      ? `The looks photographed for it:\n${looks.slice(0, 8).map((l, i) => `Look ${i + 1}: ${l.pieces.slice(0, 6).map((p) => `${[p.brand?.toUpperCase(), p.name].filter(Boolean).join(' ')}${p.slot === 'anchor' ? ' (the piece it is built around)' : ''}`).join('; ')}`).join('\n')}`
      : 'The outfits have not been composed yet: write from the theme alone, and name no label.',
    `The posts and the lines each prints:\n${wanted.map((w) => `- ${w}`).join('\n')}`,
    shown.length ? `Already shown to her for this run, and not kept (nothing like these):\n${shown.join(', ')}` : '',
  ].filter(Boolean).join('\n\n')

  let got: any = null
  try {
    const response = await new Anthropic({ apiKey }).messages.create({ model: MODEL, max_tokens: 3000, output_config: { effort: 'low' }, system: WRITER, messages: [{ role: 'user', content: brief }] })
    if (response.stop_reason === 'end_turn') got = parse(response.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.TextBlock).text).join('\n'))
  } catch (err) {
    console.error('[instagram-studio] series words', err)
    if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) return { posts, thread: null, error: 'The Anthropic account is out of credit, so the words are the plain ones' }
  }
  if (!got?.posts) return { posts, thread: null, error: 'The words could not be written just now, so these are the plain ones. Press OTHER WORDS to try again' }
  const written = posts.map((post) => {
    const lines = seriesLines(post.layout), w = got.posts[post.role] ?? {}
    const title = lines.title ? fitted(w.title, post.layout === 'across' ? 16 : SERIES_TITLE_MAX) : ''
    const kicker = lines.kicker ? fitted(w.kicker, SERIES_KICKER_MAX) : ''
    return { ...post, title: lines.title ? title || post.title : post.title, kicker: lines.kicker ? kicker || post.kicker : post.kicker }
  })
  const thread = typeof got.thread === 'string' ? got.thread.replace(/\s+/g, ' ').trim().slice(0, 160) || null : null
  return { posts: written, thread }
}

const ROLES = SERIES_PARTS.map((p) => p.role) as string[]
/** The run before anything is written: a project's name is cut to what a cover carries. */
const startOf = (theme: Theme, looks: number) => startSeries({ title: coverWords(theme.title, SERIES_TITLE_MAX) || 'THE EDIT', kicker: theme.kicker }, looks)

/** Whatever the page sends back, as parts that can be made: one of each, on a template that plays its part. */
function cleanPosts(raw: unknown, theme: Theme, looks: number): SeriesPost[] {
  const start = startOf(theme, looks)
  const sent = (Array.isArray(raw) ? raw : []).filter((p): p is Record<string, unknown> => !!p && typeof p === 'object' && ROLES.includes(String((p as any).role)))
  return start.map((post) => {
    const mine = sent.find((p) => p.role === post.role)
    if (!mine) return post
    const layout = seriesPart(post.role).layouts.includes(mine.layout as LayoutId) && layoutDef(mine.layout)?.live ? (mine.layout as LayoutId) : post.layout
    const lines = seriesLines(layout)
    return {
      role: post.role as SeriesRole, layout,
      kicker: lines.kicker ? coverWords(mine.kicker, SERIES_KICKER_MAX) || null : null,
      title: lines.title ? coverWords(mine.title, SERIES_TITLE_MAX) || post.title : null,
      off: mine.off === true,
    }
  })
}

/**
 * The run for a theme. `kept` is the plan she already has (its templates and words stay, only
 * the photographs are read again); without it, or with `fresh`, the words are written anew.
 */
export async function planSeries(input: SeriesOf & { kept?: unknown; fresh?: boolean; shown?: string[] }): Promise<{ plan?: SeriesPlan; error?: string }> {
  const theme = await themeOf(input)
  if (!theme) return { error: 'That theme is no longer there' }
  const { looks, waiting } = await looksOf(theme.project_id)
  const base = { themeId: theme.theme_id, title: theme.titled ? theme.title : coverWords(theme.title, 60), looks, projectId: theme.project_id, waiting }
  const kept = Array.isArray(input.kept) && input.kept.length ? cleanPosts(input.kept, theme, looks.length) : null
  if (kept && !input.fresh) return { plan: { ...base, thread: null, posts: kept } }
  // Written anew: the templates she chose stay, the words are the ones that change.
  const posts = kept ?? startOf(theme, looks.length)
  const shown = (input.shown ?? []).map((t) => coverWords(t, SERIES_TITLE_MAX)).filter(Boolean).slice(0, 40)
  const written = await writeWords(theme, posts, looks, shown)
  return { plan: { ...base, thread: written.thread, posts: written.posts }, error: written.error }
}

/** The parts she kept, made as drafts in posting order. A part that cannot be made is said, the rest still are. */
export async function makeSeries(input: SeriesOf & { posts: unknown }): Promise<{ made: number; error?: string }> {
  const theme = await themeOf(input)
  if (!theme) return { made: 0, error: 'That theme is no longer there' }
  const { looks } = await looksOf(theme.project_id)
  if (!looks.length) return { made: 0, error: 'This theme has no photographs yet. Pick its looks in Outfit Review and their photographs land here' }
  const posts = cleanPosts(input.posts, theme, looks.length).filter((p) => !p.off)
  if (!posts.length) return { made: 0, error: 'Every part of the run is left out' }
  let made = 0
  const failed: string[] = []
  for (const post of posts) {
    const built = buildSeriesPost(post, looks)
    if (!built) { failed.push(`${seriesPart(post.role).label} waits for more photographs`); continue }
    const result = await createLayoutPost({ layout: built.words, photos: built.photos, pieceIds: built.pieceIds })
    if (result.error) failed.push(`${seriesPart(post.role).label}: ${result.error}`)
    else made++
  }
  return { made, error: failed.length ? failed.join('. ') : undefined }
}

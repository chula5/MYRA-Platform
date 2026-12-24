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
import { ARC_LABEL, SERIES_EPISODES_MOST, arcLines, SERIES_KICKER_MAX, SERIES_NAME_MAX, SERIES_PARTS, SERIES_TITLE_MAX, arcLayoutFor, arcLayouts, buildSeries, buildSeriesPost, seriesLines, seriesNeeds, seriesPart, startSeries, type SeriesEpisode, type SeriesIdea, type SeriesLook, type SeriesPlan, type SeriesPost, type SeriesRole, type SeriesSubject } from './series-plan'
import type { ProjectPhotoGroup } from '@/lib/review-photos'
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
  const { count } = await db().from('review_project_look').select('look_id', { count: 'exact', head: true }).eq('project_id', projectId).eq('decision', 'picked').in('shoot_status', ['queued', 'running'])
  return { looks: looksIn(group), waiting: count ?? 0 }
}

/** A project's looks as a run or a series draws on them: one photograph a look, none MYRA's check refused, oldest pick first. */
function looksIn(group: ProjectPhotoGroup): SeriesLook[] {
  const seen = new Set<string>()
  return group.photos.filter((p) => !p.refused && !seen.has(p.lookId) && seen.add(p.lookId)).reverse().slice(0, LOOKS_MOST).map((p) => ({ lookId: p.lookId, url: p.url, pieces: p.pieces }))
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
  return words.join(' ').slice(0, max).replace(/[\s,.&'’-]+$/, '').trim()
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


// ── A SERIES: one idea with a name, across posts that each have their own subject (series-plan.ts says why) ──
//
// suggestSeries   Claude plans whole series from the date, the calendar and what there is to
//                 post: every theme on the THEMES tab and every Outfit Review project with
//                 photographs. Each post of a series names the subject it takes its outfits from.
// readSeries      the photographs of a series' subjects, as they stand now, for the page to draw.
// makeSeriesIdea  its posts as drafts, in posting order, the series' name and number on each.

interface Stock {
  subjects: (SeriesSubject & { key: string; about: string })[]
  /** Looks by project. */
  looks: Map<string, SeriesLook[]>
  /** A theme's project, as it is now. */
  projectOf: Map<string, string | null>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuid = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v : null)
const sentence = (v: unknown, max: number) => plain(v).slice(0, max)

/** Everything a series can be made of: the themes, and the photographed projects that are not a theme's. */
async function stock(): Promise<Stock> {
  const [{ groups }, { data: rows }] = await Promise.all([
    listProjectPhotos(),
    db().from('instagram_theme').select('theme_id, title, brief, project_id, status, created_at').neq('status', 'dismissed').order('created_at', { ascending: false }).limit(80),
  ])
  const looks = new Map<string, SeriesLook[]>()
  for (const g of groups) looks.set(g.projectId, looksIn(g))
  const themes = (rows ?? []) as { theme_id: string; title: string; brief: string | null; project_id: string | null }[]
  const themed = new Set(themes.map((t) => t.project_id).filter(Boolean) as string[])
  const subjects: Stock['subjects'] = []
  themes.forEach((t, i) => subjects.push({ key: `T${i + 1}`, themeId: t.theme_id, projectId: t.project_id, title: plain(t.title), photos: t.project_id ? looks.get(t.project_id)?.length ?? 0 : 0, about: plain(t.brief) }))
  groups.filter((g) => !themed.has(g.projectId) && (looks.get(g.projectId)?.length ?? 0) > 0 && !/^composer drafts$/i.test(plain(g.title))).slice(0, 40).forEach((g, i) => {
    const mine = looks.get(g.projectId) ?? []
    // What is really in it: the piece each of its first looks was built around.
    const around = mine.slice(0, 4).map((l) => l.pieces.find((p) => p.slot === 'anchor') ?? l.pieces[0]).filter(Boolean).map((p) => [p.brand, p.name].filter(Boolean).join(' '))
    subjects.push({ key: `P${i + 1}`, themeId: null, projectId: g.projectId, title: plain(g.title).slice(0, 90), photos: mine.length, about: around.length ? `built around: ${Array.from(new Set(around)).join('; ')}` : '' })
  })
  return { subjects, looks, projectOf: new Map(themes.map((t) => [t.theme_id, t.project_id])) }
}

const KINDS: Record<SeriesRole, string> = {
  opener: 'one look, full picture, with the series line and this post\'s title on it (needs 1 photograph)',
  looks: 'four to six looks on one picture, the words underneath (needs 4 photographs)',
  shop: 'one look beside its pieces with brand and price (needs 1 photograph; the picture carries no line, the caption does)',
  piece: 'one photograph as a card set on its own close-up (needs 1 photograph)',
  lookbook: 'a carousel, one slide a look (needs 3 photographs; its title sits beside the logo, so ONE or TWO words, at most 14 characters)',
}

const PLANNER = `You plan series of Instagram posts for MYRA (always in capitals: MYRA), a private styling service in Britain that posts complete outfits, every piece already sourced. You plan as its founder's social editor would: someone who knows how fashion accounts hold a grid together.

A SERIES is one idea with a name, carried across three to five posts that go out close together. It is NOT one outfit theme shown several ways: each post has its own subject (its own set of outfits), and the series is the reason they belong together. Think of a creator's "Vintagemas" (vintage outfits each day before Christmas), a countdown to New Year's Eve, a week of getting dressed for January, three posts on the labels minimalists wear.

What makes a series work:
- A NAME of two to four words, at most ${SERIES_NAME_MAX} characters, in capitals. It is printed on every cover with the post's number, so it must read well as "NAME · 2 OF 5". Invented words are welcome when they are instantly understood (TWIXMAS). No "MYRA" in it.
- A PREMISE: why someone would follow it to the end, in one plain sentence.
- One thing that stays THE SAME on every post so it is recognised in the grid: the cover prints the name and number ("NAME · 2 OF 5") and nothing else of the series, so do not promise dates or countdown clocks on it. Say in a few words what else holds (the occasion, the question each post answers, the kind of woman).
- One thing that CHANGES each time: the subject, and the kind of post. No two posts next to each other are the same kind, and a series uses at least three kinds.
- An order that goes somewhere: a countdown ends on the day, a week runs Monday to Friday, a point of view goes from the easy case to the bold one. The first post makes the idea clear without the others.
- A series tied to a date has a start and an end and goes out one a day; say the days. Start no earlier than tomorrow. One not tied to a date says how often (every other day, say).

You are given what there is to post: SUBJECTS, each with a key, a title, what it is, and how many of its looks are photographed. Rules for using them:
- A post names ONE subject by its key and ONE kind of post. Each kind needs a number of photographs (given below). Use a subject for a kind it has enough photographs for.
- A subject with 0 photographs is an idea whose outfits are not made yet. A series may use at most two of those, and only where no photographed subject fits; the rest of that series must be ready.
- A subject belongs in a series only if it honestly fits it. Do not bend a subject to fill a slot; a series of three that is true beats five with two strangers in it.
- A subject is used once in a series. The exception: ONE of your series may be about a single subject seen from three sides (three posts, three kinds), when a subject is rich enough (six or more photographs).
- Across your series, spread the subjects: do not build every series on the same two.

Each post also has a TITLE: its own coverline, two to four words, at most ${SERIES_TITLE_MAX} characters, capitals, saying what THIS post adds to the series. Do not put the number or the series name in it, and never count looks. Name a garment, cloth, colour or label only if it is in the subject. Never: elevated, timeless, effortless, sustainable, curated, chic, must-have, staple, obsessed, vibes, slay, quiet luxury, AI. No exclamation marks, question marks, hashtags, emoji or prices. British spelling.

Reply with JSON only:
{"series":[{"name":"…","premise":"…","same":"…","changes":"…","when":"…","posts":[{"subject":"P3","kind":"opener","title":"…"}]}]}
"premise", "same", "changes" and "when" are sentence case, each at most 140 characters.`

async function askPlanner(st: Stock, input: { ask?: string; shown?: string[]; count: number }): Promise<{ got: any; error?: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return { got: null, error: 'Planning a series needs the Anthropic key on this server' }
  const now = new Date()
  const brief = [
    `Today is ${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, in Britain. The season: ${seasonNow(now)}.`,
    `On the calendar now and next: ${seasonalIdeas(now).map((i) => i.title).join(', ')}.`,
    `The kinds of post:\n${(Object.keys(KINDS) as SeriesRole[]).map((k) => `- "${k}": ${KINDS[k]}`).join('\n')}`,
    `SUBJECTS (key | title | photographed looks | what it is):\n${st.subjects.map((s) => `${s.key} | ${s.title} | ${s.photos} | ${s.about || 'no note'}`).join('\n')}`,
    input.ask
      ? `Chloe asks for this series, in her words: "${input.ask}". Plan that ONE series as well as it can be done with these subjects. If too few subjects fit it, use the ones that do and say in "premise" what it still needs.`
      : `Plan ${input.count} different series. At least two tied to dates coming up in the next three weeks, with a start and an end; at least one that is a point of view rather than a date, which could come back another month.`,
    input.shown?.length ? `Already shown to her and not kept (nothing like these): ${input.shown.join(', ')}` : '',
  ].filter(Boolean).join('\n\n')
  try {
    const response = await new Anthropic({ apiKey }).messages.create({ model: MODEL, max_tokens: 8000, output_config: { effort: 'medium' }, system: PLANNER, messages: [{ role: 'user', content: brief }] })
    if (response.stop_reason !== 'end_turn') return { got: null, error: 'The plan came back cut short. Try again' }
    return { got: parse(response.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.TextBlock).text).join('\n')) }
  } catch (err) {
    console.error('[instagram-studio] series planner', err)
    if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) return { got: null, error: 'The Anthropic account is out of credit, so no series could be planned' }
    return { got: null, error: 'The series could not be planned just now. Try again' }
  }
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'series'

/** Series planned from what there is to post. `ask` is one of her own, in her words. */
export async function suggestSeries(input: { ask?: string; shown?: string[] } = {}): Promise<{ series?: SeriesIdea[]; error?: string }> {
  const st = await stock()
  if (!st.subjects.length) return { error: 'There is nothing to plan a series from yet: no themes and no photographed projects' }
  const ask = sentence(input.ask, 240)
  const shown = (input.shown ?? []).map((n) => coverWords(n, SERIES_NAME_MAX)).filter(Boolean).slice(0, 30)
  const { got, error } = await askPlanner(st, { ask: ask || undefined, shown, count: 4 })
  if (!Array.isArray(got?.series)) return { error: error ?? 'The series could not be planned just now. Try again' }
  const byKey = new Map(st.subjects.map((s) => [s.key, s]))
  const series: SeriesIdea[] = []
  for (const raw of got.series.slice(0, 5)) {
    const name = fitted(raw?.name, SERIES_NAME_MAX)
    if (!name) continue
    const episodes: SeriesEpisode[] = []
    for (const p of (Array.isArray(raw?.posts) ? raw.posts : []).slice(0, SERIES_EPISODES_MOST)) {
      const subject = byKey.get(String(p?.subject ?? '').trim().toUpperCase())
      const role = ROLES.includes(String(p?.kind)) ? (String(p.kind) as SeriesRole) : null
      if (!subject || !role) continue
      // The kind it was planned as, on the template its photographs fill; with none yet, the kind's first.
      const layout = arcLayoutFor(role, subject.photos || 99)
      const lines = arcLines(layout)
      episodes.push({
        key: `e${episodes.length + 1}`, role, layout, kicker: null,
        subject: { projectId: subject.projectId, themeId: subject.themeId, title: subject.title, photos: subject.photos },
        title: lines.title ? fitted(p?.title, layout === 'across' ? 16 : SERIES_TITLE_MAX) || null : null,
      })
    }
    if (episodes.length < 2) continue
    series.push({ id: `${slug(name)}-${Date.now().toString(36)}${series.length}`, name, premise: sentence(raw?.premise, 200), same: sentence(raw?.same, 200), changes: sentence(raw?.changes, 200), when: sentence(raw?.when, 160), episodes })
  }
  return series.length ? { series } : { error: 'Nothing that came back could be made into a series. Try again' }
}

/** A series as the page holds it, made safe: every post a kind that exists, on a template that plays it. */
function cleanIdea(raw: any, st: Stock): SeriesIdea | null {
  const name = coverWords(raw?.name, SERIES_NAME_MAX)
  if (!name) return null
  const episodes: SeriesEpisode[] = []
  for (const e of (Array.isArray(raw?.episodes) ? raw.episodes : []).slice(0, SERIES_EPISODES_MOST)) {
    const role = ROLES.includes(String(e?.role)) ? (String(e.role) as SeriesRole) : null
    const themeId = uuid(e?.subject?.themeId)
    // A theme's project is read now: its outfits may have been made since the series was planned.
    const projectId = themeId ? st.projectOf.get(themeId) ?? uuid(e?.subject?.projectId) : uuid(e?.subject?.projectId)
    if (!role || (!themeId && !projectId)) continue
    const photos = projectId ? st.looks.get(projectId)?.length ?? 0 : 0
    const layout = arcLayouts(role).includes(e?.layout) ? (e.layout as SeriesEpisode['layout']) : arcLayoutFor(role, photos || 99)
    const lines = arcLines(layout)
    episodes.push({
      key: String(e?.key ?? `e${episodes.length + 1}`).replace(/[^a-z0-9]/gi, '').slice(0, 12) || `e${episodes.length + 1}`,
      role, layout, off: e?.off === true,
      subject: { projectId, themeId, title: sentence(e?.subject?.title, 120), photos },
      kicker: lines.kicker ? coverWords(e?.kicker, SERIES_KICKER_MAX) || null : null,
      title: lines.title ? coverWords(e?.title, layout === 'across' ? 16 : SERIES_TITLE_MAX) || null : null,
    })
  }
  if (!episodes.length) return null
  return { id: String(raw?.id ?? slug(name)).replace(/[^a-z0-9-]/gi, '').slice(0, 60) || slug(name), name, premise: sentence(raw?.premise, 200), same: sentence(raw?.same, 200), changes: sentence(raw?.changes, 200), when: sentence(raw?.when, 160), episodes }
}

/** The series with its subjects read again, and their photographs for the page to draw from. */
export async function readSeries(raw: unknown): Promise<{ idea?: SeriesIdea; looks?: Record<string, SeriesLook[]>; error?: string }> {
  const st = await stock()
  const idea = cleanIdea(raw, st)
  if (!idea) return { error: 'That series could not be read' }
  const looks: Record<string, SeriesLook[]> = {}
  for (const e of idea.episodes) if (e.subject.projectId) looks[e.subject.projectId] = st.looks.get(e.subject.projectId) ?? []
  return { idea, looks }
}

/** Its posts as drafts, in posting order. `skip` are the ones already made: they keep their number. */
export async function makeSeriesIdea(raw: unknown, skip: unknown): Promise<{ made: number; madeKeys?: string[]; error?: string }> {
  const st = await stock()
  const idea = cleanIdea(raw, st)
  if (!idea) return { made: 0, error: 'That series could not be read' }
  const done = new Set((Array.isArray(skip) ? skip : []).map(String))
  const rows = buildSeries(idea, (s) => (s.projectId ? st.looks.get(s.projectId) ?? [] : []))
  const madeKeys: string[] = []
  const failed: string[] = []
  for (const row of rows) {
    if (row.episode.off || done.has(row.episode.key)) continue
    const label = `${row.line} (${ARC_LABEL[row.episode.role].toLowerCase()})`
    if (!row.built) { failed.push(`${label} waits: ${(row.waits ?? 'no photographs yet').toLowerCase()}`); continue }
    const result = await createLayoutPost({ layout: row.built.words, photos: row.built.photos, pieceIds: row.built.pieceIds, captionLead: row.line })
    if (result.error) failed.push(`${label}: ${result.error}`)
    else madeKeys.push(row.episode.key)
  }
  return { made: madeKeys.length, madeKeys, error: failed.length ? failed.join('. ') : undefined }
}

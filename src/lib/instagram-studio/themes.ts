// INSTAGRAM STUDIO — THEMES: what to post about, pulled in every morning.
//
// Chloe, 2026-12-21: "I'm planning on posting like 5 posts a day… I can't think of all the
// ideas all the time. Pull in ideas from other magazines, Instagram handles, Substacks…
// whether it's fur or the colour of the season's purple, or gold outfit ideas for Christmas,
// midi skirts are back, and then I can click on the theme and then create outfits around it."
//
// Where ideas come from:
//   FEEDS      the magazines' and fashion newsletters' own feeds (their headlines only), read
//              by Claude into themes MYRA can dress. Kept: the theme in MYRA's words, the
//              source's name and a link to its article. Never the source's sentences.
//   CALENDAR   what the next few weeks call for (Christmas Day, New Year's Eve, the January
//              reset…), from the same reading.
//   OWN        an idea she types.
// Instagram itself cannot be read: it gives no feed of another account's posts.
//
// A theme is the words for a cover (title + small line), the brief Outfit Review is given and
// one line on why now. MAKE OUTFITS turns it into an Outfit Review project; from there its
// photographs make the post. Nothing is composed until she presses.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase-server'
import { createReviewProject } from '@/lib/review-projects'
import { cleanStyleNote, writeStyleNote, type StyleNote } from '@/lib/style-note'
import type { StudioTheme, ThemeMeta, ThemeSource, ThemesState } from './theme-types'

export const THEMES_SETUP_HINT = 'Run migration 0134_instagram_covers_themes.sql in Supabase first'
const missing = (msg: string) => /instagram_(theme|theme_source|cover_photo)|schema cache|does not exist/i.test(msg)
const db = () => createAdminClient() as any
const now = () => new Date().toISOString()
type Result = { error?: string }

const MODEL = 'claude-sonnet-5-5'

// ─── sources ─────────────────────────────────────────────────────────────────

/** Every one of these answered with a readable feed on 2026-12-21. */
const BUILT_IN: Omit<ThemeSource, 'source_id' | 'off' | 'builtIn'>[] = [
  { name: 'Vogue UK', feed_url: 'https://www.vogue.co.uk/feed/rss', kind: 'magazine' },
  { name: 'Vogue', feed_url: 'https://www.vogue.com/feed/rss', kind: 'magazine' },
  { name: 'Elle UK', feed_url: 'https://www.elle.com/uk/rss/fashion.xml/', kind: 'magazine' },
  { name: 'Elle', feed_url: 'https://www.elle.com/rss/fashion.xml/', kind: 'magazine' },
  { name: "Harper's Bazaar UK", feed_url: 'https://www.harpersbazaar.com/uk/rss/fashion.xml/', kind: 'magazine' },
  { name: "Harper's Bazaar", feed_url: 'https://www.harpersbazaar.com/rss/fashion.xml/', kind: 'magazine' },
  { name: 'Who What Wear UK', feed_url: 'https://www.whowhatwear.com/uk/rss', kind: 'magazine' },
  { name: 'Who What Wear', feed_url: 'https://www.whowhatwear.com/rss', kind: 'magazine' },
  { name: 'Marie Claire UK', feed_url: 'https://www.marieclaire.co.uk/feeds/all', kind: 'magazine' },
  { name: 'Glamour UK', feed_url: 'https://www.glamourmagazine.co.uk/feed/rss', kind: 'magazine' },
  { name: 'Stylist', feed_url: 'https://www.stylist.co.uk/feed', kind: 'magazine' },
  { name: 'Sheerluxe', feed_url: 'https://sheerluxe.com/rss.xml', kind: 'magazine' },
  { name: 'Refinery29', feed_url: 'https://www.refinery29.com/fashion/rss.xml', kind: 'magazine' },
  { name: 'Fashionista', feed_url: 'https://fashionista.com/.rss/excerpt/', kind: 'magazine' },
  { name: 'Coveteur', feed_url: 'https://coveteur.com/feeds/feed.rss', kind: 'magazine' },
  { name: 'W Magazine', feed_url: 'https://www.wmagazine.com/rss', kind: 'magazine' },
  { name: 'Hypebae', feed_url: 'https://hypebae.com/feed', kind: 'magazine' },
  { name: 'Dazed', feed_url: 'https://www.dazeddigital.com/rss', kind: 'magazine' },
  { name: 'Magasin', feed_url: 'https://magasin.substack.com/feed', kind: 'newsletter' },
  { name: 'The Love List', feed_url: 'https://jessgraves.substack.com/feed', kind: 'newsletter' },
  { name: 'Earl Earl', feed_url: 'https://laurelpantin.substack.com/feed', kind: 'newsletter' },
  { name: 'Neverworns', feed_url: 'https://neverworns.substack.com/feed', kind: 'newsletter' },
  { name: 'The Cereal Aisle', feed_url: 'https://leandramcohen.substack.com/feed', kind: 'newsletter' },
  { name: 'The Creative Pragmatist', feed_url: 'https://amysmilovic.substack.com/feed', kind: 'newsletter' },
  { name: 'Shop Rat', feed_url: 'https://emiliapetrarca.substack.com/feed', kind: 'newsletter' },
  { name: 'Total Rec', feed_url: 'https://totallyrecommend.substack.com/feed', kind: 'newsletter' },
  { name: 'The Wardrobe Edit', feed_url: 'https://annanewton.substack.com/feed', kind: 'newsletter' },
  { name: 'Another Fashion Newsletter', feed_url: 'https://sogole.substack.com/feed', kind: 'newsletter' },
  { name: 'The R.U.E', feed_url: 'https://alexandrastedman.substack.com/feed', kind: 'newsletter' },
  { name: 'brendstack', feed_url: 'https://brendahashtag.substack.com/feed', kind: 'newsletter' },
]

/** The built-in feeds and hers, with what she has switched off marked. */
export async function listSources(): Promise<ThemeSource[]> {
  const { data } = await db().from('instagram_theme_source').select('source_id, name, feed_url, kind, off').order('created_at', { ascending: true })
  const rows = (data ?? []) as { source_id: string; name: string; feed_url: string; kind: 'magazine' | 'newsletter'; off: boolean }[]
  const byUrl = new Map(rows.map((r) => [r.feed_url, r]))
  const builtIn: ThemeSource[] = BUILT_IN.map((s) => ({ ...s, source_id: byUrl.get(s.feed_url)?.source_id ?? null, off: byUrl.get(s.feed_url)?.off ?? false, builtIn: true }))
  const own: ThemeSource[] = rows.filter((r) => !BUILT_IN.some((b) => b.feed_url === r.feed_url)).map((r) => ({ ...r, builtIn: false }))
  return [...builtIn, ...own]
}

const unescape = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|&#8217;|&#x2019;|&#8216;/g, '’').replace(/&quot;|&#8220;|&#8221;/g, '"').replace(/&#\d+;|&#x[0-9a-f]+;|&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim()

interface Headline { source: string; title: string; link: string }
const HEADLINES_PER_FEED = 14

/** A feed's newest headlines (RSS or Atom). Never throws: a feed that is down gives none. */
async function readFeed(url: string): Promise<{ name: string | null; items: { title: string; link: string }[] }> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; feed reader)', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(10_000), cache: 'no-store' })
    if (!res.ok) return { name: null, items: [] }
    const xml = (await res.text()).slice(0, 900_000)
    const name = unescape(xml.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '').slice(0, 60) || null
    const items: { title: string; link: string }[] = []
    for (const item of xml.split(/<(?:item|entry)[\s>]/).slice(1, HEADLINES_PER_FEED + 1)) {
      const title = unescape(item.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '')
      const link = unescape(item.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '') || (item.match(/<link[^>]*href="([^"]+)"/)?.[1] ?? '')
      if (title && /^https:\/\//.test(link)) items.push({ title: title.slice(0, 180), link })
    }
    return { name, items }
  } catch {
    return { name: null, items: [] }
  }
}

/** A feed she pastes: a magazine's feed address, or a Substack's own address. */
export async function addSource(address: string): Promise<Result> {
  let url = address.trim()
  if (!url) return { error: 'Paste the address of a magazine feed or a Substack' }
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`
  if (/instagram\.com|tiktok\.com/i.test(url)) return { error: 'Instagram and TikTok give no feed of an account\u2019s posts, so they cannot be read. A magazine or a Substack can' }
  let base: URL
  try { base = new URL(url) } catch { return { error: 'That does not look like a web address' } }
  if (base.protocol !== 'https:') base.protocol = 'https:'
  const root = `${base.origin}${base.pathname.replace(/\/$/, '')}`
  // The address as given, then where a feed usually lives.
  for (const candidate of Array.from(new Set([base.toString(), `${root}/feed`, `${base.origin}/feed`, `${root}/rss`, `${base.origin}/rss`, `${base.origin}/feed/rss`]))) {
    const feed = await readFeed(candidate)
    if (feed.items.length < 2) continue
    const kind = /substack\.com/i.test(candidate) || /substack/i.test(feed.name ?? '') ? 'newsletter' : 'magazine'
    const { error } = await db().from('instagram_theme_source').upsert({ name: feed.name ?? base.hostname.replace(/^www\./, ''), feed_url: candidate, kind, off: false }, { onConflict: 'feed_url' })
    return error ? { error: missing(error.message) ? THEMES_SETUP_HINT : error.message } : {}
  }
  return { error: 'No feed could be found at that address. Try the address of its RSS feed' }
}

/** Stop (or start again) reading a source: one of hers is removed, a built-in one switched off. */
export async function setSource(feedUrl: string, on: boolean): Promise<Result> {
  const builtIn = BUILT_IN.find((b) => b.feed_url === feedUrl)
  const q = builtIn
    ? db().from('instagram_theme_source').upsert({ name: builtIn.name, feed_url: builtIn.feed_url, kind: builtIn.kind, off: !on }, { onConflict: 'feed_url' })
    : on ? Promise.resolve({ error: null }) : db().from('instagram_theme_source').delete().eq('feed_url', feedUrl)
  const { error } = await q
  return error ? { error: missing(error.message) ? THEMES_SETUP_HINT : error.message } : {}
}

// ─── reading ─────────────────────────────────────────────────────────────────

const KICKERS = ['THE EDIT', 'TREND REPORT', 'HOW TO WEAR', '3 WAYS TO STYLE', 'OCCASION', 'THE COLOUR', 'NEW SEASON', 'THE DETAIL'] as const

const READER = `You plan Instagram posts for MYRA, a private styling service that posts complete outfits made from its own library of womenswear (contemporary and designer labels). Each post is a carousel: a cover with a short title, then photographs of outfits on that theme.

You are given today's date, this week's headlines from fashion magazines and fashion newsletters, and the themes already suggested. Find themes a woman could be dressed in this month, of these kinds:
- a garment or cloth having a moment ("fur", "the barn jacket", "midi skirts", "suede")
- a colour ("purple", "chocolate brown", "butter yellow")
- a way of wearing something ("a knit over the shoulders", "tights with colour", "one skirt, three ways")
- an occasion in the next three weeks, from the calendar as well as the headlines (in Britain): parties, Christmas Day, New Year's Eve, the cold, going back to work, a winter city break

Skip: news about a named celebrity, royal or designer; red carpets; beauty, hair, fragrance; sales, discounts and gift guides; homeware; menswear; bridal; anything that is not something to wear. Several headlines about one trend are one theme. Never invent a trend the headlines do not carry; calendar themes need no headline. Nothing already suggested, and no near-duplicates of each other.

For each theme:
- "title": the words on the cover. Two to four words, at most 26 characters, capitals. A magazine coverline, not a label: FUR SEASON, MIDI SKIRTS ARE BACK, THE COLOUR IS PURPLE, GOLD FOR CHRISTMAS, AFTER MIDNIGHT, THE BARN JACKET. Your own words, never a headline's.
- "kicker": the small line above it, one of: ${KICKERS.join(', ')}.
- "brief": what the stylists are asked for, in plain words: one or two garments an outfit is built around, with a colour or cloth if that is the theme: "faux fur coats and jackets", "purple dresses and knitwear", "midi skirts", "gold and metallic party dresses". Garments only from: coat, trench coat, jacket, blazer, knitwear, cardigan, shirt, blouse, top, trousers, jeans, skirt, midi skirt, shorts, dress, midi dress, mini dress, maxi dress, slip dress, boots, heels, flats, trainers, bag. For an occasion, the occasion itself: "New Year's Eve party outfits".
- "kind": "three_ways" when the post is one piece styled three ways, else "looks".
- "angle": one line, at most 110 characters, on why now, plainly, in your own words. No hype, no exclamation marks, British spelling.
- "headline": the number of the headline it rests on most, or 0 for a calendar theme.

Reply with JSON only: {"themes":[{"title":"…","kicker":"…","brief":"…","kind":"looks","angle":"…","headline":3}]}. Up to 18 themes, strongest first, with at least 4 from the calendar. If nothing qualifies: {"themes":[]}.`

const keyOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const tidy = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

function parseThemes(raw: string): any[] {
  const first = raw.indexOf('{'), last = raw.lastIndexOf('}')
  if (first === -1 || last <= first) return []
  try { const t = JSON.parse(raw.slice(first, last + 1)).themes; return Array.isArray(t) ? t : [] } catch { return [] }
}

async function askClaude(system: string, user: string, maxTokens: number): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set on this server')
  const response = await new Anthropic({ apiKey }).messages.create({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] })
  return response.content.filter((b) => b.type === 'text').map((b: any) => b.text).join('\n')
}

type ThemeRow = { key: string; title: string; brief: string; kicker: string; kind: 'looks' | 'three_ways'; angle: string | null; source: 'feed' | 'calendar'; source_name: string | null; link: string | null }

/** What the feeds and the calendar suggest today, leaving out what has been suggested before. Reads only. */
export async function suggestThemes(knownTitles: string[]): Promise<{ rows: ThemeRow[]; read: number; error?: string }> {
  const sources = (await listSources()).filter((s) => !s.off)
  const feeds = await Promise.all(sources.map(async (s) => ({ s, feed: await readFeed(s.feed_url) })))
  const headlines: Headline[] = feeds.flatMap(({ s, feed }) => feed.items.map((i) => ({ source: s.name, title: i.title, link: i.link })))
  if (headlines.length < 10) return { rows: [], read: headlines.length, error: 'The magazines could not be reached just now. Try again in a while' }

  const seen = new Set(knownTitles.map(keyOf))
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const user = [
    `Today is ${today}.`,
    `Already suggested (do not repeat or rephrase):\n${knownTitles.slice(0, 200).join(', ') || 'nothing yet'}`,
    `Headlines:\n${headlines.map((h, i) => `${i + 1}. [${h.source}] ${h.title}`).join('\n')}`,
  ].join('\n\n')

  let themes: any[]
  try { themes = parseThemes(await askClaude(READER, user, 8000)) } catch (err) {
    console.error('[instagram-studio] themes', err)
    return { rows: [], read: headlines.length, error: err instanceof Error ? err.message : 'The themes could not be read' }
  }
  const rows: ThemeRow[] = []
  for (const t of themes) {
    const title = tidy(t?.title, 40).toUpperCase(), brief = tidy(t?.brief, 140)
    const key = keyOf(title)
    if (!title || !brief || !key || seen.has(key)) continue
    seen.add(key)
    const from = headlines[Number(t?.headline) - 1]
    const kicker = tidy(t?.kicker, 30).toUpperCase()
    rows.push({
      key, title, brief,
      kicker: (KICKERS as readonly string[]).includes(kicker) ? kicker : 'THE EDIT',
      kind: t?.kind === 'three_ways' ? 'three_ways' : 'looks',
      angle: tidy(t?.angle, 160) || null,
      source: from ? 'feed' : 'calendar', source_name: from?.source ?? null, link: from?.link ?? null,
    })
  }
  return { rows, read: headlines.length }
}

/**
 * Read the feeds and add what is new. Safe to press often: a theme already suggested (made,
 * dismissed or waiting) is never added twice.
 */
export async function pullThemes(): Promise<Result & { added?: number; read?: number }> {
  const { data: known, error: readError } = await db().from('instagram_theme').select('title').order('created_at', { ascending: false }).limit(400)
  if (readError) return { error: missing(readError.message) ? THEMES_SETUP_HINT : readError.message }
  const { rows, read, error: suggestError } = await suggestThemes(((known ?? []) as { title: string }[]).map((k) => k.title))
  if (suggestError) return { error: suggestError }
  if (rows.length) {
    const { data: added, error } = await db().from('instagram_theme').upsert(rows, { onConflict: 'key', ignoreDuplicates: true }).select('theme_id')
    if (error) return { error: missing(error.message) ? THEMES_SETUP_HINT : error.message }
    await writeNotes(((added ?? []) as { theme_id: string }[]).map((a) => a.theme_id))
  }
  return { added: rows.length, read }
}

const SHAPER = `Chloe has typed an idea for an Instagram post for MYRA, a styling service that posts complete outfits. Turn it into a theme.
- "title": the words on the cover: two to four words, at most 26 characters, capitals, a magazine coverline in your own words (FUR SEASON, THE COLOUR IS PURPLE, MIDI SKIRTS ARE BACK). Keep her words where they already work.
- "kicker": one of: ${KICKERS.join(', ')}.
- "brief": what the stylists are asked for, plainly: one or two garments with a colour or cloth ("faux fur coats and jackets"), or the occasion itself ("New Year's Eve party outfits").
- "kind": "three_ways" if she means one piece styled several ways, else "looks".
Reply with JSON only: {"themes":[{"title":"…","kicker":"…","brief":"…","kind":"looks"}]}`

/** An idea of her own, shaped into a theme (or kept as she typed it when that cannot be done). */
export async function addOwnTheme(idea: string): Promise<Result> {
  const text = tidy(idea, 160)
  if (text.length < 3) return { error: 'Say what the post is about' }
  let shaped: any = null
  try { shaped = parseThemes(await askClaude(SHAPER, text, 2000))[0] ?? null } catch (err) { console.error('[instagram-studio] own theme', err) }
  const title = (tidy(shaped?.title, 40) || text.slice(0, 40)).toUpperCase()
  const kicker = tidy(shaped?.kicker, 30).toUpperCase()
  const { error } = await db().from('instagram_theme').upsert({
    key: keyOf(title), title, brief: tidy(shaped?.brief, 140) || text,
    kicker: (KICKERS as readonly string[]).includes(kicker) ? kicker : 'THE EDIT',
    kind: shaped?.kind === 'three_ways' ? 'three_ways' : 'looks',
    angle: null, source: 'own', status: 'new', updated_at: now(),
  }, { onConflict: 'key' })
  return error ? { error: missing(error.message) ? THEMES_SETUP_HINT : error.message } : {}
}

// ─── the list ────────────────────────────────────────────────────────────────

const THEME_COLS = 'theme_id, title, kicker, brief, kind, angle, source, source_name, link, status, project_id, created_at'
/** With the theme's meta; without it until migration 0135 has run. */
async function readThemes(read: (cols: string) => PromiseLike<{ data: any; error: { message: string } | null }>): Promise<{ data: any; error: { message: string } | null }> {
  const withMeta = await read(`${THEME_COLS}, meta`)
  return withMeta.error && /meta/i.test(withMeta.error.message) ? read(THEME_COLS) : withMeta
}

// ─── the taste behind a theme (lib/style-note) ───────────────────────────────

const keepStyle = async (theme: StudioTheme, style: StyleNote, hers: boolean): Promise<Result> => {
  const meta: ThemeMeta = { ...(theme.meta ?? {}), style: { ...style, hers } }
  const { error } = await db().from('instagram_theme').update({ meta, updated_at: now() }).eq('theme_id', theme.theme_id)
  return error ? { error: /meta/i.test(error.message) ? 'Run migration 0135 (npm run migrate) first' : error.message } : {}
}

/** The theme's note, written now if it has none. */
async function styleOf(theme: StudioTheme): Promise<StyleNote | null> {
  const has = cleanStyleNote(theme.meta?.style)
  if (has?.asks.length) return has
  const made = await writeStyleNote(theme)
  if (made) await keepStyle(theme, made, false)
  return made
}

/** Notes for the day's new themes, a few at a time and for no longer than a request allows. */
async function writeNotes(ids: string[]): Promise<void> {
  if (!ids.length) return
  const { data } = await readThemes((cols) => db().from('instagram_theme').select(cols).in('theme_id', ids))
  const queue = (data ?? []) as StudioTheme[], until = Date.now() + 100_000
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let t = queue.shift(); t && Date.now() < until; t = queue.shift()) {
      try { await styleOf(t) } catch (err) { console.error('[instagram-studio] style note', err) }
    }
  }))
}

/** Chloe's own words for what a theme is; or MYRA's again when she leaves them empty. */
export async function setThemeStyle(themeId: string, text: string): Promise<Result> {
  const { data: theme } = await readThemes((cols) => db().from('instagram_theme').select(cols).eq('theme_id', themeId).maybeSingle())
  if (!theme) return { error: 'That theme is no longer there' }
  const hers = tidy(text, 600)
  const made = await writeStyleNote(theme, hers || null)
  if (!made) return { error: 'The style could not be written just now. Try again' }
  return keepStyle(theme, made, !!hers)
}

export async function loadThemes(): Promise<ThemesState> {
  const [themes, sources] = await Promise.all([
    readThemes((cols) => db().from('instagram_theme').select(cols).in('status', ['new', 'made']).order('created_at', { ascending: false }).limit(240)),
    listSources().catch(() => [] as ThemeSource[]),
  ])
  if (themes.error) return { themes: [], sources, pulled_at: null, setup: missing(themes.error.message) ? THEMES_SETUP_HINT : themes.error.message }
  const rows = (themes.data ?? []) as StudioTheme[]

  // How far each made theme has got: looks composed, looks picked, photographs taken.
  const projectIds = rows.map((r) => r.project_id).filter((id): id is string => !!id)
  if (projectIds.length) {
    const [{ data: projects }, { data: looks }] = await Promise.all([
      db().from('review_project').select('project_id, status').in('project_id', projectIds),
      db().from('review_project_look').select('project_id, decision, shoot_url').in('project_id', projectIds).limit(5000),
    ])
    const status = new Map(((projects ?? []) as any[]).map((p) => [p.project_id, String(p.status)]))
    const count = new Map<string, { looks: number; picked: number; photos: number }>()
    for (const l of (looks ?? []) as any[]) {
      const c = count.get(l.project_id) ?? { looks: 0, picked: 0, photos: 0 }
      c.looks++
      if (l.decision === 'picked') { c.picked++; if (l.shoot_url) c.photos++ }
      count.set(l.project_id, c)
    }
    for (const r of rows) {
      if (!r.project_id) continue
      // A project deleted in Outfit Review: the theme is on offer again.
      r.progress = status.has(r.project_id) ? { status: status.get(r.project_id)!, ...(count.get(r.project_id) ?? { looks: 0, picked: 0, photos: 0 }) } : null
    }
  }
  const feedTimes = rows.filter((r) => r.source !== 'own').map((r) => r.created_at).sort()
  return { themes: rows, sources, pulled_at: feedTimes[feedTimes.length - 1] ?? null, projects: await photographedProjects(new Set(projectIds)).catch(() => []) }
}

/** Outfit Review projects that have photographs and were not started from a theme, the fullest first. */
async function photographedProjects(themed: Set<string>): Promise<NonNullable<ThemesState['projects']>> {
  const { data: looks } = await db().from('review_project_look').select('project_id').eq('decision', 'picked').not('shoot_url', 'is', null).limit(5000)
  const count = new Map<string, number>()
  for (const l of (looks ?? []) as { project_id: string }[]) if (!themed.has(l.project_id)) count.set(l.project_id, (count.get(l.project_id) ?? 0) + 1)
  // Two looks is the least a run can do anything with.
  const ids = Array.from(count.entries()).filter(([, n]) => n >= 2).map(([id]) => id)
  if (!ids.length) return []
  const { data: projects } = await db().from('review_project').select('project_id, title').in('project_id', ids)
  return ((projects ?? []) as { project_id: string; title: string | null }[])
    .map((p) => ({ projectId: p.project_id, title: String(p.title ?? 'Untitled').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), photos: count.get(p.project_id) ?? 0 }))
    .sort((a, b) => b.photos - a.photos).slice(0, 24)
}

/** The theme becomes an Outfit Review project, composed in the background. MYRA PICKS is on, as
 *  it is on the Outfit Review form: the checks run, the best look per anchor is chosen and queued
 *  for its photo, so there are looks on a model to open rather than forty to read through. */
export async function makeThemeProject(themeId: string, again = false): Promise<Result> {
  const { data: theme } = await readThemes((cols) => db().from('instagram_theme').select(cols).eq('theme_id', themeId).maybeSingle())
  if (!theme) return { error: 'That theme is no longer there' }
  // COMPOSE AGAIN starts a new project; the one before stays in Outfit Review.
  if (theme.project_id && !again) {
    const { data: still } = await db().from('review_project').select('project_id').eq('project_id', theme.project_id).maybeSingle()
    if (still) return {}
  }
  const title = String(theme.title).toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase())
  const made = await createReviewProject({ brief: theme.brief, kind: theme.kind === 'three_ways' ? 'three_ways' : 'looks', title, targetAnchors: 8, style: await styleOf(theme), autoPick: true })
  if (!made.project) return { error: made.error ?? 'The project could not be started' }
  await db().from('instagram_theme').update({ status: 'made', project_id: made.project.project_id, updated_at: now() }).eq('theme_id', themeId)
  return {}
}

export async function dismissTheme(themeId: string): Promise<Result> {
  const { error } = await db().from('instagram_theme').update({ status: 'dismissed', updated_at: now() }).eq('theme_id', themeId)
  return error ? { error: error.message } : {}
}

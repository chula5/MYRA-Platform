// INSTAGRAM STUDIO — ideas for what to post about.
//
// Chloe, 2026-12-20: "it is Christmas so have Christmas suggestions like the December edit,
// NYE party outfits, Christmas day outfits… then also themes from other magazines like Elle,
// Vogue: purple is a trend, or fur jackets… it can pull ideas, then generate outfits around
// the ideas", and "constant options based on the items in the library".
//
// Three shelves, each a list of briefs the composer can read:
//   RIGHT NOW    what the calendar says (no network, always there)
//   MAGAZINES    what Vogue, Elle and Harper's Bazaar are writing about this week: their
//                feeds' headlines, read by Claude into wearable themes. Only the theme, the
//                magazine's name and a link to its article are kept; never its words.
//   THE LIBRARY  what has come into the item library lately, in numbers worth a film
// An idea is only a suggestion: nothing is composed until she presses one.

import 'server-only'
import { unstable_cache } from 'next/cache'
import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase-server'
import type { ReelIdea, ReelIdeas } from './types'

// ─── right now ───────────────────────────────────────────────────────────────

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** [title, brief, first day, last day] per month; a brief is what Outfit Review would be given. */
const CALENDAR: Record<number, [string, string, number?, number?][]> = {
  0: [['Winter coats', 'winter coats'], ['Back to work', 'back to work outfits'], ['Knitwear and denim', 'knitwear and jeans'], ['Ski and après', 'ski trip outfits: knitwear and boots']],
  1: [["Valentine's dinner", "Valentine's dinner date outfits", 1, 14], ['Fashion week dressing', 'tailored coats and trousers'], ['Transitional jackets', 'transitional jackets']],
  2: [['Spring jackets', 'spring jackets'], ['Trench coats', 'trench coats'], ["Mother's Day lunch", "Mother's Day lunch outfits"]],
  3: [['Easter weekend', 'Easter weekend outfits'], ['Spring dresses', 'spring midi dresses'], ['Wedding guest', 'wedding guest outfits']],
  4: [['Wedding guest', 'wedding guest outfits'], ['Bank holiday weekend', 'bank holiday weekend outfits'], ['Linen', 'linen trousers and shirts']],
  5: [['Summer holiday', 'summer holiday outfits'], ['Wedding guest', 'wedding guest outfits'], ['Summer whites', 'white dresses'], ['Festival', 'festival weekend outfits']],
  6: [['Holiday packing', 'summer holiday outfits'], ['Summer dresses', 'summer maxi dresses'], ['Sandals', 'sandals']],
  7: [['Late summer', 'late summer outfits: dresses and sandals'], ['City break', 'city break weekend outfits'], ['First knits', 'light knitwear']],
  8: [['Back to work', 'back to work outfits'], ['Autumn jackets', 'autumn jackets'], ['Boots', 'boots'], ['Fashion week dressing', 'tailored blazers and trousers']],
  9: [['Autumn layers', 'autumn knitwear and coats'], ['Leather jackets', 'leather jackets'], ['Knitwear', 'knitwear'], ['Coats', 'wool coats']],
  10: [['Party season', 'party outfits'], ['Winter coats', 'winter coats'], ['Black Friday edit', 'coats and boots'], ['Christmas party', 'Christmas party outfits', 15]],
  11: [
    ['Christmas party', 'Christmas party outfits', 1, 24], ['Christmas Day', 'Christmas day outfits', 1, 25], ["New Year's Eve", "New Year's Eve party outfits", 1, 31],
    ['Boxing Day walk', 'Boxing Day walk outfits: coats, knitwear and boots', 10, 27], ['Winter coats', 'winter coats'], ['The January reset', 'knitwear and jeans', 26],
  ],
}

export function seasonalIdeas(now = new Date()): ReelIdea[] {
  const month = now.getMonth()
  const day = now.getDate()
  const idea = (title: string, brief: string): ReelIdea => ({ title, brief, source: 'season', note: null, link: null })
  const dated = (CALENDAR[month] ?? []).filter(([, , from = 1, to = 31]) => day >= from && day <= to).map(([title, brief]) => idea(title, brief))
  // The month's own edit leads; the next month's joins in its last week.
  const edit = idea(`The ${MONTHS[month]} edit`, `the ${MONTHS[month]} edit`)
  const next = day >= 24 ? [idea(`The ${MONTHS[(month + 1) % 12]} edit`, `the ${MONTHS[(month + 1) % 12]} edit`)] : []
  return [edit, ...dated, ...next].slice(0, 8)
}

// ─── the library ─────────────────────────────────────────────────────────────

const LIBRARY_DAYS = 45
/** Fewer than this is not a film's worth: of a colour, and of a cloth (rarer, and more of a theme). */
const LIBRARY_MIN = 8
const LIBRARY_MIN_CLOTH = 5

const TYPE_PLURAL: Record<string, string> = {
  knitwear: 'knitwear', jacket: 'jackets', trousers: 'trousers', jeans: 'jeans', midi_dress: 'midi dresses', mini_dress: 'mini dresses', maxi_dress: 'maxi dresses',
  slip_dress: 'slip dresses', skirt: 'skirts', coat: 'coats', trench: 'trench coats', blazer: 'blazers', blouse: 'blouses', shirt: 'shirts', boot: 'boots',
  heel: 'heels', flat: 'flats', cape: 'capes', gilet: 'gilets', shorts: 'shorts', jumpsuit: 'jumpsuits', structured_bag: 'bags', tote: 'totes',
}
/** Cloths that make a theme by themselves ("leather jackets"); cotton and wool do not. Read
 *  from the piece's name first (a shop names what matters), then from its cloth. */
const CLOTHS = /\b(leather|suede|faux fur|fur|shearling|velvet|sequins?|satin|silk|cashmere|lace|tweed|corduroy|linen|mohair|boucl[eé])\b/i
const clothOf = (r: any): string => {
  const m = String(r.product_name ?? '').match(CLOTHS) ?? String(r.material_primary ?? '').match(CLOTHS)
  return m ? m[1].toLowerCase().replace(/^sequins$/, 'sequin').replace('é', 'e') : ''
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

async function libraryIdeasNow(): Promise<ReelIdea[]> {
  const since = new Date(Date.now() - LIBRARY_DAYS * 86_400_000).toISOString()
  const { data, error } = await (createAdminClient() as any).from('item')
    .select('item_type, colour_family, material_primary, product_name')
    .in('status', ['ready', 'live']).neq('ownership', 'owned')
    .gte('created_at', since).order('created_at', { ascending: false }).limit(3000)
  if (error || !data) return []
  const counts = new Map<string, { words: string; type: string; lead: string; n: number; cloth: boolean }>()
  const add = (lead: string, type: string, cloth: boolean) => {
    const plural = TYPE_PLURAL[type]
    if (!plural || !lead) return
    const words = `${lead.toLowerCase()} ${plural}`
    const c = counts.get(words) ?? { words, type, lead: lead.toLowerCase(), n: 0, cloth }
    c.n++
    counts.set(words, c)
  }
  for (const r of data as any[]) {
    const type = String(r.item_type ?? '')
    const cloth = clothOf(r)
    if (cloth) add(cloth, type, true)
    const colour = String(r.colour_family ?? '').trim()
    if (colour && !/^(multi|other|unknown|none)$/i.test(colour)) add(colour, type, false)
  }
  // A cloth reads as more of a theme than a colour does; then by how many there are. One idea
  // per garment and two per colour or cloth, so the shelf is not "black everything".
  const ranked = Array.from(counts.values()).filter((c) => c.n >= (c.cloth ? LIBRARY_MIN_CLOTH : LIBRARY_MIN)).sort((a, b) => Number(b.cloth) - Number(a.cloth) || b.n - a.n)
  const types = new Set<string>()
  const leads = new Map<string, number>()
  const out: ReelIdea[] = []
  for (const c of ranked) {
    if (types.has(c.type) || (leads.get(c.lead) ?? 0) >= 2) continue
    types.add(c.type)
    leads.set(c.lead, (leads.get(c.lead) ?? 0) + 1)
    out.push({ title: capital(c.words), brief: c.words, source: 'library', note: `${c.n} new in the library`, link: null })
    if (out.length >= 8) break
  }
  return out
}

// ─── the magazines ───────────────────────────────────────────────────────────

const FEEDS = [
  { name: 'Vogue', url: 'https://www.vogue.co.uk/feed/rss' },
  { name: 'Elle', url: 'https://www.elle.com/rss/fashion.xml/' },
  { name: "Harper's Bazaar", url: 'https://www.harpersbazaar.com/rss/fashion.xml/' },
]
const HEADLINES_PER_FEED = 24

const unescape = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|&#8217;|&#x2019;/g, '’').replace(/&quot;|&#8220;|&#8221;/g, '"').replace(/&#\d+;|&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim()

async function headlines(feed: { name: string; url: string }): Promise<{ source: string; title: string; link: string }[]> {
  try {
    const res = await fetch(feed.url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; feed reader)', Accept: 'application/rss+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(9000), cache: 'no-store' })
    if (!res.ok) return []
    const xml = (await res.text()).slice(0, 600_000)
    const out: { source: string; title: string; link: string }[] = []
    for (const item of xml.split(/<item[\s>]/).slice(1, HEADLINES_PER_FEED + 1)) {
      const title = unescape(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '')
      const link = unescape(item.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '')
      if (title && /^https:\/\//.test(link)) out.push({ source: feed.name, title, link })
    }
    return out
  } catch {
    return []
  }
}

const TREND_READER = `You read this week's fashion magazine headlines for MYRA, a styling service that makes short outfit videos from its own library of clothes. Pick the wearable trends in them: a garment, a colour, a cloth or a print a woman could be dressed in this month ("purple", "fur jackets", "leopard print coats", "burgundy knitwear", "barrel-leg jeans").

Skip: celebrity and royal news, red carpets, beauty, hair, fragrance, sales and discount stories, gift guides, homeware, menswear, bridal, and anything about a named person rather than what to wear. Several headlines about one trend are one theme. Do not invent a trend the headlines do not support.

For each theme give:
- "title": what the trend is, two to four words, your own words (never the headline's wording)
- "brief": the same trend as one or two garments an outfit can be built around, optionally with a colour or cloth, in plain words: "purple dresses and knitwear", "fur jackets", "leopard print coats". Garments only from: coat, trench coat, jacket, blazer, knitwear, shirt, blouse, t-shirt, top, trousers, jeans, skirt, midi skirt, shorts, dress, midi dress, mini dress, maxi dress, slip dress, boots, heels, flats, sandals, trainers, bag.
- "headline": the number of the headline it rests on most

Reply with JSON only: {"themes":[{"title":"…","brief":"…","headline":3}]}, eight at most, strongest first. If nothing qualifies: {"themes":[]}.`

async function readMagazines(): Promise<{ ideas: ReelIdea[]; read_at: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('no key')
  const all = (await Promise.all(FEEDS.map(headlines))).flat()
  if (all.length < 6) throw new Error('feeds unreachable')
  const client = new Anthropic({ apiKey })
  const response = await client.messages.create({
    model: 'claude-haiku-5-5',
    // A short list to pick out: no thinking, or the whole allowance goes on it and no answer comes back.
    thinking: { type: 'disabled' },
    max_tokens: 2000,
    system: TREND_READER,
    messages: [{ role: 'user', content: all.map((h, i) => `${i + 1}. [${h.source}] ${h.title}`).join('\n') }],
  })
  const raw = response.content.filter((b) => b.type === 'text').map((b: any) => b.text).join('\n')
  const first = raw.indexOf('{')
  const last = raw.lastIndexOf('}')
  if (first === -1 || last <= first) throw new Error('unreadable')
  const themes = JSON.parse(raw.slice(first, last + 1)).themes
  const ideas: ReelIdea[] = []
  for (const t of Array.isArray(themes) ? themes : []) {
    const from = all[Number(t?.headline) - 1]
    const title = typeof t?.title === 'string' ? t.title.replace(/\s+/g, ' ').trim().slice(0, 40) : ''
    const brief = typeof t?.brief === 'string' ? t.brief.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    if (!from || !title || !brief || ideas.some((i) => i.title.toLowerCase() === title.toLowerCase())) continue
    ideas.push({ title: capital(title), brief, source: 'magazine', note: from.source, link: from.link })
  }
  return { ideas: ideas.slice(0, 8), read_at: new Date().toISOString() }
}

// The magazines are read at most a few times a day and the library every half hour, however
// often the page is opened. A failed read throws inside the cache, so it is not remembered.
const magazinesRemembered = unstable_cache(readMagazines, ['instagram-reel-ideas-magazines-v1'], { revalidate: 6 * 3600 })
const libraryRemembered = unstable_cache(libraryIdeasNow, ['instagram-reel-ideas-library-v1'], { revalidate: 1800 })

export async function loadIdeas(): Promise<ReelIdeas> {
  const [magazine, library] = await Promise.all([
    magazinesRemembered().catch((err) => { console.error('[instagram-studio] magazine ideas', err instanceof Error ? err.message : err); return { ideas: [] as ReelIdea[], read_at: null as string | null } }),
    libraryRemembered().catch(() => [] as ReelIdea[]),
  ])
  return { season: seasonalIdeas(), magazine: magazine.ideas, library, read_at: magazine.read_at }
}

// INSTAGRAM STUDIO — ideas for a cover's TITLE.
//
// Chloe, 2026-12-22: "I need more ideas for the title… there should be a button for it, AI
// generated ideas for the title based on the looks and the time/date of the year, anything
// else that needs to be factored in."
//
// What an idea is written from:
//   THE LOOKS      the post's photographs themselves (the model looks at them) and every piece
//                  in them: label, name, price, which piece the outfit was built around
//   THE BRIEF      what the outfits were made for (the Outfit Review project's own sentence)
//   THE DATE       today, the season, and what the calendar calls for in the next weeks
//   THE MAGAZINES  the themes pulled into the THEMES tab this month, used only where the
//                  look truly shows one
//   HER TITLES     the titles already on her posts: never repeated, and they show her taste
//   THE COVER      what the five layouts can carry: a few words, capitals, a small line under
//   HER STEER      anything she types ("about the corduroy", "drier"), and the ideas already
//                  shown, so pressing again gives new ones
// An idea is only a suggestion: nothing is drawn or saved until she presses one.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { createAdminClient } from '@/lib/supabase-server'
import { isCloudinaryUrl } from '@/lib/cloudinary-persist'
import { COVER_KICKER_MAX, COVER_TITLE_MAX, TITLE_ANGLES, type TitleIdea } from './covers'
import { seasonalIdeas } from './ideas'
import { seasonNow } from './layouts'
import type { PostImage, StudioPost } from './types'

const MODEL = 'claude-sonnet-5-5'
/** A title the five layouts all carry well; longer ones are cut or shrink to nothing. */
const BEST_LENGTH = 26
const PHOTOS_SHOWN = 4
/** The coverlines the writer is shown for register: never handed back as ideas. */
const EXAMPLES = ['THE CASE FOR BROWN', 'CORDUROY, ALL WINTER', 'WEAR IT TO DINNER', 'MIDI SKIRTS ARE BACK', 'THE BARN JACKET']
const db = () => createAdminClient() as any

const WRITER = `You write the words on the cover of an Instagram post for MYRA (always in capitals: MYRA), a private styling service that posts complete outfits, every piece already sourced. You write as Chloe, its founder: a sharp fashion editor. Declarative, confident, slightly oblique; trusts the reader. Specific over general. British spelling.

The cover is a photograph of one of the looks with a TITLE set over it in bold capitals and, under the title, a SMALL LINE. You are shown the looks and told what is in them, what they were made for, today's date and what the calendar and the magazines are saying. Give her titles to choose from.

A title:
- is a magazine coverline, not a sentence about the post. Two to four words, at most ${BEST_LENGTH} characters with spaces; one strong word or a pair is welcome.
- At least four of the eight say something: a point of view, an instruction, a small provocation (${EXAMPLES.slice(0, 4).join('; ')}). No more than three are only the name of a thing (${EXAMPLES[4]}). Those examples show the register; never use them.
- comes from what is really there: a piece, a cloth, a colour, a proportion, a mood, the reason to wear it. Name a garment, cloth or colour only if it is in the pieces or plainly in the photographs. Name a label only if it is in the pieces, and in at most one idea.
- may lean on the date (the season, the weather, an occasion in the next three weeks) only where these looks would truly be worn for it. A corduroy trouser is not a New Year's Eve party. Most ideas should not depend on the date at all.
- may lean on something the magazines are writing about only where the looks plainly show it.
- never repeats or rephrases a title she has already used, or one already shown to her.
- never says: elevated, timeless, effortless, sustainable, curated, chic, must-have, staple, obsessed, vibes, slay, quiet luxury, AI. No exclamation marks, question marks, hashtags, emoji, quotation marks or prices. No "outfits", "looks" or "style" as the noun doing the work.

The small line sits under the title, is read after it, and frames it: THE EDIT, HOW TO WEAR, TREND REPORT, OCCASION, THE COLOUR, THE DETAIL, NEW SEASON, 3 WAYS TO STYLE, the season with its year, a month, a day ("FRIDAY NIGHT"). At most 22 characters. It must read as one thought with its title, never repeat a word of it, and may be empty ("") where the title is stronger alone. It is never the name of an angle (not THE PIECE, THE CLOTH, THE PALETTE, THE MOOD), and no small line is used more than twice in the eight.

Give eight ideas that are truly different from one another, covering at least five of these angles, strongest first. Use "trend" only for an idea that rests on a line from the magazines you were given:
${TITLE_ANGLES.map((a) => `- "${a.id}": ${a.brief}`).join('\n')}

Reply with JSON only, capitals for the words: {"ideas":[{"title":"…","kicker":"…","angle":"piece"}]}`

const keyOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** Words fit for a cover: capitals, the characters the lettering has, one space between. */
const coverWords = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/<[^>]*>/g, ' ').replace(/[^A-Za-z0-9À-ÿ'’&,.\- ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max).trim() : '')
/** A photograph small enough to send, as a JPEG whatever it was saved as. */
const small = (url: string) => { const i = url.indexOf('/upload/'); return i === -1 ? url : `${url.slice(0, i + 8)}f_jpg,q_auto,w_640,c_limit/${url.slice(i + 8).replace(/^(?:[a-z]{1,3}_[^/]+\/)+(?=v\d+\/)/, '')}` }

/** The photographs of the looks themselves: the outfit photos behind the slides, not the drawn covers. */
function lookPhotos(post: StudioPost): string[] {
  const of = (s: PostImage): string[] => (s.cover || s.app || s.video_url ? [] : s.layout ? s.layout.photos : s.url ? [s.url] : [])
  const all = [post.photo_url, ...post.images.flatMap(of)].filter((u): u is string => !!u && isCloudinaryUrl(u))
  return Array.from(new Set(all)).slice(0, PHOTOS_SHOWN)
}

/** Titles on her other posts, newest first: covers and drawn templates, never a title that is only a project's name cut short. */
async function usedTitles(notPostId: string): Promise<string[]> {
  const { data } = await db().from('instagram_post').select('post_id, project_title, images').order('created_at', { ascending: false }).limit(80)
  const out: string[] = []
  for (const p of (data ?? []) as Pick<StudioPost, 'post_id' | 'project_title' | 'images'>[]) {
    if (p.post_id === notPostId) continue
    const project = keyOf(p.project_title ?? '')
    for (const s of p.images ?? []) {
      const t = (s.cover?.title ?? s.layout?.title ?? '').trim()
      if (t && !(project && project.startsWith(keyOf(t))) && !out.includes(t)) out.push(t)
    }
  }
  return out.slice(0, 40)
}

/** What the magazines' feeds have given this month, in MYRA's own words (the THEMES tab). */
async function magazineThemes(): Promise<string[]> {
  try {
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString()
    const { data } = await db().from('instagram_theme').select('title, angle').eq('source', 'feed').gte('created_at', since).order('created_at', { ascending: false }).limit(16)
    return ((data ?? []) as { title: string; angle: string | null }[]).map((t) => (t.angle ? `${t.title} (${t.angle})` : t.title))
  } catch { return [] }
}

function parseIdeas(raw: string): any[] {
  const first = raw.indexOf('{'), last = raw.lastIndexOf('}')
  if (first === -1 || last <= first) return []
  try { const t = JSON.parse(raw.slice(first, last + 1)).ideas; return Array.isArray(t) ? t : [] } catch { return [] }
}

export async function suggestTitles(input: { postId: string; steer?: string | null; shown?: string[] }): Promise<{ ideas: TitleIdea[]; error?: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return { ideas: [], error: 'Title ideas need the Anthropic key on this server' }
  const { data } = await db().from('instagram_post').select('post_id, project_title, photo_url, pieces, images, caption').eq('post_id', input.postId).maybeSingle()
  const post = data as StudioPost | null
  if (!post) return { ideas: [], error: 'That post has gone' }

  const [used, magazines] = await Promise.all([usedTitles(post.post_id).catch(() => [] as string[]), magazineThemes()])
  const shown = (input.shown ?? []).map((t) => coverWords(t, COVER_TITLE_MAX)).filter(Boolean).slice(0, 60)
  const photos = lookPhotos(post)
  const now = new Date()
  const slides = post.images.filter((s) => !s.cover && !s.app)
  const steer = (input.steer ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  const pieces = (post.pieces ?? []).slice(0, 30)
  const own = Array.from(new Set(post.images.map((s) => (s.cover?.title ?? s.layout?.title ?? '').trim()).filter(Boolean)))

  const brief = [
    `Today is ${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, in Britain. The season: ${seasonNow(now)}. The post goes out in the next few days.`,
    `On the calendar now: ${seasonalIdeas(now).map((i) => i.title).join(', ')}.`,
    post.project_title ? `What the outfits were made for, in her words: "${post.project_title}".` : '',
    `The post: ${slides.length > 1 ? `a carousel of ${slides.length} pictures` : 'one picture'}${slides.some((s) => s.video_url) ? ', a film' : ''}. ${photos.length ? `You are shown ${photos.length === 1 ? 'its photograph' : `${photos.length} of its photographs`}.` : ''}`,
    pieces.length ? `The pieces in it:\n${pieces.map((p) => `- ${[p.brand?.toUpperCase(), p.name, p.price].filter(Boolean).join(' · ')}${p.slot === 'anchor' ? ' (a piece an outfit is built around)' : ''}`).join('\n')}` : '',
    post.caption?.trim() ? `The caption under it (for what the post is about; do not lift its lines):\n${post.caption.trim().slice(0, 600)}` : '',
    magazines.length ? `What the magazines have been writing about this month, in MYRA's words:\n${magazines.join('\n')}` : '',
    own.length ? `The words on this post now (she wants something else): ${own.join(', ')}` : '',
    used.length ? `Titles already on her posts (never these again; they also show the register she likes):\n${used.join(', ')}` : '',
    shown.length ? `Already shown to her for this post, and not chosen (nothing like these):\n${shown.join(', ')}` : '',
    steer ? `She asked for this: ${steer}. Every idea should answer it.` : '',
  ].filter(Boolean).join('\n\n')

  const ask = async (withPhotos: boolean): Promise<Anthropic.Message> => new Anthropic({ apiKey }).messages.create({
    model: MODEL, max_tokens: 4000, output_config: { effort: 'low' }, system: WRITER,
    messages: [{ role: 'user', content: [...(withPhotos ? photos.map((url) => ({ type: 'image' as const, source: { type: 'url' as const, url: small(url) } })) : []), { type: 'text' as const, text: brief }] }],
  })

  let response: Anthropic.Message
  try {
    // A photograph that cannot be fetched is not a reason to give her nothing: the pieces still say what the looks are.
    response = await ask(photos.length > 0).catch((err) => { if (!photos.length || !(err instanceof Anthropic.BadRequestError)) throw err; return ask(false) })
  } catch (err) {
    console.error('[instagram-studio] title ideas', err)
    if (err instanceof Anthropic.RateLimitError) return { ideas: [], error: 'Too many requests at once. Try again in a minute' }
    if (err instanceof Anthropic.APIConnectionError) return { ideas: [], error: 'The ideas could not be reached just now. Try again' }
    if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) return { ideas: [], error: 'The Anthropic account is out of credit, so no ideas could be written' }
    return { ideas: [], error: 'The ideas could not be written just now. Try again' }
  }
  if (response.stop_reason !== 'end_turn') return { ideas: [], error: 'The ideas did not come back whole. Try again' }

  const taken = new Set([...used, ...shown, ...own, ...EXAMPLES].map(keyOf))
  const angles = TITLE_ANGLES.map((a) => a.id) as string[]
  const ideas: TitleIdea[] = []
  for (const raw of parseIdeas(response.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.TextBlock).text).join('\n'))) {
    const title = coverWords(raw?.title, COVER_TITLE_MAX)
    const key = keyOf(title)
    if (!title || !key || taken.has(key)) continue
    taken.add(key)
    const kicker = coverWords(raw?.kicker, COVER_KICKER_MAX)
    ideas.push({ title, kicker: kicker && keyOf(kicker) !== key ? kicker : null, angle: angles.includes(raw?.angle) ? raw.angle : 'mood' })
  }
  return ideas.length ? { ideas: ideas.slice(0, 8) } : { ideas: [], error: 'No ideas came back. Try again' }
}

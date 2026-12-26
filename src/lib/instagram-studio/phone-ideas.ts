// INSTAGRAM STUDIO — different words for one phone page. Chloe, 2026-12-26: "you think of
// different captions for the image". Each idea is the title and small line on the picture and
// the caption that goes under the post; the writer is shown both the picture and the app screen.
// Nothing is drawn or saved until she presses one.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { phoneWords, type PhoneIdea, type PhoneSlide } from './phone-slide'

const MODEL = 'claude-sonnet-5-5'
const TITLE_MAX = 26, SMALL_MAX = 28

const WRITER = `You write Instagram posts for MYRA (always in capitals: MYRA), a private styling app for women. You write as Chloe, its founder: a sharp fashion editor. Declarative, dry, specific; trusts the reader. British spelling.

The post is a photograph, usually a wardrobe or a pile of clothes, with a phone in it showing one screen of the app. You are shown the photograph and the screen. On the picture go a TITLE in bold capitals and a SMALL LINE under it. Under the post goes a CAPTION.

What MYRA really does, and all you may claim: builds complete outfits; styles any one piece; styles what she already owns; holds her wardrobe, which can be found from her own photos; shows outfits on her own avatar; suggests outfits for an event on a date; shows pieces and sale prices from the brands she likes; turns an inspiration picture into outfits.

Each idea:
- joins the two pictures: something plainly in the photograph, and what the screen shows MYRA doing about it.
- TITLE: two to five words, at most ${TITLE_MAX} characters with spaces. SMALL LINE: at most ${SMALL_MAX} characters, finishes the thought, never repeats a word of the title.
- CAPTION: one to three short sentences in sentence case, under 220 characters. It adds to the words on the picture and does not repeat them. Name a brand or a price only if it can be read on the screen.
- speaks to the reader as "you", never "she" or "her".
- true to the pictures: the clothes in the photograph are not the pieces on the screen, so never say one is in the other's outfit. Invent no times, numbers, days or backstory.
- plain enough to understand at a glance. A clever line that needs explaining is a bad line.
- never says: elevated, timeless, effortless, curated, chic, must-have, staple, obsessed, vibes, slay, quiet luxury, game-changer, AI. No exclamation marks, hashtags, emoji, arrows or dashes used as punctuation.

Give six ideas that differ in what they are about, not only in wording: the mess, the time saved, one piece, the occasion, owning enough already, a small joke. Reply with JSON only: {"ideas":[{"title":"…","small":"…","caption":"…"}]}`

const ART_WRITER = `You write Instagram posts for MYRA (always in capitals: MYRA), a private styling app for women. You write as Chloe, its founder: a sharp fashion editor. Declarative, dry, specific; trusts the reader. British spelling.

The post is one striking picture (a detail of clothes or shoes, a mirror, a room) with a single line on it, the kind she saves or sends to a friend. MYRA's sign is a mirror, so a silver or mirrored picture can lean on mirrors and reflection.

What MYRA really does, and all you may claim: builds complete outfits; styles any one piece; styles what she already owns; holds her wardrobe; shows outfits on her own avatar; suggests outfits for an event on a date; saves pieces and shows sale prices from the brands she likes; turns an inspiration picture into outfits.

Each idea:
- relates to MYRA. The line on its own is a witty thought about the picture; then the small line or the caption turns it to MYRA in a few words, dry and light ("Start with the shoes", small line "MYRA builds up from there"). About half name MYRA on the picture, the rest only in the caption.
- TITLE: the line itself, two to six words, at most 34 characters with spaces. A thought about getting dressed that is true and a little surprising, and that belongs to this picture.
- SMALL LINE: finishes the thought, or "" (empty) when the caption does it. At most ${SMALL_MAX} characters.
- CAPTION: a few words or one short sentence in sentence case, under 110 characters. It does not repeat the line and does not describe the picture.
- original: never quote or imitate a real person, and never put a line in quotation marks.
- speaks to the reader as "you" or to nobody. Never a list of features, a price or an invented fact. Name a brand only if it can be read in the picture.
- plain enough to understand at a glance. A clever line that needs explaining is a bad line.
- never says: elevated, timeless, effortless, curated, chic, must-have, staple, obsessed, vibes, slay, quiet luxury, game-changer, AI. No exclamation marks, hashtags, emoji, arrows or dashes used as punctuation.

Give six ideas that differ in what they are about, not only in wording. Reply with JSON only: {"ideas":[{"title":"…","small":"…","caption":"…"}]}`

const caps = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[^A-Za-z0-9À-ÿ'’&,.?£%\- ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase() : '').slice(0, max + 8).trim()
const say = (v: unknown) => (typeof v === 'string' ? v.replace(/\s*[—–]\s*/g, ', ').replace(/\bmyra\b/gi, 'MYRA').replace(/\s+/g, ' ').trim().slice(0, 400) : '')
const keyOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The answer, as ideas fit to show: whole, and none she has seen. */
export function readIdeas(raw: string, shown: string[], titleMax = TITLE_MAX): PhoneIdea[] {
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}')
  let list: any[] = []
  try { const got = JSON.parse(raw.slice(a, b + 1)).ideas; if (Array.isArray(got)) list = got } catch { return [] }
  const seen = new Set(shown.map(keyOf)), out: PhoneIdea[] = []
  for (const r of list) {
    const idea = { title: caps(r?.title, titleMax), small: caps(r?.small, SMALL_MAX), caption: say(r?.caption) }
    if (!idea.title || !idea.caption || seen.has(keyOf(idea.title))) continue
    seen.add(keyOf(idea.title))
    out.push(idea)
  }
  return out.slice(0, 6)
}

const small = (url: string) => url.replace('/image/upload/', '/image/upload/b_rgb:101010,f_jpg,q_auto,w_700,c_limit/')

export async function phoneIdeas(input: { page: PhoneSlide; screen?: string; shown?: string[]; steer?: string }): Promise<{ ideas: PhoneIdea[]; error?: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return { ideas: [], error: 'Caption ideas need the Anthropic key on this server' }
  const { page } = input
  const pictures = [page.picture, page.screen].filter((u): u is string => !!u)
  if (!pictures.length) return { ideas: [], error: 'Choose a picture or a screen first' }
  const shown = (input.shown ?? []).slice(0, 60)
  const steer = (input.steer ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  const brief = [
    `Today is ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, in Britain. Only lean on the date where the pictures suit it.`,
    page.art ? 'The picture.' : page.picture ? `${page.screen ? 'First the photograph, then the app screen' : 'The photograph; there is no phone on this page'}.${page.slot ? ' The black shape in the photograph is where the screen goes.' : ''}` : 'The app screen, which stands on a plain colour.',
    input.screen ? `The screen is saved as "${input.screen.slice(0, 80)}".` : '',
    phoneWords(page) ? `The words on it now (she wants something else): ${phoneWords(page)}` : '',
    shown.length ? `Already shown to her, nothing like these: ${shown.join(', ')}` : '',
    steer ? `She asked for this: ${steer}. Every idea should answer it.` : '',
  ].filter(Boolean).join('\n\n')
  try {
    let ideas: PhoneIdea[] = []
    // Now and then an answer is not whole; one more try before she is told.
    for (let go = 0; go < 2 && !ideas.length; go++) {
      const answer = await new Anthropic({ apiKey }).messages.create({
        model: MODEL, max_tokens: 4000, output_config: { effort: 'low' }, system: page.art ? ART_WRITER : WRITER,
        messages: [{ role: 'user', content: [...pictures.map((u) => ({ type: 'image' as const, source: { type: 'url' as const, url: small(u) } })), { type: 'text' as const, text: brief }] }],
      })
      ideas = answer.stop_reason === 'end_turn' ? readIdeas(answer.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'), shown, page.art ? 34 : TITLE_MAX) : []
    }
    return ideas.length ? { ideas } : { ideas: [], error: 'No ideas came back. Try again' }
  } catch (err) {
    console.error('[instagram-studio] phone ideas', err)
    if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) return { ideas: [], error: 'The Anthropic account is out of credit, so no ideas could be written' }
    return { ideas: [], error: 'The ideas could not be written just now. Try again' }
  }
}

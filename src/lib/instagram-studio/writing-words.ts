// INSTAGRAM STUDIO — WRITING: the same carousel, said again. She types what she wants of it
// ("make it funnier", "about coats", "shorter"), or nothing, and every slide's two lines and the
// caption come back rewritten, slide for slide. Nothing is saved until she makes the draft.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { wordLimits, wordsOf, type WritingSlide } from './writing'

const MODEL = 'claude-sonnet-5-5'

const WRITER = `You write Instagram carousels for MYRA (always in capitals: MYRA), a private styling app for women. You write as Chloe, its founder: a sharp fashion editor. Declarative, dry, specific, a little funny; trusts the reader. British spelling, prices in £.

A carousel is a run of slides. Each has a TITLE in big bold capitals and a SMALL LINE under it, read after the title. The first slide stops the thumb, the middle ones build one idea, the last turns it to MYRA. You are given the carousel as it stands, slide by slide, with what is pictured on each. Rewrite the words; the pictures stay, so each slide's words must still suit its picture.

What MYRA really does, and all you may claim: builds complete outfits; styles any one piece; styles what she already owns; holds her wardrobe, which can be found from her own photos; shows outfits on her own avatar; suggests outfits for an event on a date; shows pieces and sale prices from the brands she likes; turns an inspiration picture into outfits; swaps one piece in an outfit.

Rules:
- Do what Chloe asks, on every slide it touches. Words she gives you in quotation marks are used exactly.
- TITLE two to seven words and within the slide's letter limit; under 28 letters is best. SMALL LINE a few words, within its limit; it finishes the thought and never repeats the title.
- One idea carried through, each slide following from the last. No slide that could be cut.
- To the reader as "you". Plain at a glance: a line that needs explaining is a bad line.
- Keep every price and number that is there true. Invent no numbers, brands, dates or backstory.
- Never: elevated, timeless, effortless, curated, chic, must-have, staple, obsessed, vibes, slay, quiet luxury, game-changer, AI. No exclamation marks, hashtags, emoji, arrows, "swipe", or dashes used as punctuation.
- CAPTION: one to three short sentences in sentence case. It adds to the slides and does not repeat them.

Reply with JSON only, one entry per slide in the same order: {"slides":[{"title":"…","small":"…"}],"caption":"…"}. For a slide marked NO WORDS give empty strings.`

const caps = (v: unknown, max: number) => { const t = (typeof v === 'string' ? v : '').replace(/[—–→]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase(); return t.length <= max ? t : '' }
const say = (v: unknown) => (typeof v === 'string' ? v.replace(/ *[—–] */g, ', ').replace(/\bmyra\b/gi, 'MYRA').trim().slice(0, 1200) : '')

export interface NewWords { slides: { title: string; small: string }[]; caption: string }

/** The answer, only if it is whole: a line too long for its slide keeps the words that were there. */
export function readWords(raw: string, slides: WritingSlide[]): NewWords | null {
  let got: any
  try { got = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) } catch { return null }
  if (!Array.isArray(got?.slides) || got.slides.length !== slides.length) return null
  return {
    slides: slides.map((s, i) => {
      const was = wordsOf(s), most = wordLimits(s)
      if (!was.has) return { title: was.title, small: was.small }
      const title = caps(got.slides[i]?.title, most.title)
      // The two lines are written together, so they change together or not at all.
      return title ? { title, small: caps(got.slides[i]?.small, most.small) } : { title: was.title, small: was.small }
    }),
    caption: say(got.caption),
  }
}

const pictured = (s: WritingSlide) => ('phone' in s ? (s.phone.picture && s.phone.screen ? 'a phone showing the app, held in a wardrobe scene' : s.phone.picture ? 'a wardrobe picture' : 'a screen of the app, large') : 'app' in s ? 'the app with the App Store badge: the last slide' : s.layout.layout === 'shop-look' ? 'an outfit with each piece, its brand and price' : s.layout.photos.length > 1 ? `${s.layout.photos.length} outfits` : 'one woman in a full outfit')
const seen = (s: WritingSlide) => ('phone' in s ? s.phone.screen ?? s.phone.picture : 'layout' in s ? s.layout.photos[0] : null)
const small = (url: string) => url.replace('/image/upload/', '/image/upload/b_rgb:101010,f_jpg,q_auto,w_420,c_limit/')

export async function newWords(input: { name: string; slides: WritingSlide[]; caption: string; steer: string }): Promise<{ words?: NewWords; error?: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return { error: 'New words need the Anthropic key on this server' }
  const steer = input.steer.replace(/\s+/g, ' ').trim().slice(0, 400)
  const content: any[] = []
  input.slides.forEach((s, i) => {
    const w = wordsOf(s), most = wordLimits(s), url = seen(s)
    content.push({ type: 'text', text: `SLIDE ${i + 1}: ${pictured(s)}. ${w.has ? `TITLE "${w.title}" (at most ${most.title} letters). SMALL LINE "${w.small}" (at most ${most.small}).` : 'NO WORDS.'}` })
    if (url && /^https:\/\/res\.cloudinary\.com\//.test(url)) content.push({ type: 'image', source: { type: 'url', url: small(url) } })
  })
  content.push({ type: 'text', text: `The carousel is called "${input.name.slice(0, 80)}".\nThe caption now: ${input.caption.slice(0, 600)}\n\n${steer ? `Chloe asks: ${steer}` : 'Chloe wants another version: the same idea from a fresh angle, sharper than this one.'}` })
  try {
    const client = new Anthropic({ apiKey })
    for (let go = 0; go < 2; go++) {
      const answer = await client.messages.create({ model: MODEL, max_tokens: 5000, output_config: { effort: 'low' }, system: WRITER, messages: [{ role: 'user', content }] })
      const words = answer.stop_reason === 'end_turn' ? readWords(answer.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'), input.slides) : null
      if (words) return { words }
    }
    return { error: 'No new words came back. Try again' }
  } catch (err) {
    console.error('[instagram-studio] writing', err)
    if (err instanceof Anthropic.APIError && /credit balance/i.test(err.message)) return { error: 'The Anthropic account is out of credit, so nothing could be written' }
    return { error: 'It could not be written just now. Try again' }
  }
}

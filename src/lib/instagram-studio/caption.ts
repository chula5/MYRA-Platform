// INSTAGRAM STUDIO — the caption, written the way Chloe writes them.
//
// The model is shown real captions before it writes: the last ones she posted from here (her
// own edits, so it learns from every post) and, once the account is connected, the account's
// latest captions. With none to go by it falls back on MYRA's tone rules. A caption that
// cannot be written is never a reason to lose the picture: the pieces are listed instead.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import type { PhotoPiece } from '@/lib/review-photos'
import { withoutHashtags } from './hashtags'
import { CAPTION_LIMIT } from './types'

const MODEL = 'claude-sonnet-5-5'

const VOICE = `You write Instagram captions for MYRA (always in capitals: MYRA), a private styling service that shows complete outfits, every piece already sourced. You write as Chloe, its founder.

Voice: a sharp fashion editor. Declarative, confident, slightly oblique; trusts the reader. Specific details over adjectives. Shorter than feels natural. British spelling, prices in £.
Never: explain too much; say elevated, timeless, effortless, sustainable, curated, chic, must-have or AI-powered; open with "I"; ask a question to drive comments; use exclamation marks.

When example captions are given they outrank everything above: match their length, line breaks, how (and whether) the pieces and brands are listed, and whether they use emoji. Take their form, never their sentences.
With no examples: one or two short lines about the look, a blank line, then each piece on its own line as BRAND in capitals, then what it is. No emoji.

Never write hashtags: MYRA adds them underneath.
Name only pieces from the list you are given, with the brand spelt as given. Never invent a price, a fabric or a detail that is not in the list.
Put the finished caption, and nothing else, between <caption> and </caption>: no quotation marks, no preamble, and never a word about the examples or how you chose.`

/** Only what is inside the marks is the caption: once the model’s own notes about the examples were kept with it (2026-12-25). */
export function markedCaption(reply: string): string | null {
  const inside = Array.from(reply.matchAll(/<caption>([\s\S]*?)<\/caption>/gi)).pop()?.[1]
  return inside?.trim().replace(/^["\u201c]|["\u201d]$/g, '').trim() || null
}

export function plainCaption(pieces: PhotoPiece[]): string {
  return pieces.map((p) => [p.brand?.toUpperCase(), p.name].filter(Boolean).join(' ')).filter(Boolean).join('\n')
}

export async function writeCaption(input: {
  pieces: PhotoPiece[]
  projectTitle: string | null
  templateName: string | null
  templateNotes: string | null
  wordsOnPicture: string | null
  examples: string[]
  /** What the post is, when it is not one outfit photo (a video says so here). */
  about?: string | null
  /** The carousel ends on the slide that asks her to download the app. */
  endsOnApp?: boolean
  /** "Shorter", "lead with the coat"… when she asks for another go. */
  steer?: string | null
  previous?: string | null
}): Promise<string> {
  const fallback = plainCaption(input.pieces)
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return fallback
  const examples = input.examples.map((e) => withoutHashtags(e).trim()).filter(Boolean).slice(0, 12)
  const brief = [
    examples.length ? `Captions Chloe has posted, newest first:\n\n${examples.map((e, i) => `--- ${i + 1}\n${e}`).join('\n\n')}\n\n---` : 'There are no example captions yet.',
    input.about || `The post: one outfit${input.projectTitle ? `, from the project "${input.projectTitle}"` : ''}.`,
    `The pieces:\n${input.pieces.map((p) => `- ${[p.brand?.toUpperCase(), p.name, p.price].filter(Boolean).join(' · ')}${p.slot === 'anchor' ? ' (the piece the outfit is built around)' : ''}`).join('\n')}`,
    input.templateName ? `The picture follows her "${input.templateName}" template.${input.templateNotes ? ` Her notes on it: ${input.templateNotes}` : ''}` : '',
    input.wordsOnPicture ? `The picture itself carries the words "${input.wordsOnPicture}" — do not repeat them.` : '',
    input.endsOnApp ? 'The last slide invites her to download the MYRA app. Close on one short line that says it is on the App Store, link in bio; no hard sell.' : '',
    input.previous ? `The caption so far:\n${input.previous}` : '',
    input.steer ? `She asked for this change: ${input.steer}` : (input.previous ? 'Write a different one.' : ''),
  ].filter(Boolean).join('\n\n')
  try {
    const client = new Anthropic({ apiKey })
    // The model thinks before it writes and the thinking counts against max_tokens: at 700 a
    // caption could stop mid-word (2026-12-20, "…KALLMEY"). Room to spare, little thinking asked
    // for, and a caption that still ran out of room is not used.
    for (let go = 0; go < 2; go++) {
      const response = await client.messages.create({ model: MODEL, max_tokens: 4000, output_config: { effort: 'low' }, system: VOICE, messages: [{ role: 'user', content: brief }] })
      const text = response.stop_reason === 'max_tokens' ? null : markedCaption(response.content.filter((b) => b.type === 'text').map((b: any) => b.text).join('\n'))
      if (text) return text.slice(0, CAPTION_LIMIT)
    }
    return fallback
  } catch (err) {
    console.error('[instagram-studio] caption', err)
    return fallback
  }
}

// INSTAGRAM STUDIO — "make a post around silk coats".
//
// Chloe, 2026-12-24: "I need to be able to go: can you make a post around silk coats, and it
// finds the outfits already made and creates post options for it."
//
// Her sentence is read into a subject and a few titles; the outfits already made are found
// (made-outfits.ts); the photographed ones are laid out in the ready templates that suit how
// many there are. The options are only drawn, not saved: KEEP makes the draft (the studio's own
// createLayout). The outfits with no photograph yet are shown too, with the button to take them.

import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { findMadeOutfits, type MadeOutfit } from './made-outfits'
import { cleanLayout, layoutDef, layoutPicked, pieceLine, seasonNow, type LayoutId, type PostLayout } from './layouts'
import { CAROUSEL_LIMIT } from './types'
import { plainSubject } from './subject'

const MODEL = 'claude-sonnet-5-5'

export interface PostOption { id: string; label: string; note: string; layout: PostLayout; photos: { lookId: string; url: string }[]; slides: number }
export interface AskAnswer { subject: string; outfits: MadeOutfit[]; options: PostOption[]; error?: string }

const READER = `Chloe runs MYRA, a styling service. She types, quickly and with typos, what she wants an Instagram post to be about. Read it.
- "subject": the pieces, colour, cloth, brand or occasion the outfits must be about, in plain words, corrected: "silk coats", "chocolate brown knitwear", "Christmas party". Only what she said.
- "titles": four different titles for the picture, in capitals, at most 26 characters each, a magazine coverline and not a label: SMOOTH OVER EVERYTHING, THE COAT DOES THE TALKING. British spelling; no exclamation marks; never elevated, timeless, effortless, curated, chic or must-have. If she gave a title, it comes first, as she gave it.
- "kicker": a small line of one to three words under the title, in capitals. It is read after the title, so it never leads into it.
Reply with JSON only: {"subject":"…","titles":["…","…","…","…"],"kicker":"…"}`

export async function readAsk(text: string): Promise<{ subject: string; titles: string[]; kicker: string }> {
  const subject = plainSubject(text) || text
  const fallback = { subject, titles: [subject.toUpperCase().slice(0, 40)], kicker: 'THE EDIT' }
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return fallback
  try {
    const r = await new Anthropic({ apiKey }).messages.create({ model: MODEL, max_tokens: 3000, output_config: { effort: 'low' }, system: READER, messages: [{ role: 'user', content: text }] })
    const raw = r.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.TextBlock).text).join('\n')
    const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
    const titles = (Array.isArray(j.titles) ? j.titles : []).filter((t: unknown): t is string => typeof t === 'string' && !!t.trim()).map((t: string) => t.trim().toUpperCase().slice(0, 40))
    return { subject: typeof j.subject === 'string' && j.subject.trim() ? j.subject.trim().slice(0, 120) : subject, titles: titles.length ? titles : fallback.titles, kicker: typeof j.kicker === 'string' && j.kicker.trim() ? j.kicker.trim().toUpperCase().slice(0, 34) : 'THE EDIT' }
  } catch (err) {
    console.error('[instagram-studio] post ask', err)
    return fallback
  }
}

/** Which templates to offer for this many photographed looks: the ones that use most of them, and always a carousel. */
export function templatesFor(count: number): LayoutId[] {
  if (count <= 0) return []
  if (count === 1) return ['photo', 'card', 'shop-look', 'logo-big']
  if (count < 4) return ['across', 'halves', 'logo-big', 'photo']
  if (count === 4) return ['across', 'four', 'logo-four', 'logo-big']
  if (count === 5) return ['across', 'edit-five', 'hero-four', 'four']
  return ['across', 'six', 'edit-five', 'hero-four', 'fold-out']
}

export function postOptions(outfits: MadeOutfit[], titles: string[], kicker: string): PostOption[] {
  const ready = outfits.filter((o) => o.photo)
  return templatesFor(ready.length).map((id, n): PostOption => {
    const def = layoutDef(id)!
    const most = def.each ? CAROUSEL_LIMIT : Math.max(1, def.photos)
    // Each option opens on another look, so four options are not one look four times.
    const turn = ready.length > most ? n % ready.length : def.photos === 1 && !def.each ? n % ready.length : 0
    const used = [...ready.slice(turn), ...ready.slice(0, turn)].slice(0, most)
    const layout = cleanLayout({
      layout: id, photos: (def.each ? used.slice(0, 1) : used).map((o) => o.photo!),
      title: def.numbered ? 'LOOK 1' : titles[n % titles.length], kicker: def.id === 'across' || def.numbered ? seasonNow() : kicker,
      captions: def.names ? [pieceLine(used[0].pieces)] : undefined,
      pieces: def.pieces ? layoutPicked(def, used[0].pieces) : [],
    })
    return { id, label: def.label, note: def.each ? `${used.length} ${used.length === 1 ? 'slide' : 'slides'}, one look on each` : def.about, layout, photos: used.map((o) => ({ lookId: o.lookId, url: o.photo! })), slides: def.each ? used.length : 1 }
  })
}

export async function askForPost(text: string): Promise<AskAnswer> {
  const said = text.replace(/\s+/g, ' ').trim().slice(0, 300)
  if (said.length < 3) return { subject: '', outfits: [], options: [], error: 'Say what the post is about' }
  try {
    const { subject, titles, kicker } = await readAsk(said)
    const outfits = (await findMadeOutfits(subject)).slice(0, 60)
    return { subject, outfits, options: postOptions(outfits, titles, kicker) }
  } catch (err) {
    console.error('[instagram-studio] ask', err)
    return { subject: said, outfits: [], options: [], error: 'The outfits could not be read just now. Try again' }
  }
}

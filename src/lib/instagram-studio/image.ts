// INSTAGRAM STUDIO — the picture. OpenAI (the wardrobe's image model, /images/edits) is shown
// the template, the outfit photo and, for a template that lays the pieces out on their own,
// each piece's product photo, and is asked for the template again with this outfit in it.
//
// The picture comes back as a JPEG in a shape Instagram's feed takes (4:5, square or 3:2,
// whichever the template is nearest): the API refuses anything taller than 4:5.

import 'server-only'
import { WARDROBE_CONFIG, openAiApiKey } from '@/lib/wardrobe/config'
import type { PhotoPiece } from '@/lib/review-photos'
import type { StudioTemplate } from './types'
import { CARD_PROMPT, brandsOf } from './look-card-layout'
import { blankCard, finishLookCard } from './look-card'

/** Posts are the finished thing, so high; INSTAGRAM_IMAGE_QUALITY=medium is ~3× cheaper. */
const QUALITY = (process.env.INSTAGRAM_IMAGE_QUALITY || 'high') as 'low' | 'medium' | 'high'
const MAX_PIECE_REFS = 6

interface Shape { ask: string; fallback: string; width: number; height: number }
const SHAPES: Record<'portrait' | 'square' | 'landscape', Shape> = {
  portrait: { ask: '1024x1280', fallback: '1024x1536', width: 1080, height: 1350 },
  square: { ask: '1024x1024', fallback: '1024x1024', width: 1080, height: 1080 },
  landscape: { ask: '1536x1024', fallback: '1536x1024', width: 1620, height: 1080 },
}

/** Only ever fetch pictures from where MYRA keeps them or a shop's own https address. */
async function fetchPng(url: string, longEdge: number): Promise<{ png: Buffer; ratio: number } | null> {
  if (!/^https:\/\//i.test(url)) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return null
    const sharp = (await import('sharp')).default
    const img = sharp(Buffer.from(await res.arrayBuffer())).rotate()
    const meta = await img.metadata()
    if (!meta.width || !meta.height) return null
    const png = await img.resize(longEdge, longEdge, { fit: 'inside', withoutEnlargement: true }).png().toBuffer()
    return { png, ratio: meta.width / meta.height }
  } catch {
    return null
  }
}

const pieceLine = (p: PhotoPiece) => [p.brand?.toUpperCase(), p.name].filter(Boolean).join(' ') + (p.slot && p.slot !== 'anchor' ? ` (${p.slot})` : '')

export function buildImagePrompt(template: Pick<StudioTemplate, 'notes' | 'use_pieces'> & { finish?: StudioTemplate['finish'] }, pieces: PhotoPiece[], shownPieces: PhotoPiece[], text: string | null): string {
  const lines = [
    'Recreate an Instagram post for MYRA, a fashion styling service.',
    '',
    'IMAGE 1 is the TEMPLATE. Make it again: the same composition, framing and crop, the same camera angle and distance, the same pose and placing of the subject, the same setting or background, the same light and colour grade, and the same graphic layout if it has one.',
    '',
    'IMAGE 2 is the OUTFIT. Everything worn in the new picture comes from this image: every garment, shoe, bag and piece of jewellery exactly as it is — the same colours, cloth, prints, lengths, proportions, hardware and details. Add nothing, leave nothing out, restyle nothing. Nothing worn in the template carries over.',
    'If the template shows a person, she is the model from IMAGE 2 — her face, hair, skin and build — never the person in the template.',
  ]
  if (shownPieces.length) {
    lines.push('', 'The remaining images are the shop photos of pieces in the outfit, for detail:')
    shownPieces.forEach((p, i) => lines.push(`IMAGE ${i + 3}: ${pieceLine(p)}`))
    lines.push(template.use_pieces
      ? 'The template lays its pieces out on their own (a grid, a flat lay or a collage): put these pieces in the template\'s places, each one exactly as its shop photo shows it.'
      : 'Use them to get each piece exactly right.')
  } else if (pieces.length) {
    lines.push('', `The outfit is: ${pieces.map(pieceLine).join('; ')}.`)
  }
  // A look card is lettered by MYRA afterwards, so the model is asked for blank paper whatever the words are.
  if (template.finish === 'look-card') lines.push('', ...CARD_PROMPT)
  else lines.push('', text
    ? `Words on the picture: where the template has wording, it now reads exactly "${text}", in the template's lettering, size and place. No other words.`
    : 'No words, logos or watermarks anywhere in the picture, even where the template has them: leave that space as plain background.')
  if (template.notes?.trim()) lines.push('', `Chloe's notes on this template, which come first where they differ from the above: ${template.notes.trim()}`)
  lines.push('', 'A real photograph, sharp and natural, with no border or frame unless the template has one.')
  return lines.join('\n')
}

async function askOpenAi(form: FormData): Promise<{ ok: true; jpeg: Buffer } | { ok: false; status: number; message: string }> {
  const res = await fetch(`${WARDROBE_CONFIG.apiBase}/images/edits`, {
    method: 'POST', headers: { Authorization: `Bearer ${openAiApiKey()}` }, body: form, signal: AbortSignal.timeout(280_000),
  })
  const body: any = await res.json().catch(() => ({}))
  if (!res.ok) return { ok: false, status: res.status, message: body?.error?.message ?? `OpenAI returned ${res.status}` }
  const b64: string | undefined = body.data?.[0]?.b64_json
  if (!b64) return { ok: false, status: res.status, message: 'OpenAI returned no picture' }
  return { ok: true, jpeg: Buffer.from(b64, 'base64') }
}

/** The template, remade with this outfit. Throws with a message she can read. */
export async function recreateTemplate(input: {
  template: StudioTemplate
  photoUrl: string
  pieces: PhotoPiece[]
  text: string | null
}): Promise<Buffer> {
  if (!openAiApiKey().trim()) throw new Error('OPENAI_API_KEY is not set on this server')
  const isCard = input.template.finish === 'look-card'
  const [template, outfit] = await Promise.all([fetchPng(input.template.image_url, 1536), fetchPng(input.photoUrl, 1536)])
  if (!template) throw new Error('The template picture could not be read')
  if (!outfit) throw new Error('The outfit photo could not be read')
  // The model is shown the card with its own lettering taken off, so it has none to copy.
  if (isCard) template.png = await blankCard(template.png)

  // The anchor first, then the rest; a piece whose photo will not load is described instead.
  // A look card's close photographs need each piece exactly, so it is shown the shop photos too.
  const wanted = input.template.use_pieces || isCard ? input.pieces.slice(0, MAX_PIECE_REFS) : []
  const loaded = await Promise.all(wanted.map(async (p) => ({ p, img: await fetchPng(p.image_url, 1024) })))
  const shown = loaded.filter((x): x is { p: PhotoPiece; img: { png: Buffer; ratio: number } } => !!x.img)

  const shape = SHAPES[template.ratio < 0.9 ? 'portrait' : template.ratio > 1.15 ? 'landscape' : 'square']
  const prompt = buildImagePrompt(input.template, input.pieces, shown.map((x) => x.p), input.text)
  const form = (size: string) => {
    const f = new FormData()
    f.set('model', WARDROBE_CONFIG.imageModel)
    f.set('prompt', prompt)
    f.set('size', size)
    f.set('quality', QUALITY)
    f.set('n', '1')
    f.set('output_format', 'jpeg')
    const add = (png: Buffer, name: string) => f.append('image[]', new Blob([new Uint8Array(png)], { type: 'image/png' }), name)
    add(template.png, 'template.png')
    add(outfit.png, 'outfit.png')
    shown.forEach((x, i) => add(x.img.png, `piece-${i + 1}.png`))
    return f
  }

  let out = await askOpenAi(form(shape.ask))
  // A model that only takes its fixed sizes says so; ask for its nearest and trim below.
  if (!out.ok && out.status === 400 && /size/i.test(out.message) && shape.fallback !== shape.ask) out = await askOpenAi(form(shape.fallback))
  if (!out.ok) throw new Error(out.message)

  const sharp = (await import('sharp')).default
  const jpeg = await sharp(out.jpeg).resize(shape.width, shape.height, { fit: 'cover', position: 'centre' }).jpeg({ quality: 92 }).toBuffer()
  return isCard ? finishLookCard(jpeg, { heading: input.text, brands: brandsOf(input.pieces) }) : jpeg
}

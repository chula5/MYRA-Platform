// MYRA'S EYE ON A REVIEW LOOK — the last check before a look is picked.
//
// The styling checks (lib/review-checks) read the data, and the data is thin:
// most pieces have never been scored, colour tags run lighter than the cloth,
// and nothing records how high a boot comes up the leg ("Sellier Boot 105" is
// knee-high and says so nowhere). So the look that is about to be picked is
// laid out as its product photos and looked at the way Chloe would: are the
// colours right as pictured, do the shoes go with the clothes (height under
// the hem, weight, dressiness), does the bag, are the proportions balanced,
// is it one season, is it one outfit.
//
// Uses the same sheet and the same call as the member look check
// (lib/look-check). ~2p and 5–10s a look. Server only.

import 'server-only'
import { lookSheet, askEye, type CheckPiece } from '@/lib/look-check'
import type { LookCheckResult, LookPiece } from '@/lib/review-checks'

const ANSWER = {
  type: 'object',
  additionalProperties: false,
  required: ['ok', 'note'],
  properties: { ok: { type: 'boolean' }, note: { type: 'string' } },
} as const

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['colours', 'shoes', 'bag', 'proportion', 'season', 'whole', 'verdict', 'change'],
  properties: {
    colours: ANSWER, shoes: ANSWER, bag: ANSWER, proportion: ANSWER, season: ANSWER, whole: ANSWER,
    verdict: { type: 'string', enum: ['works', 'borderline', 'clashes'] },
    change: { type: 'integer' },
  },
} as const

type Answer = { ok: boolean; note: string }
interface EyeAnswer {
  colours: Answer; shoes: Answer; bag: Answer; proportion: Answer; season: Answer; whole: Answer
  verdict: 'works' | 'borderline' | 'clashes'
  /** The number of the piece that most needs changing; 0 when none. */
  change: number
}

const SLOT_WORD: Record<string, string> = { top: 'top', bottom: 'bottom', dress: 'dress', outerwear: 'coat or jacket', shoe: 'shoes', bag: 'bag', jewellery: 'jewellery', accessory: 'accessory' }

const prompt = (pieces: (CheckPiece & { slot: string })[], brief: string | null) => `You are a fashion stylist with a strict eye, deciding whether one outfit is good enough to photograph for a luxury styling service's content. The image shows the outfit's ${pieces.length} pieces as product photos side by side, left to right:
${pieces.map((p, i) => `${i + 1}. ${SLOT_WORD[p.slot] ?? p.slot}: ${p.product_name ?? 'piece'}${p.item_type ? ` (${String(p.item_type).replace(/_/g, ' ')})` : ''}`).join('\n')}

Piece 1 is the piece the outfit is built around. ${brief ? `The outfits are for this brief: “${brief}”.` : ''}

Product photos are often worn by a model with other clothes, shoes and bags. Judge ONLY the ${pieces.length} pieces listed — in each photo, the piece named for that position — and ignore everything else in the photo. Judge colour and shape from what you SEE, not from the names.

Answer each question with ok true or false and a short note naming the piece (leave the note empty when ok):

colours — Do the colours work together as pictured? Neutrals plus at most one or two colours; tonal dressing is good. White with cream, two unrelated brights, a colour that fights the main piece, or fuchsia are not ok.

shoes — Are these the right shoes for these clothes? Check the height against the hem: full-length trousers or jeans take an ankle boot, a loafer, a flat or a pump — a knee-high or over-the-knee boot under trousers is not ok. Check the weight (a delicate sandal with a heavy coat or thick knit is not ok) and the dressiness (crystal, satin or mesh evening shoes with daywear, or trainers with an evening dress, are not ok).

bag — Is this the right bag for this outfit? An evening clutch with day clothes, a big tote with an evening dress, or a bag whose colour or hardware fights the shoes are not ok. Shoes and bag should relate: the same colour family, both neutral, or one quiet and one a deliberate accent.

proportion — Are the shapes balanced? Relaxed on relaxed is a look in its own right (a coat or blouson worn open over a wide trouser, as The Row or Lemaire show it): pass it when something gives the body a line — a defined shoulder, a waist, a slim knit or shirt underneath, a clean ankle. Not ok: bulk on bulk with no line anywhere, a layer that could not physically be worn over or under another (a fitted jacket over wide kimono sleeves), or lengths that cut each other off. For a dress, answer for the dress with its shoes.

season — Could all of it be worn on the same day, in the same weather? Heavy wool with a summer sandal, or linen with a shearling boot, is not ok.

whole — Does it read as ONE outfit a stylist would put her name to, with at most one statement piece, right for the brief? Too much going on, pieces from different worlds, or a half of a matching set worn with something else are not ok.

verdict: works (you would shoot it exactly as it is), borderline (one piece needs changing), clashes (it does not go together). change: the number of the one piece you would swap first, never 1; 0 when the verdict is works.`

const LABELS: Record<keyof Omit<EyeAnswer, 'verdict' | 'change'>, string> = {
  colours: 'The colours work together as pictured',
  shoes: 'The shoes are right for these clothes',
  bag: 'The bag is right for the outfit',
  proportion: 'The shapes are balanced',
  season: 'It is all one season',
  whole: 'It reads as one outfit you would shoot',
}
const LABEL_PHOTO = 'Every piece has a photo that loads'

export interface EyeResult {
  /** False when the eye could not be asked (no key, API down): nothing is picked on an unchecked look. */
  ran: boolean
  checks: LookCheckResult[]
}

/**
 * Look at one look. Returns the photo check (a piece whose picture will not
 * load cannot be shot) and, when every picture loads, the eye's six answers.
 */
export async function eyeChecks(pieces: LookPiece[], brief: string | null, opts: Parameters<typeof askEye>[3] = {}): Promise<EyeResult> {
  const sheetPieces = pieces.map((p) => ({ image_url: p.item?.image_url ?? null, item_type: p.item?.item_type ?? null, product_name: [p.item?.brand?.name, p.item?.product_name].filter(Boolean).join(' '), slot: p.slot, item_id: String(p.item?.item_id) }))
  const built = await lookSheet(sheetPieces)
  const shown = (built?.shown ?? []) as typeof sheetPieces
  const lost = sheetPieces.filter((p) => !shown.includes(p))
  if (!built || lost.length) {
    return {
      ran: true,
      checks: [{ key: 'ready.photo', group: 'ready', label: LABEL_PHOTO, status: 'fail', note: `${(lost.length ? lost : sheetPieces).map((p) => p.product_name).join(', ')}: the picture will not load, so it cannot be shot`, pieces: lost.filter((p) => p !== sheetPieces[0]).map((p) => p.item_id) }],
    }
  }
  const photo: LookCheckResult = { key: 'ready.photo', group: 'ready', label: LABEL_PHOTO, status: 'pass' }
  const a = await askEye<EyeAnswer>(built.sheet, prompt(shown, brief), SCHEMA, opts)
  if (!a) return { ran: false, checks: [photo] }
  const change = Number.isInteger(a.change) && a.change >= 2 && a.change <= shown.length ? shown[a.change - 1] : null
  const checks: LookCheckResult[] = [photo]
  for (const k of Object.keys(LABELS) as (keyof typeof LABELS)[]) {
    const ans = a[k]
    const ok = !!ans?.ok && !(k === 'whole' && a.verdict !== 'works')
    checks.push({
      key: `eye.${k}`, group: 'eye', label: LABELS[k],
      status: ok ? 'pass' : 'fail',
      ...(ok ? {} : { note: (ans?.note || (a.verdict === 'borderline' ? 'One piece needs changing' : 'It does not go together')).slice(0, 220) }),
      // The piece the eye would swap is the one a redo leaves out.
      ...(!ok && change ? { pieces: [change.item_id] } : {}),
    })
  }
  return { ran: true, checks }
}

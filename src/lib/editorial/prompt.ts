// The written brief for one editorial outfit picture. Shared word for word by
// the app's OpenAI route (./render) and the studio's Higgsfield shoots
// (./studio), so both produce the same kind of picture. Pure: no server imports.

import type { ShootItem } from '@/lib/higgsfield-shoot'
import { BACKGROUNDS, POSES, BODY_FOR_SIZE, outfitHasBag, type EditorialCast } from './library'

function describe(it: ShootItem): string {
  const fabric = it.material_primary ? `${it.material_primary} ` : ''
  const type = (it.item_type ?? it.slot ?? 'piece').toString().replace(/_/g, ' ')
  const name = it.product_name ? ` "${it.product_name}"` : ''
  const brand = it.brand_name ? ` by ${it.brand_name}` : ''
  return `the ${fabric}${type}${name}${brand}`.replace(/\s+/g, ' ').trim()
}

/** The written brief. `products` are the pieces whose photo is actually being sent, in order. */
export function buildEditorialPrompt(cast: EditorialCast, products: ShootItem[], notes?: string): string {
  const bg = BACKGROUNDS[cast.scene.bg]
  const pose = POSES[cast.scene.pose]
  const hasBag = outfitHasBag(products)
  const sceneImage = products.length + 2
  const pieces = products
    .map((it, i) => `- Image ${i + 2}: ${describe(it)}. Take only that piece; ignore any person, other clothes, props and background in its photo.`)
    .join('\n')
  return [
    'A real full-length fashion campaign PHOTOGRAPH. It must look like a genuine photograph of a real woman, not an illustration or a render: natural skin texture, real hair strands, true fabric weight and creases.',
    `THE MODEL is the woman whose face is shown in image 1: ${cast.model.text}. Keep her exact face, bone structure, skin tone, hair and age, with one consistent skin tone from head to toe. Take ONLY her identity from image 1, not its T-shirt or its wall. Her body is ${BODY_FOR_SIZE[cast.model.size]}, of average height; show it truthfully.`,
    'She is a professional fashion model, naturally beautiful and composed, and a real woman: her face keeps the soft, natural shape it has in image 1, never sharpened, hollowed, sculpted or made more angular. Her hair is freshly done exactly as described: neat, polished and in place, never loose wisps, flyaways, frizz or an unbrushed look. Her skin is fresh and rested with real texture: no dark circles or tired eyes. Light, natural make-up.',
    `She wears${hasBag ? ' and carries' : ''} exactly these pieces, each reproduced faithfully from its product photo (true colour, cut, length, fabric, neckline, sleeves and every detail; do not restyle, lighten or substitute):`,
    pieces,
    'No sunglasses and no jewellery or accessories beyond those pieces. If the pieces leave her without shoes, a top or a bottom, add only a plain, quiet basic in a neutral colour that suits the outfit.',
    cast.scene.words ? '' : `Image ${sceneImage} is the POSE, LIGHTING AND BACKGROUND reference. Reproduce all three exactly and take nothing else from it: not the person, the hair, the grey clothes or the grey bag.`,
    `POSE: she is ${pose.text}${hasBag ? `; ${pose.bag}` : '; she carries no bag'}.`,
    `SET AND LIGHT: ${bg.text}.`,
    'Full-length framing: her whole body from head to shoes fits inside the frame, with space above her head, below her feet and at both sides. ONE woman, shown ONCE, in ONE single photograph: never a second figure, a pair, a side-by-side, a split screen or a collage. No text, no logo, no watermark, no lettering anywhere.',
    notes ? `MANDATORY CORRECTIONS (the previous picture misrepresented the clothes): ${notes}` : '',
  ].filter(Boolean).join('\n')
}

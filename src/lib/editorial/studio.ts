// THE STUDIO'S CAST (Chloe, 2026-12-08). The back-end shoot buttons (Outfit
// Review, composer, projects) keep rendering on her Higgsfield subscription,
// but with the SAME model, scenes, roster and written brief as the app's
// OpenAI route (lib/editorial/render), so what she shoots by hand and what a
// member's ask produces read as one editorial.
//
// Rotation here is remembered by this process, not the database: outfits have
// no shoot history to read back, the studio runs on one Mac, and choosing
// before the render starts means shoots fired side by side still differ.
//   EDITORIAL_STUDIO=off  → the old single-recipe Seedream shoot

import 'server-only'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { SHEET_SCENES, pickCast, type EditorialCast, type PastCast } from './library'

const g = globalThis as unknown as { __myraStudioCasts?: PastCast[] }
const recent: PastCast[] = (g.__myraStudioCasts ??= [])

const asset = (rel: string) => path.join(process.cwd(), 'public', 'editorial', rel)

export function studioEditorialOn(): boolean {
  return process.env.EDITORIAL_STUDIO !== 'off' && existsSync(asset('faces')) && existsSync(asset('scenes'))
}

/** The next scene and model, never one of the last few she has just shot. */
let sheets = 0
export function nextStudioCast(items: { item_type?: string | null; slot?: string | null; product_name?: string | null }[], sheet = false): EditorialCast {
  const cast = pickCast(recent, items, { seed: `${Date.now()}-${Math.random()}` })
  if (sheet) cast.scene = SHEET_SCENES[sheets++ % SHEET_SCENES.length]
  recent.unshift({ scene: cast.scene.key, model: cast.model.key })
  recent.length = Math.min(recent.length, 12)
  return cast
}

/** The cast's two pictures as files the Higgsfield CLI can upload. */
export function studioCastFiles(cast: EditorialCast): { face: string; scene: string | null } {
  return { face: asset(`faces/${cast.model.key}.jpg`), scene: cast.scene.words ? null : asset(`scenes/${cast.scene.key}.jpg`) }
}

/** GPT Image 2.6 on Higgsfield: the model that made her purple OPERA picture. 2 credits a picture at this setting. */
export const STUDIO_EDITORIAL_MODEL = {
  model: 'gpt_image_2_6',
  params: ['--aspect_ratio', '2:3', '--quality', 'high', '--resolution', '2k'],
  maxRefs: 7,
}

// WHAT ELSE COULD GO IN — for a project about a garment ("satin and silk coats").
//
// Chloe, 2026-12-24: "I know the satin coats are in the inventory, like the Posse one… I wanted
// to piece it all together in the silk coats, so maybe it suggests other outfits to be added in
// the project if they are relevant?"
//
//   outfits  already made about the same thing, anywhere: another project, the Composer, a Review
//            card. Adding one brings it in with its photograph; nothing is composed or shot.
//   pieces   in the library that answer the brief and that no outfit here is built on. Styling
//            them composes looks around each, in this project.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { getReadyAndLiveItems } from '@/lib/admin-queries'
import { priceOfItem } from '@/lib/brand-affinity'
import { findMadeOutfits, type MadeOutfit } from '@/lib/instagram-studio/made-outfits'
import { parseOutfitAsk, rankForPiece } from '@/lib/outfit-ask'
import { slotForItemType } from '@/lib/composer'
import { separateAsks } from '@/lib/review-brief'
import { newestFirst } from '@/lib/review-brand-brief'
import { oneOfEach, styleKey } from '@/lib/review-project-picks'
import { sellable } from '@/lib/stock-sellable'

export interface SuggestedPiece { item_id: string; name: string; brand: string | null; image_url: string; price: string }
export interface ProjectSuggestions { outfits: MadeOutfit[]; pieces: SuggestedPiece[]; error?: string }

const OUTFITS = 24, PIECES = 24
const plain = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

/** Filed as a garment, and by its own name a bag: Lemaire's "Medium Soft Game Bag" is in the library as a coat. */
const bagAsClothes = (i: { item_type?: string | null; product_name?: string | null }) =>
  ['outerwear', 'top', 'bottom', 'dress'].includes(slotForItemType(String(i.item_type ?? '') as never) as string) && /\b(hand)?bag\b/i.test(String(i.product_name ?? ''))

export async function suggestForProject(projectId: string): Promise<ProjectSuggestions> {
  const none = (error?: string): ProjectSuggestions => ({ outfits: [], pieces: [], error })
  const admin = createAdminClient() as any
  const [{ data: project }, { data: looks }] = await Promise.all([
    admin.from('review_project').select('brief, kind, anchor_item_id').eq('project_id', projectId).maybeSingle(),
    admin.from('review_project_look').select('outfit_id, anchor_item_id').eq('project_id', projectId),
  ])
  if (!project) return none('Project not found')
  const brief = String(project.brief ?? '').trim()
  // A project on one piece or one picture is already about something narrower than its words.
  if (!brief || project.kind !== 'looks' || project.anchor_item_id) return none()

  const library = await getReadyAndLiveItems({ allowStale: true })
  if (!library.length) return none('The library did not load. Try again in a moment')
  const brands = Array.from(new Set(library.map((i) => i.brand?.name).filter(Boolean) as string[]))
  const named = parseOutfitAsk(brief, brands).pieces
  // An occasion ("New Year's Day outfits") names no garment to match on.
  if (!named.some((s) => s.itemTypes.length > 0)) return none()
  const asks = separateAsks(brief, named).slice(0, 3)

  const inHere = new Set(((looks ?? []) as any[]).map((l) => l.outfit_id).filter(Boolean))
  const builtOn = new Set(((looks ?? []) as any[]).map((l) => l.anchor_item_id))

  const found = (await Promise.all(asks.map((a) => findMadeOutfits(a)))).flat()
  // A pick of MYRA's she has not kept is not yet hers to move about.
  const { data: unkept } = await admin.from('review_project_look').select('outfit_id').eq('picked_by', 'myra').is('confirmed_at', null).not('outfit_id', 'is', null)
  const notHers = new Set(((unkept ?? []) as any[]).map((l) => l.outfit_id))
  const seen = new Set<string>()
  const outfits = found
    .filter((o) => (o.state === 'ready' || o.state === 'none') && !inHere.has(o.outfitId) && !notHers.has(o.outfitId) && !seen.has(o.outfitId) && !!seen.add(o.outfitId))
    .sort((a, b) => Number(!!b.photo) - Number(!!a.photo))
    .slice(0, OUTFITS)

  const usedStyles = new Set(library.filter((i) => builtOn.has(i.item_id)).map((i) => styleKey(i)))
  const pool = library.filter((i) => i.image_url && sellable(i as any) && priceOfItem(i as any).gbp != null && (i as any).stock_class !== 'unique' && !bagAsClothes(i as any))
  const shown = new Set<string>()
  const matches = asks.flatMap((a) => {
    const lead = parseOutfitAsk(a, brands).pieces[0]
    const r = lead ? rankForPiece(pool, lead, { limit: 400 }) : null
    // Only what the brief really says: never "a coat" for want of a satin one.
    return r && r.level === 'exact' ? r.items : []
  }).filter((i) => {
    const key = styleKey(i)
    if (builtOn.has(i.item_id) || usedStyles.has(key) || shown.has(key)) return false
    shown.add(key)
    return true
  })
  const pieces = oneOfEach(newestFirst(matches as any[])).slice(0, PIECES).map((i: any): SuggestedPiece => ({
    item_id: i.item_id, name: plain(i.product_name), brand: i.brand?.name ?? null, image_url: i.image_url, price: `£${Math.round(priceOfItem(i).gbp!)}`,
  }))
  return { outfits, pieces }
}

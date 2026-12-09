// What her last outfit pictures used, newest first, so the next one can avoid
// repeating a scene or a model (lib/editorial/library pickCast). Read from the
// scene/model tags the shoot leaves in pilot_look.shoot_history.

import 'server-only'
import type { PastCast } from './library'

export async function recentCasts(admin: any, deliveryId: string | null | undefined): Promise<PastCast[]> {
  if (!deliveryId) return []
  try {
    const { data: del } = await admin.from('pilot_delivery').select('member_id').eq('delivery_id', deliveryId).maybeSingle()
    if (!del?.member_id) return []
    const { data: dels } = await admin.from('pilot_delivery').select('delivery_id').eq('member_id', del.member_id)
    const ids = ((dels ?? []) as any[]).map((d) => d.delivery_id)
    if (!ids.length) return []
    const { data: rows } = await admin.from('pilot_look').select('shoot_history')
      .in('delivery_id', ids).not('image_url', 'is', null)
      .order('published_at', { ascending: false, nullsFirst: false }).limit(60)
    const past: (PastCast & { at: number })[] = []
    for (const r of (rows ?? []) as any[]) {
      for (const h of Array.isArray(r.shoot_history) ? r.shoot_history : []) {
        if (h?.scene || h?.model) past.push({ scene: h.scene ?? null, model: h.model ?? null, at: Date.parse(h.created_at ?? '') || 0 })
      }
    }
    return past.sort((a, b) => b.at - a.at).slice(0, 12)
  } catch (err) {
    console.error('[editorial] recent casts', err)
    return []
  }
}

'use server'

// HER BUDGET, set by her in the welcome: a low and a high she would pay for one
// piece — one range for her clothes, or a range per kind of piece. It is written
// to the same pilot_member.price_bands the composer and Browse already read
// (lib/pilot-stylist: `default` for clothes, then a bucket per kind), so nothing
// downstream changes. Shoes, bags and jewellery never inherit the clothes
// range: they only get a band when she sets one by kind.

import { createAdminClient } from '@/lib/supabase-server'
import { resolveClientMember } from '@/lib/client-member'
import { PRICE_BUCKETS, readPriceBands, type PriceBands } from '@/lib/pilot-stylist'

const KEYS = new Set(['default', ...PRICE_BUCKETS.map((b) => b.id)])
/** The top of the slider means "no ceiling". */
const NO_CEILING = 1000

export async function loadMyBudget(asMemberId?: string): Promise<{ bands: PriceBands }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { bands: {} }
  const { data } = await (createAdminClient() as any).from('pilot_member').select('price_bands').eq('member_id', me.memberId).maybeSingle()
  return { bands: readPriceBands(data) }
}

export async function saveMyBudget(raw: Record<string, { min: number; max: number }>, asMemberId?: string): Promise<{ error?: string }> {
  const me = await resolveClientMember(asMemberId)
  if (!me) return { error: 'Please sign in again.' }
  const bands: PriceBands = {}
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (!KEYS.has(k) || !v) continue
    const min = Math.max(0, Math.round(Number(v.min) || 0))
    const max = Math.round(Number(v.max) || 0)
    if (max > 0 && max <= min) continue
    bands[k] = { min: min > 0 ? min : null, max: max > 0 && max < NO_CEILING ? max : null }
  }
  if (!Object.keys(bands).length) return { error: 'Set a range first.' }
  const { error } = await (createAdminClient() as any).from('pilot_member').update({ price_bands: bands, updated_at: new Date().toISOString() }).eq('member_id', me.memberId)
  return error ? { error: 'That did not save. Try again.' } : {}
}

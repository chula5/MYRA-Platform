// One-off (2026-12-17): give member looks with no photo the checked Outfit
// Review project photo of exactly the same pieces — the same rule as
// shareStudioPhoto in src/lib/review-to-members.ts, for looks that landed
// before it existed.   node scripts/share-studio-photos.mjs [--go]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const go = process.argv.includes('--go')
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')] }))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)

const { data: shots, error } = await db.from('review_project_look')
  .select('outfit_id, shoot_url, picked_at').eq('shoot_status', 'done').not('shoot_url', 'is', null).not('outfit_id', 'is', null)
  .order('picked_at', { ascending: false })
if (error) throw error
const seen = new Set()
let outfits = 0, given = 0
const perMember = new Map()
for (const sh of shots) {
  if (seen.has(sh.outfit_id)) continue // newest take per outfit
  seen.add(sh.outfit_id)
  const { data: its } = await db.from('outfit_item').select('item_id').eq('outfit_id', sh.outfit_id)
  const ids = (its ?? []).map((i) => String(i.item_id))
  if (ids.length < 2) continue
  const want = new Set(ids)
  const { data: looks, error: lErr } = await db.from('pilot_look')
    .select('look_id, items, shoot_history, delivery:delivery_id(member:member_id(name))')
    .is('image_url', null).contains('items', JSON.stringify([{ item_id: ids[0] }]))
  if (lErr) throw lErr
  let n = 0
  for (const l of looks ?? []) {
    const got = (l.items ?? []).map((i) => i?.item_id).filter(Boolean)
    if (got.length !== want.size || !got.every((id) => want.has(id))) continue
    if (go) {
      const history = Array.isArray(l.shoot_history) ? l.shoot_history : []
      const { error: e } = await db.from('pilot_look')
        .update({ image_url: sh.shoot_url, shoot_history: [...history, { url: sh.shoot_url, source: 'studio', created_at: new Date().toISOString() }].slice(-12) })
        .eq('look_id', l.look_id).is('image_url', null)
      if (e) { console.error(l.look_id, e.message); continue }
    }
    n++
    const who = l.delivery?.member?.name ?? '?'
    perMember.set(who, (perMember.get(who) ?? 0) + 1)
  }
  if (n) outfits++
  given += n
}
console.log(`${go ? 'GAVE' : 'WOULD GIVE'} ${given} member looks a photo, from ${outfits} of ${seen.size} shot project outfits`)
console.log(Object.fromEntries(perMember))

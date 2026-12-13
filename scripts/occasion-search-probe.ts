// OCCASION SEARCH PROBE — runs Browse's member search for a few occasion asks
// against the live database and prints what she would see (nothing written).
//
//   JITI_ALIAS="{\"@/\":\"$PWD/src/\",\"server-only\":\"next/dist/compiled/server-only/empty.js\",\"@vercel/functions\":\"$PWD/scripts/stubs/vercel-functions.cjs\",\"next/cache\":\"$PWD/scripts/stubs/next-cache.cjs\"}" \
//     node_modules/.bin/jiti scripts/occasion-search-probe.ts [memberId] ["query" ...]

import fs from 'node:fs'
import path from 'node:path'

for (const line of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
}
const args = process.argv.slice(2)
const MEMBER = args[0] ?? '9593c768-cd52-4bf2-99bc-5a44ae2bc8e2'
const QUERIES = args.length > 1 ? args.slice(1) : ['Something for the office party', 'winter wedding', 'dinner in London', 'dinner with the girls']

async function main() {
  const { createAdminClient } = await import('@/lib/supabase-server')
  const { searchForMember } = await import('@/lib/member-search')
  const admin = createAdminClient() as any
  for (const q of QUERIES) {
    const v: any = await searchForMember(admin, MEMBER, q)
    console.log(`\n=== ${q}  → read: ${v.read.join(' · ')}  (${v.pieces.length} answers, ${v.similar.length} similar)`)
    if (v.edit?.length) for (const s of v.edit) console.log(`  [${s.title}] ${s.line ?? ''}  (${s.ids.length})`)
    const ids = v.pieces.map((p: any) => p.item_id)
    const { data } = ids.length ? await admin.from('item').select('item_id, item_type, colour_family, material_primary').in('item_id', ids) : { data: [] }
    const by = new Map((data ?? []).map((r: any) => [r.item_id, r]))
    for (const p of v.pieces.slice(0, 18)) {
      const r: any = by.get(p.item_id) ?? {}
      console.log(`  ${String(r.item_type ?? '').padEnd(12)} ${String(r.colour_family ?? '').padEnd(9)} £${String(p.price_gbp ?? '?').padEnd(5)} ${p.brand ?? ''} — ${p.product_name}`)
    }
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1) })

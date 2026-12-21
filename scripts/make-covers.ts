// FIVE COVERS FOR A POST — the Instagram studio's cover layouts (src/lib/instagram-studio/
// covers.ts), drawn from the command line: one of each layout over the pictures given, plus a
// sheet of all five side by side. Used by the myra-post-covers skill and for checking a
// layout change without the admin page.
//
//   JITI_ALIAS="{\"@/\":\"$PWD/src/\",\"server-only\":\"next/dist/compiled/server-only/empty.js\"}" \
//     node_modules/.bin/jiti scripts/make-covers.ts --title "FUR SEASON" --kicker "THE EDIT" \
//       --photo <https address or file> [--photo <another> …] --out <folder> \
//       [--ink auto|white|black] [--place top|middle|low] [--crop whole|close] [--logo on|off]
//
// Nothing is uploaded and nothing is generated: the pictures are only read.

import fs from 'node:fs'
import path from 'node:path'
import { cleanCover, coverOptions } from '@/lib/instagram-studio/covers'
import { composeCover, loadSharp } from '@/lib/instagram-studio/cover-draw'

function args() {
  const out: Record<string, string[]> = {}
  const a = process.argv.slice(2)
  for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) (out[a[i].slice(2)] ??= []).push(a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : 'on')
  return out
}

async function main() {
  const a = args()
  const title = a.title?.[0], photos = a.photo ?? []
  if (!title || !photos.length) { console.error('Give --title and at least one --photo'); process.exit(1) }
  const outDir = path.resolve(a.out?.[0] ?? 'covers')
  fs.mkdirSync(outDir, { recursive: true })
  const base = cleanCover({ title, kicker: a.kicker?.[0], ink: a.ink?.[0], place: a.place?.[0], crop: a.crop?.[0] })
  const logo = a.logo ? a.logo[0] !== 'off' : null
  // A file on disk stands in under a made-up address; its bytes are handed over directly.
  const files = new Map<string, Buffer>()
  const addresses = photos.map((p, i) => {
    if (/^https:\/\//i.test(p)) return p
    const address = `https://local.file/${i}`
    files.set(address, fs.readFileSync(path.resolve(p)))
    return address
  })
  const sharp = await loadSharp()
  const tiles: { input: Buffer; left: number; top: number }[] = []
  const options = coverOptions({ ...base, logo }, addresses)
  for (let i = 0; i < options.length; i++) {
    const jpeg = await composeCover(options[i], files.get(options[i].photo))
    const file = path.join(outDir, `cover-${i + 1}-${options[i].layout}.jpg`)
    fs.writeFileSync(file, jpeg)
    tiles.push({ input: await sharp(jpeg).resize({ width: 540 }).toBuffer(), left: 20 + i * 560, top: 20 })
    console.log(file)
  }
  const sheet = path.join(outDir, 'covers-sheet.jpg')
  await sharp({ create: { width: 20 + options.length * 560, height: 715, channels: 3, background: '#FFFFFF' } }).composite(tiles).jpeg({ quality: 88 }).toFile(sheet)
  console.log(sheet)
}

main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1) })

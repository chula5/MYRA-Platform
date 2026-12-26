// Which of a brand's pictures are worth putting on a slide first, looked at in the browser at
// thumbnail size: an upright photograph before a wide banner, and a piece photographed alone on
// a plain ground for laying on top. She can change any of them; this only saves the first choice.

import type { Ranked, Shot } from '@/lib/instagram-studio/brand-lists'
import { small } from './brand-ui'

interface Got { campaign: Shot[]; pieces: (Shot & { held?: boolean; sold?: boolean })[] }
interface Look { ratio: number; plain: boolean; alone: boolean }

/** A few at a time, whatever the number of brands: five read at once would each time out waiting for the others. */
let going = 0
const waiting: (() => void)[] = []
async function look(url: string): Promise<Look | null> {
  if (going >= 14) await new Promise<void>((go) => waiting.push(go))
  going++
  try { return await see(url) } finally { going--; waiting.shift()?.() }
}

function see(url: string): Promise<Look | null> {
  return new Promise((done) => {
    const img = new Image()
    const stop = setTimeout(() => done(null), 9000)
    img.crossOrigin = 'anonymous'
    img.onerror = () => { clearTimeout(stop); done(null) }
    img.onload = () => {
      clearTimeout(stop)
      const ratio = img.naturalWidth / img.naturalHeight
      try {
        const w = 60, h = Math.max(20, Math.round(60 / ratio)), c = document.createElement('canvas')
        c.width = w; c.height = h
        const g = c.getContext('2d', { willReadFrequently: true })!
        g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h)
        const px = g.getImageData(0, 0, w, h).data
        const at = (x: number, y: number) => [px[(y * w + x) * 4], px[(y * w + x) * 4 + 1], px[(y * w + x) * 4 + 2]]
        const ground = at(1, 1)
        const off = (x: number, y: number) => Math.max(...at(x, y).map((v, i) => Math.abs(v - ground[i])))
        let edge = 0, plain = 0
        for (let x = 0; x < w; x++) for (const y of [1, h - 2]) { edge++; if (off(x, y) < 22) plain++ }
        for (let y = 0; y < h; y++) for (const x of [1, w - 2]) { edge++; if (off(x, y) < 22) plain++ }
        let x0 = w, x1 = 0, y0 = h, y1 = 0
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (off(x, y) > 34) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
        const even = plain / edge > 0.97 && Math.min(...ground) > 200
        // A tall thin shape from head to foot is most likely someone wearing it, not the piece alone.
        const figure = (x1 - x0) / Math.max(1, y1 - y0) < 0.46 && (y1 - y0) / h > 0.74
        done({ ratio, plain: even, alone: even && x1 > x0 && !figure })
      } catch { done({ ratio, plain: false, alone: false }) }
    }
    img.src = small(url, 160)
  })
}

export async function rank(got: Got): Promise<Ranked> {
  // Pieces already in MYRA first: nothing to add, and known to be in stock. A sold-out one is never laid on.
  const pieces = [...got.pieces.filter((p) => p.held), ...got.pieces.filter((p) => !p.held)]
  const front = got.campaign.slice(0, 18), some = pieces.filter((p) => !p.sold).slice(0, 26)
  const [a, b] = await Promise.all([Promise.all(front.map((p) => look(p.url))), Promise.all(some.map((p) => look(p.url)))])
  const upright = (l: Look | null) => !!l && l.ratio >= 0.5 && l.ratio <= 1.05
  const good = front.filter((_, i) => upright(a[i]) && !a[i]!.plain)
  const worn = some.filter((_, i) => upright(b[i]) && !b[i]!.plain)
  const onWhite = some.filter((_, i) => upright(b[i]) && b[i]!.plain && !b[i]!.alone)
  const wide = front.filter((_, i) => a[i] && !upright(a[i]) && a[i]!.ratio < 1.9)
  const photos = [...good, ...worn, ...onWhite, ...wide]
  // One picture of each piece: the front and the back of a scarf are the same scarf.
  const alone = some.filter((_, i) => b[i]?.alone).filter((p, i, all) => !p.name || all.findIndex((x) => x.name === p.name) === i)
  const shot = ({ url, name }: Shot): Shot => ({ url, name })
  return { photos: (photos.length ? photos : alone.length ? alone : [...front, ...some]).map(shot), alone: alone.map(shot) }
}

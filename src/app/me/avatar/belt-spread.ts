// A belt is shot once, on her bare waist. Over a knit or a full top the waist is wider than
// that, so the top shows either side of the belt and it stops looking cinched (Chloe,
// 2026-12-02: pale blue cardigan + tan suede trousers + camel waist belt). Here the room
// measures, per outfit, how far the top fills the gap between her waist and her arms along the
// belt's rows, and the belt is drawn that much wider (scaleX about its own centre). Small
// copies of the layers are read (Cloudinary w_424), once per combination, then cached.

export type Spread = { scale: number; originX: number }   // originX as a % of the stage width

const AT = 424
const MAX = 1.25
const cache = new Map<string, Promise<Spread>>()

function small(url: string): string {
  return url.includes('res.cloudinary.com') && url.includes('/upload/') ? url.replace('/upload/', `/upload/w_${AT}/`) : url
}

async function pixels(url: string, w: number, h: number): Promise<Uint8ClampedArray> {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = small(url)
  await img.decode()
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, w, h)
  return g.getImageData(0, 0, w, h).data
}

async function measure(baseUrl: string, beltUrl: string, underUrls: string[], aspect: number): Promise<Spread> {
  const W = AT, H = Math.round(AT * aspect)
  const [base, belt, ...unders] = await Promise.all([pixels(baseUrl, W, H), pixels(beltUrl, W, H), ...underUrls.map((u) => pixels(u, W, H))])
  const on = (d: Uint8ClampedArray, x: number, y: number) => d[(y * W + x) * 4 + 3] > 128
  const under = (x: number, y: number) => unders.some((d) => on(d, x, y))
  // the stage: pale and colourless (her skin, hair and the base's grey set are not)
  const stage = (x: number, y: number) => {
    const i = (y * W + x) * 4, r = base[i], g = base[i + 1], b = base[i + 2]
    return Math.min(r, g, b) > 200 && Math.max(r, g, b) - Math.min(r, g, b) < 16
  }

  const rows: { y: number; L: number; R: number }[] = []
  for (let y = 0; y < H; y++) {
    let L = -1, R = -1
    for (let x = 0; x < W; x++) if (on(belt, x, y)) { if (L < 0) L = x; R = x }
    if (L >= 0 && R - L > W * 0.1) rows.push({ y, L, R })
  }
  if (rows.length < 3) return { scale: 1, originX: 50 }
  const cx = rows.reduce((s, r) => s + (r.L + r.R) / 2, 0) / rows.length

  // walk out from each belt edge across the top while it covers her waist or the gap beside it;
  // her arm (not stage, past the belt's own anti-aliased edge) ends the walk; a wider slack
  // let the walk run over the arm and drew the belt across the sleeves (1.20× vs 1.10×)
  const slack = Math.max(1, Math.round(W * 0.007))
  const reach = (x0: number, y: number, step: 1 | -1) => {
    let x = x0
    while (x + step >= 0 && x + step < W && under(x + step, y) && (stage(x + step, y) || Math.abs(x + step - x0) <= slack)) x += step
    return x
  }
  const needs: number[] = []
  for (const r of rows.slice(Math.floor(rows.length * 0.1), Math.ceil(rows.length * 0.9))) {
    const l = reach(r.L, r.y, -1), rr = reach(r.R, r.y, 1)
    needs.push(Math.max((cx - l) / Math.max(1, cx - r.L), (rr - cx) / Math.max(1, r.R - cx)))
  }
  needs.sort((a, b) => a - b)
  const need = needs[Math.floor(needs.length * 0.9)] ?? 1
  const scale = need < 1.02 ? 1 : Math.min(MAX, need)
  return { scale, originX: (cx / W) * 100 }
}

/** How much wider the belt is drawn over these tops. 1 = as shot. */
export function beltSpread(baseUrl: string, beltUrl: string, underUrls: string[], aspect: number): Promise<Spread> {
  const key = [baseUrl, beltUrl, ...[...underUrls].sort()].join('|')
  let p = cache.get(key)
  if (!p) {
    p = measure(baseUrl, beltUrl, underUrls, aspect).catch(() => ({ scale: 1, originX: 50 }))
    cache.set(key, p)
  }
  return p
}

// APP SCREENS for the Instagram studio's PHONE IN HAND template (src/lib/instagram-studio/layouts.ts).
//
// The phones in public/instagram/app-views still wear their case. The template has its own
// phone (a photograph of one held in front of a rail), so it wants the glass only: this cuts
// the screen out of each single phone and squares off its rounded corners, so nothing black
// shows where the photographed phone's corners are a little tighter.
//
//   node scripts/cut-app-screens.cjs
//
// A new screen also needs its line in PHONE_SCREENS.
const sharp = require('sharp')
const path = require('path')
const VIEWS = path.join(__dirname, '..', 'public', 'instagram', 'app-views')
const OUT = path.join(__dirname, '..', 'public', 'instagram', 'layouts', 'screens')
const SINGLE = ['01', '02', '06', '07', '08']
/** The phone's edge to its glass, measured on a white screen. */
const BEZEL = 22

async function cut(id) {
  const file = path.join(VIEWS, `${id}.webp`)
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H = info.height
  const solid = (x, y) => data[(y * W + x) * 4 + 3] > 128
  const row = Math.round(H / 2), col = Math.round(W / 2)
  let x0 = 0; while (!solid(x0, row)) x0++
  let x1 = W - 1; while (!solid(x1, row)) x1--
  let y0 = 0; while (!solid(col, y0)) y0++
  let y1 = H - 1; while (!solid(col, y1)) y1--
  const box = { left: x0 + BEZEL, top: y0 + BEZEL, width: x1 - x0 - BEZEL * 2 + 1, height: y1 - y0 - BEZEL * 2 + 1 }
  const screen = await sharp(file).extract(box).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = screen.info.width, h = screen.info.height, rgba = screen.data
  // The case shows at each corner: black, with nothing beyond it. Whatever of that is joined
  // to the corner (so never the clock or a dark photo) takes the colour of the glass beside it.
  const caseAt = (p) => rgba[p * 4 + 3] < 128 || rgba[p * 4] + rgba[p * 4 + 1] + rgba[p * 4 + 2] < 150
  const gone = new Uint8Array(w * h)
  for (const start of [0, w - 1, (h - 1) * w, h * w - 1]) {
    if (!caseAt(start)) continue
    const stack = [start]; gone[start] = 1
    while (stack.length) {
      const p = stack.pop(), x = p % w
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= w * h || Math.abs((q % w) - x) > 1 || gone[q] || !caseAt(q)) continue
        gone[q] = 1; stack.push(q)
      }
    }
  }
  const px = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sx = x
    if (gone[y * w + x]) { const step = x < w / 2 ? 1 : -1; while (sx > 0 && sx < w - 1 && gone[y * w + sx]) sx += step; sx = Math.max(0, Math.min(w - 1, sx + step * 4)) }
    const sI = (y * w + sx) * 4, a = rgba[sI + 3] / 255
    for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = Math.round(rgba[sI + c] * a + 255 * (1 - a))
  }
  await sharp(px, { raw: { width: w, height: h, channels: 3 } }).resize(540, 1170, { fit: 'fill' }).webp({ quality: 90 }).toFile(path.join(OUT, `${id}.webp`))
  console.log(id, box)
}

;(async () => { for (const id of SINGLE) await cut(id) })()

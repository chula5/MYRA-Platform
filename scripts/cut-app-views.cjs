// APP VIEWS for the Instagram studio's app slide (src/lib/instagram-studio/app-views.ts).
//
// Lifts the phones off the App Store screenshots so they can sit on any ground. A slide is
// 1290 x 2796 with its headline in the top quarter and the phones below on a pale ground:
// everything that is not that ground is kept, and soft shadows and edges become black at the
// right strength. Each "NN name.png" in the folder becomes public/instagram/app-views/NN.webp.
//
//   node scripts/cut-app-views.cjs "<folder of App Store screenshots>"
//
// A new view also needs its line in APP_VIEWS.
const sharp = require('sharp')
const fs = require('fs'), path = require('path')
const SRC = process.argv[2], OUT = path.join(__dirname, '..', 'public', 'instagram', 'app-views')
if (!SRC) { console.error('Give the folder of App Store screenshots'); process.exit(1) }
const Y0 = 700, T = 120

function solve(A, b) { // Gaussian elimination
  const n = b.length
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r
    ;[A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i] }
  }
  const x = new Array(n).fill(0)
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i] }
  return x
}
const basis = (x, y) => [1, x, y, x * x, x * y, y * y]

async function cut(file) {
  const { data, info } = await sharp(path.join(SRC, file)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H0 = info.height, H = H0 - Y0
  const lum = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((y + Y0) * W + x) * 3; lum[y * W + x] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] }
  // outside = light pixels joined to the border
  const outside = new Uint8Array(W * H), stack = new Int32Array(W * H); let sp = 0
  const push = (p) => { if (!outside[p] && lum[p] > T) { outside[p] = 1; stack[sp++] = p } }
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x) }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1) }
  while (sp) { const p = stack[--sp], x = p % W, y = (p / W) | 0; if (x > 0) push(p - 1); if (x < W - 1) push(p + 1); if (y > 0) push(p - W); if (y < H - 1) push(p + W) }
  // the ground as a smooth surface, fitted to outside pixels, dropping the shadowed ones
  let samples = []
  for (let y = 0; y < H; y += 6) for (let x = 0; x < W; x += 6) if (outside[y * W + x]) samples.push([x / W, y / H, lum[y * W + x]])
  let k
  for (let pass = 0; pass < 6; pass++) {
    const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), b = new Array(6).fill(0)
    for (const [x, y, v] of samples) { const f = basis(x, y); for (let i = 0; i < 6; i++) { b[i] += f[i] * v; for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j] } }
    k = solve(A, b)
    samples = samples.filter(([x, y, v]) => { const f = basis(x, y); let e = 0; for (let i = 0; i < 6; i++) e += k[i] * f[i]; return v - e > -1.5 })
  }
  // shadows only count near a phone: far from one, what is left is the fit's own error
  const R = 100, near = new Float32Array(W * H), tmp = new Float32Array(W * H)
  for (let p = 0; p < W * H; p++) near[p] = outside[p] ? 0 : 1
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) { let s = 0; for (let x = -R; x < W; x++) { if (x + R < W) s += near[y * W + x + R]; if (x - R - 1 >= 0) s -= near[y * W + x - R - 1]; if (x >= 0) tmp[y * W + x] = s / (2 * R + 1) } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -R; y < H; y++) { if (y + R < H) s += tmp[(y + R) * W + x]; if (y - R - 1 >= 0) s -= tmp[(y - R - 1) * W + x]; if (y >= 0) near[y * W + x] = s / (2 * R + 1) } }
  }
  const out = Buffer.alloc(W * H * 4)
  let x0 = W, x1 = 0, y0 = H, y1 = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, i = ((y + Y0) * W + x) * 3, o = p * 4
    if (!outside[p]) { out[o] = data[i]; out[o + 1] = data[i + 1]; out[o + 2] = data[i + 2]; out[o + 3] = 255 }
    else {
      const f = basis(x / W, y / H); let e = 0; for (let j = 0; j < 6; j++) e += k[j] * f[j]
      let a = 1 - lum[p] / e
      const w = Math.min(1, Math.max(0, near[p] / 0.06)); a = Math.min(1, Math.max(0, a - 0.058) / (1 - 0.058)); a = a * (1 + 0.6 * (1 - a)) * w * w * (3 - 2 * w)
      out[o] = out[o + 1] = out[o + 2] = 12; out[o + 3] = Math.max(0, Math.round(a * 255) - 5)
    }
    if (out[o + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  }
  const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad)
  const name = file.slice(0, 2)
  const cutOut = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).png().toBuffer()
  await sharp(cutOut).resize({ width: 1100, withoutEnlargement: true }).webp({ quality: 90, alphaQuality: 100, exact: true }).toFile(path.join(OUT, `${name}.webp`))
  console.log(name, 'box', x0, y0 + Y0, x1 - x0 + 1, y1 - y0 + 1, 'fit samples', samples.length)
}
;(async () => { for (const f of fs.readdirSync(SRC).filter((f) => /^\d\d .*\.png$/.test(f)).sort()) await cut(f) })()

// MYRA Mirror — reorder the brand's own grid into her order. Nothing is
// restyled, no link is rewritten, no cookie is touched: CSS `order` on the
// grid's children (DOM order as a fallback for non-flex grids), plus one
// small MYRA mark on a piece that was lifted. Turning the extension off for a
// site puts every tile back where the brand had it.

;(async () => {
  const { api: ext, onMessage, sendMessage } = globalThis.__myraBrowser
  const M = window.__myraMirror
  if (!M || window.top !== window) return
  const send = sendMessage
  const TOUCH_DEVICE = typeof matchMedia === 'function' && matchMedia('(hover: none), (pointer: coarse)').matches

  const state = await send({ type: 'state', host: location.host })
  if (!state || !state.connected || !state.enabled) return
  // Not every page is a shop. On a search engine or a social feed there is
  // nothing to rank, nothing to save and nothing to say: no pill, no badge,
  // no panel, and nothing sent home. A styling job that lands while she is
  // here simply waits for the next shop. MYRA follows her round shops, not
  // round the internet.
  const NON_SHOP_HOST = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.(yahoo|aol)\.[a-z.]+|yandex\.[a-z.]+|ecosia\.org|baidu\.com|qwant\.com|startpage\.com|brave\.com|perplexity\.ai|chatgpt\.com|openai\.com|claude\.ai|reddit\.com|pinterest\.[a-z.]+|youtube\.com|instagram\.com|tiktok\.com|facebook\.com)$/i
  if (NON_SHOP_HOST.test(location.host.replace(/^www\./i, '').toLowerCase())) return
  const vinted = M.isVinted()
  const shopify = M.isShopify()
  // Everything else is read from the page itself (adapters.genericGrids).
  const generic = !vinted && !shopify

  // ── SCAN IN CHROME ────────────────────────────────────────────────────────
  // Brand Watch opened this page with a marker in the fragment (never sent to
  // the retailer): a brand no server can read is being read by her Chrome
  // instead. The page is ranked as any shop page is — and for a mirror-fed
  // brand that already queues what it sees — so a scan is only this: keep
  // scrolling, click LOAD MORE, follow NEXT, and say how far it has got. The
  // scan survives a page change through sessionStorage; it is gentle on
  // purpose, one screen every few seconds, so her own address is never the
  // one that trips the wall.
  const SCAN_KEY = 'myra-mirror-scan'
  const SCAN_MAX_PAGES = 40, SCAN_MAX_MS = 10 * 60_000, SCAN_STEP_MS = 2500, SCAN_STILL_ROUNDS = 3
  const scanFromHash = (location.hash.match(/myra-scan=([0-9a-f-]{36})/i) || [])[1] || null
  let scan = null
  try {
    const stored = JSON.parse(sessionStorage.getItem(SCAN_KEY) || 'null')
    if (scanFromHash) scan = stored && stored.id === scanFromHash ? stored : { id: scanFromHash, pages: 1, keys: [], queued: 0, startedAt: Date.now() }
    else if (stored && Date.now() - stored.startedAt < 15 * 60_000) scan = stored
    if (scan) scan.keySet = new Set(scan.keys || [])
  } catch { scan = null }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const persistScan = () => { try { if (scan) sessionStorage.setItem(SCAN_KEY, JSON.stringify({ id: scan.id, pages: scan.pages, queued: scan.queued, startedAt: scan.startedAt, keys: Array.from(scan.keySet) })) } catch {} }
  if (scan) persistScan()
  let scanReportedAt = 0
  async function reportScan(done, error) {
    if (!scan) return
    if (!done && Date.now() - scanReportedAt < 3000) return
    scanReportedAt = Date.now()
    await send({ type: 'scanProgress', watchedBrandId: scan.id, seen: scan.keySet.size, queued: scan.queued, pages: scan.pages, done, error: error || null })
  }
  let scanBadgeEl = null
  function scanBadge(text) {
    if (!scanBadgeEl) {
      scanBadgeEl = document.createElement('div')
      scanBadgeEl.className = 'myra-mirror-scan'
      scanBadgeEl.style.cssText = 'position:fixed;z-index:2147483646;top:12px;left:12px;background:#141414;color:#F7F6F3;border-radius:999px;padding:10px 16px;font:600 15px/1 -apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif;letter-spacing:0;text-transform:none;box-shadow:0 10px 24px rgba(0,0,0,.25);'
      document.body.appendChild(scanBadgeEl)
    }
    scanBadgeEl.textContent = text
  }
  const scanStatus = () => `MYRA scanning · page ${scan.pages} · ${scan.keySet.size} seen · ${scan.queued} queued`
  function noteScanned(products, res) {
    if (!scan) return
    for (const p of products) scan.keySet.add(p.key)
    if (!res.cached && typeof res.queued === 'number') scan.queued += res.queued
    persistScan()
    scanBadge(scanStatus())
    void reportScan(false)
  }
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  function findLoadMore() {
    return [...document.querySelectorAll('button, a, [role="button"]')]
      .find((el) => /^(load|show|view|see)\s+more\b|^more\s+(items|products|results)\b/i.test((el.textContent || '').trim()) && visible(el) && !el.closest('.myra-mirror-panel'))
  }
  // The page after this one. Three ways a shop writes it, tried in order:
  // rel=next; a link that SAYS next (whole text, or "Go to next page" inside
  // a bigger control — J.Crew); and numbered pagination, where the only tell
  // is a page parameter one higher than this page's (Npge=2, page=3, p=2).
  const PAGE_PARAMS = ['Npge', 'page', 'p', 'pg', 'pageNumber', 'pagenumber', 'start', 'offset']
  function pageNumberOf(url) {
    try {
      const u = new URL(url, location.href)
      for (const k of PAGE_PARAMS) { const v = u.searchParams.get(k); if (v && /^\d+$/.test(v)) return { key: k, n: Number(v), u } }
      const m = u.pathname.match(/\/page\/(\d+)\b/)
      if (m) return { key: 'path', n: Number(m[1]), u }
      return { key: null, n: 1, u }
    } catch { return null }
  }
  function findNextLink() {
    const same = (a) => { try { return new URL(a.href, location.href).host === location.host } catch { return false } }
    const links = [...document.querySelectorAll('a[href]')].filter((a) => same(a) && !a.closest('.myra-mirror-panel'))
    const rel = links.find((a) => /\bnext\b/i.test(a.getAttribute('rel') || ''))
    if (rel) return rel.href
    const says = (a) => `${a.getAttribute('aria-label') || ''} ${a.getAttribute('title') || ''} ${(a.textContent || '').trim()}`.replace(/\s+/g, ' ')
    const byWord = links.find((a) => /(^|\s)(next page|next|›|»|>)(\s|$)/i.test(says(a)) && !/previous|prev\b/i.test(says(a)) && visible(a))
    if (byWord) return byWord.href
    const here = pageNumberOf(location.href)
    if (!here) return null
    const numbered = links.map((a) => ({ a, p: pageNumberOf(a.href) }))
      .filter(({ p }) => p && p.key && p.u.pathname === here.u.pathname && p.n === here.n + 1)
    return numbered[0]?.a.href ?? null
  }
  /** Pagination drawn as buttons, not links (J.Crew's numbered pages): the next one, if it can be seen. */
  function findNextButton() {
    return [...document.querySelectorAll('button, [role="button"]')].find((b) => {
      const t = `${b.getAttribute('aria-label') || ''} ${(b.textContent || '').trim()}`.replace(/\s+/g, ' ')
      return /next page|(^|\s)next(\s|$)/i.test(t) && !/slide|carousel|previous|prev\b/i.test(t) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && visible(b) && !b.closest('.myra-mirror-panel')
    })
  }
  // ── READING THE PAGES ─────────────────────────────────────────────────────
  // Her Chrome is past the wall, so the grid's pages can simply be fetched
  // and read — no scrolling, no tiles recycled out from under us, a few
  // hundred pieces in seconds. Two readers: the tiles in the HTML (most
  // shops), and the product list a Next.js shop embeds as JSON (J.Crew, where
  // the tiles are drawn on the client and the HTML holds only a handful).
  // Reiss files every piece under /style/<code>/<id>; without it the scan
  // fell back to scrolling and saw 10 of 329 new-in pieces (2026-10-24).
  // …and the shops that file a piece as a page of its own: Marni's
  // /en-gb/skirts-GOMA0862A0UTC722EBR40.html, Tory Burch's
  // /en-gb/clothing/dresses/embellished-silk-dress/185410.html. A .html page
  // whose own name carries a digit is a product; a category page's does not.
  // Without it both scans read nothing from the HTML and stopped at what the
  // first screen happened to show — Marni 45 of 186, Tory Burch 4 (2026-11-08).
  const PRODUCT_HREF = /\/(products?|p|item|items|shop\/product|dp|style)\/[^?#]+|\/[^/?#]*\d[^/?#]*\.html(?:[?#]|$)/i
  const JUNK_IMG = /logo|sprite|icon|placeholder|spinner|loading|\/assets\/ref_|pixel|blank\.|1x1/i
  const SCAN_FEED_CHUNK = 150
  const toPrice = (s) => { const n = Number(String(s ?? '').replace(/[^\d.,]/g, '').replace(/,(\d{2})$/, '.$1').replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : null }
  function parseHtmlTiles(doc, base) {
    const out = new Map()
    const origin = (() => { try { return new URL(base).origin } catch { return location.origin } })()
    const abs = (h) => { try { return new URL(h, base).href.split(/[?#]/)[0] } catch { return null } }
    for (const a of doc.querySelectorAll('a[href]')) {
      const raw = a.getAttribute('href') || ''
      if (!PRODUCT_HREF.test(raw)) continue
      const key = abs(raw)
      if (!key || !key.startsWith(origin) || out.has(key)) continue
      // The tile: the highest ancestor still about this one piece.
      let el = a
      for (let i = 0; i < 6 && el.parentElement && el.parentElement !== doc.body; i++) {
        const parent = el.parentElement
        const n = new Set([...parent.querySelectorAll('a[href]')].map((x) => x.getAttribute('href') || '').filter((h) => PRODUCT_HREF.test(h)).map(abs)).size
        if (n > 1) break
        el = parent
      }
      const image = [...el.querySelectorAll('img')]
        .map((i) => i.getAttribute('src') || i.getAttribute('data-src') || (i.getAttribute('srcset') || i.getAttribute('data-srcset') || '').split(/[ ,]/)[0] || '')
        .map((src) => (src && !/^data:/i.test(src) && !JUNK_IMG.test(src) ? abs(src) : null))
        .find(Boolean) || null
      const heading = el.querySelector('h1,h2,h3,h4,[class*="name" i],[class*="title" i]')
      const title = (heading?.textContent || el.querySelector('img')?.getAttribute('alt') || a.getAttribute('aria-label') || a.getAttribute('title') || a.textContent || '')
        .replace(/\s+/g, ' ').trim().slice(0, 200)
      if (!title || !image) continue
      const text = el.textContent || ''
      out.set(key, { url: key, title, price: toPrice((text.match(/[£$€]\s?\d[\d,]*(?:\.\d{1,2})?/) || [])[0]), image, available: !/sold out|out of stock/i.test(text) })
    }
    return out
  }
  function findProductArrays(o, out = [], depth = 0) {
    if (!o || typeof o !== 'object' || depth > 9) return out
    if (Array.isArray(o)) {
      const looksLikeProducts = o.length >= 5 && o.every((x) => x && typeof x === 'object')
        && o.slice(0, 3).every((x) => (x.name || x.productDescription || x.title || x.productName) && (x.url || x.slug || x.productCode || x.handle))
      if (looksLikeProducts) out.push(o)
      else for (const x of o) findProductArrays(x, out, depth + 1)
      return out
    }
    for (const k of Object.keys(o)) findProductArrays(o[k], out, depth + 1)
    return out
  }
  function parseNextData(html, base) {
    const out = new Map()
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
    if (!m) return out
    let j
    try { j = JSON.parse(m[1]) } catch { return out }
    let host = ''
    try { host = new URL(base).host } catch {}
    for (const arr of findProductArrays(j.props)) {
      for (const p of arr) {
        const title = String(p.productDescription || p.name || p.productName || p.title || '').trim()
        const href = p.url || p.slug || (p.handle ? `/products/${p.handle}` : null)
        if (!title || !href) continue
        let url
        try { url = new URL(href, base).href.split(/[?#]/)[0] } catch { continue }
        const imgField = Object.entries(p).find(([k, v]) => /image|img|thumbnail/i.test(k) && typeof v === 'string' && /^https?:/.test(v))
        let image = imgField ? imgField[1] : null
        // J.Crew keeps no picture on the product: the image is its code and colour.
        if (!image && /(^|\.)jcrew\.com$/i.test(host) && p.productCode) image = `https://www.jcrew.com/s7-img-facade/${p.productCode}_${p.defaultColorCode || p.colors?.[0]?.colorCode || ''}?wid=600`
        if (!image) continue
        out.set(url, { url, title: title.slice(0, 200), price: toPrice(p.listPrice?.amount ?? p.price?.amount ?? p.price ?? p.searchPrice), image, available: true })
      }
    }
    return out
  }
  async function fetchPage(url, attempt = 0) {
    try {
      const r = await fetch(url, { credentials: 'include', headers: { accept: 'text/html' } })
      // One bad answer is not the end of the grid — a wall or a hiccup mid-scan
      // (J.Crew stopped at page 2 while another scan ran beside it). Once more, after a pause.
      if (!r.ok) { if (attempt < 2) { await sleep(2500 * (attempt + 1)); return fetchPage(url, attempt + 1) } return null }
      const html = await r.text()
      const found = parseHtmlTiles(new DOMParser().parseFromString(html, 'text/html'), url)
      for (const [k, v] of parseNextData(html, url)) if (!found.has(k)) found.set(k, v)
      return found
    } catch { if (attempt < 2) { await sleep(2500 * (attempt + 1)); return fetchPage(url, attempt + 1) } return null }
  }
  const pageUrlWith = (key, n) => { const u = new URL(location.href.split('#')[0]); u.searchParams.set(key, String(n)); return u.toString() }
  /** Send what this page added, in batches; returns how many were new. */
  async function feedScan(found) {
    if (!scan) return 0
    const fresh = [...found.values()].filter((p) => !scan.keySet.has(p.url))
    for (const p of fresh) scan.keySet.add(p.url)
    for (let i = 0; i < fresh.length; i += SCAN_FEED_CHUNK) {
      const res = await send({ type: 'scanFeed', host: location.host, products: fresh.slice(i, i + SCAN_FEED_CHUNK).map((p) => ({ url: p.url, title: p.title, brand: null, type: null, price: p.price, image: p.image, available: p.available })) })
      if (res && typeof res.queued === 'number') scan.queued += res.queued
    }
    persistScan()
    scanBadge(scanStatus())
    void reportScan(false)
    return fresh.length
  }
  /**
   * Which parameter turns the page: the one in this URL if it has one, else
   * page, Npge, p… tried in turn — the first that yields pieces the first
   * page did not have. Cumulative when page 2 still carries page 1's pieces
   * (Reformation): then a high page number holds everything up to it.
   */
  async function findPaginator(firstKeys) {
    const here = pageNumberOf(location.href)
    const keys = here?.key && here.key !== 'path' ? [here.key] : []
    for (const k of PAGE_PARAMS) if (!keys.includes(k)) keys.push(k)
    for (const key of keys) {
      const page2 = await fetchPage(pageUrlWith(key, 2))
      if (!page2 || !page2.size) continue
      const fresh = [...page2.keys()].filter((k) => !firstKeys.has(k)).length
      if (!fresh) { await sleep(500); continue }
      const carried = [...firstKeys].filter((k) => page2.has(k)).length
      return { key, page2, cumulative: carried >= Math.min(firstKeys.size, 4) && page2.size > firstKeys.size }
    }
    return null
  }
  // ── INDITEX ──────────────────────────────────────────────────────────────
  // Massimo Dutti's grid is an Angular page with nothing in its HTML; the
  // pieces come from the shop's own JSON API, which her Chrome may call as
  // the page does. The inline config names the store and the category, the
  // grid call lists every piece in it, and the product call (25 at a time)
  // carries name, pictures, price and sizes. A "bundle" is a look of several
  // pieces — the pieces inside it are what Brand Watch wants.
  const INDITEX_HOST = /(^|\.)massimodutti\.com$/i
  /** The best of an Inditex piece's pictures: the lead shot, then the shoot in order, never a swatch, chip, thumbnail or landscape crop. */
  function inditexLeadImage(urls) {
    const shot = (u) => (String(u).match(/-(o\d+|r|c|t\d*|w\d+)\.(?:jpe?g|png|webp)(?:\?|$)/i) || [])[1] || null
    const shots = urls.filter(Boolean).map((u) => ({ u, s: shot(u) }))
    const o = shots.filter((x) => x.s && /^o\d+$/i.test(x.s)).sort((a, b) => Number(a.s.slice(1)) - Number(b.s.slice(1)))
    if (o.length) return o[0].u
    const plain = shots.find((x) => !x.s)
    return plain ? plain.u : null
  }
  async function scanInditex() {
    if (!INDITEX_HOST.test(location.host)) return false
    const html = document.documentElement.innerHTML
    const num = (k) => (html.match(new RegExp(`"${k}"\\s*:\\s*"?(\\d+)`)) || [])[1] || null
    const store = num('iStoreId'), category = num('iCategoryId'), catalog = num('iCatalogId') || store
    if (!store || !category) return false
    scanBadge('MYRA scanning · reading the catalogue…')
    const api = async (path) => {
      try { const r = await fetch(`/itxrest/3/catalog/store/${store}/${catalog}/${path}`, { credentials: 'include' }); return r.ok ? await r.json() : null } catch { return null }
    }
    const grid = await api(`category/${category}/product?languageId=-1&showProducts=false&appId=1`)
    const ids = [...new Set((grid?.productIds || []).filter((x) => typeof x === 'number'))]
    if (!ids.length) return false
    const country = location.pathname.split('/')[1] || ''
    for (let i = 0; i < ids.length && scan; i += 25) {
      const page = await api(`productsArray?languageId=-1&productIds=${ids.slice(i, i + 25).join(',')}&appId=1`)
      const found = new Map()
      for (const p of page?.products || []) {
        for (const b of p.type === 'BundleBean' ? p.bundleProductSummaries || [] : [p]) {
          const title = String(b.name || b.nameEn || '').trim()
          if (!title || !b.productUrl || !b.productUrlParam) continue
          const url = `${location.origin}/${country}/${b.productUrl}?pelement=${b.productUrlParam}`
          const medias = (b.detail?.xmedia?.[0]?.xmediaItems || []).flatMap((x) => x.medias || [])
          // The shots a piece carries: "-o1" is the page's own lead picture
          // (worn, portrait), "-o2".."-o12" the rest of the shoot, "-r" a
          // 40×40 colour swatch, "-c" a cut-out colour chip, "-t" a thumbnail
          // and "-w" a landscape editorial crop. The reader used to take "-w"
          // first and otherwise whatever came first in the list, which on
          // Massimo Dutti was the swatch: 73 of 151 queued pieces showed a
          // blurred 40-pixel square or a zoomed-in collar (2026-11-06).
          const image = inditexLeadImage(medias.map((m) => m.url || ''))
          if (!image) continue
          const sizes = (b.detail?.colors || []).flatMap((c) => c.sizes || [])
          const pence = Number(sizes.find((s) => s.price)?.price)
          found.set(url, { url, title: title.slice(0, 200), price: Number.isFinite(pence) && pence > 0 ? pence / 100 : null, image, available: b.isBuyable !== false && (!sizes.length || sizes.some((s) => s.visibilityValue === 'SHOW')) })
        }
      }
      scan.pages = Math.floor(i / 25) + 1
      await feedScan(found)
      await sleep(400)
    }
    return true
  }
  /** Read the grid by its pages. False when the shop has no page URLs — then the scroll loop takes over. */
  async function scanByFetch() {
    scanBadge('MYRA scanning · reading the pages…')
    const first = (await fetchPage(location.href.split('#')[0])) || new Map()
    for (const p of productOf.values()) if (p.url && p.image && !first.has(p.url)) first.set(p.url, { url: p.url, title: p.title, price: p.price, image: p.image, available: p.available })
    await feedScan(first)
    const firstKeys = new Set(first.keys())
    const pag = await findPaginator(firstKeys)
    if (!pag) return false
    scan.pages = 2
    await feedScan(pag.page2)
    const deadline = scan.startedAt + SCAN_MAX_MS
    if (!pag.cumulative) {
      // A shop's pages can overlap and drift between requests (J.Crew's
      // "best of" sort reshuffles as it goes), so one page that adds nothing
      // is not the end — three in a row, or an empty page, is.
      let quiet = 0
      for (let n = 3; n <= SCAN_MAX_PAGES && Date.now() < deadline; n++) {
        const found = await fetchPage(pageUrlWith(pag.key, n))
        if (!found || !found.size) break
        scan.pages = n
        quiet = (await feedScan(found)) === 0 ? quiet + 1 : 0
        if (quiet >= 3) break
        await sleep(1000)
      }
      return true
    }
    // Cumulative: stride up until a page falls back to the start (past the
    // end) or adds nothing, then feel for the true end in smaller steps.
    let prev = pag.page2.size, lastGood = 2
    for (let n = 8; n <= SCAN_MAX_PAGES * 2 && Date.now() < deadline; n += 8) {
      const found = await fetchPage(pageUrlWith(pag.key, n))
      if (!found) break
      const fresh = await feedScan(found)
      if (found.size < prev) break
      prev = found.size; lastGood = n; scan.pages = n
      if (fresh === 0) break
      await sleep(800)
    }
    for (const step of [4, 2, 1]) {
      const n = lastGood + step
      const found = await fetchPage(pageUrlWith(pag.key, n))
      if (!found) continue
      await feedScan(found)
      if (found.size >= prev) { prev = found.size; lastGood = n; scan.pages = n }
      await sleep(600)
    }
    return true
  }

  async function finishScan(reason) {
    if (!scan) return
    scanBadge(`MYRA done · ${scan.keySet.size} seen · ${scan.queued} queued — in Brand Watch`)
    await reportScan(true, reason === 'time' ? 'stopped after 8 minutes' : null)
    try { sessionStorage.removeItem(SCAN_KEY) } catch {}
    scan = null
  }
  async function scanLoop() {
    let still = 0, lastCount = -1
    while (scan) {
      if (Date.now() - scan.startedAt > SCAN_MAX_MS) return finishScan('time')
      // An instant scroll, never a smooth one: a shop that sets
      // scroll-behavior: smooth (Sézane, Reformation) animates scrollBy, and
      // in a tab behind her nothing animates — the page would never move.
      window.scrollTo({ top: scrollY + Math.round(innerHeight * 0.9), behavior: 'instant' })
      await sleep(SCAN_STEP_MS)
      if (!scan) return
      // Read the tiles the scroll has just drawn, straight from the live page:
      // a shop that renders its grid as she scrolls (Tory Burch) never serves
      // them in any fetchable page, and the ranking pass alone was not seeing them.
      await feedScan(parseHtmlTiles(document, location.href.split('#')[0]))
      // Growth is measured in pieces seen, not tiles on the page: a grid that
      // recycles its tiles as it scrolls (Reformation) never has more than a
      // screenful in the DOM, however far it has gone.
      const count = scan.keySet.size
      if (count !== lastCount) { lastCount = count; still = 0; continue }
      const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 240
      if (!atBottom) continue
      if (++still < SCAN_STILL_ROUNDS) continue
      // Three looks at the bottom with nothing new: the rest is behind a
      // button, on the next page, or there is no more.
      const more = findLoadMore()
      if (more) { more.click(); still = 0; await sleep(SCAN_STEP_MS); continue }
      const next = findNextLink()
      if (next && scan.pages < SCAN_MAX_PAGES) { scan.pages += 1; persistScan(); await reportScan(false); location.href = next; return }
      // No link, but a NEXT button: a shop that pages in place. Click it,
      // count the page, and keep reading from the top of the new one.
      const nextButton = scan.pages < SCAN_MAX_PAGES ? findNextButton() : null
      if (nextButton) { scan.pages += 1; persistScan(); await reportScan(false); nextButton.click(); still = 0; lastCount = -1; lastSig = ''; await sleep(SCAN_STEP_MS * 2); window.scrollTo({ top: 0, behavior: 'instant' }); continue }
      return finishScan('end')
    }
  }

  // SAFARI LEAVES THE SHOP'S ORDER ALONE (Chloe, 2026-11-19). The page is
  // still read and ranked — that is what the "Here are our picks for you" bar
  // at the top is made from — but in Safari the tiles stay exactly where the
  // shop put them: no re-ordering and no lifted marks. Chrome still re-orders.
  const REORDER = !String(ext.runtime.getURL('') || '').startsWith('safari-web-extension:')

  const LIFT_MIN = 0.6 // named / core-family and above earn the mark
  const WHY = {
    named: 'one of your brands', wardrobe: 'in your wardrobe', shopped: 'you shop them', liked: 'you liked them',
    learned: 'learned from your decisions', similar: 'close to your brands', baseline: '', input_only: 'input only',
  }
  const FIT = { yes: ' · in your size', no: ' · not your size', sold_out: ' · sold out in your size', unknown: '' }

  let running = false, lastSig = '', lastLifted = 0, lastTotal = 0
  const touched = new Set()
  const productOf = new Map() // tile el → { key, url, title, brand, type, price, image, available }

  // ── WHAT DO I WEAR WITH THIS ──────────────────────────────────────────────
  // On hover a piece offers two things: MYRA's answer to "what do I wear with
  // this?" and a place to keep it. The answer builds in a panel on the right
  // that survives her walking on to the next page — the work runs in the
  // extension, not in this tab.
  const API = state.apiBase.replace(/\/+$/, '')
  const FONT = '-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif'
  let menu = null

  function closeMenu() { menu?.remove(); menu = null }
  const onKey = (e) => { if (e.key === 'Escape') { closeMenu(); closePanel(); closePicks(); stopPicking() } }
  document.addEventListener('keydown', onKey)
  document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target)) closeMenu() }, true)

  function openMenu(anchor, product) {
    closeMenu()
    const r = anchor.getBoundingClientRect()
    menu = document.createElement('div')
    menu.className = 'myra-mirror-menu'
    menu.style.cssText = `position:fixed;z-index:2147483647;left:${Math.min(r.left, window.innerWidth - 260)}px;top:${Math.min(r.bottom + 8, window.innerHeight - 140)}px;width:248px;background:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.22);padding:10px;font:500 14px/1.35 ${FONT};color:#2B2B2B;`
    const opt = (label, hint, mode) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.style.cssText = 'display:block;width:100%;text-align:left;border:0;background:#F4F4F2;border-radius:14px;padding:11px 14px;margin:6px 0;cursor:pointer;font:inherit;color:inherit;'
      b.innerHTML = `<span style="display:block;font-weight:600">${label}</span><span style="display:block;opacity:.62;font-size:12.5px">${hint}</span>`
      b.addEventListener('mouseenter', () => { b.style.background = '#E9E9E6' })
      b.addEventListener('mouseleave', () => { b.style.background = '#F4F4F2' })
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); closeMenu(); stopPicking(); startStyling(product, mode) })
      return b
    }
    menu.append(
      opt('Style with my wardrobe', 'Built around pieces you own', 'wardrobe'),
      opt('Style with new pieces', 'From the brands MYRA knows', 'inspiration'),
    )
    document.body.appendChild(menu)
  }

  // A stale service worker answers "unknown message": the page has the new
  // code and the extension's own background does not. Say what to do.
  let loadedVersion = null
  try { loadedVersion = ext.runtime.getManifest().version } catch { /* not available in some contexts */ }
  const RELOAD_NOTE = `Reload MYRA Mirror at chrome://extensions — the page is version ${loadedVersion ?? '?'} and its background is older.`
  const friendly = (e) => (/unknown message/i.test(String(e ?? '')) ? RELOAD_NOTE : e)

  async function startStyling(product, mode) {
    openPanel({ status: 'loading', product, mode })
    noteBuilding({ status: 'loading', product, mode })
    const r = await send({ type: 'styleStart', product, mode })
    if (!r?.error) { if (r?.job) renderPanel(r.job) ; return }
    // An extension whose background is older than this page does not know
    // styleStart. Rather than stop, ask MYRA from here — the answer is the
    // same, it just does not survive leaving the page.
    if (/unknown message/i.test(String(r.error))) return styleFromPage(product, mode)
    renderPanel({ status: 'error', product, mode, error: friendly(r.error) })
  }

  /**
   * The fallback path: this page talks to MYRA itself. The token is read from
   * chrome.storage directly — the same store the worker keeps it in — so a
   * background of any age cannot stand between her and an answer.
   */
  async function creds() {
    try {
      const st = await ext.storage.local.get(['token', 'apiBase'])
      if (st?.token) return { token: st.token, apiBase: st.apiBase }
    } catch { /* an older Chrome, or storage denied: ask the worker instead */ }
    const t = await send({ type: 'token' })
    return t?.token ? t : null
  }

  /** Keep a piece. Through the worker when it knows how, else straight to MYRA. */
  async function savePiece(product) {
    const r = await send({ type: 'saveProduct', product })
    if (r && !r.error) return r
    if (r && !/unknown message/i.test(String(r.error))) return r
    const t = await creds()
    if (!t?.token) return { error: `Connect MYRA first · ${RELOAD_NOTE}` }
    try {
      const res = await fetch(`${(t.apiBase || API).replace(/\/+$/, '')}/api/mirror/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
        body: JSON.stringify({ product }),
      })
      return await res.json()
    } catch (err) { return { error: String(err?.message || err) } }
  }

  async function styleFromPage(product, mode) {
    const t = await creds()
    if (!t?.token) { renderPanel({ status: 'error', product, mode, error: `Connect MYRA first · ${RELOAD_NOTE}` }); return }
    const base = (t.apiBase || API).replace(/\/+$/, '')
    const ask = async (quick) => {
      const res = await fetch(`${base}/api/mirror/style`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
        body: JSON.stringify({ ...product, mode, quick }),
      })
      return res.json()
    }
    try {
      const quick = await ask(true).catch(() => null)
      if (quick && !quick.error && (quick.looks || []).length) {
        renderPanel({ status: 'partial', product, mode, looks: quick.looks })
      }
      const full = await ask(false)
      if (full?.error || !(full?.looks || []).length) {
        renderPanel({ status: 'error', product, mode, error: `${full?.error || 'MYRA could not style this'} · ${RELOAD_NOTE}` })
        return
      }
      renderPanel({ status: 'done', product, mode, looks: full.looks, note: RELOAD_NOTE })
    } catch (err) {
      renderPanel({ status: 'error', product, mode, error: `${err?.message || err} · ${RELOAD_NOTE}` })
    }
  }

  // ── The panel on the right ────────────────────────────────────────────────
  // One panel, two views. HOME is where the badge opens to: everything MYRA
  // has styled for her, newest first, and a way to style something on this
  // page. LOOKS is one styling — the answer to "what do I wear with this?".
  let panel = null
  let panelView = null // 'home' | 'looks'
  function hidePanel() { panel?.remove(); panel = null; panelView = null }
  function closePanel() {
    hidePanel()
    // The job the panel showed is done with (it stays in her history); one
    // still building carries on in the worker and lights the dot when done.
    void send({ type: 'styleClose' })
    maybePicksBadge()
    badgeIdle()
  }
  function ensurePanelEl() {
    hideTopBanner()
    closePicks()
    // The panel is where a styling lands: once it is open the badge has
    // nothing left to say about it.
    jobBuilding = false
    badgeSay(null)
    badgeMark()
    if (panel) return
    ensureCss()
    panel = document.createElement('div')
    panel.className = 'myra-mirror-panel'
    panel.style.cssText = `position:fixed;z-index:2147483646;top:12px;right:12px;bottom:12px;width:min(420px,calc(100vw - 24px));background:linear-gradient(160deg,#F7F7F9 0%,#E9E9EC 55%,#DEDEE2 100%);border-radius:24px;box-shadow:0 24px 60px rgba(0,0,0,.26);overflow:hidden auto;font:400 14px/1.4 ${FONT};color:#2B2B2B;transform:translateX(24px);opacity:0;transition:transform .28s ease,opacity .28s ease;`
    document.body.appendChild(panel)
    // Slides in from the edge, like her dressing room panel.
    requestAnimationFrame(() => { if (panel) { panel.style.transform = 'translateX(0)'; panel.style.opacity = '1' } })
  }
  function openPanel(job) {
    // Opening the panel answers the dot: whatever was waiting is now in view.
    jobWaiting = false
    badgeMark()
    ensurePanelEl()
    renderPanel(job)
  }

  const panelHead = (title, sub, extra = '') => `
      <div style="position:sticky;top:0;z-index:2;background:rgba(247,247,249,.92);backdrop-filter:blur(8px);padding:18px 18px 12px">
        <div style="display:flex;gap:12px;align-items:flex-start">
          <img src="${esc(ext.runtime.getURL('icons/mirror.png'))}" alt="" style="width:26px;height:auto;flex:0 0 auto;margin-top:2px">
          <div style="flex:1;min-width:0">
            <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">MYRA <span style="opacity:.55">${esc(loadedVersion ?? '?')}</span></div>
            <div style="font-size:19px;font-weight:600;line-height:1.2;margin-top:3px;letter-spacing:.01em">${title}</div>
            <div style="font-size:13px;opacity:.6;margin-top:3px">${sub}</div>
          </div>
          <button type="button" data-myra="close" aria-label="Close" style="flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:0;background:#EFEFED;font-size:18px;cursor:pointer;color:#2B2B2B">×</button>
        </div>
        ${extra}
      </div>`
  const BTN_DARK = `border:0;border-radius:999px;background:#141414;color:#F7F6F3;padding:10px 15px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer;white-space:nowrap`
  const BTN_LIGHT = `border:0;border-radius:999px;background:#fff;color:#2B2B2B;padding:10px 15px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer;white-space:nowrap;box-shadow:0 2px 10px rgba(43,43,43,.08)`

  const ago = (t) => {
    const m = Math.max(0, Math.round((Date.now() - Number(t || 0)) / 60000))
    if (m < 1) return 'just now'
    if (m < 60) return `${m} min ago`
    const h = Math.round(m / 60)
    if (h < 24) return `${h} hr${h === 1 ? '' : 's'} ago`
    const d = Math.round(h / 24)
    return `${d} day${d === 1 ? '' : 's'} ago`
  }
  const modeLabelOf = (mode) => (mode === 'wardrobe' ? 'with your wardrobe' : 'with new pieces')

  // HOME has two tabs: STYLED (her recent stylings) and MORE OF THE SAME (the
  // library pieces closest to what she kept or looked at — the same door FOR
  // YOU shows in the app). The one she chose is kept for the session. Each
  // tab ends in a way into MYRA itself, straight to that door.
  const MYRA_SITE = 'https://www.myraassistant.co.uk'

  // ── TRY ON THE AVATAR ─────────────────────────────────────────────────────
  // Her avatar (made in MYRA, /me/avatar) wearing the piece she is looking
  // at, or a whole look MYRA has just built. The person button is the same
  // everywhere: on a shop's tiles, on the piece card, on every piece in a
  // look, and under each look. A click asks MYRA to make the picture (it is a
  // real shoot, about a minute a piece, so it is never made by a hover); once
  // it exists, resting the cursor on the button shows it. Everything is kept
  // by MYRA, so the second look at anything is instant.
  const PERSON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;pointer-events:none"><circle cx="12" cy="5.2" r="2.7"/><path d="M6.5 21v-7.2c0-2.6 2.2-4.6 5.5-4.6s5.5 2 5.5 4.6V21"/></svg>'
  const TRY_LABEL = 'Try it on'
  const TRY_POLL_MS = 5000
  const TRY_WAIT_MS = 8 * 60_000
  const tryOns = new Map()    // key → { state, image_url, done, total, message }
  const tryAsks = new Map()   // key → what MYRA is asked: { product } | { item_id } | { items }
  const tryRunning = new Set()
  const tryAsked = new Set()  // asked for by her tap in this tab: the picture opens on its own when it lands
  let tryPop = null, tryHover = null

  /** A short, attribute-safe name for one ask; remembers the ask under it. */
  function tryKeyFor(ask) {
    const text = ask.items ? `look:${ask.items.slice().sort().join(',')}` : ask.item_id ? `item:${ask.item_id}` : `url:${String(ask.product?.url || '').split(/[?#]/)[0]}`
    let h = 5381
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0
    const key = `t${h.toString(36)}${text.length.toString(36)}`
    tryAsks.set(key, ask)
    return key
  }

  async function tryCall(ask, start) {
    const t = await creds()
    if (!t?.token) return { state: 'failed', message: `Connect MYRA first · ${RELOAD_NOTE}` }
    try {
      const res = await fetch(`${(t.apiBase || API).replace(/\/+$/, '')}/api/mirror/avatar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
        body: JSON.stringify({ ...ask, start }),
      })
      const r = await res.json().catch(() => null)
      if (r?.state) return r
      return { state: 'failed', message: res.status === 404 ? 'MYRA is being updated — try again shortly' : (r?.error || `MYRA could not do that (${res.status})`) }
    } catch (err) { return { state: 'failed', message: String(err?.message || err) } }
  }

  function tryText(st) {
    if (!st || st.state === 'idle') return TRY_LABEL
    if (st.state === 'making') return st.total ? `Putting it on you… ${Math.min((st.done || 0) + 1, st.total)} of ${st.total}` : 'Putting it on you…'
    if (st.state === 'ready') return 'On you'
    if (st.state === 'no_avatar') return 'Make my avatar'
    return st.message || 'Try again'
  }

  const tryPicture = (key) => {
    const st = tryOns.get(key)
    return st?.state === 'ready' && st.image_url
      ? `<div style="position:relative;aspect-ratio:3/4;background:#E4E2DD;overflow:hidden"><img data-myra-img src="${esc(st.image_url)}" alt="On you" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top"></div>`
      : ''
  }

  /** Bring every button and picture slot for this ask up to date, wherever it has been drawn. */
  function paintTryOns(key) {
    const st = tryOns.get(key)
    document.querySelectorAll(`[data-myra-try="${key}"]`).forEach((el) => {
      const kind = el.dataset.myraTryKind
      if (kind === 'img') { el.innerHTML = tryPicture(key); return }
      if (kind === 'disc') {
        el.title = tryText(st)
        el.setAttribute('aria-label', tryText(st))
        const on = st?.state === 'ready'
        el.style.background = on ? '#141414' : 'rgba(255,255,255,.95)'
        el.style.color = on ? '#F7F6F3' : st?.state === 'failed' ? '#9B3A3A' : '#2B2B2B'
        el.style.opacity = st?.state === 'making' ? '.55' : '1'
        return
      }
      el.textContent = tryText(st)
    })
    if (st?.state !== 'ready') return
    // Her cursor is still on the button: show it there. She tapped it earlier
    // and moved on: open it at that button anyway — it took a minute or two,
    // and a label that only reads "See on your avatar" is easy to miss.
    const anchor = tryHover?.key === key && tryHover.el.isConnected
      ? tryHover.el
      : tryAsked.has(key) ? Array.from(document.querySelectorAll(`[data-myra-try="${key}"]`)).find((el) => el.dataset.myraTryKind !== 'img' && el.isConnected) : null
    if (anchor) { showTryPop(anchor, st.image_url); tryAsked.delete(key) }
  }

  async function runTryOn(key, start) {
    const ask = tryAsks.get(key)
    if (!ask || tryRunning.has(key)) return
    tryRunning.add(key)
    try {
      let st = await tryCall(ask, start)
      // A quiet look that finds nothing changes nothing on the page.
      if (!start && st.state !== 'ready' && st.state !== 'making') return
      tryOns.set(key, st); paintTryOns(key)
      const until = Date.now() + TRY_WAIT_MS
      while (st.state === 'making' && Date.now() < until) {
        await new Promise((ok) => setTimeout(ok, TRY_POLL_MS))
        st = await tryCall(ask, false)
        if (st.state === 'idle') st = { state: 'failed', message: 'Try again' }
        tryOns.set(key, st); paintTryOns(key)
      }
      if (st.state === 'making') { tryOns.set(key, { state: 'failed', message: 'Still being made — ask again in a minute' }); paintTryOns(key) }
    } finally { tryRunning.delete(key) }
  }

  function hideTryPop() { tryPop?.remove(); tryPop = null }
  function showTryPop(anchor, url) {
    hideTryPop()
    if (!url) return
    const r = anchor.getBoundingClientRect()
    const W = 264, H = 352 + 30
    tryPop = document.createElement('div')
    const left = r.left - W - 12 > 8 ? r.left - W - 12 : Math.min(innerWidth - W - 8, r.right + 12)
    const top = Math.max(8, Math.min(innerHeight - H - 8, r.top + r.height / 2 - H / 2))
    tryPop.style.cssText = `position:fixed;left:${Math.round(left)}px;top:${Math.round(top)}px;width:${W}px;z-index:2147483647;pointer-events:none;background:#F7F6F3;border-radius:16px;overflow:hidden;box-shadow:0 14px 44px rgba(20,20,20,.28);font:500 12px/1 ${FONT};color:#2B2B2B`
    tryPop.innerHTML = `<div style="aspect-ratio:3/4;background:#E4E2DD"><img data-myra-img src="${esc(url)}" alt="On you" style="display:block;width:100%;height:100%;object-fit:cover;object-position:top"></div><div style="padding:10px 12px;font-size:15px;font-weight:600;letter-spacing:0;text-transform:none;opacity:.75">On you</div>`
    document.documentElement.appendChild(tryPop)
  }

  // A dead picture takes its tile with it (or just itself where there is no
  // tile): never a blank box. Error events do not bubble, so listen in capture.
  document.addEventListener('error', (e) => {
    const img = e.target
    if (!img || img.tagName !== 'IMG' || !img.hasAttribute?.('data-myra-img')) return
    const tile = img.closest('[data-myra-tile]')
    ;(tile || img).remove()
  }, true)

  const tryButtonAt = (e) => {
    const b = e.target?.closest?.('[data-myra-try]')
    return b && b.dataset.myraTryKind !== 'img' ? b : null
  }
  document.addEventListener('click', (e) => {
    const b = tryButtonAt(e)
    if (!b) { hideTryPop(); return }
    e.preventDefault(); e.stopPropagation()
    const key = b.dataset.myraTry
    const st = tryOns.get(key)
    if (st?.state === 'no_avatar') { window.open(`${MYRA_SITE}/me/avatar`, '_blank', 'noopener'); return }
    if (st?.state === 'ready') { showTryPop(b, st.image_url); return }
    if (st?.state === 'making') return
    tryHover = { key, el: b }
    tryAsked.add(key)
    tryOns.set(key, { state: 'making' }); paintTryOns(key)
    runTryOn(key, true)
  }, true)
  document.addEventListener('mouseover', (e) => {
    const b = tryButtonAt(e)
    if (!b || tryHover?.el === b) return
    const key = b.dataset.myraTry
    tryHover = { key, el: b }
    const st = tryOns.get(key)
    if (st?.state === 'ready') showTryPop(b, st.image_url)
    // Not asked for in this tab: MYRA may already have it from another day.
    // Looking costs nothing; making it waits for her click.
    else if (!st) runTryOn(key, false)
  }, true)
  document.addEventListener('mouseout', (e) => {
    const b = tryButtonAt(e)
    if (!b || b.contains(e.relatedTarget)) return
    if (tryHover?.el === b) tryHover = null
    hideTryPop()
  }, true)
  const HOME_TAB_KEY = 'myra-mirror-home-tab'
  let homeTab = 'styled'
  try { if (sessionStorage.getItem(HOME_TAB_KEY) === 'similar') homeTab = 'similar' } catch {}
  const rememberHomeTab = (t) => { homeTab = t; try { sessionStorage.setItem(HOME_TAB_KEY, t) } catch {} }
  let homeState = null // the last thing renderHome drew, so a tab switch redraws without asking again
  let similarData = null // { pieces } | { error } once the worker has answered
  let similarAsking = false
  async function loadSimilar() {
    if (similarAsking) return
    similarAsking = true
    const r = await send({ type: 'similar' })
    similarAsking = false
    similarData = r || { error: 'unknown message' }
    if (panel && panelView === 'home') renderHome(homeState || { loading: true })
  }
  const seeMore = (path) => `<div style="padding:14px 18px 18px">
        <a href="${esc(MYRA_SITE + path)}" target="_blank" rel="noopener noreferrer" style="${BTN_DARK};display:inline-block;text-decoration:none">See more in MYRA</a>
      </div>`
  const SHIMMER = `background:linear-gradient(90deg,#EFEFED,#F7F7F5,#EFEFED);background-size:200% 100%;animation:myraShimmer 1.4s infinite`
  function renderSimilar() {
    if (!similarData) {
      return `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:0 14px">
          ${[0, 1, 2, 3, 4, 5].map(() => `<div><div style="aspect-ratio:3/4;border-radius:10px;${SHIMMER}"></div><div style="height:12px;margin-top:8px;border-radius:6px;width:70%;${SHIMMER}"></div></div>`).join('')}
        </div>
        <div style="padding:10px 18px 0;font-size:13px;opacity:.6">Finding more like what you kept…</div>
        <style>@keyframes myraShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}</style>`
    }
    if (similarData.error) return `<div style="padding:6px 18px 8px;font-size:14px;opacity:.7">${esc(friendly(similarData.error))}</div>`
    const pieces = similarData.pieces || []
    if (!pieces.length) return `<div style="padding:6px 18px 8px;font-size:14px;opacity:.7">Nothing close yet — save or look at a few pieces and MYRA will find more like them.</div>`
    const tiles = pieces.filter((p) => p.image_url).map((p) => `
        <a data-myra-tile href="${esc(p.url || '#')}" ${p.url ? 'target="_blank" rel="noopener noreferrer"' : ''} style="display:block;min-width:0;text-decoration:none;color:inherit">
          <span style="display:block;aspect-ratio:3/4;background:#E4E2DD;border-radius:10px;overflow:hidden">
            ${p.image_url ? `<img data-myra-img src="${esc(p.image_url)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">` : ''}
          </span>
          <span style="display:block;font-size:12.5px;font-weight:600;margin-top:7px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.brand || p.product_name)}</span>
          <span style="display:block;font-size:12px;opacity:.6;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.product_name)}</span>
          ${p.price_gbp != null ? `<span style="display:block;font-size:12px;opacity:.6;margin-top:1px">£${Math.round(Number(p.price_gbp))}</span>` : ''}
        </a>`).join('')
    const because = pieces[0]?.because ? `<div style="padding:12px 18px 0;font-size:12.5px;opacity:.6">${esc(pieces[0].because)}.</div>` : ''
    return `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:0 14px">${tiles}</div>${because}`
  }

  /** HOME — her history, and the way to style something new. */
  async function openHome() {
    jobWaiting = false
    badgeMark()
    ensurePanelEl()
    panelView = 'home'
    renderHome({ loading: true })
    const [hist, cur] = await Promise.all([send({ type: 'styleHistory' }), send({ type: 'styleJob' })])
    if (panelView !== 'home' || !panel) return
    renderHome({ items: hist?.items || [], error: hist?.error || (hist == null ? 'unknown message' : null), job: cur?.job || null })
    if (homeTab === 'similar' && !similarData) loadSimilar()
  }

  function renderHome(h) {
    if (!panel || panelView !== 'home') return
    homeState = h
    const head = panelHead('Styled for you', 'Everything MYRA has put together for you — and a way to start again')
    const piece = pagePiece
    const actions = `<div style="padding:4px 18px 14px;display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" data-myra="pick" style="${BTN_DARK}">Style something on this page</button>
        ${pageHasPicks ? `<button type="button" data-myra="picks" style="${BTN_LIGHT}">Your top picks here</button>` : ''}
      </div>`
    const here = piece ? `<div style="margin:0 14px 14px;background:rgba(255,255,255,.85);border-radius:18px;padding:12px 14px;box-shadow:0 2px 14px rgba(43,43,43,.08);display:flex;gap:11px;align-items:center">
        ${piece.image ? `<img data-myra-img src="${esc(piece.image)}" alt="" style="width:46px;height:61px;object-fit:cover;background:#E4E2DD;border-radius:6px;flex:0 0 auto">` : ''}
        <div style="flex:1;min-width:0">
          <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">On this page</div>
          <div style="font-size:14px;font-weight:600;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(piece.title)}</div>
          <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
            <button type="button" data-myra="style-here" style="${BTN_DARK};padding:8px 12px">What do I wear with this?</button>
            <button type="button" data-myra="save-here" style="${BTN_LIGHT};padding:8px 12px">♥ Save</button>
          </div>
          <div data-myra="said" style="font-size:12px;margin-top:6px;display:none;opacity:.75"></div>
        </div>
      </div>` : ''
    let list = ''
    if (h.loading) {
      list = `<div style="padding:6px 18px 20px;font-size:13px;opacity:.6">Looking back…</div>`
    } else {
      const building = h.job && (h.job.status === 'loading' || h.job.status === 'partial')
        ? `<button type="button" data-myra="open-job" style="display:flex;width:calc(100% - 28px);margin:0 14px 10px;gap:11px;align-items:center;text-align:left;border:0;background:rgba(255,255,255,.85);border-radius:18px;padding:12px 14px;cursor:pointer;font:inherit;color:inherit;box-shadow:0 2px 14px rgba(43,43,43,.08)">
            <span style="width:10px;height:10px;border-radius:50%;background:#141414;flex:0 0 auto;animation:myraPulse 1.2s infinite"></span>
            <span style="flex:1;min-width:0"><span style="display:block;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.job.product?.title || 'A piece')}</span><span style="display:block;font-size:12px;opacity:.6">Building now ${esc(modeLabelOf(h.job.mode))} — tap to watch</span></span>
          </button><style>@keyframes myraPulse{0%,100%{opacity:1}50%{opacity:.3}}</style>`
        : ''
      const items = (h.items || []).filter((it) => !(h.job && building && it.id === h.job.id))
      const rows = items.map((it) => `
        <div style="display:flex;gap:11px;align-items:center;margin:0 14px 8px;background:rgba(255,255,255,.85);border-radius:18px;padding:10px 12px;box-shadow:0 2px 14px rgba(43,43,43,.08)">
          <button type="button" data-myra-open="${esc(it.id)}" style="display:flex;flex:1;min-width:0;gap:11px;align-items:center;text-align:left;border:0;background:transparent;padding:0;cursor:pointer;font:inherit;color:inherit">
            ${it.product?.image ? `<img data-myra-img src="${esc(it.product.image)}" alt="" style="width:46px;height:61px;object-fit:cover;background:#E4E2DD;border-radius:6px;flex:0 0 auto">` : `<span style="width:46px;height:61px;border-radius:6px;background:#E4E2DD;flex:0 0 auto"></span>`}
            <span style="flex:1;min-width:0">
              <span style="display:block;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.product?.title || 'A piece')}</span>
              <span style="display:block;font-size:12px;opacity:.6;margin-top:2px">${esc(it.product?.brand || '')}${it.product?.brand ? ' · ' : ''}${esc(modeLabelOf(it.mode))}</span>
              <span style="display:block;font-size:11.5px;opacity:.5;margin-top:2px">${it.looks} look${it.looks === 1 ? '' : 's'} · ${esc(ago(it.at))}</span>
            </span>
          </button>
          <button type="button" data-myra-forget="${esc(it.id)}" aria-label="Remove from history" title="Remove from history" style="flex:0 0 auto;width:28px;height:28px;border:0;border-radius:50%;background:#EFEFED;color:#55534E;font-size:14px;cursor:pointer">×</button>
        </div>`).join('')
      const empty = !building && !items.length
        ? `<div style="padding:6px 18px 20px;font-size:14px;opacity:.7">${h.error ? esc(friendly(h.error)) : 'Nothing styled yet. Pick a piece on this page and ask what to wear with it.'}</div>`
        : ''
      list = `${building}${rows}${empty}`
    }
    const tab = (id, label) => `<button type="button" role="tab" data-myra-tab="${id}" aria-selected="${homeTab === id}" style="${homeTab === id ? BTN_DARK : BTN_LIGHT}">${label}</button>`
    const tabs = `<div role="tablist" style="display:flex;gap:8px;flex-wrap:wrap;padding:2px 18px 14px">${tab('styled', 'Styled')}${tab('similar', 'More of the same')}</div>`
    const body = homeTab === 'similar'
      ? renderSimilar() + seeMore('/me?door=similar')
      : list + seeMore('/me?styled=1')
    panel.innerHTML = head + actions + here + tabs + body
    panel.querySelector('[data-myra="close"]')?.addEventListener('click', closePanel)
    panel.querySelectorAll('[data-myra-tab]').forEach((b) => b.addEventListener('click', () => {
      rememberHomeTab(b.dataset.myraTab === 'similar' ? 'similar' : 'styled')
      renderHome(homeState || h)
      if (homeTab === 'similar' && !similarData) loadSimilar()
    }))
    panel.querySelector('[data-myra="pick"]')?.addEventListener('click', startPicking)
    panel.querySelector('[data-myra="picks"]')?.addEventListener('click', () => { hidePanel(); openPicks() })
    panel.querySelector('[data-myra="open-job"]')?.addEventListener('click', async () => {
      const cur = await send({ type: 'styleJob' })
      if (cur?.job) openPanel(cur.job)
    })
    panel.querySelector('[data-myra="style-here"]')?.addEventListener('click', (e) => { if (piece) openMenu(e.currentTarget, piece) })
    panel.querySelector('[data-myra="save-here"]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget
      const said = panel?.querySelector('[data-myra="said"]')
      const say = (t) => { if (said) { said.style.display = 'block'; said.textContent = t } }
      b.disabled = true
      say('Saving…')
      const r = await savePiece(piece)
      if (r?.error) { say(friendly(r.error)); b.disabled = false; return }
      b.textContent = '♥ Saved'
      say('In your saved pieces — MYRA watches its stock.')
    })
    panel.querySelectorAll('[data-myra-open]').forEach((b) => b.addEventListener('click', async () => {
      const r = await send({ type: 'styleOpen', id: b.dataset.myraOpen })
      if (r?.job) { panelView = 'looks'; openPanel(r.job) }
      else if (r?.error) { b.title = friendly(r.error) }
    }))
    panel.querySelectorAll('[data-myra-forget]').forEach((b) => b.addEventListener('click', async () => {
      await send({ type: 'styleForget', id: b.dataset.myraForget })
      openHome()
    }))
  }

  // ── STYLE SOMETHING ON THIS PAGE ──────────────────────────────────────────
  // The panel steps aside and the page becomes the menu: tap any piece and
  // the two ways to style it appear. A guide at the bottom says so, and goes
  // the moment she has chosen (or closed it).
  let picking = false, guide = null
  // Picking survives the click that opens a piece's own page — a tile the
  // mirror had not read, a link to the piece — and the shop that changes page
  // without reloading. The next page reads the flag back and offers the piece
  // straight away, so "tap a piece" never ends in silence on the piece's page.
  const PICK_KEY = 'myra-mirror-picking'
  function rememberPicking() { try { sessionStorage.setItem(PICK_KEY, String(Date.now())) } catch {} }
  function forgetPicking() { try { sessionStorage.removeItem(PICK_KEY) } catch {} }
  function pickingAsked() {
    try { const at = Number(sessionStorage.getItem(PICK_KEY) || 0); return at > 0 && Date.now() - at < 90_000 } catch { return false }
  }
  const HERE_IT_IS = 'Here it is — ask what to wear with it, below.'
  function stopPicking() { picking = false; guide?.remove(); guide = null; forgetPicking() }
  function startPicking(say) {
    hidePanel()
    picking = true
    rememberPicking()
    guide?.remove()
    guide = document.createElement('div')
    guide.className = 'myra-mirror-guide'
    guide.style.cssText = `position:fixed;z-index:2147483646;left:50%;bottom:16px;transform:translateX(-50%);max-width:calc(100vw - 32px);background:#141414;color:#F7F6F3;border-radius:999px;padding:11px 14px 11px 16px;box-shadow:0 14px 40px rgba(0,0,0,.3);font:500 13px/1.3 ${FONT};display:flex;gap:12px;align-items:center;`
    const text = (typeof say === 'string' && say) || (pagePiece
      ? 'Tap a piece to style it — or this page’s own piece, below.'
      : productOf.size
        ? 'Tap a piece to style it.'
        : 'Open a piece, or a page of pieces, then tap one to style it.')
    guide.innerHTML = `<span>${esc(text)}</span><button type="button" aria-label="Stop" style="border:0;background:rgba(255,255,255,.14);color:#F7F6F3;width:26px;height:26px;border-radius:50%;cursor:pointer;font-size:15px;line-height:26px;padding:0">×</button>`
    guide.querySelector('button').addEventListener('click', stopPicking)
    document.body.appendChild(guide)
    // A product page has one piece: its card, with the question on it.
    if (pagePiece) showPiece(pagePiece, 'badge')
  }
  document.addEventListener('click', (e) => {
    if (!picking) return
    if (guide?.contains(e.target) || pill?.contains(e.target) || menu?.contains(e.target) || badge?.contains(e.target)) return
    for (const [el, product] of productOf) {
      if (!el.isConnected || !el.contains(e.target)) continue
      e.preventDefault(); e.stopPropagation()
      stopPicking()
      openMenu(el, { ...product, image: product.image || tileImage(el) })
      return
    }
  }, true)

  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

  let panelJob = null
  function renderPanel(job) {
    if (!job) { if (panelView === 'looks') hidePanel(); panelJob = null; return }
    // The same outfits settling after the check: she keeps her place in them.
    const keepAt = panel && panelView === 'looks' && panelJob?.id === job.id ? panel.scrollTop : 0
    panelJob = job
    panelView = 'looks'
    if (!panel) openPanel(job)
    if (!panel) return
    const modeLabel = modeLabelOf(job.mode)
    const nav = `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        <button type="button" data-myra="home" style="${BTN_LIGHT}">← All styled</button>
        <button type="button" data-myra="pick" style="${BTN_DARK}">Style something new</button>
      </div>`
    const head = panelHead('What to wear with this', `${esc(job.product?.title || '')} — ${esc(modeLabel)}`, nav)

    let body = ''
    if (job.status === 'partial') {
      const looks = job.looks || []
      body = `<div style="padding:4px 14px 20px">
        <div style="font-size:12.5px;letter-spacing:.06em;opacity:.62;padding:0 4px 10px">First thoughts — MYRA is checking them now…</div>
        ${looks.map((l, i) => lookCard(l, i, job.hero?.item_id)).join('')}
      </div>`
    } else if (job.status === 'loading') {
      body = `<div style="padding:6px 18px 20px">
        <div style="font-size:14px;opacity:.7;margin-bottom:12px">MYRA is building outfits… this keeps going if you carry on browsing.</div>
        ${[0, 1, 2].map(() => `<div style="height:86px;border-radius:16px;background:linear-gradient(90deg,#EFEFED,#F7F7F5,#EFEFED);background-size:200% 100%;animation:myraShimmer 1.4s infinite;margin-bottom:10px"></div>`).join('')}
      </div>
      <style>@keyframes myraShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}</style>`
    } else if (job.status === 'error') {
      body = `<div style="padding:6px 18px 20px;font-size:14px;color:#9B3A3A">${esc(job.error || 'MYRA could not style this')}</div>`
    } else {
      const looks = job.looks || []
      body = (job.note ? `<div style="padding:0 18px 10px;font-size:12.5px;opacity:.6">${esc(job.note)}</div>` : '') + (looks.length
        ? `<div style="padding:4px 14px 20px">${looks.map((l, i) => lookCard(l, i, job.hero?.item_id)).join('')}</div>`
        : `<div style="padding:6px 18px 20px;font-size:14px;opacity:.7">Nothing MYRA would put with it yet${job.mode === 'wardrobe' ? ' from your own pieces' : ''}.</div>`)
    }
    panel.innerHTML = head + body
    if (keepAt) panel.scrollTop = keepAt
    panel.querySelector('[data-myra="close"]')?.addEventListener('click', closePanel)
    panel.querySelector('[data-myra="home"]')?.addEventListener('click', openHome)
    panel.querySelector('[data-myra="pick"]')?.addEventListener('click', startPicking)
    panel.querySelectorAll('[data-myra-keep]').forEach((b) => b.addEventListener('click', keepFromPanel))
    panel.querySelectorAll('[data-myra-keep-look]').forEach((b) => b.addEventListener('click', keepLookFromPanel))
  }

  /** SAVE THIS LOOK TO MYRA. Through the worker when it knows how, else straight to MYRA. */
  async function keepLook(product, look) {
    const body = { product, look: (look.items || []).map((p) => ({ item_id: p.item_id || null, product_name: p.product_name || null, brand: p.brand || null, image_url: p.image_url || null, url: p.url || null, owned: !!p.owned })) }
    const r = await send({ type: 'keepLook', ...body })
    if (r && !r.error) return r
    if (r && !/unknown message/i.test(String(r.error))) return r
    const t = await creds()
    if (!t?.token) return { error: `Connect MYRA first · ${RELOAD_NOTE}` }
    try {
      const res = await fetch(`${(t.apiBase || API).replace(/\/+$/, '')}/api/mirror/keep-look`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
        body: JSON.stringify(body),
      })
      return await res.json()
    } catch (err) { return { error: String(err?.message || err) } }
  }

  async function keptLookButton(btn, product, look) {
    if (!product?.url || !look) return
    btn.disabled = true
    btn.textContent = 'Saving to MYRA…'
    const r = await keepLook(product, look)
    if (r?.error && !r?.outfit_id) {
      btn.disabled = false
      btn.textContent = 'Save this look to MYRA'
      btn.title = friendly(r.error)
      btn.style.color = '#9B3A3A'
      return
    }
    btn.textContent = r?.saved > 1 ? `Saved to MYRA · ${r.saved} pieces kept` : 'Saved to MYRA'
    btn.style.background = '#141414'
    btn.style.color = '#F7F6F3'
    btn.title = 'In your outfits in the Dressing Room, and each piece in your saved pieces'
  }

  async function keepLookFromPanel(e) {
    e.preventDefault(); e.stopPropagation()
    const i = Number(e.currentTarget.dataset.myraKeepLook)
    await keptLookButton(e.currentTarget, panelJob?.product, panelJob?.looks?.[i])
  }

  /** ♥ on a piece inside a look — the same save as a heart on a tile. */
  async function keepFromPanel(e) {
    e.preventDefault(); e.stopPropagation()
    const btn = e.currentTarget
    const [li, pi] = (btn.dataset.myraKeep || '').split(':').map(Number)
    const piece = panelJob?.looks?.[li]?.items?.[pi]
    if (!piece?.url) { btn.title = 'MYRA has no link for this piece'; return }
    btn.disabled = true
    btn.textContent = '…'
    const r = await savePiece({
      url: piece.url,
      title: piece.product_name || piece.brand || 'Piece',
      brand: piece.brand || null,
      price: typeof piece.price_gbp === 'number' ? piece.price_gbp : null,
      image: piece.image_url || null,
    })
    btn.disabled = false
    btn.textContent = '♥'
    if (r?.error) { btn.title = r.error; btn.style.color = '#9B3A3A'; return }
    btn.style.background = '#141414'
    btn.style.color = '#F7F6F3'
    btn.title = 'In your saved pieces — MYRA watches its stock'
  }

  /**
   * One outfit, drawn the way MYRA draws it: her composed picture when the look
   * has one, otherwise the pieces laid out three across on stone — the same
   * card as the dressing room, not a row of thumbnails. The piece she is
   * standing in front of is ringed; her own things are marked; anything she
   * does not own can be kept with one heart.
   */
  function lookCard(look, i, heroId) {
    const pieces = (look.items || []).slice(0, 9)
    const own = pieces.filter((p) => p.owned).length
    const tryIds = pieces.map((p) => p.item_id).filter(Boolean)
    const lookTry = tryIds.length ? tryKeyFor({ items: tryIds }) : null
    const pieceTry = (p) => (!p.owned && p.item_id ? tryKeyFor({ item_id: p.item_id }) : null)
    const pieceDisc = (p) => {
      const key = pieceTry(p)
      if (!key) return ''
      const st = tryOns.get(key)
      return `<button type="button" data-myra-try="${key}" data-myra-try-kind="disc" title="${esc(tryText(st))}" aria-label="${esc(tryText(st))}" style="position:absolute;top:36px;right:5px;width:26px;height:26px;border:0;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${st?.state === 'ready' ? '#141414' : 'rgba(255,255,255,.94)'};color:${st?.state === 'ready' ? '#F7F6F3' : '#2B2B2B'};opacity:${st?.state === 'making' ? '.55' : '1'};padding:0;cursor:pointer;box-shadow:0 1px 5px rgba(0,0,0,.14)">${PERSON}</button>`
    }
    const body = look.image_url
      ? `<div style="position:relative;aspect-ratio:3/4;background:#E4E2DD;overflow:hidden">
           <img data-myra-img src="${esc(look.image_url)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top">
         </div>`
      : `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;background:#E4E2DD">
          ${pieces.map((p, j) => `
            <a href="${esc(p.url || '#')}" ${p.url ? 'target="_blank" rel="noreferrer"' : ''} data-myra-tile style="position:relative;display:block;aspect-ratio:3/4;background:#E4E2DD;overflow:hidden;text-decoration:none;color:inherit${heroId && p.item_id === heroId ? ';box-shadow:inset 0 0 0 2px #2B2B2B' : ''}">
              ${p.image_url ? `<img data-myra-img src="${esc(p.image_url)}" alt="${esc(p.product_name || '')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">` : ''}
              ${p.owned
                ? '<span style="position:absolute;top:5px;left:5px;background:#141414;color:#fff;border-radius:999px;padding:2px 8px;font-size:11px;letter-spacing:.02em">Yours</span>'
                : `<button type="button" data-myra-keep="${i}:${j}" title="Keep this in MYRA" aria-label="Keep this in MYRA" style="position:absolute;top:5px;right:5px;width:26px;height:26px;border:0;border-radius:50%;background:rgba(255,255,255,.94);color:#2B2B2B;font-size:13px;line-height:26px;padding:0;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.16)">♥</button>`}
              ${pieceDisc(p)}
              <span style="position:absolute;left:0;right:0;bottom:0;padding:5px 6px;font-size:11px;line-height:1.2;color:#2B2B2B;background:linear-gradient(transparent,rgba(255,255,255,.92) 38%);max-height:34px;overflow:hidden">${esc(p.brand || p.product_name || '')}</span>
            </a>`).join('')}
         </div>`
    return `<div style="background:rgba(255,255,255,.85);border-radius:18px;overflow:hidden;margin-bottom:12px;box-shadow:0 2px 14px rgba(43,43,43,.08)">
      ${lookTry ? `<div data-myra-try="${lookTry}" data-myra-try-kind="img">${tryPicture(lookTry)}</div>` : ''}
      ${body}
      <div style="padding:11px 14px 12px">
        <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">${esc(look.occasion_label || `Look ${i + 1}`)}${own ? ` · ${own} of your own` : ''}</div>
        ${look.why ? `<div style="font-size:13.5px;opacity:.72;margin-top:5px;line-height:1.35">${esc(look.why)}</div>` : ''}
        ${look.unsure ? '<div style="font-size:12.5px;opacity:.62;margin-top:6px">MYRA is less sure about this one.</div>' : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button type="button" data-myra-keep-look="${i}" style="${BTN_LIGHT};background:#F4F4F2;box-shadow:none">Save this look to MYRA</button>
          ${lookTry ? `<button type="button" data-myra-try="${lookTry}" style="${BTN_DARK}">${esc(tryText(tryOns.get(lookTry)))}</button>` : ''}
        </div>
      </div>
    </div>`
  }


  // ── TOP PICKS ON THIS PAGE ────────────────────────────────────────────────
  // She walks into a shop with one question — is there anything here for me?
  // A small MYRA mark in the top-right corner answers when she taps it: at
  // most three pieces from the page she is on, each labelled with why it is
  // there (a gap in her wardrobe, or simply her taste) and shown ON, in one
  // look built from what she owns and what MYRA carries together. The work is
  // asked for here, never on page load — composing a piece MYRA has never seen
  // means reading its picture first.
  let picksBadge = null, picksPanel = null, picksJob = null, pageProducts = [], pageHasPicks = false

  const SLOT_NOUN = { outerwear: 'outerwear', top: 'tops', bottom: 'bottoms', dress: 'dresses', shoe: 'shoes', bag: 'bags', jewellery: 'jewellery', accessory: 'accessories' }
  const REASON = {
    gap: { label: 'Fills a gap', bg: '#DADBDE', color: '#141414' },
    taste: { label: 'Your taste', bg: '#141414', color: '#F7F6F3' },
  }

  function hidePicksBadge() { picksBadge?.remove(); picksBadge = null }
  function closePicks() { hidePicksBadge(); picksPanel?.remove(); picksPanel = null; picksJob = null }

  // No corner badge of its own any more. That this page has pieces worth
  // picking from is recorded here and becomes one of the things the edge
  // badge's dot stands for — the same bar as before (the bar the picks
  // themselves are held to), just no element of its own.
  function maybePicksBadge() {
    picksWorth = pageHasPicks && pageProducts.length >= 2 && pageProducts.some((p) => p.image && p.url && p.title)
    badgeMark()
  }

  /**
   * One panel at a time on the right: opening the picks closes the styling
   * panel, as the styling panel closes this. The picks are hers to keep
   * reading while the page changes underneath — they are for the page she
   * asked on.
   */
  async function openPicks() {
    closePanel()
    hidePicksBadge()
    hideTopBanner()
    picksPanel = document.createElement('div')
    picksPanel.className = 'myra-mirror-picks-panel'
    picksPanel.style.cssText = `position:fixed;z-index:2147483646;top:12px;right:12px;bottom:12px;width:min(420px,calc(100vw - 24px));background:linear-gradient(160deg,#F7F7F9 0%,#E9E9EC 55%,#DEDEE2 100%);border-radius:24px;box-shadow:0 24px 60px rgba(0,0,0,.26);overflow:hidden auto;font:400 14px/1.4 ${FONT};color:#2B2B2B;transform:translateX(24px);opacity:0;transition:transform .28s ease,opacity .28s ease;`
    document.body.appendChild(picksPanel)
    requestAnimationFrame(() => { if (picksPanel) { picksPanel.style.transform = 'translateX(0)'; picksPanel.style.opacity = '1' } })
    renderPicks({ status: 'loading' })
    let r = await send({ type: 'picks', host: location.host, products: pageProducts })
    // A background older than this page, or a worker that did not answer: ask
    // MYRA from here — same answer, it just does not survive leaving the page.
    if (!r || /unknown message/i.test(String(r.error))) r = await picksFromPage()
    if (!r || r.error) { renderPicks({ status: 'error', error: friendly(r?.error || 'MYRA did not answer') }); return }
    renderPicks(r)
  }

  async function picksFromPage() {
    const t = await creds()
    if (!t?.token) return { error: `Connect MYRA first · ${RELOAD_NOTE}` }
    try {
      const res = await fetch(`${(t.apiBase || API).replace(/\/+$/, '')}/api/mirror/picks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
        body: JSON.stringify({ host: location.host, products: pageProducts }),
      })
      return await res.json()
    } catch (err) { return { error: String(err?.message || err) } }
  }

  function renderPicks(job) {
    picksJob = job
    if (!picksPanel) return
    const gaps = (job.gaps || [])
    const head = `
      <div style="position:sticky;top:0;background:rgba(247,247,249,.92);backdrop-filter:blur(8px);padding:18px 18px 12px;display:flex;gap:12px;align-items:flex-start;z-index:2">
        <img src="${esc(ext.runtime.getURL('icons/mirror.png'))}" alt="" style="width:26px;height:auto;flex:0 0 auto;margin-top:2px">
        <div style="flex:1;min-width:0">
          <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">MYRA <span style="opacity:.55">${esc(loadedVersion ?? '?')}</span></div>
          <div style="font-size:19px;font-weight:600;line-height:1.2;margin-top:3px;letter-spacing:.01em">Your top picks here</div>
          <div style="font-size:13px;opacity:.6;margin-top:3px">From this page — for your wardrobe and your taste</div>
        </div>
        <button type="button" data-myra="close" aria-label="Close" style="flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:0;background:#EFEFED;font-size:18px;cursor:pointer;color:#2B2B2B">×</button>
      </div>`

    let body = ''
    if (job.status === 'loading') {
      body = `<div style="padding:6px 18px 20px">
        <div style="font-size:14px;opacity:.7;margin-bottom:12px">MYRA is picking from this page and building the looks… this keeps going if you carry on browsing.</div>
        ${[0, 1, 2].map(() => `<div style="height:86px;border-radius:16px;background:linear-gradient(90deg,#EFEFED,#F7F7F5,#EFEFED);background-size:200% 100%;animation:myraShimmer 1.4s infinite;margin-bottom:10px"></div>`).join('')}
      </div>
      <style>@keyframes myraShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}</style>`
    } else if (job.status === 'error') {
      body = `<div style="padding:6px 18px 20px;font-size:14px;color:#9B3A3A">${esc(job.error || 'MYRA could not pick from this page')}</div>`
    } else {
      const picks = job.picks || []
      body = (gaps.length
        ? `<div style="padding:2px 18px 8px;font-size:12px;opacity:.62">Your wardrobe is thin in ${gaps.map((g) => SLOT_NOUN[g.slot] || g.slot).slice(0, 3).join(' · ')} — where this page can help, the pick says so.</div>`
        : '') + (picks.length
        ? `<div style="padding:4px 14px 20px">${picks.map(pickCard).join('')}</div>`
        : `<div style="padding:6px 18px 20px;font-size:14px;opacity:.7">${esc(job.error || 'Nothing here MYRA would put in front of you yet.')}</div>`)
    }
    picksPanel.innerHTML = head + body
    picksPanel.querySelector('[data-myra="close"]')?.addEventListener('click', () => { closePicks(); maybePicksBadge() })
    picksPanel.querySelectorAll('[data-myra-keep]').forEach((b) => b.addEventListener('click', keepFromPicks))
    picksPanel.querySelectorAll('[data-myra-keep-look]').forEach((b) => b.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation()
      const pick = picksJob?.picks?.[Number(e.currentTarget.dataset.myraKeepLook)]
      if (!pick) return
      await keptLookButton(e.currentTarget, { url: pick.url, title: pick.title, brand: pick.brand || null, price: typeof pick.price === 'number' ? pick.price : null, image: pick.image || null }, pick.look)
    }))
  }

  /** One pick: why it is here, the piece itself, and one look around it. */
  function pickCard(pick, i) {
    const r = REASON[pick.reason] || REASON.taste
    return `<div style="background:rgba(255,255,255,.85);border-radius:18px;overflow:hidden;margin-bottom:14px;box-shadow:0 2px 14px rgba(43,43,43,.08)">
      <div style="padding:12px 14px 10px;display:flex;gap:12px;align-items:flex-start">
        ${pick.image ? `<img data-myra-img src="${esc(pick.image)}" alt="" style="width:54px;height:72px;object-fit:cover;background:#E4E2DD;border-radius:6px;flex:0 0 auto">` : ''}
        <a href="${esc(pick.url)}" target="_blank" rel="noreferrer" style="flex:1;min-width:0;text-decoration:none;color:inherit">
          <span style="display:inline-block;font-size:14px;letter-spacing:0;text-transform:none;font-weight:600;background:${r.bg};color:${r.color};border-radius:999px;padding:4px 10px">${r.label}</span>
          <span style="display:block;font-size:14.5px;font-weight:600;margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(pick.title)}</span>
          <span style="display:block;font-size:12.5px;opacity:.62;margin-top:2px">${esc(pick.brand || '')}${pick.price ? ` · £${Math.round(pick.price)}` : ''}</span>
          ${pick.note ? `<span style="display:block;font-size:12.5px;opacity:.75;margin-top:4px;font-style:italic">${esc(pick.note)}</span>` : ''}
          <span style="display:block;font-size:14px;letter-spacing:0;text-transform:none;opacity:.5;margin-top:6px">View the piece →</span>
        </a>
      </div>
      ${pick.look
        ? lookCard(pick.look, i, pick.hero_item_id)
        : `<div style="padding:0 14px 12px;font-size:12.5px;opacity:.6">${esc(pick.lookError || 'No look for this one yet')}</div>`}
    </div>`
  }

  /** ♥ on a piece inside a pick's look — the same save as a heart on a tile. */
  async function keepFromPicks(e) {
    e.preventDefault(); e.stopPropagation()
    const btn = e.currentTarget
    const [pi, ii] = (btn.dataset.myraKeep || '').split(':').map(Number)
    const piece = picksJob?.picks?.[pi]?.look?.items?.[ii]
    if (!piece?.url) { btn.title = 'MYRA has no link for this piece'; return }
    btn.disabled = true
    btn.textContent = '…'
    const r = await savePiece({
      url: piece.url,
      title: piece.product_name || piece.brand || 'Piece',
      brand: piece.brand || null,
      price: typeof piece.price_gbp === 'number' ? piece.price_gbp : null,
      image: piece.image_url || null,
    })
    btn.disabled = false
    btn.textContent = '♥'
    if (r?.error) { btn.title = r.error; btn.style.color = '#9B3A3A'; return }
    btn.style.background = '#141414'
    btn.style.color = '#F7F6F3'
    btn.title = 'In your saved pieces — MYRA watches its stock'
  }


  // ── PICKS FOR YOU, AT THE TOP ─────────────────────────────────────────────
  // The one thing that does open on its own. She lands on a shop MYRA can
  // read, the page is ranked, and there are pieces here she would want: a bar
  // slides down from the top — "Here are our picks for you" — with the three
  // pieces and, a moment later, the looks MYRA has built around them. The
  // looks are asked for the moment the bar appears, so by the time she taps
  // they are usually there. Once per shop per sitting: close it and it stays
  // closed on that shop until she opens a new tab or window. Never over a
  // panel she already has open, and never while her Chrome is scanning.
  let topBanner = null, topBannerFor = null
  const BANNER_KEY = `myra:mirror:banner:${location.host}`
  const bannerClosed = () => { try { return sessionStorage.getItem(BANNER_KEY) === '1' } catch { return false } }
  const rememberBannerClosed = () => { try { sessionStorage.setItem(BANNER_KEY, '1') } catch {} }

  function hideTopBanner() {
    if (!topBanner) return
    const el = topBanner
    topBanner = null
    topBannerFor = null
    el.style.transform = 'translateY(-110%)'
    el.style.opacity = '0'
    setTimeout(() => el.remove(), 340)
  }

  function maybeTopBanner(scored, products) {
    if (!pageHasPicks || scan || bannerClosed() || panel || picksPanel || picking) return
    if (topBanner && topBannerFor === location.href) return
    const byKey = new Map(products.map((p) => [p.key, p]))
    const top = scored
      .filter((p) => (p.score ?? 0) >= 0.4 && p.fit !== 'no' && p.fit !== 'sold_out')
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .map((p) => {
        const d = byKey.get(p.key) || {}
        return { key: p.key, score: p.score, why: p.why, title: d.title || null, brand: d.brand || p.brand || null, image: d.image || null, price: d.price ?? null, url: d.url || (generic ? p.key : `${location.origin}/products/${p.key}`) }
      })
      .filter((p) => p.image && p.title)
      .slice(0, 3)
    if (top.length < 2) return
    hideTopBanner()
    topBannerFor = location.href
    const shop = location.host.replace(/^www\./i, '')
    topBanner = document.createElement('div')
    topBanner.className = 'myra-mirror-top'
    topBanner.style.cssText = `position:fixed;z-index:2147483645;top:0;left:0;right:0;background:linear-gradient(160deg,#F7F7F9 0%,#E9E9EC 100%);box-shadow:0 14px 40px rgba(0,0,0,.22);font:400 15px/1.4 ${FONT};color:#2B2B2B;transform:translateY(-110%);opacity:0;transition:transform .34s ease,opacity .34s ease;`
    const tiles = top.map((p) => `
      <a href="${esc(p.url)}" target="_blank" rel="noreferrer" style="flex:0 0 auto;display:flex;gap:10px;align-items:center;text-decoration:none;color:inherit;background:rgba(255,255,255,.85);border-radius:16px;padding:8px 12px 8px 8px;box-shadow:0 2px 14px rgba(43,43,43,.08);max-width:240px">
        <img data-myra-img src="${esc(p.image)}" alt="" style="width:46px;height:61px;object-fit:cover;background:#E4E2DD;border-radius:6px;flex:0 0 auto">
        <span style="min-width:0">
          <span style="display:block;font-size:14px;letter-spacing:0;text-transform:none;opacity:.55;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.brand || shop)}</span>
          <span style="display:block;font-size:15px;font-weight:600;line-height:1.25;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title)}</span>
          <span style="display:block;font-size:13px;opacity:.62;margin-top:2px">${typeof p.price === 'number' ? `£${Math.round(p.price)}` : ''}${WHY[p.why] ? `${typeof p.price === 'number' ? ' · ' : ''}${esc(WHY[p.why])}` : ''}</span>
        </span>
      </a>`).join('')
    topBanner.innerHTML = `
      <div style="max-width:1280px;margin:0 auto;padding:14px 18px;display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        <img src="${esc(ext.runtime.getURL('icons/mirror.png'))}" alt="" style="width:30px;height:auto;flex:0 0 auto">
        <div style="flex:1 1 240px;min-width:0">
          <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">MYRA · ${esc(shop)}</div>
          <div style="font-size:19px;font-weight:600;line-height:1.2;margin-top:3px;letter-spacing:.01em">Here are our picks for you</div>
          <div data-myra="sub" style="font-size:15px;opacity:.68;margin-top:3px">The pieces on this page for your wardrobe and your taste — MYRA is styling them now…</div>
        </div>
        <div style="display:flex;gap:10px;overflow-x:auto;max-width:100%;padding:2px 0;scrollbar-width:none">${tiles}</div>
        <button type="button" data-myra="looks" style="${BTN_DARK};padding:12px 18px;font-size:13px">See them styled for you</button>
        <button type="button" data-myra="close" aria-label="Close" style="flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:0;background:#EFEFED;font-size:18px;cursor:pointer;color:#2B2B2B">×</button>
      </div>`
    document.body.appendChild(topBanner)
    requestAnimationFrame(() => { if (topBanner) { topBanner.style.transform = 'translateY(0)'; topBanner.style.opacity = '1' } })
    topBanner.querySelector('[data-myra="close"]')?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); rememberBannerClosed(); hideTopBanner() })
    topBanner.querySelector('[data-myra="looks"]')?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); rememberBannerClosed(); hideTopBanner(); openPicks() })

    // Ask for the looks now, so the panel is ready when she taps. The worker
    // keeps the answer; opening the panel is then a cache hit. An older
    // background that does not know the message is left alone — the panel
    // asks MYRA from the page when she opens it.
    const mine = topBanner
    Promise.resolve(send({ type: 'picks', host: location.host, products: pageProducts })).then((r) => {
      if (!topBanner || topBanner !== mine) return
      const sub = topBanner.querySelector('[data-myra="sub"]')
      const btn = topBanner.querySelector('[data-myra="looks"]')
      if (!r || r.error) { if (sub) sub.textContent = 'The pieces on this page for your wardrobe and your taste'; return }
      const looks = (r.picks || []).filter((p) => p.look).length
      if (!looks) {
        if (sub) sub.textContent = 'The pieces on this page for your wardrobe and your taste — no looks around them yet'
        if (btn) btn.style.display = 'none'
        return
      }
      if (sub) sub.textContent = `${looks} look${looks === 1 ? '' : 's'} styled for you around ${looks === 1 ? 'the piece' : 'these pieces'}, with what you own`
      if (btn) btn.textContent = looks === 1 ? 'See it styled for you' : 'See them styled for you'
    }).catch(() => {})
  }

  // ── THE BADGE ON THE EDGE ───────────────────────────────────────────────
  // Nothing else opens on its own: not the card over a tile, not the panel
  // when a styling lands. Besides the picks bar at the top (above), this one
  // small disc, midway down the right edge, is the only thing MYRA puts on a
  // page unasked — quiet, out of the way, always in the same place. A dot on it means something is waiting for her: a finished
  // styling, or picks this page can offer. Everything else is one click
  // away, and a second click puts it away again.
  let badge = null, badgeDot = null, jobWaiting = false, jobBuilding = false, picksWorth = false

  function ensureCss() {
    if (document.getElementById('myra-mirror-css')) return
    const css = document.createElement('style')
    css.id = 'myra-mirror-css'
    // A shop's own rules (* { font-family: … }) reach inside MYRA's panels and
    // changed the lettering from site to site. MYRA's face, everywhere.
    css.textContent = `[class^="myra-mirror-"],[class^="myra-mirror-"] *{font-family:${FONT} !important}`
      // The same for buttons: a shop that pads every button (18px 30px on
      // Maria de la Orden) turned the round × into an oval with the cross
      // hanging off its middle.
      + '[class^="myra-mirror-"] button{min-width:0 !important;min-height:0 !important;box-sizing:border-box !important;letter-spacing:normal !important;text-transform:none !important;text-indent:0 !important}'
      + '[class^="myra-mirror-"] button::before,[class^="myra-mirror-"] button::after{content:none !important}'
      + ['[aria-label="Close"]', '[data-myra-forget]', '[aria-label="Stop"]'].map((x) => `[class^="myra-mirror-"] button${x}`).join(',')
      + '{display:inline-flex !important;align-items:center !important;justify-content:center !important;padding:0 !important;margin:0 !important;min-width:26px !important;min-height:26px !important;line-height:1 !important;flex:0 0 auto !important}'
      + '@keyframes myraBadgeBreathe{0%,100%{box-shadow:-3px 4px 18px rgba(0,0,0,.18)}50%{box-shadow:-3px 4px 18px rgba(0,0,0,.18),0 0 0 7px rgba(20,20,20,.16)}}'
      + '@keyframes myraPulse{0%,100%{opacity:1}50%{opacity:.3}}'
      // A wiggle, then a rest: the mirror rocks on its feet for the first
      // half of each cycle and stands still for the second.
      + '@keyframes myraWiggle{0%,46%,100%{transform:rotate(0)}8%{transform:rotate(-14deg)}16%{transform:rotate(12deg)}24%{transform:rotate(-9deg)}32%{transform:rotate(6deg)}40%{transform:rotate(-3deg)}}'
      // The app's own dress-form wiggle (globals.css .myra-mirror-wiggle).
      + '@keyframes myraFormWiggle{0%,100%{transform:rotate(0)}20%{transform:rotate(-7deg)}40%{transform:rotate(6deg)}60%{transform:rotate(-4deg)}80%{transform:rotate(3deg)}}'
    document.documentElement.appendChild(css)
  }

  function badgeMark() {
    if (!badgeDot) return
    badgeDot.style.display = jobWaiting || picksWorth ? 'block' : 'none'
    // While MYRA builds, the badge breathes and its mirror wiggles: that is
    // where the answer lands, whatever page she is on by then.
    if (badge) badge.style.animation = jobBuilding ? 'myraBadgeBreathe 1.6s ease-in-out infinite' : ''
    const icon = badge?.querySelector('.myra-mirror-badge-icon')
    if (icon) icon.style.animation = jobBuilding ? 'myraWiggle 1.6s ease-in-out infinite' : ''
  }

  // ── WHAT THE BADGE SAYS ───────────────────────────────────────────────────
  // She taps a piece, the styling goes to the worker, and the page she is on
  // may be a different one by the time it lands — the panel she watched it
  // start in is gone with the page she left. The one thing always in the same
  // place is the badge. While it builds the mirror wiggles and nothing is
  // said; when the looks land the badge says so once, in one short line with
  // an × — "Looks ready for “…”" — and the line goes on its own after a few
  // seconds (the dot on the badge keeps the looks a tap away). Closed or gone,
  // it does not come back for that styling on the next page. It says nothing
  // while the panel is open, and nothing about a styling she closed.
  let badgeSayEl = null, badgeSayTimer = null, saidJobId = null
  const SAY_FOR_MS = 10_000
  const saidAlready = (id) => { try { return !!id && localStorage.getItem(`myra:mirror:said:${id}`) === '1' } catch { return false } }
  const rememberSaid = (id) => { try { if (id) localStorage.setItem(`myra:mirror:said:${id}`, '1') } catch {} }
  const TROUBLE_KEY = `myra:mirror:trouble-closed:${location.host}`
  const troubleClosed = (kind) => { try { return sessionStorage.getItem(TROUBLE_KEY) === kind } catch { return false } }
  const rememberTroubleClosed = (kind) => { try { sessionStorage.setItem(TROUBLE_KEY, kind) } catch {} }
  function badgeSay(text, building = false, trouble = null) {
    clearTimeout(badgeSayTimer)
    if (!text) { badgeSayEl?.remove(); badgeSayEl = null; return }
    if (!badge) return
    if (!badgeSayEl) {
      badgeSayEl = document.createElement('div')
      badgeSayEl.className = 'myra-mirror-badge-say'
      badgeSayEl.style.cssText = `position:fixed;z-index:2147483645;right:46px;top:50%;transform:translateY(-50%);max-width:min(270px,calc(100vw - 90px));background:#141414;color:#F7F6F3;border-radius:999px;padding:0 4px 0 0;font:500 13px/1.2 ${FONT};text-transform:none;letter-spacing:normal;box-shadow:0 10px 26px rgba(0,0,0,.26);display:flex;align-items:center;opacity:0;transition:opacity .25s ease;`
      document.body.appendChild(badgeSayEl)
      requestAnimationFrame(() => { if (badgeSayEl) badgeSayEl.style.opacity = '1' })
    }
    badgeSayEl.dataset.myraTrouble = trouble || ''
    badgeSayEl.innerHTML = `<button type="button" data-myra="say" style="flex:1 1 auto;min-width:0;border:0;background:transparent;color:inherit;font:inherit;text-transform:none;letter-spacing:normal;text-align:left;padding:8px 4px 8px 13px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(text)} <span aria-hidden="true" style="opacity:.65">→</span></button><button type="button" data-myra="x" aria-label="Close" style="flex:0 0 auto;width:26px;height:26px;border:0;border-radius:50%;background:rgba(255,255,255,.14);color:inherit;font:400 16px/26px ${FONT};cursor:pointer;padding:0;text-align:center">×</button>`
    badgeSayEl.querySelector('[data-myra="say"]').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); badgeSayClick() })
    badgeSayEl.querySelector('[data-myra="x"]').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); badgeSayClose() })
    // A finished styling's line goes on its own; a trouble line waits for her.
    if (!trouble) badgeSayTimer = setTimeout(() => badgeSay(null), SAY_FOR_MS)
  }
  /** The ×: this line is not shown again — for this styling anywhere, or for this trouble on this shop this session. */
  function badgeSayClose() {
    const k = badgeSayEl?.dataset.myraTrouble
    if (k) rememberTroubleClosed(k)
    else rememberSaid(saidJobId)
    badgeSay(null)
  }

  // ── WHEN MYRA CANNOT BE REACHED ───────────────────────────────────────────
  // 0.4.6: a rank that failed used to fail in silence — no marks, no line,
  // and nothing to say why. Now, on a page with a grid, the badge says so:
  // "can't be reached — tap to reconnect" when the worker got no answer or
  // its token was turned away (the tap opens the live connect page, which
  // sends a fresh token and address), or "having trouble ranking this page"
  // when MYRA answered but not with a ranking. It is the badge's idle line:
  // a styling in flight still speaks over it, and the next good rank clears it.
  let rankTrouble = null // { kind: 'offline' | 'auth' | 'server', text }
  function troubleLine(kind) {
    return kind === 'server' ? 'MYRA is having trouble ranking this page' : 'MYRA can\u2019t be reached \u2014 tap to reconnect'
  }
  /** What the badge says when no styling is speaking: the trouble line, or nothing. */
  function badgeIdle() {
    if (rankTrouble && !panel && !troubleClosed(rankTrouble.kind)) badgeSay(rankTrouble.text, false, rankTrouble.kind)
    else badgeSay(null)
  }
  /** The rank's answer, good or bad: sets or clears the line. */
  function noteRank(res) {
    const kind = res?.error && (res.kind === 'offline' || res.kind === 'auth' || res.kind === 'server') ? res.kind : null
    if ((rankTrouble?.kind || null) === kind) return
    rankTrouble = kind ? { kind, text: troubleLine(kind) } : null
    if (!jobBuilding && !jobWaiting) badgeIdle()
  }
  function badgeSayClick() {
    const k = badgeSayEl?.dataset.myraTrouble
    if (k === 'offline' || k === 'auth') { void send({ type: 'openConnect' }); return }
    badgeClick()
  }
  const shortName = (t) => { const s = String(t || '').trim(); return s.length > 26 ? `${s.slice(0, 24).trim()}…` : s }

  /**
   * The styling's state, as the badge should show it: called with the job
   * whenever the worker reports one (or none). A job she closed while it built
   * is hers to forget until it lands — the worker lifts `dismissed` then.
   */
  function noteJob(job) {
    noteBuilding(job)
    if (!job) { jobWaiting = false; jobBuilding = false; badgeMark(); badgeIdle(); return }
    if (panel) { jobBuilding = false; badgeMark(); badgeSay(null); return }
    const building = (job.status === 'loading' || job.status === 'partial') && !job.dismissed
    const landed = job.status !== 'loading' && job.status !== 'partial' && !job.dismissed
    const wasBuilding = jobBuilding
    jobBuilding = building
    if (landed) jobWaiting = true
    badgeMark()
    // It has just landed in front of her: the mirror gives two last wiggles
    // and the dot stays on until she opens it.
    if (landed && wasBuilding) { const icon = badge?.querySelector('.myra-mirror-badge-icon'); if (icon) icon.style.animation = 'myraWiggle 1.6s ease-in-out 2' }
    const name = job.product?.title ? `“${shortName(job.product.title)}”` : 'this piece'
    // Building: the wiggle says it, no words. Landed: one short line, once.
    if (building) badgeSay(null)
    else if (landed && !saidAlready(job.id)) {
      saidJobId = job.id || null
      rememberSaid(job.id)
      badgeSay(job.status === 'error' ? `Couldn’t style ${name} — see why` : `Looks ready for ${name}`)
    } else badgeIdle()
  }

  function makeBadge() {
    if (badge || !document.body) return
    badge = document.createElement('button')
    badge.type = 'button'
    badge.className = 'myra-mirror-badge'
    badge.title = 'MYRA — open what is waiting here'
    badge.setAttribute('aria-label', 'Open MYRA')
    badge.style.cssText = `position:fixed;z-index:2147483645;right:0;top:50%;transform:translateY(-50%);width:38px;height:38px;border:0;border-radius:19px 0 0 19px;background:rgba(255,255,255,.96);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0 6px 0 10px;box-shadow:-3px 4px 18px rgba(0,0,0,.18);font:400 14px/1.4 ${FONT};color:#2B2B2B;`
    badge.innerHTML = `<img class="myra-mirror-badge-icon" src="${ext.runtime.getURL('icons/mirror.png')}" alt="" style="width:20px;height:20px;object-fit:contain;transform-origin:50% 90%"><span class="myra-mirror-badge-dot" style="position:absolute;top:4px;left:6px;width:8px;height:8px;border-radius:50%;background:#141414;box-shadow:0 0 0 2px rgba(255,255,255,.9);display:none"></span>`
    badgeDot = badge.querySelector('.myra-mirror-badge-dot')
    badge.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); badgeClick() })
    document.body.appendChild(badge)
    ensureCss()
    badgeMark()
  }

  /**
   * The one door in. A styling that has just finished opens first; otherwise
   * the panel opens on everything she has had styled, with this page's own
   * piece, its picks and "style something on this page" one tap away.
   * Clicking while something is showing closes it again — nothing is ever
   * stuck on screen, and nothing old opens itself twice.
   */
  async function badgeClick() {
    if (topBanner) { rememberBannerClosed(); hideTopBanner(); return }
    if (panel) { closePanel(); return }
    if (picksPanel) { closePicks(); return }
    if (pill) { hidePiece(); return }
    if (picking) { stopPicking(); return }
    // A styling that just landed opens straight away, and one still building
    // opens to be watched; otherwise the panel opens on her history, with
    // this page's piece and picks a tap away.
    if (jobWaiting || jobBuilding) {
      const cur = await send({ type: 'styleJob' })
      if (cur?.job && !cur.job.dismissed) { openPanel(cur.job); return }
    }
    openHome()
  }

  // The badge is only ever on a fashion page: run() puts it up once the page
  // has shown it sells clothes (M.fashionVerdict) and takes it down on a page
  // that does not — a flower shop never sees it at all.
  function showBadge() { if (document.body) makeBadge() }
  function hideBadge() { badgeSay(null); badge?.remove(); badge = null; badgeDot = null }
  /** Not fashion: everything the mirror drew here goes, bar a panel she opened herself. */
  function notFashion() {
    hidePiece(); hideTopBanner()
    pageHasPicks = false; pageProducts = []; maybePicksBadge()
    if (!panel && !picksPanel && !picking) hideBadge()
  }


  // ── A SHOP MYRA CANNOT READ ───────────────────────────────────────────────
  // Rather than sit silent on a shop it does not speak, the mirror says so and
  // offers to pass it on. Once a day per shop, and never again once she has
  // asked for it.
  const OFFER_KEY = `myra:mirror:asked:${location.host}`
  function askedRecently() {
    try {
      const at = Number(localStorage.getItem(OFFER_KEY) || 0)
      return at && Date.now() - at < 24 * 3600_000
    } catch { return false }
  }
  function rememberAsked() { try { localStorage.setItem(OFFER_KEY, String(Date.now())) } catch {} }

  function offerSite(reason) {
    if (askedRecently() || document.querySelector('.myra-mirror-offer')) return
    const box = document.createElement('div')
    box.className = 'myra-mirror-offer'
    box.style.cssText = `position:fixed;z-index:2147483646;right:16px;bottom:16px;width:min(330px,calc(100vw - 32px));background:linear-gradient(160deg,#F7F7F9 0%,#E9E9EC 100%);border-radius:22px;box-shadow:0 20px 50px rgba(0,0,0,.24);padding:16px 18px;font:400 14px/1.4 ${FONT};color:#2B2B2B;`
    box.innerHTML = `
      <div style="display:flex;gap:11px;align-items:flex-start">
        <img src="${ext.runtime.getURL('icons/mirror.png')}" alt="" style="width:24px;height:auto;margin-top:1px">
        <div style="flex:1;min-width:0">
          <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">MYRA</div>
          <div style="font-size:15px;font-weight:600;margin-top:3px">MYRA can’t read this shop yet</div>
          <div style="font-size:13px;opacity:.68;margin-top:4px">Ask for it and she’ll learn ${esc(location.host.replace(/^www\./, ''))} — you’ll hear back when it’s in.</div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
            <button data-myra="ask" style="border:0;border-radius:999px;background:#141414;color:#F7F6F3;padding:9px 15px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">Ask for this shop</button>
            <button data-myra="not-now" style="border:0;border-radius:999px;background:#fff;color:#55534E;padding:9px 15px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">Not now</button>
          </div>
          <div data-myra="said" style="font-size:13px;margin-top:10px;display:none"></div>
        </div>
        <button data-myra="close" aria-label="Close" style="border:0;background:transparent;font-size:17px;line-height:1;color:#55534E;cursor:pointer">×</button>
      </div>`
    const close = () => { rememberAsked(); box.remove() }
    box.querySelector('[data-myra="close"]').addEventListener('click', close)
    box.querySelector('[data-myra="not-now"]').addEventListener('click', close)
    box.querySelector('[data-myra="ask"]').addEventListener('click', async (e) => {
      const btn = e.currentTarget
      btn.disabled = true
      btn.textContent = 'Asking…'
      const r = await send({ type: 'requestSite', host: location.host, url: location.href, title: document.title, reason })
      const said = box.querySelector('[data-myra="said"]')
      said.style.display = 'block'
      said.textContent = r?.error ? friendly(r.error) : r?.message || (r?.again ? 'Already on her list — she knows you want it.' : 'Passed on to MYRA. She’ll take a look.')
      btn.remove()
      rememberAsked()
      // MYRA reads the shop after answering; stay long enough to say what it decided.
      let tries = 0
      const follow = async () => {
        if (!r || r.error || r.status !== 'assessing' || ++tries > 20) { setTimeout(() => box.remove(), 5000); return }
        const again = await send({ type: 'siteStatus', host: location.host })
        if (again?.message) said.textContent = again.message
        if (again?.status === 'assessing') setTimeout(follow, 4000); else setTimeout(() => box.remove(), 6000)
      }
      setTimeout(follow, 4000)
    })
    document.body.appendChild(box)
  }


  // ── THE PIECE SHE IS LOOKING AT ───────────────────────────────────────────
  // One card at the bottom of the screen, and it follows her: the piece whose
  // page she is on, or — in a grid — whichever tile is under the cursor. It is
  // rebuilt for each piece rather than left where it was, because a shop that
  // never reloads the page (a listing that turns into a product, a product
  // that turns into the next one) would otherwise leave her reading the last
  // piece's name over this piece's picture.
  let pill = null, pillFor = null, pillFrom = null, pillRevert = null

  function hidePiece() { pill?.remove(); pill = null; pillFor = null; pillFrom = null }

  function showPiece(product, from = 'page') {
    if (!product?.title) return
    const key = product.url || product.title
    // Already showing this piece: only note where the cursor now is, so
    // leaving a tile knows whether to go back to her own page's piece.
    if (pill && pillFor === key) { pillFrom = from; return }
    if (!pill) {
      pill = document.createElement('div')
      pill.className = 'myra-mirror-product'
      pill.style.cssText = `position:fixed;z-index:2147483646;right:16px;bottom:16px;width:min(330px,calc(100vw - 32px));background:linear-gradient(160deg,#F7F7F9 0%,#E9E9EC 100%);border-radius:22px;box-shadow:0 20px 50px rgba(0,0,0,.24);padding:15px 17px;font:400 14px/1.4 ${FONT};color:#2B2B2B;`
      document.body.appendChild(pill)
    }
    pillFor = key
    pillFrom = from
    const drawPill = () => {
    pill.innerHTML = `
      <div style="display:flex;gap:11px;align-items:flex-start">
        ${product.image ? `<img data-myra-img data-myra="hero" src="${esc(product.image)}" alt="" style="width:46px;height:61px;object-fit:cover;background:#E4E2DD;border-radius:6px;flex:0 0 auto">` : `<img src="${ext.runtime.getURL('icons/mirror.png')}" alt="" style="width:22px;height:auto;margin-top:2px">`}
        <div style="flex:1;min-width:0">
          <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">MYRA</div>
          <div style="font-size:14.5px;font-weight:600;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(product.title)}</div>
          <div style="font-size:12.5px;opacity:.62;margin-top:2px">${esc(product.brand || '')}${product.price ? ` · £${Math.round(product.price)}` : ''}</div>
          <div style="display:flex;gap:8px;margin-top:11px;flex-wrap:wrap">
            <button data-myra="save" style="border:0;border-radius:999px;background:#141414;color:#F7F6F3;padding:9px 14px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">♥ Save to MYRA</button>
            <button data-myra="style" style="border:0;border-radius:999px;background:#fff;color:#2B2B2B;padding:9px 14px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">What do I wear with this?</button>
            ${product.image ? `<button data-myra="model" style="border:0;border-radius:999px;background:#fff;color:#2B2B2B;padding:9px 14px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">See on a model</button>` : ''}
            ${product.image ? ((key) => `<button data-myra-try="${key}" style="border:0;border-radius:999px;background:#fff;color:#2B2B2B;padding:9px 14px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">${esc(tryText(tryOns.get(key)))}</button>`)(tryKeyFor({ product })) : ''}
          </div>
          <div data-myra="said" style="font-size:12.5px;margin-top:9px;display:none;opacity:.75"></div>
        </div>
        <button data-myra="close" aria-label="Close" style="border:0;background:transparent;font-size:17px;line-height:1;color:#55534E;cursor:pointer">×</button>
      </div>`
    }
    drawPill()
    const said = pill.querySelector('[data-myra="said"]')
    const say = (t) => { said.style.display = 'block'; said.textContent = t }
    pill.querySelector('[data-myra="close"]').addEventListener('click', () => { hidePiece(); pillOff = true })
    pill.querySelector('[data-myra="save"]').addEventListener('click', async (e) => {
      const b = e.currentTarget
      b.disabled = true
      say('Saving…')
      const r = await savePiece(product)
      if (r?.error) { say(friendly(r.error)); b.disabled = false; return }
      b.textContent = '♥ Saved'
      say('In your saved pieces — MYRA watches its stock and will tell you if it starts to go.')
    })
    pill.querySelector('[data-myra="style"]').addEventListener('click', (e) => openMenu(e.currentTarget, product))
    pill.querySelector('[data-myra="model"]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget
      b.disabled = true
      b.textContent = 'Shooting…'
      const r = await modelShotFor(product, (t) => say(t))
      if (!r?.imageUrl) { say(friendly(r?.error || 'MYRA could not shoot this piece')); b.disabled = false; b.textContent = 'See on a model'; return }
      showOnModel(product, r.imageUrl)
    })
  }

  // ── SEE ON A MODEL ─────────────────────────────────────────────────────────
  // One Higgsfield shoot of the piece on a fictional model, from MYRA
  // (/api/mirror/model). Made in the request where MYRA's renderer is to
  // hand; otherwise queued and polled for — a shoot is a minute or two.
  const MODEL_POLL_MS = 6000
  const MODEL_WAIT_MS = 4 * 60_000
  async function modelShotFor(product, say) {
    const t = await creds()
    if (!t?.token) return { error: `Connect MYRA first · ${RELOAD_NOTE}` }
    const base = (t.apiBase || API).replace(/\/+$/, '')
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` }
    try {
      say('MYRA is shooting this on a model — a minute or two.')
      const res = await fetch(`${base}/api/mirror/model`, { method: 'POST', headers, body: JSON.stringify(product) })
      let r = await res.json()
      if (r?.error) return r
      const until = Date.now() + MODEL_WAIT_MS
      while (r?.status !== 'done' && r?.status !== 'failed' && Date.now() < until) {
        if (r?.renderer === 'queued') say('In the queue for MYRA\u2019s studio — the picture lands here when it is shot.')
        await new Promise((ok) => setTimeout(ok, MODEL_POLL_MS))
        if (!pill || pillFor !== (product.url || product.title)) return { error: 'moved on' }
        const p = await fetch(`${base}/api/mirror/model?item=${encodeURIComponent(r.itemId)}`, { headers })
        r = await p.json()
      }
      if (r?.status === 'done' && r.imageUrl) return r
      return { error: r?.error || (r?.status === 'failed' ? 'The shoot failed — try again later' : 'Still shooting — ask again in a minute') }
    } catch (err) { return { error: String(err?.message || err) } }
  }

  /** The pictures of this piece on the page: hers first, then other big ones from the same picture host. */
  function pieceImages(product) {
    const out = []
    const seen = new Set()
    const add = (u) => { if (u && !seen.has(u) && !/^data:/i.test(u)) { seen.add(u); out.push(u) } }
    add(product.image)
    let host = ''
    try { host = new URL(product.image, location.href).host } catch { /* no picture */ }
    for (const img of document.querySelectorAll('img')) {
      if (out.length >= 5) break
      if (pill?.contains(img)) continue
      const r = img.getBoundingClientRect()
      if (r.width < 180 || r.height < 180) continue
      let u = null
      try { u = new URL(img.currentSrc || img.src, location.href).href } catch { continue }
      if (host && !u.includes(host)) continue
      add(u)
    }
    return out
  }

  /** The card becomes the shoot: the model wears the piece, the product pictures sit beneath to click. */
  function showOnModel(product, modelUrl) {
    if (!pill) return
    const thumbs = pieceImages(product)
    const all = [modelUrl, ...thumbs]
    pill.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between">
        <div style="font-size:14px;letter-spacing:0;text-transform:none;opacity:.5">MYRA · On a model</div>
        <button data-myra="close" aria-label="Close" style="border:0;background:transparent;font-size:17px;line-height:1;color:#55534E;cursor:pointer">×</button>
      </div>
      <img data-myra-img data-myra="big" src="${esc(modelUrl)}" alt="" style="display:block;width:100%;aspect-ratio:3/4;object-fit:cover;background:#E4E2DD;border-radius:14px;margin-top:9px">
      <div style="font-size:14.5px;font-weight:600;margin-top:9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(product.title)}</div>
      <div style="font-size:12.5px;opacity:.62;margin-top:2px">${esc(product.brand || '')}${product.price ? ` · £${Math.round(product.price)}` : ''}</div>
      <div data-myra="thumbs" style="display:flex;gap:6px;margin-top:9px;overflow-x:auto">
        ${all.map((u, i) => `<img data-myra-img data-myra="thumb" data-i="${i}" src="${esc(u)}" alt="" style="width:48px;height:64px;object-fit:cover;background:#E4E2DD;border-radius:6px;flex:0 0 auto;cursor:pointer;outline:${i === 0 ? '2px solid #141414' : '1px solid rgba(0,0,0,.08)'}">`).join('')}
      </div>
      <div style="display:flex;gap:8px;margin-top:11px;flex-wrap:wrap">
        <button data-myra="save" style="border:0;border-radius:999px;background:#141414;color:#F7F6F3;padding:9px 14px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">♥ Save to MYRA</button>
        <button data-myra="style" style="border:0;border-radius:999px;background:#fff;color:#2B2B2B;padding:9px 14px;font:600 15px/1 ${FONT};letter-spacing:0;text-transform:none;cursor:pointer">What do I wear with this?</button>
      </div>
      <div data-myra="said" style="font-size:12.5px;margin-top:9px;display:none;opacity:.75"></div>`
    const big = pill.querySelector('[data-myra="big"]')
    const said = pill.querySelector('[data-myra="said"]')
    const say = (t) => { said.style.display = 'block'; said.textContent = t }
    pill.querySelectorAll('[data-myra="thumb"]').forEach((th) => th.addEventListener('click', () => {
      big.src = th.src
      big.style.objectFit = 'cover'
      pill.querySelectorAll('[data-myra="thumb"]').forEach((o) => { o.style.outline = o === th ? '2px solid #141414' : '1px solid rgba(0,0,0,.08)' })
    }))
    pill.querySelector('[data-myra="close"]').addEventListener('click', () => { hidePiece(); pillOff = true })
    pill.querySelector('[data-myra="save"]').addEventListener('click', async (e) => {
      const b = e.currentTarget
      b.disabled = true
      say('Saving…')
      const r = await savePiece(product)
      if (r?.error) { say(friendly(r.error)); b.disabled = false; return }
      b.textContent = '♥ Saved'
      say('In your saved pieces — MYRA watches its stock and will tell you if it starts to go.')
    })
    pill.querySelector('[data-myra="style"]').addEventListener('click', (e) => openMenu(e.currentTarget, product))
  }

  // Closed once, closed until she opens a new page.
  let pillOff = false

  /** The cursor has left the grid: her own page's piece comes back. */
  function revertPiece(pageProduct) {
    clearTimeout(pillRevert)
    pillRevert = setTimeout(() => {
      if (pillFrom !== 'hover') return
      if (pageProduct) showPiece(pageProduct, 'page')
    }, 400)
  }

  function tileImage(tile) {
    // A tile whose picture has not loaded yet holds a 1×1 placeholder.
    const imgs = [...tile.querySelectorAll('img')]
      .filter((img) => !/^data:/i.test(img.currentSrc || img.src || ''))
      .map((img) => ({ img, area: (img.naturalWidth || img.width) * (img.naturalHeight || img.height) })).sort((a, b) => b.area - a.area)
    const img = imgs[0]?.img
    if (!img) return null
    const src = img.currentSrc || img.src
    try { return new URL(src, location.href).href } catch { return null }
  }

  /** The picture a tile shows right now — the largest one actually on screen, so a carousel's hidden slides do not count. */
  function tileImageEl(tile) {
    let best = null, area = 0
    for (const img of tile.querySelectorAll('img')) {
      const r = img.getBoundingClientRect()
      const a = r.width * r.height
      if (a > area) { area = a; best = img }
    }
    return best
  }

  /**
   * The buttons sit over the PICTURE, never over the words. A tile often
   * carries its name and price under the photo (Maygel Coronel, most Shopify
   * themes), and buttons pinned to the tile's bottom edge covered them. So the
   * bottom inset is measured from the picture's bottom edge — again on hover,
   * whenever a picture inside the tile finishes loading, and whenever the
   * tile changes size (a lazy tile is one line of text tall until its photo
   * arrives, and a phone never hovers to trigger a re-measure).
   */
  function placeActions(tile, wrap) {
    const img = tileImageEl(tile)
    let inset = 8
    if (img) {
      const t = tile.getBoundingClientRect()
      const r = img.getBoundingClientRect()
      if (r.height > 40 && r.bottom > t.top) inset = Math.max(8, Math.round(t.bottom - r.bottom) + 8)
    }
    wrap.style.bottom = `${inset}px`
  }
  const tileWatch = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => {
        for (const en of entries) {
          const w = en.target.querySelector(':scope > .myra-mirror-actions')
          if (w) placeActions(en.target, w)
        }
      })
    : null

  // ── THE MIRROR WIGGLES ────────────────────────────────────────────────────
  // While MYRA styles a piece, the mirror on that piece's tile wiggles, and
  // so does the mirror on the edge — which is on every page of every shop, so
  // the wiggle follows her as she walks on, and stops when the looks land.
  let buildingKey = null
  const jobKey = (job) => job?.product?.url || job?.product?.key || null
  const isBuilding = (job) => !!job && (job.status === 'loading' || job.status === 'partial') && !job.dismissed
  function noteBuilding(job) {
    const next = isBuilding(job) ? jobKey(job) : null
    if (next === buildingKey) return
    buildingKey = next
    for (const [tile, product] of productOf) wiggleTile(tile, product)
  }
  function wiggleTile(tile, product) {
    const icon = tile.querySelector(':scope > .myra-mirror-actions .myra-mirror-ask-icon')
    if (!icon) return
    const mine = !!buildingKey && (product.url === buildingKey || product.key === buildingKey)
    icon.style.animation = mine ? 'myraFormWiggle 1.1s ease-in-out infinite' : ''
  }

  /**
   * The two things a piece offers: MYRA's answer to "what do I wear with
   * this?" behind a dress form, and a heart to keep it. Two small discs
   * in the picture's bottom-right corner — never a strip across the tile, so
   * the brand's name and price under the photo stay readable on a phone, where
   * the discs are always showing. Tapping the form asks: with her wardrobe,
   * or with new pieces. The form wiggles while MYRA is styling this piece —
   * the mirror stays on the edge badge, where the answer lands.
   */
  const DISC = 'flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:0;padding:0;margin:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.95);color:#2B2B2B;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.18);line-height:1;'
  // The dress form on its stand — the same one the app draws while MYRA is
  // styling (src/components/me/Mannequin.tsx). It wiggles on its stand here
  // too, so the tile says "styling" the way the app does.
  const MANNEQUIN = '<svg class="myra-mirror-ask-icon" viewBox="0 0 64 120" width="13" height="24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;transform-origin:50% 100%"><path d="M32 4v8"/><circle cx="32" cy="4" r="2.5"/><path d="M22 14c0 8-3 12-6 18-3 7-2 16 4 20h24c6-4 7-13 4-20-3-6-6-10-6-18"/><path d="M20 52c-6 6-8 16-6 26 1 5 6 8 18 8s17-3 18-8c2-10 0-20-6-26"/><path d="M32 86v24"/><path d="M18 114c4-3 24-3 28 0"/></svg>'
  function styleButton(tile, product) {
    if (tile.querySelector(':scope > .myra-mirror-actions')) return
    ensureCss()
    if (getComputedStyle(tile).position === 'static') { tile.dataset.myraPos = '1'; tile.style.position = 'relative' }
    const wrap = document.createElement('div')
    wrap.className = 'myra-mirror-actions'
    wrap.style.cssText = `position:absolute;right:8px;bottom:8px;display:flex;gap:6px;align-items:center;z-index:6;opacity:${TOUCH_DEVICE ? 1 : 0};transition:opacity .15s;font:500 13px/1 ${FONT};`

    const ask = document.createElement('button')
    ask.type = 'button'
    ask.className = 'myra-mirror-ask'
    ask.title = 'What do I wear with this?'
    ask.setAttribute('aria-label', 'What do I wear with this?')
    ask.innerHTML = MANNEQUIN
    ask.style.cssText = DISC
    ask.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation()
      openMenu(ask, { ...product, image: product.image || tileImage(tile) })
    })

    const fav = document.createElement('button')
    fav.type = 'button'
    fav.className = 'myra-mirror-fav'
    fav.title = 'Add to Mirror favourites'
    fav.setAttribute('aria-label', 'Add to Mirror favourites')
    fav.textContent = '♥'
    fav.style.cssText = DISC + 'font-size:15px;'
    fav.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation()
      fav.disabled = true
      const r = await savePiece({ ...product, image: product.image || tileImage(tile) })
      fav.disabled = false
      if (r?.error) { fav.title = r.error; fav.style.color = '#9B3A3A'; return }
      fav.textContent = '♥'
      fav.style.background = '#141414'
      fav.style.color = '#F7F6F3'
      fav.title = 'In your Mirror favourites'
    })

    // The person: try this piece on her avatar. A click makes the picture;
    // resting on the button afterwards shows it.
    // (The tile's picture may not have loaded yet: it is read again when she
    // reaches for the button, under the same key.)
    const tileAsk = () => tryKeyFor({ product: { ...product, image: product.image || tileImage(tile) } })
    const tryBtn = document.createElement('button')
    tryBtn.type = 'button'
    tryBtn.className = 'myra-mirror-try'
    tryBtn.dataset.myraTry = tileAsk()
    tryBtn.dataset.myraTryKind = 'disc'
    tryBtn.addEventListener('mouseenter', tileAsk)
    tryBtn.addEventListener('touchstart', tileAsk, { passive: true })
    tryBtn.title = TRY_LABEL
    tryBtn.setAttribute('aria-label', TRY_LABEL)
    tryBtn.innerHTML = PERSON
    tryBtn.style.cssText = DISC
    wrap.append(ask, tryBtn, fav)
    if (tryOns.has(tryBtn.dataset.myraTry)) paintTryOns(tryBtn.dataset.myraTry)
    tile.addEventListener('mouseenter', () => {
      placeActions(tile, wrap)
      wrap.style.opacity = '1'
      clearTimeout(pillRevert)
      // The card no longer follows the cursor: crossing a tile only reveals
      // this tile's own buttons — the badge on the edge opens the card.
    })
    tile.addEventListener('mouseleave', () => { if (!menu) wrap.style.opacity = '0'; revertPiece(pagePiece) })
    tile.appendChild(wrap)
    placeActions(tile, wrap)
    // A picture that loads after the discs do (load does not bubble, but it
    // is seen on the way down), and a tile that changes size, both put the
    // discs back on the picture's bottom edge.
    tile.addEventListener('load', () => placeActions(tile, wrap), true)
    tileWatch?.observe(tile)
    wiggleTile(tile, product)
    touched.add(tile)
  }

  function mark(el, p) {
    if (el.querySelector(':scope > .myra-mirror-mark')) return
    if (getComputedStyle(el).position === 'static') { el.dataset.myraPos = '1'; el.style.position = 'relative' }
    const dot = document.createElement('span')
    dot.className = 'myra-mirror-mark'
    dot.title = `MYRA ${p.confidence ?? Math.round((p.score || 0) * 100)}% · ${p.brand || ''} — ${WHY[p.why] || ''}${FIT[p.fit] || ''}${p.fit === 'yes' && p.herSize ? ` (${p.herSize})` : ''}`.trim()
    dot.style.cssText = 'position:absolute;top:10px;left:10px;width:8px;height:8px;border-radius:50%;background:#141414;box-shadow:0 0 0 2px rgba(255,255,255,.9);z-index:5;pointer-events:auto;'
    el.appendChild(dot)
  }

  function apply(grid, scores) {
    const children = [...grid.container.children]
    const tileOf = new Map(grid.tiles.map((t) => [t.el, t]))
    const slots = children.map((c, i) => (tileOf.has(c) ? i : -1)).filter((i) => i >= 0)
    const scoreOf = (el) => scores.get(tileOf.get(el).key)?.score ?? 0.1
    const sorted = slots.map((i) => children[i]).sort((a, b) => scoreOf(b) - scoreOf(a)) // stable: ties keep the brand's order
    const seq = children.slice()
    slots.forEach((slot, j) => { seq[slot] = sorted[j] })

    const display = getComputedStyle(grid.container).display
    if (/grid|flex/.test(display)) {
      seq.forEach((el, i) => {
        if (el.dataset.myraOrder == null) el.dataset.myraOrder = el.style.order || ''
        el.style.order = String(i)
        touched.add(el)
      })
    } else {
      children.forEach((el, i) => { if (el.dataset.myraIndex == null) el.dataset.myraIndex = String(i); touched.add(el) })
      seq.forEach((el) => grid.container.appendChild(el))
    }

    let lifted = 0
    sorted.forEach((el, j) => {
      const p = scores.get(tileOf.get(el).key)
      const before = children.indexOf(el), after = slots[j]
      if (p && p.score >= LIFT_MIN && after < before) { lifted++; mark(el, p) }
    })
    return lifted
  }

  let lastHref = location.href
  let pagePiece = null

  // ── WHAT SHE LINGERS ON ───────────────────────────────────────────────────
  // A piece she stays on for a few seconds, and what she types into a shop's
  // search, go to MYRA quietly — so FOR YOU can carry on from where she was
  // without her having to save anything. Once per piece, once per search.
  const VIEW_AFTER_MS = 4000
  const viewedSent = new Set()
  let viewTimer = null, viewKey = null
  function noteView(product) {
    if (vinted) return
    const key = product?.url || null
    if (key === viewKey) return
    clearTimeout(viewTimer); viewKey = key
    if (!key || viewedSent.has(key)) return
    const openedAt = Date.now()
    viewTimer = setTimeout(() => {
      if (viewKey !== key || document.hidden) return
      viewedSent.add(key)
      Promise.resolve(send({ type: 'viewedProduct', product, dwellMs: Date.now() - openedAt })).catch(() => {})
    }, VIEW_AFTER_MS)
  }
  // ── STYLED WHILE SHE LOOKS ────────────────────────────────────────────────
  // A piece's own page she stays on is styled for her without asking — quietly,
  // in the worker: no panel opens, the badge's dot lights when the looks are
  // ready, and they land in her history. Never over a styling still building,
  // and never a piece she already has looks for.
  const AUTO_STYLE_AFTER_MS = 4000
  const autoStyled = new Set()
  let autoTimer = null, autoKey = null
  function autoStyle(product) {
    if (vinted) return
    const key = product?.url || null
    if (key === autoKey) return
    clearTimeout(autoTimer); autoKey = key
    if (!key || autoStyled.has(key)) return
    autoTimer = setTimeout(async () => {
      if (autoKey !== key || document.hidden || panel || picking) return
      autoStyled.add(key)
      const [cur, hist] = await Promise.all([send({ type: 'styleJob' }), send({ type: 'styleHistory' })])
      if (cur?.job && (cur.job.status === 'loading' || cur.job.status === 'partial')) return
      if ((hist?.items || []).some((it) => it.product?.url === key)) return
      await send({ type: 'styleStart', product, mode: 'inspiration' })
    }, AUTO_STYLE_AFTER_MS)
  }
  const searchedSent = new Set()
  // A search typed at Google is about anything at all; only a search typed at
  // a shop is a style brief. Those hosts never reach here (the guard at the
  // top of the script returns before any of this), and the same list guards
  // the read in MYRA — this belt-and-braces check keeps the table clean even
  // if the top guard is ever narrowed.
  function noteSearch() {
    if (vinted) return
    if (NON_SHOP_HOST.test(location.host.replace(/^www\./i, '').toLowerCase())) return
    let q = ''
    try {
      const u = new URL(location.href)
      for (const k of ['q', 'query', 'search', 'search_query', 'searchTerm', 's', 'keyword', 'keywords', 'k', 'text']) {
        const v = u.searchParams.get(k)
        if (v && v.trim()) { q = v.trim(); break }
      }
      if (!q && /\/search\/./.test(u.pathname)) q = decodeURIComponent(u.pathname.split('/search/')[1] || '').replace(/[-+_/]+/g, ' ').trim()
    } catch {}
    q = q.slice(0, 80)
    if (q.length < 3 || searchedSent.has(q.toLowerCase())) return
    searchedSent.add(q.toLowerCase())
    Promise.resolve(send({ type: 'searched', host: location.host, query: q })).catch(() => {})
  }
  let navSettle = null

  // ── THE SHOP THAT NEVER RELOADS ───────────────────────────────────────────
  // Waiting for the DOM to settle is not the same as noticing she has moved.
  // A listing that turns into a product changes the URL first, and on a busy
  // shop the mutation debounce can be pushed back indefinitely — which is how
  // she ended up reading the last piece's name on this piece's page. So the
  // URL is watched in its own right: she clicks a piece, and the pill is that
  // piece. (A content script cannot see the page's own pushState — it runs in
  // its own world — so the address is polled and popstate listened for.)
  function onNavigated() {
    if (location.href === lastHref) return
    lastHref = location.href
    lastSig = ''
    pillOff = false
    pagePiece = null
    pageProducts = []
    pageHasPicks = false
    clearTimeout(pillRevert)
    clearInterval(navSettle)
    hidePiece()
    hidePicksBadge()
    hideTopBanner()
    const wasPicking = picking
    stopPicking()
    if (wasPicking) rememberPicking()
    // The picks the dot stood for belonged to the page she just left.
    maybePicksBadge()
    // The shop writes the new piece a beat after the address changes. Watch
    // for it rather than guessing at one delay, so the pill is this piece as
    // soon as this piece exists — and give up quietly if it never arrives.
    let tries = 0
    navSettle = setInterval(() => {
      const raw = M.pageProduct?.() ?? null
      const p = raw && M.fashionVerdict({ piece: raw }).piece ? raw : null
      if (p) {
        showBadge()
        pagePiece = p
        noteView(p)
        autoStyle(p)
        // Noted, not shown: the badge opens this piece's card when she asks —
        // unless she was picking a piece, and this is the one she opened.
        if (pickingAsked()) startPicking(HERE_IT_IS)
      }
      if (raw || ++tries >= 20) clearInterval(navSettle)
    }, 150)
    schedule()
  }

  async function run() {
    if (running) return
    running = true
    try {
      // A shop that changes the page without reloading it is a new page to
      // her: everything starts again, including anything she had closed.
      if (location.href !== lastHref) { lastHref = location.href; lastSig = ''; pillOff = false; hidePiece() }
      // One piece on its own page: keep it or style it, whatever the shop —
      // as long as it is fashion. A bouquet is never noted, styled or kept.
      const piece = M.pageProduct?.() ?? null
      pagePiece = piece && M.fashionVerdict({ piece }).piece ? piece : null
      if (pagePiece) { showBadge(); noteSearch() }
      noteView(pagePiece)
      autoStyle(pagePiece)
      // The page's piece is only ever recorded here — its card waits behind
      // the badge now, for the click that asks for it.
      if (!pagePiece && pillFrom === 'page') hidePiece()

      const grids = vinted ? M.vintedGrids() : shopify ? M.findGrids() : M.genericGrids()
      // It speaks this shop but found nothing to re-order — a layout it has not
      // learned. Worth passing on too.
      if (!grids.length) {
        noteRank(null)
        if (!pagePiece) {
          notFashion()
          // Only a shop that calls itself fashion is worth asking MYRA to learn.
          if (/shop|collection|catalog|category|products|browse|women/i.test(location.pathname) && M.fashionVerdict({}).offer) offerSite(generic ? 'unsupported' : 'no_grid')
        }
        return
      }
      const tiles = grids.flatMap((g) => g.tiles)
      const sig = tiles.map((t) => t.key).join(',')
      if (sig === lastSig) return
      lastSig = sig
      const details = vinted
        ? M.vintedDetails(tiles.map((t) => t.key))
        : shopify ? await M.details(tiles.map((t) => t.key)) : M.genericDetails(tiles.map((t) => t.key))
      const products = tiles.map((t) => ({ key: t.key, ...(details.get(t.key) || {}) }))
      // FASHION ONLY. A grid of anything else gets nothing: no discs, no
      // order, no badge, and not one of its pieces is sent to MYRA.
      if (!M.fashionVerdict({ products }).grid) {
        for (const t of tiles) productOf.delete(t.el)
        if (touched.size) { restore(); lastSig = sig }
        if (!pagePiece) notFashion()
        return
      }
      showBadge()
      noteSearch()
      for (const t of tiles) {
        const d = details.get(t.key) || {}
        const product = { key: t.key, url: d.url || (generic ? t.key : `${location.origin}/products/${t.key}`), title: d.title || t.key, brand: d.brand || null, type: d.type || null, price: d.price ?? null, available: d.available !== false, image: d.image ?? tileImage(t.el) ?? null }
        productOf.set(t.el, product)
        styleButton(t.el, product)
      }
      const t0 = performance.now()
      const res = await send({ type: 'rank', host: location.host, products, scan: !!scan })
      if (!res || res.error || !Array.isArray(res.products)) { if (res) noteRank(res); return }
      noteRank(null)
      noteScanned(products, res)
      const scores = new Map(res.products.map((p) => [p.key, p]))
      lastLifted = REORDER ? grids.reduce((n, g) => n + apply(g, scores), 0) : 0
      lastTotal = tiles.length
      // The page is ranked and has pieces worth picking from: the top-right
      // badge may appear. 0.4 is the bar the picks themselves are held to.
      pageProducts = products
      pageHasPicks = res.products.some((p) => (p.score ?? 0) >= 0.4)
      maybePicksBadge()
      maybeTopBanner(res.products, products)
      // A job that finished while this page was still being read, or while she
      // was somewhere that is not a shop, belongs here: this is the first shop
      // page since. (One she closed is already gone from the worker.) It no
      // longer opens itself — it lights the badge's dot until she asks.
      if (!panel) {
        const waiting = await send({ type: 'styleJob' })
        noteJob(waiting?.job || null)
      }
      const top = res.products.filter((p) => p.score >= LIFT_MIN).sort((a, b) => b.score - a.score).slice(0, 6)
        .map((p) => ({ brand: p.brand, title: (details.get(p.key) || {}).title || p.key, confidence: p.confidence, why: WHY[p.why] || '', fit: FIT[p.fit] || '' }))
      await send({ type: 'pageStats', host: location.host, lifted: lastLifted, total: lastTotal, member: res.member?.name, ms: Math.round(performance.now() - t0), top })
    } finally { running = false; lastRunAt = Date.now() }
  }

  function restore() {
    for (const el of touched) {
      tileWatch?.unobserve(el)
      if (el.dataset.myraOrder != null) { el.style.order = el.dataset.myraOrder; delete el.dataset.myraOrder }
      if (el.dataset.myraPos) { el.style.position = ''; delete el.dataset.myraPos }
      el.querySelectorAll(':scope > .myra-mirror-mark, :scope > .myra-mirror-actions').forEach((d) => d.remove())
    }
    const byIndex = [...touched].filter((el) => el.dataset.myraIndex != null).sort((a, b) => Number(a.dataset.myraIndex) - Number(b.dataset.myraIndex))
    for (const el of byIndex) { el.parentElement?.appendChild(el); delete el.dataset.myraIndex }
    touched.clear(); lastSig = ''
  }

  let timer = null
  let lastRunAt = 0
  // A shop whose DOM never settles — carousels, lazy pictures, analytics
  // dropping nodes in — would push this debounce back for as long as it kept
  // moving, and the mirror would never run at all. After MAX_WAIT it goes.
  const MAX_WAIT = 2000
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(run, Date.now() - lastRunAt > MAX_WAIT ? 0 : 500)
  }
  onMessage((msg) => {
    if (msg?.type === 'restore') { observer.disconnect(); closeMenu(); closePicks(); hidePiece(); stopPicking(); hidePanel(); restore(); noteRank(null) }
    // A panel she already opened keeps being written into as the job builds.
    // One she has not opened stays shut — a finished job lights the badge's
    // dot instead, and on a page that is not a shop it simply waits in the
    // worker for the next shop page.
    if (msg?.type === 'styleUpdate') {
      noteBuilding(msg.job || null)
      if (panel && panelView === 'home') { if (msg.job?.status !== 'loading') openHome() }
      else if (panel) renderPanel(msg.job)
      else noteJob(msg.job || null)
    }
    if (msg?.type === 'rerun') { lastSig = ''; observer.observe(document.body, { childList: true, subtree: true }); schedule() }
  })
  const observer = new MutationObserver((muts) => {
    if (muts.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && !/myra-mirror-/.test(n.className || '')))) schedule()
  })
  addEventListener('popstate', onNavigated)
  addEventListener('hashchange', onNavigated)
  setInterval(onNavigated, 300)

  await run()
  if (scan) {
    scanBadge(scanStatus()); void reportScan(false)
    void (async () => {
      const read = (await scanInditex()) || (await scanByFetch())
      if (!scan) return
      if (read) await finishScan('end')
      else { scanBadge(scanStatus()); await scanLoop() }
    })()
  }
  // A styling that was building when she left the last page still belongs to
  // her — the badge is on every page of a shop, so its mirror keeps wiggling
  // here until the looks land, and then its dot says they are ready. (On a
  // site that is not a shop at all there is no badge; the styling waits in
  // the worker for the next shop page.)
  const inFlight = await send({ type: 'styleJob' })
  noteJob(inFlight?.job || null)
  // She was picking a piece and her click opened its page, or another page
  // of pieces: carry on here, the piece offered straight away.
  if (pickingAsked()) {
    if (pagePiece || productOf.size) startPicking(pagePiece ? HERE_IT_IS : null)
    else forgetPicking()
  }
  observer.observe(document.body, { childList: true, subtree: true })
})()

// MYRA Mirror — how a brand site's listing becomes a list of tiles.
//
// Phase 0 speaks Shopify only. Every Shopify storefront exposes
// /products/<handle>.js with vendor, type, title and price, so we never
// scrape the brand's markup for facts — only for WHERE each tile is. The
// grid is found structurally: the container whose direct children each hold
// exactly one product link. The page stays the brand's; we touch order only.

;(() => {
  const M = (window.__myraMirror = window.__myraMirror || {})

  // Vinted is not Shopify and has no product JSON: its tiles carry the facts
  // (brand, size, price, picture, link) in their own markup, so they are read
  // from the tile itself. Same contract as Shopify: find grids, hand back
  // tiles with keys, answer details() per key.
  M.isVinted = () => /(^|\.)vinted\.[a-z.]+$/i.test(location.hostname)

  const vintedItemId = (href) => {
    try {
      const u = new URL(href, location.href)
      const m = u.pathname.match(/\/items\/(\d+)/)
      return m ? m[1] : null
    } catch { return null }
  }

  const vintedTileFacts = (el) => {
    const a = el.querySelector('a[href*="/items/"]')
    const img = el.querySelector('img')
    const text = (el.innerText || '').split('\n').map((t) => t.trim()).filter(Boolean)
    // Vinted writes brand, then size, then condition, then price.
    const priceLine = text.find((t) => /^[£€$]\s?\d/.test(t))
    const price = priceLine ? Number(priceLine.replace(/[^\d.]/g, '')) : null
    // A catalogue tile's alt reads: "<seller's title>, Brand: X, Condition: Y,
    // Size: Z, <price>". The brand is the labelled field, never the title.
    const alt = img?.getAttribute('alt') || ''
    const brand = (alt.match(/Brand:\s*([^,]+)/i)?.[1] || '').trim() || null
    const size = (alt.match(/Size:\s*([^,]+)/i)?.[1] || '').trim() || null
    const title = (alt.split(',')[0] || text.slice(0, 2).join(' ') || 'Vinted piece').trim()
    return {
      brand: brand && brand.length <= 60 ? brand : null,
      title,
      size,
      type: null,
      price,
      url: a ? new URL(a.getAttribute('href'), location.href).href : location.href,
      available: true,
      sizes: size ? [{ label: size, available: true }] : [],
      image: img ? (img.currentSrc || img.src) : null,
    }
  }

  M.vintedGrids = () => {
    const byItem = new Map()
    for (const a of document.querySelectorAll('a[href*="/items/"]')) {
      const id = vintedItemId(a.getAttribute('href') || '')
      if (!id) continue
      if (!byItem.has(id)) byItem.set(id, [])
      byItem.get(id).push(a)
    }
    if (byItem.size < 4) return []
    // The tile is the highest ancestor that still holds exactly this one item.
    const tileOf = (a) => {
      let el = a
      for (let i = 0; i < 6 && el.parentElement; i++) {
        const parent = el.parentElement
        const ids = new Set([...parent.querySelectorAll('a[href*="/items/"]')].map((x) => vintedItemId(x.getAttribute('href') || '')).filter(Boolean))
        if (ids.size !== 1) break
        el = parent
      }
      return el
    }
    const byContainer = new Map()
    for (const [id, anchors] of byItem) {
      const tile = tileOf(anchors[0])
      const container = tile.parentElement
      if (!container) continue
      if (!byContainer.has(container)) byContainer.set(container, [])
      byContainer.get(container).push({ el: tile, key: id })
    }
    return [...byContainer.entries()]
      .filter(([, tiles]) => tiles.length >= 4)
      .map(([container, tiles]) => ({ container, tiles }))
  }

  M.vintedDetails = (keys) => {
    const found = new Map()
    for (const g of M.vintedGrids()) for (const t of g.tiles) found.set(t.key, vintedTileFacts(t.el))
    return new Map(keys.map((k) => [k, found.get(k) || { brand: null }]))
  }


  // ── ANY OTHER SHOP ────────────────────────────────────────────────────────
  // A third of the brands MYRA watches are not Shopify and not Vinted: ME+EM,
  // Sessùn, Bimba y Lola, Max Mara, Agnès b., By Malene Birger, Claudie
  // Pierlot, Adolfo Domínguez, Vanessa Bruno, Varley. They have no product
  // JSON, so the grid is read the way a person reads it: repeated tiles, each
  // with one picture, one link and a price. Nothing is invented — a tile that
  // carries no price or no picture is not a product.
  const CURRENCY = /(?:[£€$]|GBP|EUR|USD)\s?\d[\d.,]*/i
  // What a tile says. innerText is the text as laid out — but a grid that
  // keeps its off-screen rows cheap with content-visibility: auto (ME+EM) has
  // laid nothing out below the fold, and innerText comes back empty for
  // every tile she has not scrolled to. The words are still in the DOM:
  // textContent has them, just without the line breaks.
  const textOf = (el) => el.innerText || el.textContent || ''
  const priceIn = (el) => {
    const m = textOf(el).match(CURRENCY)
    if (!m) return null
    const n = Number(m[0].replace(/[^\d.,]/g, '').replace(/,(\d{2})$/, '.$1').replace(/,/g, ''))
    return Number.isFinite(n) && n > 0 ? n : null
  }

  /** The shop's own name: what it calls itself, not its domain. */
  M.siteBrand = () => {
    const meta = document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')
    if (meta && meta.length <= 60) return meta.trim()
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const j = JSON.parse(s.textContent || '{}')
        const nodes = Array.isArray(j) ? j : j['@graph'] ? j['@graph'] : [j]
        for (const n of nodes) {
          const b = typeof n?.brand === 'string' ? n.brand : n?.brand?.name
          if (b) return String(b).slice(0, 60)
          if (n?.['@type'] === 'Organization' && n?.name) return String(n.name).slice(0, 60)
        }
      } catch { /* a shop's bad JSON is not our problem */ }
    }
    const host = location.hostname.replace(/^(www|uk|us|intl|en|gb|shop)\./, '').split('.')[0]
    return host.charAt(0).toUpperCase() + host.slice(1)
  }

  const sameOrigin = (a) => {
    try { return new URL(a.getAttribute('href'), location.href).origin === location.origin } catch { return false }
  }
  const hrefOf = (a) => {
    try { const u = new URL(a.getAttribute('href'), location.href); return `${u.origin}${u.pathname}` } catch { return null }
  }

  // ── WHAT THE SHOP ITSELF PUBLISHES ────────────────────────────────────────
  // A retailer writes its listing out for Google before a single picture has
  // loaded: JSON-LD ItemList, one Product per tile, with the brand, the name,
  // the price and the picture. On a shop that carries other people's labels —
  // NET-A-PORTER, MR PORTER, MatchesFashion — that is the only honest source
  // of the brand: the shop's own name is not the label in the piece, and
  // ranking her by "Net-a-porter" would rank nothing at all. Read before the
  // markup, and still nothing invented: only what the page states.
  const pathKey = (url) => {
    try { const u = new URL(url, location.href); return u.pathname.replace(/\/+$/, '').toLowerCase() || '/' } catch { return null }
  }
  const ldTyped = (n, t) => { const a = Array.isArray(n?.['@type']) ? n['@type'] : [n?.['@type']]; return a.includes(t) }
  const ldPrice = (offers) => {
    const o = Array.isArray(offers) ? offers[0] : offers
    // In a sale the shop states both prices; the struck-through one is what it
    // used to cost, never what she pays.
    const specs = Array.isArray(o?.priceSpecification) ? o.priceSpecification : o?.priceSpecification ? [o.priceSpecification] : []
    const paid = specs.filter((x) => !/Strikethrough|ListPrice|MSRP/i.test(String(x?.priceType || '')))
    const spec = paid[0] ?? specs[0]
    const n = Number(o?.price ?? o?.lowPrice ?? spec?.price)
    return Number.isFinite(n) && n > 0 ? n : null
  }
  const ldImage = (image) => {
    const first = Array.isArray(image) ? image[0] : image
    const url = typeof first === 'string' ? first : first?.url
    return typeof url === 'string' && !/^data:/i.test(url) ? url : null
  }
  const ldStock = (offers) => {
    const o = Array.isArray(offers) ? offers[0] : offers
    return typeof o?.availability === 'string' ? !/OutOfStock|SoldOut|Discontinued/i.test(o.availability) : null
  }
  const ldUrl = (n) => {
    const o = Array.isArray(n?.offers) ? n.offers[0] : n?.offers
    const u = typeof n?.url === 'string' ? n.url : typeof o?.url === 'string' ? o.url : null
    return u || null
  }
  /** Every Product / ProductGroup node in the page's JSON-LD, however it is nested. */
  function* ldProducts() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      let json
      try { json = JSON.parse(s.textContent || '{}') } catch { continue }
      const stack = Array.isArray(json) ? [...json] : [json]
      let guard = 0
      while (stack.length && guard++ < 5000) {
        const n = stack.pop()
        if (!n || typeof n !== 'object') continue
        if (ldTyped(n, 'Product') || ldTyped(n, 'ProductGroup')) yield n
        for (const k of ['@graph', 'itemListElement', 'item', 'hasVariant', 'mainEntity']) {
          const v = n[k]
          if (Array.isArray(v)) stack.push(...v)
          else if (v && typeof v === 'object') stack.push(v)
        }
      }
    }
  }

  // url path → { brand, title, price, image, available }. Re-read only when the
  // page's own JSON changes, so "load more" is picked up and scrolling is free.
  let ldMemo = { sig: null, map: new Map() }
  M.listFacts = () => {
    const scripts = [...document.querySelectorAll('script[type="application/ld+json"]')]
    const sig = scripts.map((s) => (s.textContent || '').length).join(',')
    if (sig === ldMemo.sig) return ldMemo.map
    const map = new Map()
    for (const n of ldProducts()) {
      const url = ldUrl(n)
      const key = url ? pathKey(url) : null
      if (!key || map.has(key)) continue
      const brand = typeof n.brand === 'string' ? n.brand : n.brand?.name
      const title = typeof n.name === 'string' ? n.name : null
      if (!brand && !title) continue
      map.set(key, {
        brand: brand ? String(brand).slice(0, 80) : null,
        title: title ? String(title).slice(0, 200) : null,
        price: ldPrice(n.offers),
        image: ldImage(n.image),
        available: ldStock(n.offers),
        url: String(url).split(/[?#]/)[0],
      })
    }
    ldMemo = { sig, map }
    return map
  }

  // → [{ container, tiles: [{ el, key }] }] on any shop.
  M.genericGrids = () => {
    const facts = M.listFacts()
    // Every link that wraps (or sits beside) a picture — a product tile's
    // shape. A shop that holds its pictures back until she scrolls has no
    // picture to find yet, so a link the page's own JSON-LD calls a product
    // is a tile too, loaded or not.
    const byHref = new Map()
    for (const a of document.querySelectorAll('a[href]')) {
      if (!sameOrigin(a)) continue
      const href = hrefOf(a)
      if (!href || href === location.pathname || /\/(cart|account|login|search|help|contact|about|blog|journal)(\/|$)/i.test(href)) continue
      const known = facts.has(pathKey(href))
      if (!known && !a.querySelector('img, picture') && !a.parentElement?.querySelector('img, picture')) continue
      if (!byHref.has(href)) byHref.set(href, [])
      byHref.get(href).push(a)
    }
    if (byHref.size < 4) return []

    // The tile: the highest ancestor that is still about this one piece. A
    // tile often links out to the same piece in another colour, so a second
    // link does not end the tile — the block is about whichever piece it
    // links to most. Four pieces and up is a grid, never a tile.
    const tileOf = (a) => {
      const mine = hrefOf(a)
      let el = a
      for (let i = 0; i < 7 && el.parentElement && el.parentElement !== document.body; i++) {
        const parent = el.parentElement
        const counts = new Map()
        for (const x of parent.querySelectorAll('a[href]')) {
          if (!sameOrigin(x)) continue
          const h = hrefOf(x)
          if (h) counts.set(h, (counts.get(h) || 0) + 1)
        }
        const others = [...counts.entries()].filter(([h]) => h !== mine).map(([, n]) => n)
        const aboutThisPiece = counts.size === 1 || (counts.size <= 3 && (counts.get(mine) || 0) > Math.max(0, ...others))
        if (!aboutThisPiece) break
        el = parent
      }
      return el
    }

    // The same piece can sit in a closed menu as well as in the grid. The copy
    // she can see is the tile; the one folded away is not.
    const shown = (a) => { const r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
    const byContainer = new Map()
    for (const [href, anchors] of byHref) {
      const tile = tileOf(anchors.find(shown) || anchors[0])
      const container = tile.parentElement
      if (!container) continue
      if (!byContainer.has(container)) byContainer.set(container, [])
      byContainer.get(container).push({ el: tile, key: href })
    }

    return [...byContainer.entries()]
      .filter(([container, tiles]) => {
        if (tiles.length < 4) return false
        // A row of four navigation cards is not a grid of products: most tiles
        // must show a price, and the grid must take real room on the page.
        const priced = tiles.filter((t) => priceIn(t.el) != null || facts.get(pathKey(t.key))?.price != null).length
        if (priced < Math.max(3, tiles.length * 0.5)) return false
        const box = container.getBoundingClientRect()
        return box.width > 200 && box.height > 200
      })
      .map(([container, tiles]) => ({ container, tiles }))
  }

  const TILE_IMG_JUNK = /placeholder|swatch|logo|sprite|\bicon|spinner|loading|pixel|blank\.|1x1/i
  // The picture a tile's <img> will show: what it shows now, else what it is
  // about to lazy-load. Made absolute, because a data-src is often not.
  const TILE_IMG_SRC = (i) => {
    const raw = i.currentSrc || i.src || i.getAttribute('data-src') || (i.getAttribute('srcset') || i.getAttribute('data-srcset') || '').split(/[ ,]/)[0] || ''
    if (!raw) return ''
    try { return new URL(raw, location.href).href } catch { return raw }
  }
  const cleanTileTitle = (s) => String(s || '').split('\n')
    .map((x) => x.replace(/[£$€]\s?\d[\d,]*(?:\.\d{1,2})?/g, ' ').replace(/\s+/g, ' ').trim())
    .find(Boolean)?.slice(0, 200) || 'Piece'

  M.genericDetails = (keys) => {
    const facts = M.listFacts()
    const shopName = M.siteBrand()
    const found = new Map()
    for (const g of M.genericGrids()) {
      for (const t of g.tiles) {
        const el = t.el
        const f = facts.get(pathKey(t.key)) || {}
        // A skeleton tile's <img> is a 1×1 placeholder, and a colour swatch,
        // a logo or a spinner is not her picture either. Reformation's tiles
        // carry a swatch placeholder PNG that is on the page long before the
        // lazy product shot, and by area it won — 55 pieces queued blank.
        const imgs = [...el.querySelectorAll('img')]
          .map((i) => ({ i, src: TILE_IMG_SRC(i) }))
          .filter(({ src }) => src && !/^data:/i.test(src) && !TILE_IMG_JUNK.test(src))
        const img = imgs
          .map(({ i }) => ({ i, area: (i.naturalWidth || i.width || 0) * (i.naturalHeight || i.height || 0) }))
          .sort((x, y) => y.area - x.area)[0]?.i || imgs[0]?.i
        const heading = el.querySelector('h1, h2, h3, h4, [class*="title"], [class*="name"]')
        const lines = textOf(el).split('\n').map((x) => x.trim()).filter(Boolean)
        // A heading that wraps the price too — "Calista High Pump ⏎ £ 298.00",
        // or the sale and full price both — is the name on its first line.
        const title = cleanTileTitle(heading?.textContent || img?.getAttribute('alt') || lines.find((l) => !CURRENCY.test(l)) || 'Piece')
        found.set(t.key, {
          // The label in the piece, not the shop's sign over the door: on a
          // multi-brand shop the shop's own name is the last resort.
          brand: f.brand || shopName,
          title: f.title || title,
          type: null,
          price: f.price ?? priceIn(el),
          url: t.key,
          available: f.available ?? !/sold out|out of stock/i.test(textOf(el)),
          sizes: [],
          image: f.image || (img ? TILE_IMG_SRC(img) : null),
        })
      }
    }
    return new Map(keys.map((k) => [k, found.get(k) || { brand: null }]))
  }


  // ── ONE PRODUCT PAGE, ANY SHOP ────────────────────────────────────────────
  // A product page is not a grid, and every shop writes one the same way for
  // Google: JSON-LD, then Open Graph. That is enough to save a piece to MYRA
  // and to style it, on a shop the mirror cannot otherwise read.
  M.pageProduct = () => {
    const out = { url: location.href.split(/[?#]/)[0], title: null, brand: null, price: null, image: null, available: true, sizes: [] }
    // A piece with sizes is written either as one Product, or — NET-A-PORTER,
    // MR PORTER — as a ProductGroup whose variants ARE the sizes. Read the
    // group first: it is the only place the sizes are stated, and a size that
    // cannot be hers is what stops MYRA styling a piece she can't have.
    const groups = [], singles = []
    for (const n of ldProducts()) (ldTyped(n, 'ProductGroup') ? groups : singles).push(n)
    const group = groups.find((g) => Array.isArray(g.hasVariant) && g.hasVariant.length)
    if (group) {
      out.title = typeof group.name === 'string' ? group.name.slice(0, 200) : out.title
      out.brand = (typeof group.brand === 'string' ? group.brand : group.brand?.name) ?? out.brand
      const byLabel = new Map()
      for (const v of group.hasVariant) {
        const label = typeof v?.size === 'string' ? v.size : null
        const inStock = ldStock(v?.offers)
        if (label) byLabel.set(label, (byLabel.get(label) || false) || inStock !== false)
        if (out.price == null) out.price = ldPrice(v?.offers)
        if (!out.image) out.image = ldImage(v?.image)
      }
      out.sizes = [...byLabel].slice(0, 60).map(([label, available]) => ({ label: String(label).slice(0, 40), available }))
      out.available = out.sizes.length ? out.sizes.some((x) => x.available) : out.available
    } else {
      for (const n of singles) {
        out.title = typeof n.name === 'string' ? n.name.slice(0, 200) : out.title
        out.brand = (typeof n.brand === 'string' ? n.brand : n.brand?.name) ?? out.brand
        const price = ldPrice(n.offers)
        if (price != null) out.price = price
        const stock = ldStock(n.offers)
        if (stock !== null) out.available = stock
        const img = ldImage(n.image)
        if (img) out.image = img
      }
    }
    const meta = (p) => document.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute('content') || null
    if (meta('og:type') === 'product' || /\/(product|products|p|item)s?\//i.test(location.pathname)) {
      out.title = out.title || meta('og:title') || document.querySelector('h1')?.textContent?.trim() || null
      out.image = out.image || meta('og:image')
      out.brand = out.brand || meta('product:brand') || M.siteBrand()
      if (out.price == null) {
        const p = Number((meta('product:price:amount') || '').replace(/[^\d.]/g, ''))
        if (Number.isFinite(p) && p > 0) out.price = p
      }
    }
    if (!out.title || !out.image) return null
    if (out.price == null) {
      const m = (document.body.innerText || '').match(/(?:[£€$])\s?\d[\d.,]*/)
      if (m) { const n = Number(m[0].replace(/[^\d.,]/g, '').replace(/,/g, '')); if (Number.isFinite(n) && n > 0) out.price = n }
    }
    out.title = String(out.title).slice(0, 200)
    out.brand = out.brand ? String(out.brand).slice(0, 80) : M.siteBrand()
    return out
  }

  M.isShopify = () =>
    !!(window.Shopify ||
      document.querySelector('script[src*="cdn.shopify.com"], link[href*="cdn.shopify.com"], meta[name="shopify-checkout-api-token"]'))

  M.productHandle = (href) => {
    try {
      const u = new URL(href, location.href)
      if (u.origin !== location.origin) return null
      const m = u.pathname.match(/\/products\/([^/?#]+)/i)
      return m ? decodeURIComponent(m[1]).toLowerCase() : null
    } catch { return null }
  }

  // → [{ container, tiles: [{ el, key }] }] — deepest containers with ≥4 tiles.
  M.findGrids = () => {
    const byHandle = new Map()
    for (const a of document.querySelectorAll('a[href*="/products/"]')) {
      const h = M.productHandle(a.getAttribute('href') || '')
      if (!h) continue
      if (!byHandle.has(h)) byHandle.set(h, [])
      byHandle.get(h).push(a)
    }
    if (byHandle.size < 4) return []

    // container → (direct child → set of handles inside it)
    const stats = new Map()
    for (const [h, anchors] of byHandle) {
      for (const a of anchors) {
        let child = a, parent = a.parentElement, depth = 0
        while (parent && parent !== document.documentElement && depth < 14) {
          let m = stats.get(parent)
          if (!m) stats.set(parent, (m = new Map()))
          let s = m.get(child)
          if (!s) m.set(child, (s = new Set()))
          s.add(h)
          child = parent; parent = parent.parentElement; depth++
        }
      }
    }

    const candidates = []
    for (const [container, children] of stats) {
      let tiles = 0, multi = 0
      for (const s of children.values()) s.size === 1 ? tiles++ : multi++
      // Most direct children are single-product tiles → this is a product grid.
      if (tiles < 4 || multi > 1 || tiles < container.children.length * 0.5) continue
      // A hidden list (predictive search, a closed drawer) is not the page's grid.
      const box = container.getBoundingClientRect()
      if (box.width < 40 || box.height < 40) continue
      candidates.push({ container, children, tiles })
    }
    // Keep the deepest grids only — a wrapper around a grid is not a grid.
    const grids = candidates.filter((g) => !candidates.some((o) => o !== g && g.container.contains(o.container)))
    return grids.map((g) => ({
      container: g.container,
      tiles: [...g.children].filter(([c, s]) => s.size === 1 && c.parentElement === g.container).map(([c, s]) => ({ el: c, key: [...s][0] })),
    }))
  }

  // Size variants, collapsed per label (a size on two colourways is available if either is).
  M.sizesOf = (p) => {
    const options = Array.isArray(p.options) ? p.options : []
    let idx = options.findIndex((o) => /size|taille|gr[öo][sß]+e|talla|taglia/i.test((o && o.name) || ''))
    if (idx < 0 && options.length === 1 && (p.variants || []).length > 1) idx = 0
    if (idx < 0) return []
    const key = `option${idx + 1}`
    const byLabel = new Map()
    for (const v of p.variants || []) {
      const label = v && v[key]
      if (!label) continue
      byLabel.set(label, (byLabel.get(label) || false) || v.available !== false)
    }
    return [...byLabel].slice(0, 60).map(([label, available]) => ({ label: String(label).slice(0, 40), available }))
  }

  // handle → { brand, title, type, price, url, available, sizes } via /products/<handle>.js,
  // cached per session so a second page of the same store costs nothing.
  const CACHE_KEY = 'myra:mirror:products:v3' // v3: carries the picture
  const load = () => { try { return JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}') } catch { return {} } }
  const save = (o) => { try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(o)) } catch {} }

  M.details = async (handles) => {
    const cache = load()
    const missing = [...new Set(handles)].filter((h) => !cache[h])
    const queue = missing.slice()
    const worker = async () => {
      while (queue.length) {
        const h = queue.shift()
        try {
          const r = await fetch(`/products/${encodeURIComponent(h)}.js`, { credentials: 'same-origin' })
          if (!r.ok) { cache[h] = { brand: null }; continue }
          const p = await r.json()
          cache[h] = {
            brand: p.vendor || null,
            title: p.title || null,
            type: p.type || null,
            price: typeof p.price === 'number' ? p.price / 100 : null,
            url: `${location.origin}/products/${h}`,
            available: p.available !== false,
            sizes: M.sizesOf(p),
            // The picture is what the "Here are our picks for you" bar shows;
            // without it a Shopify shop never had a bar at all (2026-11-19).
            image: typeof p.featured_image === 'string' ? (p.featured_image.startsWith('//') ? `https:${p.featured_image}` : p.featured_image) : null,
          }
        } catch { cache[h] = { brand: null } }
      }
    }
    await Promise.all(Array.from({ length: Math.min(8, missing.length) }, worker))
    save(cache)
    return new Map(handles.map((h) => [h, cache[h] || { brand: null }]))
  }

  // ── FASHION ONLY ──────────────────────────────────────────────────────────
  // Chloe, 2026-10-20, on a flower shop: the mirror is for fashion and for
  // nothing else. A heart on a bouquet is how it gets switched off. So nothing
  // appears and nothing is sent home — no badge, no discs, no banner — until
  // the page itself shows that it sells clothes, shoes, bags or jewellery.
  // The proof is read from the pieces' own names, types and addresses and
  // from what the page calls itself; anything that reads as flowers, food,
  // home, beauty or gadgets vetoes it. Not sure is no.
  const words = (list) => new RegExp(`(?:^|[^a-z])(?:${list.join('|')})(?=$|[^a-z])`, 'i')
  const FASHION = words([
    'dress(?:es)?', 'gowns?', 'skirts?', 'trousers?', 'pants', 'jeans?', 'denim', 'shorts', 'leggings?', 'joggers?',
    'jumpsuits?', 'playsuits?', 'rompers?', 'dungarees', 'overalls', 'culottes', 'chinos?',
    'tops?', 'blouses?', 'shirts?', 'tees?', 't ?shirts?', 'tanks?', 'camis?', 'camisoles?', 'bodysuits?', 'corsets?', 'bustiers?',
    'sweaters?', 'jumpers?', 'knits?', 'knitwear', 'cardigans?', 'hoodies?', 'sweatshirts?', 'pullovers?', 'vests?', 'waistcoats?', 'gilets?',
    'jackets?', 'blazers?', 'coats?', 'trench(?:es)?', 'parkas?', 'puffers?', 'anoraks?', 'bombers?', 'overshirts?', 'shackets?',
    'capes?', 'ponchos?', 'kimonos?', 'kaftans?', 'caftans?', 'tunics?', 'suits?', 'tuxedos?', 'polos?',
    'lingerie', 'bras?', 'briefs', 'knickers', 'swimsuits?', 'bikinis?', 'swimwear', 'tights', 'socks?',
    'pyjamas?', 'pajamas?', 'nightdress(?:es)?', 'nightgowns?', 'sleepwear', 'loungewear',
    'scarf', 'scarves', 'shawls?', 'gloves?', 'hats?', 'beanies?', 'berets?', 'belts?',
    'bags?', 'handbags?', 'totes?', 'clutch(?:es)?', 'crossbody', 'backpacks?', 'purses?', 'wallets?',
    'shoes?', 'boots?', 'booties?', 'sandals?', 'heels?', 'pumps', 'loafers?', 'mules?', 'sneakers?', 'trainers?',
    'espadrilles?', 'slippers?', 'clogs?', 'slingbacks?', 'ballerinas?',
    'earrings?', 'necklaces?', 'bracelets?', 'bangles?', 'pendants?', 'brooch(?:es)?', 'anklets?', 'jewellery', 'jewelry',
    'sunglasses', 'eyewear', 'cashmere', 'midi', 'maxi',
    'womenswear', 'menswear', 'clothing', 'clothes', 'apparel', 'fashion', 'outerwear', 'footwear', 'ready to wear', 'pre owned designer',
  ])
  const NOT_FASHION = words([
    'flowers?', 'florists?', 'floristry', 'bouquets?', 'posy', 'posies', 'bunch(?:es)?', 'stems', 'wreaths?',
    'plants?', 'houseplants?', 'succulents?', 'cact(?:us|i)', 'bonsai', 'seeds?', 'bulbs?', 'gardening', 'garden centre', 'compost',
    'hampers?', 'chocolates?', 'cakes?', 'cookies', 'biscuits?', 'sweets', 'wines?', 'champagne', 'prosecco', 'gin', 'whisk(?:e)?y', 'beers?',
    'coffee', 'food', 'groceries', 'grocery', 'recipes?', 'snacks?', 'gift cards?',
    'candles?', 'diffusers?', 'vases?', 'planters?', 'furniture', 'sofas?', 'armchairs?', 'chairs?', 'tables?', 'lamps?', 'lighting',
    'rugs?', 'cushions?', 'bedding', 'duvets?', 'pillows?', 'mattress(?:es)?', 'curtains?', 'wallpaper', 'paint', 'kitchen', 'cookware',
    'tableware', 'mugs?', 'crockery', 'glassware', 'homeware', 'home ?decor', 'interiors?',
    'toys?', 'lego', 'puzzles?', 'board games?', 'books?', 'novels?', 'stationery',
    'laptops?', 'phones?', 'iphone', 'ipad', 'tablets?', 'tvs?', 'televisions?', 'headphones?', 'earbuds?', 'chargers?', 'cables?',
    'speakers?', 'printers?', 'gaming', 'consoles?', 'tools?', 'drills?', 'tyres?', 'tires?', 'car parts',
    'pets?', 'dogs?', 'cats?', 'puppy', 'kitten', 'aquariums?',
    'supplements?', 'vitamins?', 'protein', 'skincare', 'serums?', 'moisturi[sz]ers?', 'cleansers?', 'shampoos?', 'conditioners?',
    'lipsticks?', 'mascaras?', 'makeup', 'make up', 'fragrances?', 'perfumes?', 'colognes?',
    'tickets?', 'hotels?', 'flights?', 'holidays?', 'insurance', 'mortgages?', 'property',
  ])
  // Flower names are also what designers call their pieces ("the Lily"), so
  // on their own they only count against a page that does not call itself
  // fashion — never against a tile on a shop that does.
  const FLOWER_NAMES = words(['roses', 'peon(?:y|ies)', 'tulips?', 'lil(?:y|ies)', 'orchids?', 'hydrangeas?', 'sunflowers?', 'carnations?', 'eucalyptus', 'daffodils?', 'gerberas?'])
  const plain = (s) => String(s || '').toLowerCase().replace(/[-_/+.,|:()]+/g, ' ')
  const pathOf = (url) => { try { return new URL(url, location.href).pathname } catch { return '' } }
  /** What a piece says it is: its name, its type, and its own address. */
  const pieceText = (p) => plain(`${p?.title || ''} ${p?.type || ''} ${pathOf(p?.url || '')}`)
  /** What the page says it is: its title, description, heading, breadcrumbs and address — never its menus. */
  M.pageContext = () => {
    const meta = (k) => document.querySelector(`meta[property="${k}"], meta[name="${k}"]`)?.getAttribute('content') || ''
    const crumbs = [...document.querySelectorAll('nav[aria-label*="breadcrumb" i], [class*="breadcrumb" i]')].slice(0, 2).map((el) => (el.textContent || '').slice(0, 200))
    const ldCrumbs = []
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      const t = s.textContent || ''
      if (/BreadcrumbList/.test(t)) ldCrumbs.push(...[...t.matchAll(/"name"\s*:\s*"([^"]{1,60})"/g)].map((m) => m[1]).slice(0, 8))
      for (const m of t.matchAll(/"category"\s*:\s*"([^"]{1,80})"/g)) ldCrumbs.push(m[1])
    }
    return plain([document.title, meta('description'), meta('og:site_name'), meta('og:title'), meta('og:description'),
      document.querySelector('h1')?.textContent?.slice(0, 160) || '', ...crumbs, ...ldCrumbs, location.pathname].join(' '))
  }
  // A shop that has already shown a page of clothes is trusted with a piece
  // whose name says nothing ("The Ines"), for a month. A flower shop never
  // earns this: its pages are vetoed before they are counted.
  const HOST_KEY = 'myra:mirror:fashion-host'
  const trustedHost = () => { try { return Date.now() - Number(localStorage.getItem(HOST_KEY) || 0) < 30 * 864e5 } catch { return false } }
  const trustHost = () => { try { localStorage.setItem(HOST_KEY, String(Date.now())) } catch {} }

  /**
   * Is this fashion? → { grid, piece, any, offer }
   *   grid  — the tiles on this page may be ranked and get their discs
   *   piece — this page's own piece may be kept, styled and noted
   *   offer — the page calls itself fashion (worth "MYRA can't read this shop yet")
   * Pure apart from reading the page; `context` can be handed in to test it.
   */
  M.fashionVerdict = ({ products = [], piece = null, context = null, trusted = null } = {}) => {
    const ctx = context ?? M.pageContext()
    const hostOk = trusted ?? trustedHost()
    const ctxFashion = FASHION.test(ctx), ctxFlowers = !ctxFashion && FLOWER_NAMES.test(ctx)
    const ctxNot = NOT_FASHION.test(ctx) || (ctxFlowers && !hostOk)
    let grid = false
    const n = products.length
    if (n) {
      let yes = 0, no = 0
      for (const p of products) {
        const t = pieceText(p)
        // A garment named is a garment, whatever its print ("floral dress").
        if (FASHION.test(t)) yes++
        else if (NOT_FASHION.test(t) || (FLOWER_NAMES.test(t) && !ctxFashion && !hostOk)) no++
      }
      const f = yes / n, x = no / n
      if (x >= 0.15) grid = false
      else if (ctxNot && !ctxFashion && f < 0.6) grid = false
      else if (f >= 0.5) grid = true
      else if (f >= 0.25 && ((ctxFashion && !ctxNot) || hostOk)) grid = true
      // A page that calls itself fashion, with not one piece on it that is not.
      else if (f >= 0.2 && no === 0 && n >= 4 && ctxFashion && !ctxNot) grid = true
      if (grid && f >= 0.5 && n >= 4 && no === 0 && context == null) trustHost()
    }
    let pieceOk = false
    if (piece) {
      const t = pieceText(piece)
      if (FASHION.test(t)) pieceOk = true
      else if (NOT_FASHION.test(t)) pieceOk = false
      else if (FLOWER_NAMES.test(t) && !ctxFashion && !hostOk) pieceOk = false
      else if (ctxNot && !ctxFashion) pieceOk = false
      else pieceOk = (ctxFashion && !ctxNot) || hostOk
    }
    return { grid, piece: pieceOk, any: grid || pieceOk, offer: ctxFashion && !ctxNot && !ctxFlowers }
  }
})()

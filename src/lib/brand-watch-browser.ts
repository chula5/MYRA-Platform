// Brand Watch browser route — for stores that aren't on Shopify (Sessun,
// most French houses on custom platforms). Instead of /products.json:
//   1. discover product URLs from the site's sitemap (robots.txt → sitemap.xml,
//      recursing into sub-sitemaps, preferring EN/GB locales)
//   2. fetch each product page and read its JSON-LD Product structured data
//      (name, price, currency, images, availability — published for SEO by
//      nearly every fashion site), falling back to og: meta tags
// Runs fully server-side in resumable chunks: pages already evaluated are in
// brand_watch_seen, so a re-run continues where the last one stopped, and
// progress is written to watched_brand.scan_state as the scan walks — closing
// the admin page never cancels anything.

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const HEADERS = {
  'User-Agent': UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
}

export const BROWSER_SCAN_PAGE_BUDGET = 350 // pages per run; re-run continues

/**
 * One key per PRODUCT, not per URL. Big brands publish the same piece under
 * every country and language — By Malene Birger lists one coat at /at/en/,
 * /be/en/, /be/fr/, /bg/en/ and thirty more — and deduping on the raw URL let
 * every locale through as a separate item: 331 queue rows that were a few dozen
 * real products.
 *
 * Strips the leading locale segments, then prefers the trailing product code
 * (…/dalimas-wool-coat/10150912L.html), which survives translation — the French
 * URL has a different slug but the same code.
 */
export function canonicalProductKey(url: string): string {
  let path: string
  try { path = new URL(url).pathname } catch { return url }
  const segs = path.split('/').filter(Boolean)
  // /at/en/… , /en-gb/… , /uk/…
  while (segs.length && /^([a-z]{2}([-_][a-z]{2})?)$/i.test(segs[0])) segs.shift()
  const last = (segs[segs.length - 1] ?? '').replace(/\.(html?|php|aspx)$/i, '')
  // A product code as its own segment: …/dalimas-wool-coat/10150912L
  if (/^[0-9][0-9a-z_-]{3,}$/i.test(last) && (last.match(/\d/g) ?? []).length >= 4) return last.toLowerCase()
  // …or a code appended to the slug: rye-snap-cardigan-0178JKG0_300. Agnès b.
  // translates its slugs per locale but keeps the code, so matching on the code
  // is what collapses /en-uk/, /fr-eu/ and the rest into one product.
  const tail = last.match(/-([0-9][0-9a-z]{4,}(?:_[0-9a-z]{2,4})?)$/i)
  if (tail && (tail[1].match(/\d/g) ?? []).length >= 4) return tail[1].toLowerCase()
  return segs.join('/').toLowerCase()
}

// Stable id for a product (fills the shopify_product_id slot for dedupe and the
// seen table). Hashes the CANONICAL key, so the same piece in any locale gets
// the same id. Two fnv1a passes → 16 hex chars.
export function urlHash(rawUrl: string): string {
  const url = canonicalProductKey(rawUrl)
  const fnv = (seed: number) => {
    let h = seed >>> 0
    for (let i = 0; i < url.length; i++) {
      h ^= url.charCodeAt(i)
      h = Math.imul(h, 0x01000193) >>> 0
    }
    return h.toString(16).padStart(8, '0')
  }
  return 'u' + fnv(0x811c9dc5) + fnv(0x9747b28c)
}

async function fetchText(url: string, timeoutMs = 20000): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) return null
    return await res.text()
  } catch { return null }
}

function locs(xml: string): string[] {
  return Array.from(xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)).map((m) => m[1])
}

const PRODUCT_PATH = /\/(product|products|produit|produits|catalogue|item|shop-item|p)\//i
const NON_PRODUCT_PATH = /\/(collection|collections|category|categories|blog|journal|stories|store|stores|locations|page|pages|about|legal|care|faq|search|account|cart|lookbook|edito)\b/i
const LOCALE_SITEMAP = /(-|_|\/)(en|gb|uk|en-gb|en-en)[-._]/i

/**
 * Which of a site's sitemaps to walk.
 *
 * The storefront she typed names the locale she means. Bimba y Lola lists
 * THIRTY-ONE locale sitemap indexes in robots.txt — one catalogue, thirty-one
 * times — and walking them in order spent the entire visit budget opening
 * index files, reaching zero products. Given /gb_en/, take the UK one and
 * ignore the other thirty.
 *
 * Falls back to English-looking sitemaps, then to all of them: a site with one
 * or two sitemaps is not paying for this and must not be filtered down to
 * nothing.
 */
export function preferredSitemaps(baseUrl: string, all: string[]): string[] {
  const localeHint = (() => {
    try {
      const seg = new URL(baseUrl).pathname.split('/').filter(Boolean)[0] ?? ''
      return /^[a-z]{2}([-_][a-z]{2})?$/i.test(seg) ? seg.toLowerCase() : ''
    } catch { return '' }
  })()
  const hinted = localeHint ? all.filter((u) => u.toLowerCase().includes(`/${localeHint}/`)) : []
  if (hinted.length) return hinted
  // No hint: a sitemap published under an explicit UK path wins outright.
  // Agnès b. lists fr-eu, en-eu, en-uk, en-us and en-ca side by side, and
  // "English-looking" took four of the five — the same catalogue four times,
  // three of them priced in euros and dollars.
  const uk = all.filter((u) => localeRank(u) === 0)
  if (uk.length) return uk
  const english = all.filter((u) => LOCALE_SITEMAP.test(u))
  return english.length && all.length > 4 ? english : all
}

/**
 * WHICH LOCALE OF A PRODUCT TO KEEP. Lowest rank wins.
 *
 *   0  an explicit UK path      /uk/, /gb/, /en-gb/   <- always preferred
 *   1  no locale segment at all /products/…           <- the site's home market
 *   2  a generic English path   /en/                  <- English, market unknown
 *   3  a foreign market         /us/, /de/, /int/     <- last resort
 *
 * UK wins outright wherever the site publishes one. The reason rank 1 exists at
 * all is that some brands have no UK path to find: ME+EM serves the UK from the
 * unprefixed root and puts other markets under /us/, /de/, /fr/, /int/, so for
 * those the unprefixed URL IS the British one and has to beat /us/ — otherwise
 * the American page wins the tie and every price arrives in dollars.
 *
 * Exported so the order can be asserted in a test rather than argued about.
 */
const FOREIGN_LOCALE = /^\/(us|ca|au|nz|de|fr|es|it|nl|be|dk|se|no|fi|pt|pl|cz|at|ch|ie|jp|kr|cn|hk|sg|ae|int|eu|row)(\/|-)/i

export function localeRank(u: string): number {
  let path = '/'
  try { path = new URL(u).pathname } catch { /* keep root */ }
  const low = path.toLowerCase()
  if (/^\/(gb|uk)(\/|-)|^\/en-(gb|uk)(\/|$)/.test(low)) return 0
  if (FOREIGN_LOCALE.test(low)) return 3
  const first = low.split('/').filter(Boolean)[0] ?? ''
  if (!/^[a-z]{2}([-_][a-z]{2})?$/.test(first)) return 1
  if (/^en([-_]|$)/.test(first)) return 2
  return 3
}

// Walk robots.txt + sitemap(.xml|index) and return product-page URLs.
export async function discoverProductUrls(baseUrl: string): Promise<string[]> {
  const origin = new URL(baseUrl).origin
  const sitemapUrls = new Set<string>()
  const robots = await fetchText(origin + '/robots.txt', 10000)
  for (const m of Array.from((robots ?? '').matchAll(/sitemap\s*:\s*(\S+)/gi))) sitemapUrls.add(m[1])
  if (!sitemapUrls.size) sitemapUrls.add(origin + '/sitemap.xml')
  sitemapUrls.add(origin + '/sitemap_index.xml')

  const start = preferredSitemaps(baseUrl, Array.from(sitemapUrls))

  const pageUrls = new Set<string>()
  const queue = Array.from(start)
  const visited = new Set<string>()
  // The URL bound must survive locale multiplication: By Malene Birger's
  // sitemaps carry ~36k URLs that collapse to ~900 real products, and a 12k cap
  // stopped the walk after three sub-sitemaps — the newest drops live in the
  // later ones, so exactly the pieces worth queueing were the ones never seen.
  while (queue.length && visited.size < 60 && pageUrls.size < 120000) {
    const sm = queue.shift()!
    if (visited.has(sm)) continue
    visited.add(sm)
    const xml = await fetchText(sm, 25000)
    if (!xml) continue
    if (/<sitemapindex/i.test(xml)) {
      const subs = locs(xml)
      // prefer EN/GB locale sub-sitemaps and anything mentioning products
      // Skip the editorial/CMS sitemaps outright — ME+EM's sitemap-cms.xml
      // queued "Female Voices" and "Jacket Theory" as if they were garments.
      const productish = subs.filter((u) => !/\b(cms|blog|journal|content|editorial|stories|pages?)\b/i.test(u))
      const pool = productish.length ? productish : subs
      const preferred = pool.filter((u) => LOCALE_SITEMAP.test(u) || /product|oms/i.test(u))
      // Depth first: an index's own children go to the FRONT, so opening an
      // index leads straight to its URLs. Breadth-first meant every index on
      // the site was read before any of them was followed.
      queue.unshift(...(preferred.length ? preferred : pool).slice(0, 12))
    } else {
      for (const u of locs(xml)) pageUrls.add(u)
    }
  }

  const sameHost = Array.from(pageUrls).filter((u) => { try { return new URL(u).origin === origin } catch { return false } })
  let products = sameHost.filter((u) => PRODUCT_PATH.test(new URL(u).pathname))
  if (products.length < 10) {
    // fallback: deep, non-obviously-navigational pages
    products = sameHost.filter((u) => {
      const path = new URL(u).pathname
      return path.split('/').filter(Boolean).length >= 2 && !NON_PRODUCT_PATH.test(path)
    })
  }
  // One URL per product. Prefer an English (and ideally GB) locale so the
  // scraped title, description and price are the ones we want.
  const byProduct = new Map<string, string>()
  for (const u of products) {
    const key = canonicalProductKey(u)
    const cur = byProduct.get(key)
    if (!cur || localeRank(u) < localeRank(cur)) byProduct.set(key, u)
  }
  return Array.from(byProduct.values()).slice(0, 6000)
}

export interface ParsedProduct {
  url: string
  title: string
  description: string
  category: string
  brand?: string | null // what the site calls itself: JSON-LD brand, else og:site_name
  price: number | null
  currency: string | null
  images: string[]
  available: boolean
}

function firstOffer(offers: any): any {
  if (!offers) return {}
  if (Array.isArray(offers)) return offers[0] ?? {}
  if (Array.isArray(offers.offers)) return offers.offers[0] ?? {} // AggregateOffer
  return offers
}

// JSON-LD Product (handles arrays, @graph, list types), og: fallback.
/**
 * Product pages carry HTML entities in their metadata — "Adolfo Dom&iacute;nguez",
 * "Agn&egrave;s b." — and storing them raw put the entity on screen and into the
 * brand name. Decodes the named and numeric entities that appear in titles.
 */
export function decodeEntities(text: string): string {
  const NAMED: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
    agrave: 'à', egrave: 'è', igrave: 'ì', ograve: 'ò', ugrave: 'ù',
    acirc: 'â', ecirc: 'ê', icirc: 'î', ocirc: 'ô', ucirc: 'û',
    auml: 'ä', euml: 'ë', iuml: 'ï', ouml: 'ö', uuml: 'ü', yuml: 'ÿ',
    ntilde: 'ñ', atilde: 'ã', otilde: 'õ', ccedil: 'ç', aring: 'å',
    oslash: 'ø', aelig: 'æ', szlig: 'ß', reg: '®', copy: '©', trade: '™',
    hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘',
    rdquo: '”', ldquo: '“', deg: '°', middot: '·', eur: '€', pound: '£',
  }
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z][a-z0-9]*);/gi, (m, n) => NAMED[String(n).toLowerCase()] ?? m)
}

export function parseProductPage(html: string, url: string): ParsedProduct | null {
  const nodes: any[] = []
  // A variant's ProductGroup, for the fields the variant leaves to it.
  const groupOf = new Map<any, any>()
  for (const m of Array.from(html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi))) {
    try {
      const d = JSON.parse(m[1].trim())
      // Walk into the wrappers brands nest a Product in: @graph, and the
      // WebPage → mainEntity shape Agnès b. uses. Without mainEntity the
      // Product was never found, the parser fell through to og: tags, and
      // every one of its items came out with no price at all. ba&sh (and
      // other SFCC shops) publish a ProductGroup whose Products sit in
      // hasVariant, one per colour — 1,446 pages read as nothing without it.
      const visit = (node: any, depth: number, group: any): void => {
        if (!node || typeof node !== 'object' || depth > 4) return
        if (Array.isArray(node)) { for (const n of node) visit(n, depth + 1, group); return }
        nodes.push(node)
        if (group) groupOf.set(node, group)
        for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement']) {
          if (node[key]) visit(node[key], depth + 1, group)
        }
        if (node.hasVariant) visit(node.hasVariant, depth + 1, node)
      }
      visit(d, 0, null)
    } catch { /* invalid JSON-LD block — skip */ }
  }
  const isProduct = (n: any) => {
    const t = n?.['@type']
    return t === 'Product' || (Array.isArray(t) && t.includes('Product'))
  }
  // The variant this page shows: its own URL, else its colour in the page's
  // address (ba&sh's /dress-parisa-carbone-…), else the first.
  const products = nodes.filter(isProduct)
  const slug = url.toLowerCase().split(/[?#]/)[0]
  const offerUrl = (n: any) => String(n?.url ?? firstOffer(n?.offers).url ?? '').split(/[?#]/)[0].toLowerCase()
  const colourIn = (n: any) => { const c = String(n?.color ?? '').toLowerCase().trim(); return c.length > 2 && slug.includes(c.replace(/\s+/g, '-')) }
  const variant = products.find((n) => offerUrl(n) === slug) ?? products.find(colourIn) ?? products[0]
  const group = variant ? groupOf.get(variant) : null
  const product = variant && group
    ? { ...variant, name: variant.name ?? group.name, description: variant.description ?? group.description, brand: variant.brand ?? group.brand, category: variant.category ?? group.category, image: variant.image ?? group.image }
    : variant
  const siteName = html.match(/<meta[^>]+property="og:site_name"[^>]+content="([^"]*)"/i)?.[1]?.trim() || null
  const ogMeta = (prop: string) =>
    html.match(new RegExp(`<meta[^>]+property="og:${prop}"[^>]+content="([^"]*)"`, 'i'))?.[1] ?? ''
  if (product) {
    const offer = firstOffer(product.offers)
    const price = parseFloat(String(offer.price ?? offer.lowPrice ?? ''))
    // Resolve to real URLs FIRST, then fall back. Adolfo Domínguez publishes
    // "image": [null, null] — a non-empty array that yields nothing — so a
    // plain length check passed and every card rendered blank.
    const rawImgs = Array.isArray(product.image) ? product.image : product.image ? [product.image] : []
    let imgs: string[] = rawImgs
      .map((i: any) => (typeof i === 'string' ? i : i?.url))
      .filter((u: any): u is string => typeof u === 'string' && /^https?:\/\//.test(u))
    if (!imgs.length && ogMeta('image')) imgs = [ogMeta('image')]
    const brandNode = product.brand
    const brand = (typeof brandNode === 'string' ? brandNode : brandNode?.name) || siteName
    return {
      url,
      brand: brand ? decodeEntities(String(brand)).trim() : null,
      title: decodeEntities(String(product.name ?? '')).trim(),
      description: decodeEntities(String(product.description ?? '')).slice(0, 400),
      category: String(product.category ?? ''),
      price: isNaN(price) ? null : price,
      currency: offer.priceCurrency ? String(offer.priceCurrency) : null,
      images: imgs.slice(0, 6),
      available: !/OutOfStock|SoldOut|Discontinued/i.test(String(offer.availability ?? 'InStock')),
    }
  }
  // og: fallback — enough to review, no availability signal (assume in stock)
  const og = (p: string) => html.match(new RegExp(`<meta[^>]+property="og:${p}"[^>]+content="([^"]*)"`, 'i'))?.[1] ?? ''
  const title = og('title')
  if (!title) return null
  const price = parseFloat(og('price:amount') || html.match(/<meta[^>]+property="product:price:amount"[^>]+content="([^"]*)"/i)?.[1] || '')
  return {
    url, brand: siteName ? decodeEntities(siteName) : null, title: decodeEntities(title).trim(),
    description: decodeEntities(og('description')).slice(0, 400), category: '',
    price: isNaN(price) ? null : price,
    currency: og('price:currency') || html.match(/<meta[^>]+property="product:price:currency"[^>]+content="([^"]*)"/i)?.[1] || null,
    images: [og('image')].filter(Boolean),
    available: true,
  }
}

export interface BrowserFetchResult {
  parsed: ParsedProduct[]
  failed: number
  discovered: number
  processedUrls: string[] // urls actually fetched this run (parsed or failed)
  remaining: number
}

// Fetch + parse the unseen product pages, a budgeted chunk at a time.
export async function fetchNewProductPages(
  baseUrl: string,
  seenHashes: Set<string>,
  opts: { maxPages?: number; onProgress?: (done: number, total: number) => Promise<void> } = {},
): Promise<BrowserFetchResult> {
  const all = await discoverProductUrls(baseUrl)
  if (!all.length) throw new Error(`${baseUrl}: no product URLs found in the sitemap — this site needs a manual browser scan`)
  const fresh = all.filter((u) => !seenHashes.has(urlHash(u)))
  const batch = fresh.slice(0, opts.maxPages ?? BROWSER_SCAN_PAGE_BUDGET)

  const parsed: ParsedProduct[] = []
  const processedUrls: string[] = []
  let failed = 0
  let done = 0
  const CONCURRENCY = 4
  for (let i = 0; i < batch.length; i += CONCURRENCY) {
    const chunk = batch.slice(i, i + CONCURRENCY)
    const results = await Promise.all(chunk.map(async (u) => ({ u, html: await fetchText(u) })))
    for (const { u, html } of results) {
      processedUrls.push(u)
      const p = html ? parseProductPage(html, u) : null
      if (p && p.title) parsed.push(p)
      else failed++
    }
    done += chunk.length
    if (opts.onProgress && (done % 24 === 0 || done === batch.length)) await opts.onProgress(done, batch.length)
  }
  return { parsed, failed, discovered: all.length, processedUrls, remaining: fresh.length - batch.length }
}

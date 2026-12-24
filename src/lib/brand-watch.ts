// Brand Watch — scan a Shopify storefront's full catalogue via /products.json,
// map products onto the MYRA item taxonomy, score them against the house style,
// and queue new on-taste pieces as draft items for review at /admin/brand-watch.
//
// Same scan + scoring scheme as tools/brand-scanner (the standalone scratchpad
// tool); this is the in-app version the Monday cron runs.

import { createAdminClient } from '@/lib/supabase-server'
import { toGbpAmount } from '@/lib/currency'
import { seasonOf, inSeason, inCurrentSeason, type Season, type SeasonInput } from '@/lib/season'
import { fetchMensHandles, fetchShopSignals, type SeasonByHandle, type ShopSignals } from '@/lib/brand-watch-collections'
import { classifyProductGender, type GenderRead } from '@/app/admin/ai/classify-gender'
import { classifyItemTypeFromImage } from '@/app/admin/ai/classify-item-type'
import { classifyProductColour } from '@/app/admin/ai/classify-colour'
import { houseBanOf } from '@/lib/brand-watch-bans'
import {
  discoverProductUrls, fetchNewProductPages, urlHash, type ParsedProduct,
} from '@/lib/brand-watch-browser'
import { buildLearning, type DecidedRow, type LearnedVerdict } from '@/lib/brand-watch-learning'
import { automationOn } from '@/lib/brand-watch-trust'
import { WOMEN_RE, MEN_RE, KIDS_RE, mensByAddress } from '@/lib/brand-watch-gender'

// ---------------------------------------------------------------- types

export interface ScannedProduct {
  shopifyProductId: string
  handle: string
  title: string
  vendor: string
  productType: string
  tags: string[]
  url: string
  price: number | null
  publishedAt: string | null
  images: string[]
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock'
  sizesInStock: string[]
  currency?: string | null // browser route: from JSON-LD; shopify route: inferred from domain
  // derived
  itemType: string | null
  colourFamily: string | null
  materialCategory: string | null
  materialPrimary: string | null
  score: number
  reasons: string[]
  nonFashion: boolean
  menswear: boolean
  optionColours: string[] // raw colour names from the feed, for the lexicon to learn from
}

export interface WatchedBrandRow {
  watched_brand_id: string
  brand_id: string | null
  name: string
  base_url: string
  active: boolean
  min_score: number
  last_checked_at: string | null
  last_new_count: number
  /** 'mirror' is fed by the extension as she browses — nothing is fetched from a server. */
  platform?: 'shopify' | 'browser' | 'mirror'
  scan_state?: {
    running?: boolean; done?: number; total?: number | null; remaining?: number; started_at?: string
    /** A SCAN IN CHROME: the extension reports these as it reads the brand's pages. */
    mode?: 'mirror'; seen?: number; queued?: number; finished_at?: string; error?: string
  } | null
  /** The brand's new-in page, which SCAN IN CHROME opens for a mirror-fed brand (migration 0089). */
  scan_url?: string | null
  /** AUTOMATE: new pieces the learning would keep go straight to the library (migration 0056). */
  auto_keep?: boolean
  auto_keep_since?: string | null
  /** AUTO-KEEP TWINS: new pieces from a design line she kept go to the library (migration 0057). */
  auto_keep_twins?: boolean
  auto_keep_twins_since?: string | null
  /** AUTO-KEEP BY CONFIDENCE: pieces above her bar, while the model measures (migration 0066). */
  auto_keep_confidence?: boolean
  confidence_bar?: number | null
  auto_keep_confidence_since?: string | null
  /** Switched on before the gate was earned, on her explicit say-so (migration 0088). */
  auto_keep_manual?: boolean | null
  /** KEEP EVERYTHING in season, without predicting: for a brand whose taste needs no model (migration 0088). */
  auto_keep_all?: boolean | null
  auto_keep_all_since?: string | null
}

export interface BrandCheckResult {
  name: string
  scanned: number
  newProducts: number
  queued: number
  belowScore: number
  skippedStock: number // new on-taste pieces NOT queued because low/out of stock
  skippedSeason?: number // new on-taste pieces NOT queued because they are last season's stock
  suppressedByLearning: number // predicted-skip by your keep/skip history — left unseen, re-evaluated as the model evolves
  restocked: number // existing library items that went out-of-stock → back in stock
  visionColours?: number
  /**
   * Vision gender reads made this run — pieces with no textual gender signal.
   * Declared here because the scan writes it: it was being set on the result
   * without the type ever naming it.
   */
  menswearRead?: number // colours read from the product image because the feed stated none
  note?: string // e.g. browser scan chunking: "350 of 812 pages this run"
  autoKept?: number // AUTOMATE: new pieces kept straight into the library
  autoNote?: string | null // e.g. "AUTOMATE PAUSED — NOT YET — RIGHT 6 OF 11"
  error?: string
}

/**
 * Why a scan queued nothing. The score sums three dimensions — colour (3),
 * material (2), silhouette (2) — so a feed that never states a colour caps
 * every piece at 4, so nothing can clear a min score of 5, however on-taste
 * the brand is. That's a limitation of the brand's feed, not a verdict on the
 * brand, and it should say so rather than looking like a flat rejection.
 */
function scanDiagnostic(
  fashion: ScannedProduct[],
  minScore: number,
  queued: number,
): string | undefined {
  if (queued > 0 || !fashion.length) return undefined
  // Judge on what could actually have been queued. A brand whose only
  // high-scoring pieces are sold out reads as "nothing on taste" otherwise.
  const buyable = fashion.filter((p) => p.stockStatus === 'in_stock')
  if (!buyable.length) return `nothing in stock — ${fashion.length} pieces scanned, all sold out or low`
  const top = buyable.reduce((m, p) => Math.max(m, p.score), 0)
  if (top >= minScore) return undefined
  const atTop = buyable.filter((p) => p.score === top).length
  const withColour = fashion.filter((p) => p.colourFamily).length
  const pct = Math.round((withColour / fashion.length) * 100)
  // The image pass fills most of this gap now, so a feed that still reads as
  // colourless is one where the photographs could not be read either.
  const colourCapped = withColour / fashion.length < 0.25
  const lead = colourCapped
    ? `no colour could be read on ${100 - pct}% of pieces, from the feed or the images, so in-stock scores cap at ${top}`
    : `nothing in stock scored above ${top}`
  return `${lead} — drop min score to ${top} to see ${atTop} pieces`
}

// ---------------------------------------------------------------- house style

const HOUSE_STYLE = {
  weights: { colour: 3, material: 2, silhouette: 2 },
  houseColours: ['black', 'white', 'ivory', 'cream', 'ecru', 'bone', 'off white', 'off-white', 'beige', 'taupe', 'sand', 'camel', 'tan', 'caramel', 'chocolate', 'brown', 'cognac', 'grey', 'gray', 'charcoal', 'navy', 'khaki', 'olive', 'burgundy', 'bordeaux', 'oxblood'],
  offColours: ['neon', 'fluo', 'lime', 'fuchsia', 'magenta', 'hot pink', 'shocking pink', 'bright pink', 'turquoise', 'rainbow', 'multicolour', 'multicolor', 'leopard', 'zebra', 'animal print', 'cow print', 'snake print', 'glitter', 'holographic', 'iridescent', 'metallic silver', 'metallic gold', 'fucsia', 'leopardo', 'cebra', 'estampado animal', 'turquesa', 'lima'],
  houseMaterials: ['leather', 'suede', 'calf', 'nappa', 'lambskin', 'nubuck', 'shearling', 'wool', 'cashmere', 'merino', 'mohair', 'silk', 'cotton', 'linen', 'poplin', 'denim', 'lana', 'cachemir', 'cachemira', 'seda', 'algodón', 'algodon', 'lino', 'piel', 'cuero', 'napa', 'serraje', 'popelín', 'popelin', 'vaquero', 'vaquera'],
  offMaterials: ['sequin', 'diamante', 'rhinestone', 'pvc', 'vinyl', 'faux fur', 'marabou', 'feather', 'lurex', 'glitter', 'lentejuela', 'lentejuelas', 'pelo sintético', 'pelo sintetico', 'plumas', 'purpurina'],
  houseSilhouettes: ['pointed', 'pointy', 'slingback', 'kitten heel', 'stiletto', 'ballet', 'ballerina', 'loafer', 'riding boot', 'knee boot', 'ankle boot', 'column', 'straight leg', 'wide leg', 'tailored', 'blazer', 'trench', 'slip dress', 'shirt dress', 'square toe', 'minimal', 'clean', 'structured', 'longline', 'americana', 'gabardina', 'sastre', 'recto', 'recta', 'pierna ancha', 'bailarina', 'mocasín', 'mocasin', 'punta fina', 'tacón fino', 'tacon fino', 'bota alta', 'botín', 'botin', 'minimalista', 'estructurado', 'estructurada'],
  // 'chunky' alone punished chunky KNITS — a house staple. The penalty is
  // about footwear silhouettes, so it names them.
  offSilhouettes: ['platform', 'flatform', 'chunky sole', 'chunky sneaker', 'chunky trainer', 'chunky boot', 'chunky loafer', 'chunky sandal', 'wedge sneaker', 'extreme crop', 'cut-out', 'cut out', 'ruffle', 'bow embellished', 'ultra mini', 'micro mini', 'plataforma', 'volantes', 'con lazo'],
  // Categories that are not clothing. Matched on whole words (see NON_FASHION_RE)
  // so fashion vocabulary can't be caught by accident: "linen" is a fabric and
  // only "bed linen" is homeware, "slip" is a dress, "cupro" a fibre.
  skipCategories: [
    // accessories and care that MYRA doesn't style
    'sock', 'hair clip', 'hair claw', 'hairband', 'scrunchie', 'gift card', 'giftcard',
    'care kit', 'shoe care', 'cleaner', 'insole', 'shoelace', 'protector',
    'keyring', 'key ring', 'keychain', 'key chain', 'phone case', 'card holder', 'cardholder',
    'passport holder', 'luggage tag', 'bib',
    // Children's ranges are read by KIDS_RE, which spares baby blue and babydoll.
    // Swimwear is real fashion and MYRA does not style it into outfits. With
    // no swimwear type in the taxonomy, a bikini top fell through to the
    // untyped default and was composed as a BLOUSE.
    'swimsuit', 'swimwear', 'swim suit', 'bikini', 'swim short', 'swim shorts',
    'swimming costume', 'bathing suit', 'tankini', 'beachwear', 'sarong',
    'underwear', 'lingerie', 'thong', 'bra ', 'briefs', 'nightwear', 'pyjama', 'pajama',
    'bañador', 'banador', 'calcetines', 'calcetín', 'ropa interior', 'pijama', 'sujetador', 'braguita', 'tarjeta regalo',
    // beauty and fragrance
    'beauty', 'skincare', 'skin care', 'cosmetic', 'fragrance', 'perfume', 'parfum',
    'parfume', 'eau de parfum', 'eau de toilette', 'cologne', 'scent', 'diffuser',
    'body lotion', 'body oil', 'hand cream', 'soap dispenser', 'shampoo',
    'serum', 'moisturiser', 'moisturizer', 'deodorant', 'incense',
    // home
    'homeware', 'interior', 'tableware', 'vase', 'plate', 'bowl', 'mug', 'tray',
    'jug', 'carafe', 'coaster', 'napkin', 'tablecloth', 'placemat', 'cutlery',
    'bed linen', 'bedding', 'duvet', 'pillowcase', 'pillow', 'towel', 'blanket',
    'cushion', 'doormat', 'ornament', 'sculpture', 'artwork', 'poster',
    'stationery', 'notebook',
  ],
  newDays: 60,
}

// Non-fashion match: whole words with an optional plural, so 'plate' catches
// "Marble Plate" and "Plates" but 'lace' can't fire on "necklace" and 'scent'
// can't fire on "scented". Substring matching had no such protection.
const NON_FASHION_RE = new RegExp(
  '\\b(' + HOUSE_STYLE.skipCategories
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'))
    .join('|') + ')(s|es)?\\b',
  'i',
)

// Gender read. "women" never trips the men pattern — the boundary before "men"
// inside "women" isn't a word boundary — and a WOMEN marker always wins, so a
// piece labelled for both stays. Season codes (MSS26, WAW25) are how some
// brands mark it. Unknown gender is treated as womenswear: a brand that says
// nothing is assumed in scope rather than silently dropped.
// The feed's own gender words live in a plain module so scripts can read them
// without pulling in the Supabase client. Re-exported here because callers of
// this module have always got them from here.
export { WOMEN_RE, MEN_RE }

// ---------------------------------------------------------------- taxonomy mapping

// A retailer's combined category — "skirts-and-shorts", "tops-and-blouses" —
// names two types at once, and whichever rule is tested first wins. Sessùn
// files a knit midi skirt under /skirts-and-shorts/ and it came out SHORTS.
// Stripped from every category haystack so the piece's own words decide.
// A combined-category label ("skirts and shorts", "skirts & shorts",
// "tops / knitwear") must never decide the type — the piece's own name does.
// Strip such pairs so a skirt filed under "skirts & shorts" isn't read as
// shorts. Connectors: the word "and" OR a symbol (& / , +).
const AMBIGUOUS_CATEGORY = /\b[a-z]+s(?:[-_ ]and[-_ ]|[-_ ]*[&/,+][-_ ]*)[a-z]+s\b/gi

const TYPE_RULES: Array<[RegExp, string]> = [
  [/\btrench/, 'trench'], [/\bcoat|parka|puffer/, 'coat'], [/\bblazer/, 'blazer'],
  // "Vest" is the trap. In British retail it usually means a sleeveless TOP —
  // a knit vest, a ribbed vest, a cashmere vest — and only outerwear when
  // something else in the name says so. Matching it bare filed 10 of the 22
  // gilets in the library as coats: Tura Top, High Neck Knit Tank, Amara
  // v-neck vest, every Mos Mosh knit vest. Sleeveless tops are handled lower
  // down, where the piece's own words decide.
  // French names: "pull" is a jumper and "gilet … en jersey / cachemire" is a
  // cardigan — agnès b. pieces were being filed as outerwear gilets.
  [/\bpull\b(?![\s-]on)|\bgilet\b[^.]{0,30}\ben\s+(?:jersey|cachemire|laine|maille|mérinos|merinos|coton)/, 'knitwear'],
  // A waistcoat is worn as a TOP, not a layer (Chloe, 2026-09-15) — only warm,
  // padded or fur gilets and vests are outerwear.
  // "button down vest" is a top — only down FILL makes a vest outerwear.
  // The animal names too: Yves Salomon's handle says "merino knit and fox
  // vest" where its name says jacket, and a fox vest is a fur gilet.
  [/\bgilet|(?:quilted|padded|puffer|shearling|utility|(?<!button[\s-])down|fleece|duffle|hunting|field|fur|fox|mink|sable|rabbit|lambskin|toscana|sheepskin|teddy)[\s-]*vest/, 'gilet'],
  [/\bcape|poncho/, 'cape'],
  [/\bouterwear/, 'jacket'], // umbrella category (Munthe et al) — jacket as the safe default
  // "Runner" is what activewear brands call a sneaker — Varley sells six and
  // two of them came through with no type at all.
  [/\bboot/, 'boot'], [/sneaker|trainer|\brunner\b|plimsoll/, 'sneaker'], [/\bmule/, 'mule'],
  [/\bsandal|\bslide\b|flip.?flop/, 'sandal'],
  [/\bpump|stiletto|\bheel|slingback/, 'heel'],
  // "Raffia Texture Flat Bag" is a bag: a flat followed by a bag word is not a shoe.
  // And a top called Ballerina is not a shoe either. Shoes are read before
  // tops, so St. Agni's "Organic Cotton Ballerina Top", Lemaire's "BALLERINA
  // LONG SLEEVE TOP", Sessùn's CHEBBI sweatshirt in the colour Ballerina, a
  // "flat front" trouser and WYSE's "loafer jean" were all filed as flats. A
  // garment word within reach on either side keeps this rule off.
  [/(?<!\b(?:top|tops|knit|knitted|sweatshirts?|sweater|jumper|cardigan|trousers?|pants?|sweatpants?|dress|dresses|jeans?|shirts?|blouse|bodies|bodysuit|skirts?|sleeve|belt)\b[\s\w-]{0,40})(?:ballerina|ballet|mary.?jane|loafer|espadrille|\bflat\b(?!\s*(?:front|bag|pouch|clutch|purse|wallet|tote|cross.?body|cap|calfskin|leather belt)\b)|\bflats\b)(?![\s\w-]{0,40}\b(?:top|tops|knit|knitted|sweatshirts?|sweater|jumper|cardigan|trousers?|pants?|sweatpants?|dress|dresses|jeans?|shirts?|blouse|bodies|bodysuit|skirts?|sleeve|belt)\b)/, 'flat'],
  // The shoes that name no heel, strap or sole of their own. A clog is a
  // backless shoe (the Spanish rules file a zueco the same way): Bellerose's
  // "Ponyhair Clogs" were hair accessories, Claudie Pierlot's "leather boat
  // shoes" a dress, By Malene Birger's "suede slippers" a blouse. "Ballet
  // slipper" is left to the ballet rule above, which knows it as a colour.
  [/\bclogs?\b/, 'mule'],
  [/\bcourt shoes?\b/, 'heel'],
  [/(?<!ballet\s)\bslippers?\b|\bmoccasins?\b|\bbrogues?\b/, 'flat'],
  // And the bare word, last of the shoes: MKDT Studio's "Ardea Shoes" was set
  // in the TOP slot of an outfit (Chloe, 2026-11-12), Chylak's "Monk Shoes"
  // were bags. Not the things sold FOR shoes, nor a shoestring strap.
  [/\bshoes?\b(?![\s-]*(?:strings?|clips?|care|bags?|box|horn|trees?|laces?|charms?|brush|polish|cream))/, 'flat'],
  [/\btote/, 'tote'], [/\bclutch|\bpouch/, 'clutch'], [/cross.?body/, 'crossbody'],
  [/shoulder bag/, 'shoulder_bag'], [/\bhandbag|\bbag\b|\bbags\b/, 'structured_bag'],
  [/shirt.?dress/, 'shirt_dress'], [/slip.?dress/, 'slip_dress'],
  [/maxi.?dress|\bgown/, 'maxi_dress'], [/mini.?dress/, 'mini_dress'],
  [/midi.?dress/, 'midi_dress'], [/\bdress/, 'midi_dress'],
  [/\bcorset/, 'corset'], [/bodysuit/, 'bodysuit'],
  // Word-bounded: an unbounded t.?shirt fired inside "sweaTSHIRT", "fronT SHIRT",
  // "shorT SHIRT" and "besT SHIRT", filing 14 shirts as tees.
  [/\bt[\s-]?shirts?\b|\btee\b|polo shirt|\bpolo\b(?!.*\bneck\b)/, 't-shirt'],
  [/sweatshirt|\bhoodie/, 'knitwear'],
  // A knit vest is a sleeveless jumper, not a coat.
  // The fibre word is rarely adjacent: "relaxed cashmere HIGH NECK vest".
  // Bounded so it cannot reach across a whole description.
  [/(?:knit|ribbed|cashmere|merino|wool|sweater|jumper)[\s\w-]{0,20}(?:vest|waistcoat)/, 'knitwear'],
  // A knit CARDIGAN or JUMPER made of fur is a fur jacket, whatever the brand
  // calls it. Yves Salomon's "Merino knit and fox fur jacket" and "Belted
  // cardigan in merino knit and fox fur" were both filed as knitwear, so
  // Outfit Review set a fur jacket in the TOP slot under a camel coat (Chloe,
  // 2026-11-09). Fur that only TRIMS the piece — cuffs, collar, lining — leaves
  // it a cardigan.
  [/\b(?:cardigan|jumper|sweater|pullover)\b[^.|]{0,50}\b(?:fur|fourrure|shearling)\b(?![\s\w-]{0,15}\b(?:cuffs?|collars?|col|trims?|trimmed|linings?|lined|pockets?|details?|hoods?)\b)|\b(?:fur|fourrure|shearling)\b(?![\s\w-]{0,15}\b(?:cuffs?|collars?|col|trims?|trimmed|linings?|lined|pockets?|details?|hoods?)\b)[^.|]{0,50}\b(?:cardigan|jumper|sweater|pullover)\b/, 'jacket'],
  // "Knit" names a construction, not a garment. Read bare, it beat every
  // garment word tested below it — "Merino knit jacket with fox fur", "Knit
  // straight trousers", "Jacquard Midi Knit Skirt", "Triangle Knit Scarf",
  // "Knitted wool beanie" were all knitwear (355 pieces, 2026-11-09), so a
  // knit jacket sat in the TOP slot and a knit skirt in no slot at all. A
  // garment word anywhere in the text now wins — before it too: "Long
  // jacket in knitted fox fur". The garment NOUNS (sweater,
  // jumper, cardigan) still decide, except in a compound whose last word is
  // the garment: "sweater-jacket", "cardigan jacket", "sweater skirt".
  [/^(?![\s\S]*\b(?:jackets?|bombers?|blousons?|coats?|skirts?|pants?|trousers?|shorts|culottes?|leggings?|jeans|dress(?:es)?|scar(?:f|ves)|bandanas?|snoods?|stoles?|shawls?|beanies?|balaclavas?|hats?|gloves?|mittens?|hoods?)\b)[\s\S]*?knit|(?:sweater|jumper|cardigan|cardis?\b|pullover)(?![\s-]*(?:jackets?|skirts?|dress(?:es)?|coats?)\b)|turtleneck|roll.?neck|polo.?neck/, 'knitwear'],
  // Everything else called a vest: a sleeveless top.
  [/\bblouse|camisole|\bcami\b|\btop\b|\btops\b|\btank\b|\bvest\b|\bwaistcoat/, 'blouse'], [/\bovershirt|\bshirt/, 'shirt'],
  // Singular too: WYSE names a piece "Signature Jean". Not a jean jacket or skirt.
  [/\bjeans|\bjean\b(?![\s-]*(?:jacket|shirt|skirt|dress|short))|\bdenim\b/, 'jeans'],
  // Singular, too. American shops name a piece "Bradum Pant in Wool", and a
  // feed with no product_type leaves the title as the only signal — AFLALO
  // sends product_type as the literal string "undefined". `\bpants` matched
  // none of it, so 14 pieces sat in its queue with no type at all, and an
  // untyped piece cannot be kept: ACCEPT logged "left in the queue" and did
  // nothing while the count stayed put.
  //
  // The singular word is only trusted where it NAMES the piece — at the end of
  // the name, or followed by "in <material>" / a size. Mid-name it is usually
  // describing something else, and the corpus is full of those: "PANT IX
  // Glasses Black" is eyewear (a brand name), "Pant Skirt Grey Melange" is a
  // skirt, "Short black double breasted wool bomber" is a jacket, "Short
  // Glove" is a glove. Every one of those rules is tested below this one, so
  // an unguarded "pant"/"short" wins by being read first.
  [/trouser|\bpants|\bpant\b(?=[\s-]*(?:$|\d|[-–|,]|in\b))|sweatpants?|chino|legging|culottes?\b/, 'trousers'],
  [/bermuda|\bshorts|\bshort\b(?=[\s-]*(?:$|\d|[-–|,]|in\b))(?<!\bskirt\b[\s\w-]{0,40})/, 'shorts'],
  [/\bskirt/, 'skirt'],
  [/\bjacket|bomber|anorak|windbreaker/, 'jacket'],
  [/\bbelt/, 'belt'], [/\bscarf|shawl|bandana|\bstole\b|\bsnood\b/, 'scarf'],
  // Earrings first: "Fine chain earrings with stones" was a necklace, because
  // the bare word "chain" was tested before "earring".
  [/earring|ear cuff|\bhoop/, 'earrings'], [/necklace|pendant|choker|\bchain\b/, 'necklace'],
  [/bracelet|bangle|\bcuff\b/, 'bracelet'], [/brooch/, 'brooch'], [/\bring\b|\brings\b/, 'ring'],
  // A balaclava, a knitted hood and earmuffs are headwear, not knitwear.
  [/hair/, 'hair_accessory'], [/\bhat\b|beanie|\bcap\b|beret|balaclava|\bhoods?\b|earmuffs?/, 'hat'],
  [/glove|mittens?\b/, 'gloves'], [/sunglass|eyewear|glasses/, 'sunglasses'],
  // A knitted COLLAR — Linnea Lund's "Kate Collar - Tobacco", SOEUR's "COLLAR
  // GAD BEIGE MELANGE", Bellerose's "Dusyk zip collar" — is a neck-warmer worn
  // like a scarf. Read last, so it only names a piece no garment word did;
  // the Spanish "collar" (a necklace) is read after the English rules, so the
  // Spanish jewellery words keep it off a Spanish feed.
  [/(?![\s\S]*\b(?:perlas?|dorad[oa]|platead[oa]|cadena|oro|plata|ba[ñn]ad[oa])\b)(?:^\s*collar\b|\bzip collar|\bcollar\b(?=\s*(?:[-–|(]|$))|(?:knit|knitted|wool|cashmere|merino|rib|ribbed)[\s\w-]{0,20}\bcollar\b|\bcollar\b[\s\w-]{0,20}\b(?:knit|wool|cashmere|merino|melange|marl)\b)/, 'scarf'],
]

// Spanish-language feeds. Philippa 1970 and Redondo Brand publish /products.json
// in Spanish only — "VESTIDO SUK", "FALDA LIORA", "CAMISA ALTO", "JERSEY ELENA
// CAMEL" — and 268 of Philippa's 290 pieces came through with no type and 261
// with no colour, so almost everything scored 0 against a bar of 5 and two
// healthy Shopify stores looked broken (2026-11-06). Read AFTER the English
// rules, on the same haystacks, so an English name is never re-filed by a
// Spanish word. The Spanish fabric and cut words live in HOUSE_STYLE beside
// the English ones, and the colours at the end of COLOUR_RULES.
const SPANISH_TYPE_RULES: Array<[RegExp, string]> = [
  [/\bgabardina/, 'trench'], [/\babrigo|plum[ií]fero/, 'coat'], [/\bamericana/, 'blazer'],
  [/\bchaleco[\s\w-]{0,20}(?:acolchad|plum|pelo|borreg)/, 'gilet'], [/\bcapa\b|\bponcho/, 'cape'],
  [/\bbot(?:a|as|[ií]n|ines)\b/, 'boot'], [/zapatilla|deportiva/, 'sneaker'], [/\bzueco/, 'mule'],
  [/\bsandalia/, 'sandal'], [/\btac[oó]n|\bsal[oó]n\b/, 'heel'],
  [/\bbailarina|\bmocas[ií]n|\balpargata|\bmanoletina/, 'flat'],
  [/\bbandolera/, 'crossbody'], [/\bbolso/, 'structured_bag'],
  [/\bvestido camisero/, 'shirt_dress'], [/\bvestido lencero/, 'slip_dress'],
  [/\bvestido largo/, 'maxi_dress'], [/\bvestido (?:corto|mini)/, 'mini_dress'], [/\bvestido/, 'midi_dress'],
  [/\bbody\b/, 'bodysuit'], [/\bcamiseta/, 't-shirt'], [/\bsudadera/, 'knitwear'],
  [/\bjersey\b|\bc[aá]rdigan|\bchaqueta de punto/, 'knitwear'],
  [/\bblusa|\bcamisola|\bchaleco/, 'blouse'], [/\bcamisa/, 'shirt'],
  [/\bvaquer[oa]s?\b|\btejan[oa]s?\b/, 'jeans'], [/\bpantal[oó]n|\bpantalones|\bleggings?\b/, 'trousers'],
  [/\bbermuda/, 'shorts'], [/\bfalda/, 'skirt'],
  [/\bchaqueta|\bcazadora|\bblus[oó]n/, 'jacket'],
  [/\bcintur[oó]n/, 'belt'], [/\bbufanda|\bpa[ñn]uelo|\bfular|\bfoulard|\bestola/, 'scarf'],
  [/\bpendientes?\b/, 'earrings'], [/\bcollar\b|\bgargantilla|\bcolgante/, 'necklace'],
  [/\bpulsera|\bbrazalete/, 'bracelet'], [/\bbroche/, 'brooch'], [/\banillo/, 'ring'],
  [/\bgorro|\bgorra|\bsombrero|\bboina/, 'hat'], [/\bguantes?\b/, 'gloves'], [/\bgafas/, 'sunglasses'],
  // "de punto" names a knit when no garment word did.
  [/\bpunto\b/, 'knitwear'],
]


// ── COLOUR LEXICON ──────────────────────────────────────────────────────────
// Brands name colours poetically — "French toast", "Port Royale", "Skyway",
// "Rust combo" — and the plain-word rules below can't read any of them. Colour
// is 3 of the 7 available points, so an unreadable name caps a piece at 4 and
// it can never clear a min score of 5. Measured on Rabens Saloner: 101 of 302
// in-stock pieces scored ZERO, almost all of them readable by eye.
//
// Checked BEFORE the plain-word rules so specific names win. Earthy names
// (rust, terracotta, tobacco) resolve to brown rather than orange: in a
// wardrobe they sit with the browns, while orange stays coral/apricot/bright.
const COLOUR_LEXICON: Array<[RegExp, string]> = [
  // browns, rusts, earths
  [/french toast|\btoast\b|cocoa|toffee|fudge|demitasse|tannin|chipmunk|cowhide|brindle|pine bark|petrified oak|bracken|subterranean|incense|tobacco|cinnamon|hazel|acorn|pecan|umber|sepia|truffle|cacao|bison|otter|teak|walnut wood/, 'brown'],
  [/\brust\b|terracotta|burnt (?:brick|russet|sienna|ochre)|russet|paprika|henna|copper|amber|ginger|marmalade|clay|adobe|rosin|autumn/, 'brown'],
  // beiges, sands, creams
  [/sesame|doeskin|toasted coconut|oat|oatmeal|birch|parchment|alabaster|pristine|ermine|nature|natural|biscotti|warm kit|soft kit|shortbread|almond|wheat|flax|putty|greige|desert|dune|safari/, 'camel'],
  // Cream under another name — 'pearl' and 'porcelain' are house neutrals, not whites.
  [/\bpearl\b|porcelain|chalk|milk\b|coconut milk/, 'cream'],
  // greys, near-blacks
  [/phantom|falcon|shadow|thunderstorm|aluminum|aluminium|asphalt|sharkskin|cement|boulder|castlerock|bungee cord|vulcan|antracite|anthracite|pewter|gunmetal|smoke|ash\b|steel|silver birch|urban chic|rain drum|eventide|moonless|dusk(?! blue)\b|dusky/, 'grey'],
  [/india ink|total eclipse|midnight|deep well|dark sapphire|blue nights|maritime|peacoat/, 'navy'],
  // blues
  [/skyway|clear sky|regatta|brunnera|crown blue|vintage indigo|indigo|denim|chambray|cornflower|periwinkle|azure|aegean|cerulean|niagara|placid|dusk blue|forget.?me.?not|spellbound|hydrangea|(?:light|mid|dark|stone) wash/, 'blue'],
  // greens
  [/grape leaf|four leaf clover|watercress|kelp|scarab|turf green|amazon|\bsag\b|sage|moss|fern|eucalyptus|seaweed|artichoke|basil|juniper|cypress|loden|bottle green|bottiglia|sea turtle|seafoam|sea foam|foxtrot/, 'green'],
  // reds, wines
  [/port royale|cabernet|merlot|claret|sangria|rhubarb|garnet|brick red|tawny port|syrah/, 'burgundy'],
  // Dark fruits — fig, damson, mulberry — are a wine-brown, not a cream. An
  // unlisted name sends the piece to the photo reader, which on MKDT's fig
  // trousers answered with the cream knit the model wore above them.
  [/\bfig\b|damson|mulberry|blackberry|\bprune\b|raisin|black cherry|black currant|blackcurrant/, 'burgundy'],
  [/cranberry|poppy red|lipstick/, 'red'],
  // pinks, purples
  [/ballet slipper|peachy|blush|powder pink|dusty rose|sweet grape|orchid|mauve|heather/, 'pink'],
  [/aubergine|eggplant|amethyst|iris\b|wisteria/, 'purple'],
  // yellows
  [/lemon icing|straw|honey|turmeric|saffron|ochre|dijon|citron/, 'yellow'],
  // brights that stay OFF-taste
  [/carrot|tangerine|papaya|marigold/, 'orange'],
]

const COLOUR_RULES: Array<[RegExp, string]> = [
  [/\bblack|onyx|noir|\bnero\b/, 'black'],
  [/off.?white|ivory|cream|ecru|\bbone\b|eggshell|vanilla/, 'cream'],
  [/\bwhite|\bblanc/, 'white'],
  [/charcoal|\bgrey|\bgray|slate|graphite/, 'grey'],
  [/\bnavy|midnight|marine/, 'navy'],
  [/camel|\btan\b|beige|taupe|\bsand\b|\bnude\b|caramel|biscuit|latte|stone/, 'camel'],
  [/chocolate|cognac|mocha|espresso|coffee|chestnut|walnut|bronze|copper|\bbrown/, 'brown'],
  [/olive|khaki|sage|forest|emerald|pistachio|\bgreen/, 'green'],
  [/burgundy|bordeaux|\bwine\b|oxblood|maroon|merlot/, 'burgundy'],
  [/scarlet|crimson|cherry|\bred\b/, 'red'],
  [/cobalt|royal blue|sky blue|light blue|\bblue\b/, 'blue'],
  [/blush|\brose\b|fuchsia|\bpink/, 'pink'],
  [/mustard|butter|\bgold\b|\byellow/, 'yellow'],
  [/\brust\b|terracotta|coral|apricot|\borange/, 'orange'],
  [/lilac|lavender|violet|\bplum\b|\bpurple/, 'purple'],
  [/multi|leopard|zebra|print|striped|check/, 'multicolour'],
  // Spanish colour names (see SPANISH_TYPE_RULES): read only when no English
  // word did, so they can never override a colour the feed stated in English.
  [/\bnegr[oa]s?\b/, 'black'],
  [/\bcrud[oa]\b|\bcrema\b|\bhueso\b|\bmarfil\b/, 'cream'],
  [/\bblanc[oa]s?\b/, 'white'],
  [/\bgris(?:es)?\b|\bantracita\b|\bplomo\b/, 'grey'],
  [/\bmarino\b/, 'navy'],
  [/\barena\b|\btostad[oa]\b|\bvis[oó]n\b|\bbeis\b|\btopo\b/, 'camel'],
  [/\bmarr[oó]n\b|\bco[ñn]ac\b|\bcasta[ñn]o\b|\btabaco\b/, 'brown'],
  [/\bverde\b|\boliva\b|\bcaqui\b|\bkaki\b/, 'green'],
  [/\bburdeos\b|\bgranate\b|\bvino\b/, 'burgundy'],
  [/\broj[oa]s?\b/, 'red'],
  [/\bazul\b|\bceleste\b|\bvaquer[oa]\b/, 'blue'],
  [/\bros[ae]\b|\bfucsia\b/, 'pink'],
  [/\bamarill[oa]\b|\bmostaza\b|\bdorad[oa]\b/, 'yellow'],
  [/\bnaranja\b|\bteja\b/, 'orange'],
  [/\blila\b|\bmorad[oa]\b|\bviolet[ae]\b|\bciruela\b/, 'purple'],
  [/\bestampad[oa]\b|\bleopardo\b|\bcebra\b|\brayas\b|\bcuadros\b/, 'multicolour'],
]

function tagValue(tags: string[], key: string): string | null {
  const k = key.toLowerCase() + ':'
  for (const t of tags) {
    if (t.toLowerCase().startsWith(k)) return t.slice(t.indexOf(':') + 1).trim()
  }
  return null
}

function mapMaterialCategory(materialStr: string | null, hay: string, itemType: string | null): string | null {
  const m = (materialStr || hay || '').toLowerCase()
  if (/leather|suede|calf|nappa|lamb\s?skin|lambskin|nubuck|shearling|goat|patent|croc|\bpiel\b|\bcuero\b|\bnapa\b|serraje|charol/.test(m)) return 'leather_suede'
  if (/neoprene|scuba|gore|technical|ripstop|performance/.test(m)) return 'technical'
  const knit = itemType === 'knitwear' || /knit|jersey|\brib\b|ribbed/.test(m)
  const natural = /wool|cashmere|merino|mohair|alpaca|silk|cotton|linen|viscose|lyocell|tencel|modal|hemp|\blana\b|cachemir|\bseda\b|algod[oó]n|\blino\b|viscosa/.test(m)
  const synthetic = /polyester|polyamide|nylon|acrylic|elastane|spandex|pvc|vinyl|poli[eé]ster|poliamida|acr[ií]lic|elastano/.test(m)
  if (natural && synthetic) return 'mixed'
  if (natural) return knit ? 'natural_knit' : 'natural_woven'
  if (synthetic) return knit ? 'synthetic_knit' : 'synthetic_woven'
  return null
}

// ---------------------------------------------------------------- scoring

interface CompiledTerm { t: string; re: RegExp }
function compileTerms(list: string[]): CompiledTerm[] {
  return list.map((t) => ({
    t,
    re: new RegExp('\\b' + t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b'),
  }))
}
// Which resolved colour families are on-taste. Derived from houseColours above
// (black, ivory/cream, beige→camel, chocolate→brown, grey, navy, khaki/olive→
// green, burgundy) plus BLUE: denim and pale blue run right through the looks
// MYRA actually builds, and excluding them was hiding whole brands.
// Bright orange, pink, red, yellow, purple and multicolour stay out — earthy
// rusts resolve to brown in the lexicon, so they are not caught by that.
const HOUSE_COLOUR_FAMILIES = new Set([
  'black', 'white', 'cream', 'grey', 'navy', 'brown', 'camel', 'green', 'burgundy', 'blue',
])

const COMPILED: Array<[CompiledTerm[], CompiledTerm[], number]> = [
  [compileTerms(HOUSE_STYLE.houseColours), compileTerms(HOUSE_STYLE.offColours), HOUSE_STYLE.weights.colour],
  [compileTerms(HOUSE_STYLE.houseMaterials), compileTerms(HOUSE_STYLE.offMaterials), HOUSE_STYLE.weights.material],
  [compileTerms(HOUSE_STYLE.houseSilhouettes), compileTerms(HOUSE_STYLE.offSilhouettes), HOUSE_STYLE.weights.silhouette],
]

// ---------------------------------------------------------------- scanning

// Stock from /products.json variants (`available` boolean, size in `title` —
// no quantities). Same shape the stock sentinel and shopify sync use, but a
// single-variant piece (one-size) in stock is NOT low stock.
function stockFromVariants(variants: any[]): { stockStatus: ScannedProduct['stockStatus']; sizesInStock: string[] } {
  const vs = variants ?? []
  const available = vs.filter((v) => v?.available !== false)
  const sizesInStock = available
    .map((v) => String(v?.title ?? '').trim())
    .filter((t) => t && t.toLowerCase() !== 'default title')
  if (available.length === 0) return { stockStatus: 'out_of_stock', sizesInStock }
  if (vs.length > 2 && available.length <= 2) return { stockStatus: 'low_stock', sizesInStock }
  return { stockStatus: 'in_stock', sizesInStock }
}

/**
 * The colourway hiding in the URL slug.
 *
 * THE POSSE names 624 products "MAEVE LONG SLEEVE TOP" with no colour option,
 * no colour tag and an empty-ish description — but handles them
 * `maeve-long-sleeve-top-vintage-white`. Reading the slug is free and exact
 * where the feed says nothing.
 *
 * Only the part AFTER the slugified title counts. Matching colour words
 * anywhere in the slug reads product names as colours — OLIVIA is not olive,
 * ROSIE is not rose — and a wrong colour is worse than none, because it both
 * scores the piece and files it in the library.
 */
export function slugColourway(handle: string, title: string): string {
  const slugTokens = String(handle ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const titleTokens = new Set(String(title ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
  if (!slugTokens.length || !titleTokens.size) return ''
  // Everything after the LAST token the title accounts for. A plain prefix
  // test is too strict for real stores: THE POSSE titles a piece "EMMA BUTTON
  // DOWN DRESS" and handles it emma-button-down-MINI-dress-black, so the
  // colour sitting in plain sight went unread.
  let last = -1
  slugTokens.forEach((t, i) => { if (titleTokens.has(t)) last = i })
  if (last < 0) return ''
  return slugTokens.slice(last + 1).join(' ')
}

function classifyAndScore(p: {
  id: unknown; handle: string; title: string; vendor: string; product_type: string
  tags: string[]; url: string; price: number | null; published_at: string | null; images: string[]
  variants: any[]; bodyText: string; optionColours: string[]
  // Ordered category texts by authority (browser route): the source's own
  // category label first, URL path second, raw title last — so a colourway
  // called "Ballerina" can never turn a top into a ballet flat.
  categoryTiers?: string[]
}): ScannedProduct {
  const hay = [p.product_type, p.tags.join(' '), p.title].join(' ').toLowerCase()
  // Some feeds (Isabel Marant) carry no descriptive text in title/type/tags —
  // colour lives in the Color variant option and material/silhouette in the
  // description. Score against the wider haystack; keep the nonFashion check
  // and type rules on the narrow one so body prose can't misfile an item.
  const scoreHay = [hay, p.optionColours.join(' '), p.bodyText].join(' ').toLowerCase()
  const catHay = [
    tagValue(p.tags, 'category') ?? '', tagValue(p.tags, 'main category') ?? '',
    tagValue(p.tags, 'sub category') ?? '', p.product_type, p.title,
    String(p.handle ?? '').replace(/-/g, ' '), // handles carry the category on many stores
  ].join(' ').toLowerCase().replace(AMBIGUOUS_CATEGORY, ' ')

  let itemType: string | null = null
  for (const tier of p.categoryTiers ?? []) {
    // The same combined-category trap applies to the source's own category
    // label and URL path, which are read BEFORE anything else.
    const tierHay = tier.toLowerCase().replace(AMBIGUOUS_CATEGORY, ' ')
    if (!tierHay.trim()) continue
    for (const [re, t] of TYPE_RULES) { if (re.test(tierHay)) { itemType = t; break } }
    if (itemType) break
  }
  if (!itemType) for (const [re, t] of TYPE_RULES) { if (re.test(catHay)) { itemType = t; break } }
  // The last-resort haystack carries the URL path on browser-route products,
  // so the combined category has to be stripped here too or it decides the
  // type after all.
  const typeHay = hay.replace(AMBIGUOUS_CATEGORY, ' ')
  if (!itemType) for (const [re, t] of TYPE_RULES) { if (re.test(typeHay)) { itemType = t; break } }
  // Only once every English rule has passed, on the same haystacks in the same order.
  if (!itemType) for (const h of [catHay, typeHay]) {
    for (const [re, t] of SPANISH_TYPE_RULES) { if (re.test(h)) { itemType = t; break } }
    if (itemType) break
  }
  // A bare "vest" falls to the sleeveless-top rule, but Antik Batik and
  // Isabel Marant name their fur gilets "Ivan vest", "Jocya vest": the fur
  // lives in the description or the material. When it says fur, shearling
  // or padding, it is outerwear (Chloe, 2026-10-11).
  if (itemType === 'blouse' && /\bvests?\b/.test(p.title.toLowerCase()) && !/\bvest[\s-]?top|\btank\b|\bcami/.test(p.title.toLowerCase())) {
    const clothText = [tagValue(p.tags, 'material') ?? '', p.bodyText.slice(0, 600)].join(' ').toLowerCase()
    if (/\b(?:faux[\s-]?fur|fur|shearling|sheepskin|sherpa|teddy|fourrure|padded|quilted|down[\s-]filled)\b/.test(clothText)) itemType = 'gilet'
  }

  const colTag = (tagValue(p.tags, 'color') ?? tagValue(p.tags, 'colour') ?? '').toLowerCase()
  const optCol = p.optionColours.join(' ').toLowerCase()
  const slugCol = slugColourway(p.handle, p.title)
  let colourFamily: string | null = null
  // Lexicon first — a specific marketing name beats a plain-word guess.
  const colourText = [colTag, p.optionColours.join(' '), slugCol, p.title].join(' ').toLowerCase()
  for (const [re, c] of COLOUR_LEXICON) { if (re.test(colourText)) { colourFamily = c; break } }
  if (!colourFamily) for (const [re, c] of COLOUR_RULES) { if (colTag && re.test(colTag)) { colourFamily = c; break } }
  if (!colourFamily) for (const [re, c] of COLOUR_RULES) { if (optCol && re.test(optCol)) { colourFamily = c; break } }
  if (!colourFamily) for (const [re, c] of COLOUR_RULES) { if (slugCol && re.test(slugCol)) { colourFamily = c; break } }
  if (!colourFamily) for (const [re, c] of COLOUR_RULES) { if (re.test(p.title.toLowerCase())) { colourFamily = c; break } }

  const materialPrimary = tagValue(p.tags, 'material')
  const materialCategory = mapMaterialCategory(materialPrimary, scoreHay, itemType)

  let score = 0
  const reasons: string[] = []

  // Colour is scored from the RESOLVED family, so a piece named "French toast"
  // counts as the brown it is. Raw-text matching could only ever see literal
  // colour words, which is why poetic names scored zero.
  const [, colourNeg, colourWeight] = COMPILED[0]
  const offColour = colourNeg.find((x) => x.re.test(scoreHay))
  if (offColour) {
    score -= colourWeight
    reasons.push(`−${colourWeight} ${offColour.t}`)
  } else if (colourFamily && HOUSE_COLOUR_FAMILIES.has(colourFamily)) {
    score += colourWeight
    reasons.push(`+${colourWeight} ${colourFamily}`)
  }

  for (const [pos, neg, w] of COMPILED.slice(1)) {
    const hp = pos.find((x) => x.re.test(scoreHay))
    if (hp) { score += w; reasons.push(`+${w} ${hp.t}`) }
    const hn = neg.find((x) => x.re.test(scoreHay))
    if (hn) { score -= w; reasons.push(`−${w} ${hn.t}`) }
  }

  // Read on structured fields only, and strip the machine tags first: care and
  // composition tags carry words like "Hand wash" and "Dry clean" that read as
  // product categories and were excluding real garments — every Isabel Marant
  // piece tagged care_handwash was being dropped as homeware.
  const categoryTags = p.tags.filter((t) => !/^(care|composition|__id|model|cat_shoes)_/i.test(t))
  const nonFashion = NON_FASHION_RE.test([p.product_type, categoryTags.join(' '), p.title].join(' '))
  // MYRA is womenswear only for now. Mixed-gender feeds are common (Isabel
  // Marant types 135 of its products "Men"; CMMN SWDN is menswear with a small
  // women's line), and menswear was reaching the library and even composed
  // looks. Read on structured fields only — never body copy, where a women's
  // piece can mention menswear in passing.
  const genderHay = [p.product_type, p.tags.join(' '), p.title, p.handle].join(' ').toLowerCase()
  const menswear = mensByAddress(p.url, p.title) || (!WOMEN_RE.test(genderHay) && MEN_RE.test(genderHay))
  // Children's ranges are set aside the same way, a women's marker winning.
  const kids = !WOMEN_RE.test(genderHay) && KIDS_RE.test(genderHay)

  return {
    shopifyProductId: String(p.id), handle: p.handle, title: p.title, vendor: p.vendor,
    productType: p.product_type, tags: p.tags, url: p.url, price: p.price,
    publishedAt: p.published_at, images: p.images,
    ...stockFromVariants(p.variants),
    itemType, colourFamily, materialCategory, materialPrimary, score, reasons, nonFashion: nonFashion || kids, menswear,
    optionColours: p.optionColours ?? [],
  }
}

// Browser-route products (sitemap + JSON-LD) into the same ScannedProduct
// shape. No structured tags — category comes from the JSON-LD category and
// the de-slugged URL path (e.g. /catalogue/dresses/robin-rosamuse.html), the
// description feeds the wider scoring haystack like a Shopify body would.
/**
 * What kind of piece a stored queue row says it is, when the scan read nothing.
 *
 * The same classifier the scan runs, minus the feed fields the queue does not
 * keep. Some shops state no product_type at all — AFLALO sends the literal
 * string "undefined" — so there the name is the only signal, and a piece that
 * arrives untyped can never be kept: ACCEPT left it in the queue and the count
 * did not move. Reads the name only, so it can never contradict a type the
 * scan did resolve.
 */
export function typeFromStoredRow(row: {
  product_name?: string | null
  retailer_url?: string | null
  price?: string | number | null
  currency?: string | null
  image_url?: string | null
  stock_status?: string | null
}): string | null {
  const title = String(row.product_name ?? '').trim()
  if (!title) return null
  const p = row.price != null ? Number(row.price) : null
  try {
    return classifyExternalProduct({
      url: String(row.retailer_url ?? ''),
      title,
      description: '',
      category: '',
      brand: null,
      price: p != null && Number.isFinite(p) ? p : null,
      currency: row.currency ?? null,
      images: row.image_url ? [String(row.image_url)] : [],
      available: row.stock_status !== 'out_of_stock',
    }).itemType
  } catch { return null }
}

/** The Shopify-feed classifier, for tests only — the scan reaches it through scanShopifyBrand. */
export const classifyShopifyProductForTests = classifyAndScore

export function classifyExternalProduct(p: ParsedProduct): ScannedProduct {
  const path = (() => { try { return new URL(p.url).pathname } catch { return '' } })()
  const pathText = path.replace(/\.html?$/, '').split('/').filter(Boolean).map((s) => s.replace(/[-_]+/g, ' ')).join(' ')
  const handle = path.replace(/\.html?$/, '').split('/').filter(Boolean).pop() ?? p.url
  // JSON-LD names often carry SEO boilerplate ("ROBIN Rosamuse | Dress |
  // SESSÙN Official website") — first segment is the name, the rest is
  // category signal for the type rules.
  const titleParts = p.title.split('|').map((s) => s.trim()).filter(Boolean)
  const cleanTitle = titleParts[0] ?? p.title
  const titleExtra = titleParts.slice(1).filter((s) => !/official|website|shop online|e-?shop/i.test(s)).join(' ')
  const product = classifyAndScore({
    id: urlHash(p.url),
    handle,
    title: cleanTitle,
    vendor: '',
    product_type: [p.category, titleExtra, pathText].filter(Boolean).join(' '),
    tags: [],
    url: p.url,
    price: p.price,
    published_at: null,
    images: p.images,
    variants: [{ available: p.available, title: 'Default Title' }],
    bodyText: p.description ?? '',
    optionColours: [],
    categoryTiers: [[p.category, titleExtra].filter(Boolean).join(' '), pathText, cleanTitle],
  })
  product.currency = p.currency ?? null
  // The path names the range before the title does: /enfant/, /kids/, /homme/,
  // /men/. Agnès b. queued 73 children's pieces whose titles never said so.
  if (KIDS_PATH_RE.test(path)) product.nonFashion = true
  else if (MEN_PATH_RE.test(path) && !WOMEN_PATH_RE.test(path)) product.menswear = true
  return product
}

const KIDS_PATH_RE = /\/(enfant|enfants|kids?|children|child|baby|babies|bebe|b%c3%a9b%c3%a9|girls?|boys?|junior|petit|mini-me)(\/|$)/i
const MEN_PATH_RE = /\/(homme|hommes|men|mens|man|herren|uomo|hombre|male)(\/|$)/i
const WOMEN_PATH_RE = /\/(femme|femmes|women|womens|woman|damen|donna|mujer|female|ladies)(\/|$)/i

// Domain label → provisional display name, skipping locale/storefront
// subdomains so en.munthe.com yields "Munthe", never "En". Only a placeholder
// until the first scan adopts the site's own name.
const GENERIC_SUBDOMAINS = new Set(['www', 'en', 'uk', 'us', 'eu', 'de', 'fr', 'es', 'it', 'nl', 'dk', 'se', 'no', 'shop', 'store', 'int', 'intl', 'global', 'world', 'row', 'com', 'gb', 'au', 'ca', 'ie', 'jp', 'ch', 'at', 'be', 'pl', 'pt'])
export function provisionalNameFromUrl(base: string): string {
  const labels = new URL(base).hostname.toLowerCase().split('.')
  const label = labels.find((l) => !GENERIC_SUBDOMAINS.has(l)) ?? labels[0]
  return label.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

// After a scan we know what the brand calls itself (Shopify vendor mode, or
// JSON-LD brand / og:site_name on the browser route). If the watchlist name is
// still an auto-generated provisional, adopt the real name — and repair the
// linked brand row: rename it if it was auto-created, or re-link to an
// existing brand of that name (moving queue/item rows off the orphan).
// A label the products carry is only the brand's name when it matches the
// shop's own address. Product labels are often initials ("GD" on
// gerarddarel.com, "LM WOMEN" on louisemisha.com), a section ("Woman" on
// palomawool.com), a season ("STAUD FALL 2026") or, at a multi-brand shop,
// someone else entirely ("Christian Dior" on sprl.shop). Season words come off
// first; then the folded label and the folded domain must contain one another.
const SEASON_WORDS_RE = /\b(?:pre[-\s]?fall|fall|spring|summer|winter|autumn|resort|cruise|holiday|collection|ss|aw|fw|pf)\s*'?\d{2,4}\b|\b(?:19|20)\d{2}\b|\b(?:pre[-\s]?fall|resort|cruise)\b/gi
export function brandNameFromLabel(label: string | null | undefined, baseUrl: string): string | null {
  const cleaned = String(label ?? '').replace(SEASON_WORDS_RE, ' ').replace(/\s{2,}/g, ' ').replace(/[\s\-–|·]+$/, '').trim()
  if (!cleaned) return null
  const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[&+]/g, 'and').replace(/[^a-z0-9]/g, '')
  const name = fold(cleaned)
  const host = new URL(baseUrl).hostname.toLowerCase().split('.').filter((l) => !GENERIC_SUBDOMAINS.has(l))
  const domain = fold(host[0] ?? '')
  if (name.length < 3 || domain.length < 3) return null
  return domain.includes(name) || name.includes(domain) ? cleaned : null
}

async function adoptRealBrandName(
  admin: any, watched: WatchedBrandRow, candidate: string | null | undefined,
): Promise<{ name: string; brand_id: string | null }> {
  const current = { name: watched.name, brand_id: watched.brand_id }
  const clean = brandNameFromLabel(candidate, watched.base_url) ?? ''
  if (!clean || clean.toLowerCase() === watched.name.toLowerCase()) return current
  const autoNames = new Set([
    provisionalNameFromUrl(watched.base_url).toLowerCase(),
    new URL(watched.base_url).hostname.replace(/^www\./, '').split('.')[0].replace(/-/g, ' ').toLowerCase(),
  ])
  // Exactly the placeholder, case included: a name she typed that differs only
  // in case ("SPRL" for sprl.shop's "Sprl") is hers. Compared loosely, SPRL — a
  // multi-brand shop — was renamed after its first piece's label, Christian Dior.
  const exactAuto = new Set([provisionalNameFromUrl(watched.base_url), new URL(watched.base_url).hostname.replace(/^www\./, '').split('.')[0].replace(/-/g, ' ')])
  if (!exactAuto.has(watched.name)) return current // hand-edited — respect it

  await admin.from('watched_brand').update({ name: clean }).eq('watched_brand_id', watched.watched_brand_id)
  if (!watched.brand_id) return { name: clean, brand_id: null }

  const { data: existing } = await admin.from('brand').select('brand_id').ilike('name', clean).limit(1)
  const target = (existing ?? [])[0]
  if (target && target.brand_id !== watched.brand_id) {
    // an established brand already exists — re-link and move rows off the orphan
    await admin.from('watched_brand').update({ brand_id: target.brand_id }).eq('watched_brand_id', watched.watched_brand_id)
    await admin.from('brand_watch_queue').update({ brand_id: target.brand_id }).eq('brand_id', watched.brand_id)
    await admin.from('item').update({ brand_id: target.brand_id }).eq('brand_id', watched.brand_id)
    return { name: clean, brand_id: target.brand_id }
  }
  const { data: linked } = await admin.from('brand').select('name').eq('brand_id', watched.brand_id).single()
  if (linked && autoNames.has(String(linked.name).toLowerCase())) {
    await admin.from('brand').update({ name: clean }).eq('brand_id', watched.brand_id)
  }
  return { name: clean, brand_id: watched.brand_id }
}

export function vendorMode(products: ScannedProduct[]): string | null {
  const counts = new Map<string, { n: number; name: string }>()
  for (const p of products) {
    const v = (p.vendor ?? '').trim()
    if (!v) continue
    const k = v.toLowerCase()
    const c = counts.get(k) ?? { n: 0, name: v }
    c.n++
    counts.set(k, c)
  }
  let best: { n: number; name: string } | null = null
  const all = Array.from(counts.values())
  for (const c of all) if (!best || c.n > best.n) best = c
  return best?.name ?? null
}

export function normaliseBaseUrl(url: string): string | null {
  let u = (url ?? '').trim()
  if (!u) return null
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u
  try { return new URL(u).origin } catch { return null }
}

/** One product as a Shopify shop lists it, read into MYRA's own terms. */
export function readShopProduct(baseUrl: string, p: any): ScannedProduct {
  let price: number | null = null
  for (const v of p.variants ?? []) {
    const vp = parseFloat(v.price)
    if (!isNaN(vp) && (price === null || vp < price)) price = vp
  }
  const tags: string[] = Array.isArray(p.tags) ? p.tags : String(p.tags ?? '').split(',').map((s: string) => s.trim()).filter(Boolean)
  const bodyText = String(p.body_html ?? '').replace(/<[^>]*>/g, ' ')
  const optionColours = ((p.options ?? []) as any[])
    .filter((o) => /colou?r/i.test(String(o?.name ?? '')))
    .flatMap((o) => (o?.values ?? []).map((v: unknown) => String(v)))
  return classifyAndScore({
    id: p.id, handle: p.handle, title: p.title ?? '', vendor: p.vendor ?? '',
    product_type: p.product_type ?? '', tags,
    url: `${baseUrl}/products/${p.handle}`, price,
    published_at: p.published_at ?? p.created_at ?? null,
    images: (p.images ?? []).map((i: any) => i?.src).filter(Boolean).slice(0, 8),
    variants: p.variants ?? [], bodyText, optionColours,
  })
}

// Fetch the whole catalogue, 250 products a page. Throws with a readable
// message when the store isn't Shopify or the feed is blocked.
export async function fetchCatalogue(baseUrl: string): Promise<ScannedProduct[]> {
  const out: ScannedProduct[] = []
  for (let page = 1; page <= 40; page++) {
    const res = await fetch(`${baseUrl}/products.json?limit=250&page=${page}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) MYRA-BrandWatch/1.0', Accept: 'application/json' },
      cache: 'no-store',
    })
    if (!res.ok) {
      if (page === 1) throw new Error(`${baseUrl} returned HTTP ${res.status} for /products.json — not a Shopify store, or the feed is blocked`)
      break
    }
    let batch: any[]
    try { batch = (await res.json())?.products ?? [] }
    catch {
      if (page === 1) throw new Error(`${baseUrl} answered /products.json with something that isn't JSON — not Shopify, or blocked`)
      break
    }
    for (const p of batch) out.push(readShopProduct(baseUrl, p))
    if (batch.length < 250) break
  }
  if (!out.length) throw new Error(`no products found at ${baseUrl}/products.json`)
  // What the shop hangs in its Men section is menswear, whatever the piece says of itself.
  const mens = await fetchMensHandles(baseUrl)
  if (mens) for (const p of out) if (mens.has(p.handle)) p.menswear = true
  return out
}

/**
 * Menswear that reached the library before the scan could tell: archived, so nothing composes or
 * shows it, and no later scan brings it back. Her owned clothes are never touched. A read that
 * calls most of a shop menswear is a misread, and changes nothing.
 */
export async function retireMenswear(admin: any, products: ScannedProduct[]): Promise<number> {
  const his = products.filter((p) => p.menswear)
  if (!his.length || his.length > products.length * 0.7) return 0
  let retired = 0
  for (let i = 0; i < his.length; i += 60) {
    const ids = his.slice(i, i + 60).map((p) => p.shopifyProductId), urls = his.slice(i, i + 60).map((p) => p.url)
    for (const [col, values] of [['shopify_product_id', ids], ['retailer_url', urls]] as const) {
      const { data, error } = await admin.from('item').update({ status: 'archived' }).in(col, values).eq('ownership', 'retail').in('status', ['draft', 'ready', 'live', 'out_of_stock']).select('item_id')
      if (error) throw new Error(`menswear: ${error.message}`)
      retired += (data ?? []).length
      await admin.from('brand_watch_queue').update({ status: 'skipped', decided_at: new Date().toISOString() }).in(col, values).eq('status', 'queued')
    }
  }
  if (retired) console.log(`[brand-watch] ${retired} men's pieces archived (${his[0].url})`)
  return retired
}

// ---------------------------------------------------------------- queueing

/**
 * Brand identity survives formatting: "By Malene Birger", "bymalenebirger" and
 * "BY MALENE BIRGER" are one brand. Auto-created brand rows have split on
 * exactly this — a domain-derived name next to a display name — and a split
 * brand BLINDS the queue dedupe, which is brand-scoped: her Adrienna blazer
 * sat in the library under one row while the scan re-queued it under the other.
 */
export function foldBrandName(name: string | null | undefined): string {
  return String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Every brand row that is, by folded name, the same brand. */
async function siblingBrandIds(admin: ReturnType<typeof createAdminClient>, brandId: string): Promise<string[]> {
  const { data: rows } = await (admin as any).from('brand').select('brand_id, name')
  const me = ((rows ?? []) as any[]).find((r) => r.brand_id === brandId)
  if (!me) return [brandId]
  const key = foldBrandName(me.name)
  return ((rows ?? []) as any[]).filter((r) => foldBrandName(r.name) === key).map((r) => r.brand_id)
}

export async function resolveBrandId(admin: ReturnType<typeof createAdminClient>, name: string): Promise<string> {
  const clean = name.trim()
  // Fold-compare against every brand, not ilike — spacing and casing variants
  // must resolve to the same row or the library splits.
  const { data: all } = await (admin as any).from('brand').select('brand_id, name')
  const match = ((all ?? []) as any[]).find((r) => foldBrandName(r.name) === foldBrandName(clean))
  if (match) return match.brand_id
  const { data: created } = await admin
    .from('brand')
    .insert([{ name: clean, price_tier: 3, era_orientation: 3, aesthetic_output: 3, cultural_legibility: 3, creative_behaviour: 3 }] as any)
    .select('brand_id')
    .single()
  return (created as any).brand_id
}

export function urlSlug(url: string | null): string | null {
  if (!url) return null
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean).pop()
    return seg ? seg.toLowerCase() : null
  } catch { return null }
}

export function normName(name: string | null): string | null {
  if (!name) return null
  const words = name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).sort()
  return words.length ? words.join(' ') : null
}

// names maps a normalised product name to the colour families already owned in
// it — so a NEW colourway of an owned piece still comes through, while the same
// colourway under a differently-formatted name is caught as a duplicate.
export interface KnownKeys { pids: Set<string>; urls: Set<string>; slugs: Set<string>; names: Map<string, Set<string>> }

export function isKnown(
  k: KnownKeys,
  p: { pid?: string | null; url?: string | null; name?: string | null; colour?: string | null },
): boolean {
  if (p.pid && k.pids.has(String(p.pid))) return true
  if (p.url && k.urls.has(p.url.split('?')[0])) return true
  const slug = urlSlug(p.url ?? null)
  if (slug && k.slugs.has(slug)) return true
  const n = normName(p.name ?? null)
  if (n) {
    const colours = k.names.get(n)
    // Unknown colour on either side → assume duplicate rather than risk one.
    if (colours && (!p.colour || colours.has(p.colour) || colours.has(''))) return true
  }
  return false
}

// All dedupe keys already present for one brand, across the item library and
// the brand-watch queue (any status — skipped stays skipped).
export async function fetchKnownForBrand(
  admin: ReturnType<typeof createAdminClient>,
  brandId: string,
): Promise<KnownKeys> {
  const k: KnownKeys = { pids: new Set(), urls: new Set(), slugs: new Set(), names: new Map() }
  // A split brand (name variants across rows) must not blind the dedupe.
  const brandIds = await siblingBrandIds(admin, brandId)
  for (const table of ['item', 'brand_watch_queue']) {
    for (let from = 0; ; from += 1000) {
      const { data } = await (admin as any)
        .from(table)
        .select('shopify_product_id, retailer_url, product_name, colour_family')
        .in('brand_id', brandIds)
        .order(table === 'item' ? 'item_id' : 'queue_id')
        .range(from, from + 999)
      for (const r of data ?? []) {
        if (r.shopify_product_id != null) k.pids.add(String(r.shopify_product_id))
        if (r.retailer_url) {
          // Affiliate links carry ?cjevent=…&utm_… — the same page must match.
          k.urls.add(r.retailer_url.split('?')[0])
          const slug = urlSlug(r.retailer_url)
          if (slug) k.slugs.add(slug)
        }
        const n = normName(r.product_name)
        if (n) {
          const set = k.names.get(n) ?? new Set<string>()
          set.add(r.colour_family ?? '')
          k.names.set(n, set)
        }
      }
      if (!data || data.length < 1000) break
    }
  }
  return k
}

function isGbpStore(baseUrl: string): boolean {
  return /\.uk(\/|$)/.test(baseUrl) || /\.co\.uk/.test(baseUrl)
}

/**
 * The currency a store actually prices in. /products.json never says, so a
 * Danish store's "2200" was stored as a bare number with no currency and read
 * as £2200 in the queue — OpéraSPORT prices in DKK, where 2200 is about £250.
 *
 * Shopify's /cart.js reports the storefront's active currency; the .uk domain
 * check is the fallback, and an unknown currency stays null rather than being
 * guessed as GBP.
 */
export async function detectStoreCurrency(baseUrl: string): Promise<string | null> {
  try {
    const res = await fetch(`${baseUrl}/cart.js`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) MYRA-BrandWatch/1.0', Accept: 'application/json' },
      cache: 'no-store',
    })
    if (res.ok) {
      const cur = (await res.json())?.currency
      if (typeof cur === 'string' && /^[A-Z]{3}$/.test(cur)) return cur
    }
  } catch { /* fall through to the domain heuristic */ }
  return isGbpStore(baseUrl) ? 'GBP' : null
}

// Insert scanned products into the brand_watch_queue for review. NOT the item
// table — only a KEEP decision creates a library item; skips stay here as
// decisions so the piece never resurfaces and never touches the library.
// Dedupes against the queue (any status) and existing library items by
// shopify_product_id, then retailer_url.
//
// Two pieces of season handling happen here, and this is the only place they
// need to, because every scan route ends up in this function:
//
//   * a piece from the season on its way out is NOT queued. Chloe's rule, and
//     the reason is stock, not taste: a summer dress queued in September will be
//     destocked before anyone buys it, so queueing it is wasted review. Future
//     dated collections and explicit pre-orders remain eligible.
//   * new-in pieces are marked, so the queue can lead with them when they are
//     otherwise in the current or future season.
//
// `signals` is null when the shop could not be asked (not Shopify, blocked, no
// collections). Null must not be read as "nothing is new in" — it means we do
// not know, so no piece is exempted by it, and no piece is placed by a season
// collection. A piece whose season is unknown still queues: an unplaced piece is
// not evidence of the wrong season.
/**
 * The pieces whose own words name nothing get one cheap vision read, for the
 * same reason the gender check exists: where the text is silent, the picture is
 * the only evidence. AFLALO states no product_type at all and sells "Racquet
 * String" bracelets — jewellery made from tennis string — so no rule can read
 * them, and an untyped row can never be kept: those pieces sat in the queue
 * while ACCEPT did nothing at all.
 *
 * Only pieces already being queued are read, only where the text gave nothing,
 * and an answer outside the taxonomy counts as no answer. Unlike the gender
 * pass this never fails a scan: an unreadable piece stays untyped and waits for
 * her, which is exactly where it was before.
 */
async function applyVisionItemType(products: ScannedProduct[]): Promise<number> {
  const needs = products.filter((p) => !p.itemType && p.images[0])
  if (!needs.length) return 0

  const verdicts: Array<{ itemType: string | null; error?: string }> = []
  const CONC = 6
  for (let i = 0; i < needs.length; i += CONC) {
    verdicts.push(...await Promise.all(needs.slice(i, i + CONC).map((p) => classifyItemTypeFromImage(p.images[0]))))
  }

  // A pass that is broadly broken is not evidence about a garment. It fills
  // nothing and says so, rather than reading a catalogue as jewellery.
  const infraFailed = verdicts.filter((v) => v.error).length
  if (verdicts.length && infraFailed / verdicts.length > 0.25) {
    console.warn(`[brand-watch] item type read failed for ${infraFailed} of ${verdicts.length} pieces (${verdicts.find((v) => v.error)?.error ?? 'unknown'}) — leaving them untyped`)
    return 0
  }

  let filled = 0
  needs.forEach((p, i) => {
    const t = verdicts[i]?.itemType
    if (t) { p.itemType = t; filled++ }
  })
  if (filled) console.log(`[brand-watch] ${filled} of ${needs.length} untyped pieces named from their image`)
  return filled
}

async function queueProducts(
  admin: ReturnType<typeof createAdminClient>,
  watched: WatchedBrandRow,
  products: ScannedProduct[],
  signals: ShopSignals | null = null,
): Promise<{ queued: number; skippedSeason: number }> {
  if (!products.length) return { queued: 0, skippedSeason: 0 }
  // Name the pieces whose own words could not, before their rows are written.
  await applyVisionItemType(products)
  const brandId = watched.brand_id ?? (await resolveBrandId(admin, watched.name))
  if (!watched.brand_id) {
    await (admin as any).from('watched_brand').update({ brand_id: brandId } as any).eq('watched_brand_id', watched.watched_brand_id)
  }

  // Everything already known for this brand — library items (manual adds
  // included) and queue rows in any state. Matched four ways so a piece added
  // by hand from a different storefront domain still counts as "already have":
  // shopify_product_id, exact URL, the URL's product slug (colourway-precise,
  // identical across Shopify domains), and the normalised product name
  // ("TOP DOUNA" = "Douna Top" — safe because it's scoped to one brand).
  const known = await fetchKnownForBrand(admin, brandId)

  // The store's real currency, not a guess from the domain.
  const storeCurrency = await detectStoreCurrency(watched.base_url)
  const isNewIn = (p: ScannedProduct) => signals !== null && signals.newIn !== null && signals.newIn.has(p.handle)
  let skippedSeason = 0
  const rows = products
    .filter((p) => !isKnown(known, { pid: p.shopifyProductId, url: p.url, name: p.title, colour: p.colourFamily }))
    // No picture, no piece. A browser-read shop hands back its own category
    // pages as links too ("The Icon Edit", "Women's Designer Shoes") — 330 of
    // them sat in the queue as blank cards, and some were kept into the library.
    .filter((p) => !!p.images[0])
    // Not worth reviewing: last season's stock, and not something the shop has
    // just put out. That is the opposite season AND anything the shop filed under
    // a season already gone by — a piece tagged AW25 is last autumn's stock, and
    // queueing it in AW26 is the same wasted review as queueing summer. Unknown
    // season and unknown date both pass, and this reads the same season that gets
    // written, so the queue can never hold a piece this test rejected.
    .filter((p) => {
      const sf = seasonFields(p, signals?.seasonByHandle, signals?.preOrderByHandle)
      if (inCurrentSeason(sf.season, sf.season_code)) return true
      skippedSeason++
      return false
    })
    .map((p) => ({
      watched_brand_id: watched.watched_brand_id,
      brand_id: brandId,
      shopify_product_id: p.shopifyProductId,
      shopify_handle: p.handle,
      product_name: p.title,
      retailer_url: p.url,
      image_url: p.images[0] ?? '',
      price: p.price != null ? String(p.price) : null,
      currency: p.currency ?? storeCurrency,
      // Converted at queue time so every price in the queue is comparable.
      price_gbp: toGbpAmount(p.price, p.currency ?? storeCurrency),
      // null = the scan could not name the piece. It is honest in the queue,
      // and the keep flow reads the name itself before giving up — a piece it
      // still cannot name stays in the queue rather than being filed as the
      // wrong thing.
      item_type: p.itemType,
      colour_family: p.colourFamily,
      material_category: p.materialCategory,
      material_primary: p.materialPrimary,
      stock_status: p.stockStatus,
      stock_sizes: p.sizesInStock,
      ...seasonFields(p, signals?.seasonByHandle),
      new_in: isNewIn(p),
      discovery_score: p.score,
      discovered_at: new Date().toISOString(),
      admin_notes: `Brand Watch ${p.score > 0 ? '+' : ''}${p.score}${p.reasons.length ? ` (${p.reasons.join(', ')})` : ''} — score the 1–5 dimensions before READY.`,
    }))

  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100)
    let { error } = await (admin as any).from('brand_watch_queue').insert(chunk as any)
    // Pre-0073 the season columns are not there yet: queue without them.
    if (error && /season/.test(error.message)) {
      ;({ error } = await (admin as any).from('brand_watch_queue').insert(chunk.map(({ season: _s, season_code: _c, ...r }) => r) as any))
    }
    // Pre-0076 the new_in column is not there yet: queue without it.
    if (error && /new_in/.test(error.message)) {
      ;({ error } = await (admin as any).from('brand_watch_queue').insert(chunk.map(({ new_in: _n, ...r }) => r) as any))
    }
    if (error) throw new Error(`queue insert failed: ${error.message}`)
  }
  return { queued: rows.length, skippedSeason }
}

/** The season a scanned piece belongs to, from the shop's own collections, tags, kind and material. */
function seasonFields(
  p: ScannedProduct,
  seasonByHandle?: SeasonByHandle | null,
  preOrderByHandle?: Set<string> | null,
): { season: Season | null; season_code: string | null } {
  const fromShop = seasonByHandle?.get(p.handle) ?? null
  const r = seasonOf({
    tags: p.tags, title: p.title, productType: p.productType, itemType: p.itemType,
    materialCategory: p.materialCategory, materialPrimary: p.materialPrimary,
    collectionSeason: fromShop?.season ?? null,
    collectionCode: fromShop?.code ?? null,
    preOrder: preOrderByHandle?.has(p.handle) ?? false,
  })
  return { season: r.season, season_code: r.code }
}

// Forget product ids so a later check treats them as new again — used for
// on-taste pieces held back for stock, including ones seen by earlier scans.
async function unmarkSeen(
  admin: ReturnType<typeof createAdminClient>,
  watchedBrandId: string,
  ids: string[],
): Promise<void> {
  for (let i = 0; i < ids.length; i += 200) {
    await (admin as any)
      .from('brand_watch_seen')
      .delete()
      .eq('watched_brand_id', watchedBrandId)
      .in('shopify_product_id', ids.slice(i, i + 200))
  }
}

async function markSeen(
  admin: ReturnType<typeof createAdminClient>,
  watchedBrandId: string,
  products: ScannedProduct[],
): Promise<void> {
  const rows = products.map((p) => ({ watched_brand_id: watchedBrandId, shopify_product_id: p.shopifyProductId }))
  for (let i = 0; i < rows.length; i += 500) {
    await (admin as any)
      .from('brand_watch_seen')
      .upsert(rows.slice(i, i + 500) as any, { onConflict: 'watched_brand_id,shopify_product_id', ignoreDuplicates: true })
  }
}

// ---------------------------------------------------------------- scan-time learning
// The same keep/skip model that re-ranks the review queue also gates what a
// scan queues: a piece the model is confident you'd skip (delta ≤ −2, 15+
// decisions) is suppressed at scan time. Suppressed pieces are NOT marked
// seen — every later scan re-evaluates them against the CURRENT model, so a
// shift in your taste lets them through. Cross-brand by design: decisions on
// one site inform scans of every other site.
async function loadLearnedSkipper(admin: any): Promise<(p: ScannedProduct, brandName: string) => LearnedVerdict> {
  const none: LearnedVerdict = { delta: 0, reasons: '', predictedSkip: false, kindKeeps: 0, kindSkips: 0 }
  const rows: any[] = []
  // skip_reason arrives with migration 0055; read without it until then.
  const read = async (cols: string) => {
    rows.length = 0
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin
        .from('brand_watch_queue').select(cols)
        .in('status', ['kept', 'skipped']).order('queue_id').range(from, from + 999)
      if (error) return error
      rows.push(...(data ?? []))
      if (!data || data.length < 1000) break
    }
    return null
  }
  try {
    const base = 'product_name, item_type, colour_family, material_category, price, price_gbp, status, brand:brand_id(name)'
    if (await read(`${base}, skip_reason`)) {
      if (await read(base)) return () => none
    }
  } catch { return () => none }
  const decided: DecidedRow[] = rows.map((r) => ({
    kept: r.status === 'kept',
    brandName: r.brand?.name ?? null,
    productName: r.product_name,
    itemType: r.item_type,
    colourFamily: r.colour_family,
    materialCategory: r.material_category,
    price: r.price,
    priceGbp: r.price_gbp != null ? Number(r.price_gbp) : null,
    skipReason: r.skip_reason ?? null,
  }))
  const learn = buildLearning(decided)
  return (p, brandName) => learn({
    brandName,
    productName: p.title,
    itemType: p.itemType,
    colourFamily: p.colourFamily,
    materialCategory: p.materialCategory,
    price: p.price != null ? String(p.price) : null,
    priceGbp: toGbpAmount(p.price, p.currency ?? null),
  })
}

/** Most a learned keep history can lift a piece's score at scan time. */
const LEARNED_LIFT_CAP = 2

/**
 * What her keeps say lifts a piece's score, so a piece like the ones she keeps
 * can clear the brand's min score. Only lifts — a negative verdict keeps its
 * existing, capped veto below. Recorded in the piece's reasons.
 *
 * `delta` is log-odds above her base keep rate, so 0 is an ordinary piece and
 * only a genuinely better-than-average one is lifted. It used to be a clamped
 * sum whose median was the maximum, which meant this handed nearly every piece
 * the full +2 and lifted the whole catalogue rather than picking anything out.
 */
function applyLearnedLift(products: ScannedProduct[], learned: (p: ScannedProduct, brandName: string) => LearnedVerdict, brandName: string): void {
  for (const p of products) {
    const v = learned(p, brandName)
    if (v.delta <= 0) continue
    const lift = Math.min(LEARNED_LIFT_CAP, Math.round(v.delta * 10) / 10)
    p.score += lift
    p.reasons.push(`+${lift} learned from your keeps (${v.reasons})`)
  }
}

/** Why a scanned product can never go on the site, or null. */
export function houseBanFor(p: ScannedProduct): string | null {
  return houseBanOf({ title: p.title, productType: p.productType, optionColours: p.optionColours, materialPrimary: p.materialPrimary, itemType: p.itemType })
}

// ---------------------------------------------------------------- stock refresh

// The catalogue scan carries live availability for every product, so each run
// also refreshes stock on the library items we already have for this brand
// (matched by shopify_product_id) and counts restocks: out_of_stock → back in.
// Only the stock_* fields are written — item.status transitions stay with the
// stock sentinel, which already handles oos_strikes / status_before_oos.
/**
 * The queue's stock was read on the day a piece was found. Every scan reads the
 * catalogue again, so queued rows take today's stock too — a card no longer
 * says LOW STOCK for a piece that sold out a fortnight ago.
 */
async function refreshQueueStock(admin: ReturnType<typeof createAdminClient>, products: ScannedProduct[]): Promise<number> {
  const byPid = new Map(products.map((p) => [p.shopifyProductId, p]))
  const pids = Array.from(byPid.keys())
  let changed = 0
  for (let i = 0; i < pids.length; i += 100) {
    const chunk = pids.slice(i, i + 100)
    let { data: rows } = await (admin as any)
      .from('brand_watch_queue').select('queue_id, shopify_product_id, stock_status, season, season_code')
      .eq('status', 'queued').in('shopify_product_id', chunk)
    // Pre-0073: no season columns yet.
    if (!rows) rows = (await (admin as any).from('brand_watch_queue').select('queue_id, shopify_product_id, stock_status').eq('status', 'queued').in('shopify_product_id', chunk)).data
    for (const r of rows ?? []) {
      const p = byPid.get(String(r.shopify_product_id))
      if (!p) continue
      const sf = seasonFields(p)
      const stockChanged = r.stock_status !== p.stockStatus
      const seasonChanged = 'season' in r && (r.season !== sf.season || r.season_code !== sf.season_code)
      if (!stockChanged && !seasonChanged) continue
      await (admin as any).from('brand_watch_queue')
        .update({ stock_status: p.stockStatus, stock_sizes: p.sizesInStock, ...('season' in r ? sf : {}) } as any)
        .eq('queue_id', r.queue_id)
      changed++
    }
  }
  return changed
}

async function refreshBrandStock(
  admin: ReturnType<typeof createAdminClient>,
  products: ScannedProduct[],
): Promise<number> {
  const byPid = new Map(products.map((p) => [p.shopifyProductId, p]))
  const pids = Array.from(byPid.keys())
  let restocked = 0
  for (let i = 0; i < pids.length; i += 100) {
    const chunk = pids.slice(i, i + 100)
    const { data: rows } = await (admin as any)
      .from('item')
      .select('item_id, shopify_product_id, stock_status')
      .in('shopify_product_id', chunk)
    for (const r of rows ?? []) {
      const p = byPid.get(String(r.shopify_product_id))
      if (!p || r.stock_status === p.stockStatus) continue
      if (r.stock_status === 'out_of_stock' && p.stockStatus !== 'out_of_stock') restocked++
      await (admin as any)
        .from('item')
        .update({
          stock_status: p.stockStatus,
          stock_sizes: p.sizesInStock,
          stock_checked_at: new Date().toISOString(),
          available: p.stockStatus !== 'out_of_stock',
          stock_signal: 'brand_watch',
        } as any)
        .eq('item_id', r.item_id)
    }
  }
  return restocked
}

// ---------------------------------------------------------------- entry points

/**
 * What may enter the queue by stock state. In stock, obviously. LOW stock is
 * buyable right now — holding it for the restock cycle meant never seeing it.
 * And an unavailable piece PUBLISHED in the last 60 days reads as COMING SOON
 * on a live storefront — the most valuable moment to see it (the Goldie boots
 * scored a perfect 7 and were silently held for being pre-launch). Only old
 * unavailable stock stays held for restock. The queue card badges the state.
 */
function queueableStock(p: ScannedProduct): boolean {
  if (p.stockStatus === 'in_stock' || p.stockStatus === 'low_stock') return true
  return isRecent(p, HOUSE_STYLE.newDays)
}

function isRecent(p: ScannedProduct, days: number): boolean {
  if (!p.publishedAt) return false
  return Date.now() - Date.parse(p.publishedAt) < days * 86_400_000
}

/**
 * A mirror-fed brand has nothing to scan. Every scan entry point answers with
 * this rather than throwing, so the weekly run, CHECK NOW and FULL SCAN all
 * say the same true thing instead of reporting a failure she cannot fix.
 */
/**
 * A mirror brand's scan. The cloud read (Browserbase, lib/brand-watch-browserbase)
 * is on its own branch; until it lands, the honest "fed by the Mirror" answer.
 */
async function mirrorBrandScan(watched: WatchedBrandRow): Promise<BrandCheckResult> {
  return mirrorFedResult(watched)
}

export function mirrorFedResult(watched: WatchedBrandRow): BrandCheckResult {
  return {
    name: watched.name, scanned: 0, newProducts: 0, queued: 0, belowScore: 0,
    skippedStock: 0, suppressedByLearning: 0, restocked: 0,
    note: 'fed by the Mirror — this shop cannot be read from a server, so its pieces arrive as you browse it',
  }
}

// Add a brand: scan, queue only the last 60 days of on-taste pieces (so a
// 2,000-product back catalogue doesn't land at once), mark everything seen.
export async function baselineBrand(watched: WatchedBrandRow): Promise<BrandCheckResult> {
  if (watched.platform === 'mirror') return mirrorBrandScan(watched)
  if (watched.platform === 'browser') return browserScanAndQueue(watched, 'watch')
  return scanAndQueue(watched, (p) => p.score >= watched.min_score && isRecent(p, HOUSE_STYLE.newDays))
}

// Onboard a brand: queue every on-taste piece in the catalogue regardless of
// publish date. The threshold is the brand's min_score — lower it and run
// again to pull in the next band down (already-queued pieces are deduped).
export async function onboardBrand(watched: WatchedBrandRow): Promise<BrandCheckResult> {
  if (watched.platform === 'mirror') return mirrorBrandScan(watched)
  if (watched.platform === 'browser') return browserScanAndQueue(watched, 'scan')
  return scanAndQueue(watched, (p) => p.score >= watched.min_score)
}

/**
 * Record colour names the lexicon couldn't read. Never throws and never blocks
 * a scan — this turns "some pieces score low" into a ranked list of exactly
 * which names to teach it next.
 */
async function logUnresolvedColours(
  admin: ReturnType<typeof createAdminClient>,
  brandName: string,
  products: ScannedProduct[],
): Promise<void> {
  try {
    const counts = new Map<string, { n: number; sample: string }>()
    for (const p of products) {
      if (p.colourFamily) continue
      for (const raw of p.optionColours ?? []) {
        const name = String(raw).trim()
        if (!name || name.length > 40) continue
        const cur = counts.get(name) ?? { n: 0, sample: p.title }
        cur.n++
        counts.set(name, cur)
      }
    }
    if (!counts.size) return
    const names = Array.from(counts.keys())
    const { data: existing } = await (admin as any)
      .from('unresolved_colour').select('name, seen_count, brands').in('name', names)
    const prev = new Map(((existing ?? []) as any[]).map((r) => [r.name, r]))
    const rows = Array.from(counts.entries()).map(([name, info]) => {
      const before = prev.get(name) as any
      return {
        name,
        seen_count: (before?.seen_count ?? 0) + info.n,
        brands: Array.from(new Set([...(before?.brands ?? []), brandName])),
        sample_product: info.sample,
        last_seen: new Date().toISOString(),
      }
    })
    for (let i = 0; i < rows.length; i += 100) {
      await (admin as any).from('unresolved_colour').upsert(rows.slice(i, i + 100), { onConflict: 'name' })
    }
  } catch (err) {
    console.error('[logUnresolvedColours]', err)
  }
}

async function scanAndQueue(
  watchedIn: WatchedBrandRow,
  wanted: (p: ScannedProduct) => boolean,
): Promise<BrandCheckResult> {
  const admin = createAdminClient()
  const products = await fetchCatalogue(watchedIn.base_url)
  const adopted = await adoptRealBrandName(admin as any, watchedIn, vendorMode(products))
  const watched = { ...watchedIn, ...adopted }
  const visionColours = await applyVisionColour(products, watched.min_score)
  const learned = await loadLearnedSkipper(admin as any)
  applyLearnedLift(products, learned, watched.name)
  // House bans (fuchsia, activewear, leopard, polka dot) never reach the queue.
  const fashion = products.filter((p) => !p.nonFashion && !p.menswear && !houseBanFor(p))
  const onTaste = fashion.filter(wanted)
  // Low or out of stock isn't worth adding — it gets another chance on a
  // later check if it restocks (queueing only marks items, not seen state).
  const inStock = onTaste.filter((p) => queueableStock(p))
  // MYRA is womenswear only, and most Shopify feeds say the gender in a product
  // type, tag or handle — read for free above. Some say it NOWHERE: Phoebe Philo
  // tags everything with internal merchandising codes (A_Collection, PC_B, DTC),
  // names its collections by garment (shirts-tops, trousers), and states no
  // gender on the product page either, so its menswear reached the queue with
  // nothing to stop it. For those the image is the only evidence.
  //
  // Run on the pieces that would otherwise be QUEUED, not the whole catalogue:
  // that is the only point where the answer changes anything, and it keeps the
  // cost to the queue rather than to several hundred products a brand.
  let visionGender = 0
  let genderNote: string | undefined
  try {
    visionGender = await applyVisionGender(inStock)
  } catch (e) {
    // A vision outage must not stop the scan. Most brands state their gender in
    // the feed, so this leaves only the quiet ones unchecked — and their pieces
    // still reach the queue for review, rather than the whole brand failing.
    genderNote = genderSkipNote(e)
  }
  const womens = inStock.filter((p) => !p.menswear)
  const shouldSuppress = (p: ScannedProduct, brandName: string) => learned(p, brandName).predictedSkip
  // The learned skipper may thin the queue, but it may not VETO the house
  // style: scan-time suppression removes a piece invisibly (unlike the queue's
  // predicted-skip toggle, which only hides), and it was swallowing 7-score
  // pieces on generic tokens — 'wide' and 'light' learned negative from bag
  // skips took out a wide-leg jean. Anything two points clear of the brand's
  // min score always queues; the queue-time learning can still fold it away.
  const vetoed = (p: ScannedProduct) => shouldSuppress(p, watched.name) && p.score < watched.min_score + 2
  const candidates = womens.filter((p) => !vetoed(p))
  const suppressed = new Set(womens.filter((p) => vetoed(p)).map((p) => p.shopifyProductId))
  const signals = await fetchShopSignals(watched.base_url)
  const { queued, skippedSeason } = await queueProducts(admin, watched, candidates, signals)
  await logUnresolvedColours(admin, watched.name, fashion)
  const restocked = await refreshBrandStock(admin, products)
  await refreshQueueStock(admin, products)
  // Stock-held and learning-suppressed pieces are NOT marked seen — later
  // scans re-evaluate them (restock lets one through; a taste shift lets the
  // other through).
  const stockHeld = new Set(
    fashion.filter((p) => p.score >= watched.min_score && p.stockStatus !== 'in_stock').map((p) => p.shopifyProductId),
  )
  const held = new Set([...Array.from(stockHeld), ...Array.from(suppressed)])
  await unmarkSeen(admin, watched.watched_brand_id, Array.from(held))
  await markSeen(admin, watched.watched_brand_id, products.filter((p) => !held.has(p.shopifyProductId)))
  await (admin as any)
    .from('watched_brand')
    .update({ last_checked_at: new Date().toISOString(), last_new_count: queued } as any)
    .eq('watched_brand_id', watched.watched_brand_id)
  const diagnostic = scanDiagnostic(fashion, watched.min_score, queued)
  return {
    name: watched.name, scanned: products.length, newProducts: onTaste.length,
    queued, belowScore: fashion.length - onTaste.length,
    skippedStock: stockHeld.size, suppressedByLearning: suppressed.size, restocked, visionColours,
    skippedSeason, menswearRead: visionGender,
    note: [diagnostic, genderNote].filter(Boolean).join(' · ') || undefined,
  }
}

// ── browser route (non-Shopify stores) ──────────────────────────────────────
// Sitemap discovery + per-page JSON-LD, in resumable chunks. Progress lives in
// watched_brand.scan_state — the scan runs server-side to completion whether
// or not the admin page stays open, and a re-run continues where it stopped
// because every evaluated page is in brand_watch_seen.
// mode 'watch': baseline only — mark every discovered product URL seen, queue
// nothing (no publish dates exist off-Shopify, so "last 60 days" has no
// meaning; new drops queue from the next check onward).
// mode 'scan': fetch unseen pages, queue on-taste in-stock pieces.
// ── colour from the image ───────────────────────────────────────────────────

const VISION_COLOUR_CAP = 600

/**
 * Read the colour off the photograph for pieces whose feed never states one.
 *
 * Colour is 3 of the 7 house-style points, so an unreadable colour caps a
 * piece at 4 and it can never clear a min score of 5 — a whole brand reads as
 * off-taste when in truth its feed is just quiet. THE POSSE scanned 624
 * products and queued nothing for exactly this reason.
 *
 * Only pieces where the colour would actually change the verdict are worth a
 * call, so the gate is tight: no colour from any text, womenswear, in stock,
 * and within reach of the brand's min score. A piece already carrying the
 * off-colour penalty is left alone — the feed did state a colour there, and it
 * was a loud one.
 */
async function applyVisionColour(products: ScannedProduct[], minScore: number): Promise<number> {
  const w = HOUSE_STYLE.weights.colour
  const candidates = products.filter((p) =>
    !p.colourFamily &&
    !p.nonFashion && !p.menswear &&
    !houseBanFor(p) &&
    !!p.images[0] &&
    queueableStock(p) &&
    p.score + w >= minScore &&
    !p.reasons.some((r) => r.startsWith(`−${w} `)),
  )
  if (!candidates.length) return 0
  const capped = candidates.slice(0, VISION_COLOUR_CAP)

  const admin = createAdminClient() as any
  // The read is of a NAMED piece now, so a cached answer is only good for the
  // same piece in the same photo: the key carries the garment as a fragment
  // (a fragment never reaches the CDN). Reads made before the garment was
  // named stay under the bare URL and are not reused for a typed piece.
  const keyOf = (p: ScannedProduct) => (p.itemType ? `${p.images[0]}#garment=${p.itemType}` : p.images[0])
  const cache = await loadColourReads(admin, capped.map(keyOf))
  const fresh: Array<{ image_url: string; colour_family: string | null }> = []

  const CONC = 6
  for (let i = 0; i < capped.length; i += CONC) {
    const chunk = capped.slice(i, i + CONC)
    const reads = await Promise.all(chunk.map(async (p) => {
      const url = p.images[0]
      const key = keyOf(p)
      if (cache.has(key)) return cache.get(key) ?? null
      const { colour, error } = await classifyProductColour(url, garmentWord(p.itemType))
      // Cache a genuine "cannot tell" so a broken image is not paid for twice,
      // but NEVER cache an outage: an API with no credit left would otherwise
      // poison every image it touched during the outage, permanently.
      const transient = error && /credit|rate.?limit|overloaded|timeout|429|5\d\d/i.test(error)
      if (!transient) fresh.push({ image_url: key, colour_family: colour })
      return colour
    }))
    reads.forEach((colour, j) => {
      if (!colour) return
      const p = chunk[j]
      p.colourFamily = colour
      if (HOUSE_COLOUR_FAMILIES.has(colour)) {
        p.score += w
        p.reasons.push(`+${w} ${colour} (from image)`)
      }
    })
  }

  await saveColourReads(admin, fresh)
  return capped.filter((p) => p.colourFamily).length
}

/** Colours already read from these images on an earlier scan. */
/** The piece in plain words for the photo reader: "trousers", "flat shoes", "bag". */
export function garmentWord(itemType: string | null | undefined): string | null {
  if (!itemType) return null
  const words: Record<string, string> = {
    heel: 'heeled shoes', flat: 'flat shoes', mule: 'mules', boot: 'boots', sandal: 'sandals', sneaker: 'trainers',
    structured_bag: 'bag', shoulder_bag: 'bag', crossbody: 'bag', tote: 'tote bag', clutch: 'clutch bag',
    hair_accessory: 'hair accessory', 't-shirt': 't-shirt', knitwear: 'knitted piece', blouse: 'top',
    midi_dress: 'dress', maxi_dress: 'dress', mini_dress: 'dress', slip_dress: 'dress', shirt_dress: 'dress',
  }
  return words[itemType] ?? itemType.replace(/_/g, ' ')
}

async function loadColourReads(admin: any, urls: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>()
  const unique = Array.from(new Set(urls.filter(Boolean)))
  for (let i = 0; i < unique.length; i += 200) {
    try {
      const { data } = await admin
        .from('brand_watch_colour_read').select('image_url, colour_family')
        .in('image_url', unique.slice(i, i + 200))
      for (const r of data ?? []) out.set(String(r.image_url), r.colour_family ?? null)
    } catch { /* an unavailable cache costs money, not correctness */ }
  }
  return out
}

async function saveColourReads(admin: any, rows: Array<{ image_url: string; colour_family: string | null }>): Promise<void> {
  for (let i = 0; i < rows.length; i += 200) {
    try {
      await admin.from('brand_watch_colour_read')
        .upsert(rows.slice(i, i + 200), { onConflict: 'image_url' })
    } catch { /* same — never fail a scan over the cache */ }
  }
}

/**
 * MYRA is womenswear only, and most feeds say the gender in a product type,
 * tag or URL path — read for free in classifyAndScore. Some sites say it
 * NOWHERE: Adolfo Domínguez publishes flat URLs, numeric category codes and a
 * JS-rendered women's section, and 168 men's pieces reached the queue because
 * "no signal" was treated as womenswear.
 *
 * For each otherwise-unknowable product, the image is the only evidence. One
 * cheap vision call is made only when that product has no textual gender signal
 * — a product already labelled women's or men's never pays for this.
 */
/**
 * What a run says when the men's/women's image read could not run. The read
 * failing is infrastructure, not evidence about a garment, and both routes
 * treat it that way: the pieces queue unverified and the run says so, rather
 * than the brand looking broken.
 */
function genderSkipNote(e: unknown): string {
  return `GENDER CHECK SKIPPED — pieces whose feed states no gender queued unverified (${e instanceof Error ? e.message : String(e)})`
}

async function applyVisionGender(products: ScannedProduct[], opts: { excludeUnclear?: boolean } = {}): Promise<number> {
  // Unclear counts as women unless the caller says otherwise. The browser route
  // asks for the strict reading — only a positive women's read gets through —
  // because Adolfo Domínguez publishes no gender anywhere and 168 men's pieces
  // reached the queue there. The Shopify route does NOT: those shops shoot
  // flat-lays and cropped details, so "unclear" is the common answer for
  // perfectly good womenswear, and excluding it would quietly empty a queue
  // rather than tidy it. There, only a positive MEN read is acted on.
  const excludeUnclear = opts.excludeUnclear ?? false
  // PER-PRODUCT, not all-or-nothing. A product with a textual signal is already
  // decided — WOMEN by text stays, MEN by text is already flagged menswear — so
  // it never pays for a vision call. Only products with NO textual gender signal
  // get the image read. The old batch-wide "any signal → skip everything" let a
  // mixed feed (e.g. Adolfo Domínguez, whose women's pieces are labelled but
  // whose men's come through unlabelled) wave the unlabelled menswear straight
  // in: one laballed women's item suppressed the check for the whole scan.
  const needsVision: number[] = []
  products.forEach((p, i) => {
    if (p.menswear) return // already excluded by text
    if (WOMEN_RE.test([p.productType, p.tags.join(' '), p.title, p.handle].join(' '))) return // women by text
    needsVision.push(i)
  })
  if (!needsVision.length) return 0

  const verdicts: Array<{ gender: GenderRead; error?: string }> = []
  const CONC = 6
  for (let i = 0; i < needsVision.length; i += CONC) {
    const chunk = needsVision.slice(i, i + CONC)
    verdicts.push(...await Promise.all(chunk.map((idx) => {
      const p = products[idx]
      return p.images[0] ? classifyProductGender(p.images[0]) : Promise.resolve({ gender: 'unclear' as const, error: 'no image' })
    })))
  }

  // Infrastructure failures — no credit, no key, a timeout — are not evidence
  // about a garment. If the pass is broadly broken, it gets no vote at all,
  // rather than reading a whole catalogue as menswear (Bimba y Lola once queued
  // nothing because every call came back as an out-of-credit error). The
  // message describes the pass only: what the caller does about it is the
  // caller's business, and both of them carry on with the pieces unverified.
  const infraFailed = verdicts.filter((v) => v.error && !/no image/i.test(v.error)).length
  if (verdicts.length && infraFailed / verdicts.length > 0.25) {
    throw new Error(
      `womenswear check could not run — ${infraFailed} of ${verdicts.length} image reads failed ` +
      `(${verdicts.find((v) => v.error)?.error ?? 'unknown'}). No gender was read for these pieces.`,
    )
  }

  let excluded = 0
  verdicts.forEach((r, k) => {
    if (r.gender === 'men' || (excludeUnclear && r.gender !== 'women')) {
      products[needsVision[k]].menswear = true
      excluded++
    }
  })
  return excluded
}

async function browserScanAndQueue(watchedRow: WatchedBrandRow, mode: 'watch' | 'scan'): Promise<BrandCheckResult> {
  const admin = createAdminClient() as any
  const writeState = (state: unknown) =>
    admin.from('watched_brand').update({ scan_state: state }).eq('watched_brand_id', watchedRow.watched_brand_id)
  const markHashes = async (hashes: string[]) => {
    const rows = hashes.map((h) => ({ watched_brand_id: watchedRow.watched_brand_id, shopify_product_id: h }))
    for (let i = 0; i < rows.length; i += 500) {
      await admin.from('brand_watch_seen').upsert(rows.slice(i, i + 500), { onConflict: 'watched_brand_id,shopify_product_id', ignoreDuplicates: true })
    }
  }
  const stamp = () =>
    admin.from('watched_brand')
      .update({ last_checked_at: new Date().toISOString() })
      .eq('watched_brand_id', watchedRow.watched_brand_id)

  if (mode === 'watch') {
    const urls = await discoverProductUrls(watchedRow.base_url)
    await markHashes(urls.map(urlHash))
    await stamp()
    return {
      name: watchedRow.name, scanned: urls.length, newProducts: 0, queued: 0,
      belowScore: 0, skippedStock: 0, suppressedByLearning: 0, restocked: 0,
      note: `${urls.length} product pages baselined — watching from now (browser route)`,
    }
  }

  const seen = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data } = await admin.from('brand_watch_seen').select('shopify_product_id')
      .eq('watched_brand_id', watchedRow.watched_brand_id).order('shopify_product_id').range(from, from + 999)
    for (const r of data ?? []) seen.add(String(r.shopify_product_id))
    if (!data || data.length < 1000) break
  }

  const startedAt = new Date().toISOString()
  await writeState({ running: true, done: 0, total: null, started_at: startedAt })
  try {
    const res = await fetchNewProductPages(watchedRow.base_url, seen, {
      onProgress: (done, total) => writeState({ running: true, done, total, started_at: startedAt }),
    })
    const brandNames = res.parsed.map((p) => p.brand).filter(Boolean) as string[]
    const adopted = await adoptRealBrandName(admin, watchedRow, brandNames.length ? vendorMode(brandNames.map((v) => ({ vendor: v } as ScannedProduct))) : null)
    const watched = { ...watchedRow, ...adopted }
    const products = res.parsed.map(classifyExternalProduct)
    // Sites with no textual gender signal get one vision call per product.
    // A positive men's read is excluded; an unclear read remains reviewable.
    // A read that cannot run must not take the scan with it: this used to throw
    // straight out of the run, so an empty account meant nothing queued,
    // nothing marked seen and last_checked_at never moving — the brand looked
    // dead while the only broken thing was the reader. The browser route has
    // always carried on and said so; now this one does too.
    let genderNote: string | undefined
    try {
      await applyVisionGender(products, { excludeUnclear: true })
    } catch (e) {
      genderNote = genderSkipNote(e)
    }
    const visionColours = await applyVisionColour(products, watched.min_score)
    const learned = await loadLearnedSkipper(admin)
    applyLearnedLift(products, learned, watched.name)
    const fashion = products.filter((p) => !p.nonFashion && !p.menswear && !houseBanFor(p))
    const onTaste = fashion.filter((p) => p.score >= watched.min_score)
    const inStock = onTaste.filter((p) => queueableStock(p))
    const shouldSuppress = (p: ScannedProduct, brandName: string) => learned(p, brandName).predictedSkip
    // The learned skipper may thin the queue, but it may not VETO the house
  // style: scan-time suppression removes a piece invisibly (unlike the queue's
  // predicted-skip toggle, which only hides), and it was swallowing 7-score
  // pieces on generic tokens — 'wide' and 'light' learned negative from bag
  // skips took out a wide-leg jean. Anything two points clear of the brand's
  // min score always queues; the queue-time learning can still fold it away.
  const vetoed = (p: ScannedProduct) => shouldSuppress(p, watched.name) && p.score < watched.min_score + 2
  const candidates = inStock.filter((p) => !vetoed(p))
    const suppressed = new Set(inStock.filter((p) => vetoed(p)).map((p) => p.shopifyProductId))
    const signals = await fetchShopSignals(watched.base_url)
    const { queued, skippedSeason } = await queueProducts(admin, watched, candidates, signals)
    const restocked = await refreshBrandStock(admin, products)
    await refreshQueueStock(admin, products)
    // stock-held and learning-suppressed pieces stay unseen — restocks and
    // taste shifts both get another chance on later scans
    const stockHeld = new Set(onTaste.filter((p) => !queueableStock(p)).map((p) => p.shopifyProductId))
    const held = new Set([...Array.from(stockHeld), ...Array.from(suppressed)])
    await markHashes(res.processedUrls.map(urlHash).filter((h) => !held.has(h)))
    await admin.from('watched_brand')
      .update({
        last_checked_at: new Date().toISOString(),
        last_new_count: queued,
        scan_state: res.remaining > 0 ? { remaining: res.remaining } : null,
      })
      .eq('watched_brand_id', watched.watched_brand_id)
    return {
      name: watched.name, scanned: res.discovered, newProducts: onTaste.length, queued,
      belowScore: fashion.length - onTaste.length, skippedStock: stockHeld.size,
      suppressedByLearning: suppressed.size, restocked, visionColours,
      skippedSeason,
      note: [
        res.remaining > 0
          ? `${res.processedUrls.length} pages this run, ${res.remaining} remaining — run FULL SCAN again to continue`
          : undefined,
        genderNote,
      ].filter(Boolean).join(' · ') || undefined,
    }
  } catch (e) {
    await writeState(null)
    throw e
  }
}

// Weekly check: anything not in brand_watch_seen is new. On-taste new pieces
// are queued as drafts; everything is marked seen either way.
export async function checkWatchedBrand(watchedIn: WatchedBrandRow): Promise<BrandCheckResult> {
  // A mirror-fed brand has no catalogue to fetch — its pieces arrive as she
  // browses. Reporting that is the honest answer; throwing would show the
  // weekly run a failure it can never fix.
  if (watchedIn.platform === 'mirror') return mirrorBrandScan(watchedIn)
  if (watchedIn.platform === 'browser') return browserScanAndQueue(watchedIn, 'scan')
  const admin = createAdminClient()
  const products = await fetchCatalogue(watchedIn.base_url)
  const adopted = await adoptRealBrandName(admin as any, watchedIn, vendorMode(products))
  const watched = { ...watchedIn, ...adopted }
  await retireMenswear(admin, products)

  // Page through the seen ids — PostgREST caps a single response at 1,000 rows,
  // and a full catalogue is easily double that.
  const seen = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data: seenRows } = await (admin as any)
      .from('brand_watch_seen')
      .select('shopify_product_id')
      .eq('watched_brand_id', watched.watched_brand_id)
      .order('shopify_product_id')
      .range(from, from + 999)
    for (const r of seenRows ?? []) seen.add(String(r.shopify_product_id))
    if (!seenRows || seenRows.length < 1000) break
  }

  const fresh = products.filter((p) => !seen.has(p.shopifyProductId))
  // Only the new pieces are worth a vision call on a weekly check.
  const visionColours = await applyVisionColour(fresh, watched.min_score)
  const learned = await loadLearnedSkipper(admin as any)
  applyLearnedLift(fresh, learned, watched.name)
  const onTaste = fresh.filter((p) => !p.nonFashion && !p.menswear && !houseBanFor(p) && p.score >= watched.min_score)
  // Low or out of stock isn't worth adding — and it is NOT marked seen, so a
  // later check queues it the moment it restocks. Stock-held is computed over
  // the WHOLE catalogue (not just unseen products) so pieces marked seen by
  // earlier scans are released from the seen list too.
  const inStock = onTaste.filter((p) => queueableStock(p))
  const shouldSuppress = (p: ScannedProduct, brandName: string) => learned(p, brandName).predictedSkip
  // The learned skipper may thin the queue, but it may not VETO the house
  // style: scan-time suppression removes a piece invisibly (unlike the queue's
  // predicted-skip toggle, which only hides), and it was swallowing 7-score
  // pieces on generic tokens — 'wide' and 'light' learned negative from bag
  // skips took out a wide-leg jean. Anything two points clear of the brand's
  // min score always queues; the queue-time learning can still fold it away.
  const vetoed = (p: ScannedProduct) => shouldSuppress(p, watched.name) && p.score < watched.min_score + 2
  // Nothing men's is queued, however quiet the shop is about it: a piece whose words say neither is
  // looked at, and a man wearing it keeps it out (Chloe, 2026-12-24). Only what is about to queue is read.
  const nearly = inStock.filter((p) => !vetoed(p))
  try { await applyVisionGender(nearly) } catch (e) { console.error('[brand-watch]', watched.name, genderSkipNote(e)) }
  const candidates = nearly.filter((p) => !p.menswear)
  const suppressed = new Set(inStock.filter((p) => vetoed(p)).map((p) => p.shopifyProductId))
  const signals = await fetchShopSignals(watched.base_url)
  const { queued, skippedSeason } = await queueProducts(admin, watched, candidates, signals)
  const restocked = await refreshBrandStock(admin, products)
  await refreshQueueStock(admin, products)
  const stockHeld = new Set(
    products
      .filter((p) => !p.nonFashion && !p.menswear && p.score >= watched.min_score && !queueableStock(p))
      .map((p) => p.shopifyProductId),
  )
  const held = new Set([...Array.from(stockHeld), ...Array.from(suppressed)])
  await unmarkSeen(admin, watched.watched_brand_id, Array.from(held))
  await markSeen(admin, watched.watched_brand_id, products.filter((p) => !held.has(p.shopifyProductId)))
  await (admin as any)
    .from('watched_brand')
    .update({ last_checked_at: new Date().toISOString(), last_new_count: queued } as any)
    .eq('watched_brand_id', watched.watched_brand_id)

  return {
    name: watched.name, scanned: products.length, newProducts: fresh.length,
    queued, belowScore: fresh.length - onTaste.length,
    skippedStock: stockHeld.size, suppressedByLearning: suppressed.size, restocked, visionColours,
    skippedSeason,
    note: scanDiagnostic(products.filter((p) => !p.nonFashion && !p.menswear), watched.min_score, queued),
  }
}

// Run the whole watchlist (the Monday cron, and RUN CHECK NOW in admin).
/**
 * One pass over the watchlist, stalest brand first, stopping before the
 * function's time limit. It used to walk all ~180 brands A→Z in a single
 * 300s run, which died around the Ls every Monday — ME+EM and everything
 * after it went weeks unscanned. Now each run takes the brands longest
 * unchecked, and the cron runs hourly with `dueAfterMs` so every brand is
 * still read about once a week.
 */
export async function runBrandWatch(opts: { budgetMs?: number; dueAfterMs?: number } = {}): Promise<BrandCheckResult[]> {
  const started = Date.now()
  const budgetMs = opts.budgetMs ?? 240_000
  const admin = createAdminClient()
  let query = (admin as any)
    .from('watched_brand')
    .select('*')
    .eq('active', true)
  if (opts.dueAfterMs) {
    const cutoff = new Date(Date.now() - opts.dueAfterMs).toISOString()
    query = query.or(`last_checked_at.is.null,last_checked_at.lt.${cutoff}`)
  }
  const { data } = await query.order('last_checked_at', { ascending: true, nullsFirst: true })
  const results: BrandCheckResult[] = []
  const brands = (data ?? []) as unknown as WatchedBrandRow[]
  // Loaded here, not at the top: AUTOMATE reaches the Style Brain store, which
  // is server-only and would break every test that imports this file.
  const { autoKeepForBrand, loadBrandTrust } = await import('./brand-watch-auto')
  // Every AUTO-ADD brand is swept each run, scanned this time or not: a piece
  // already waiting climbs over her bar as she teaches the model, and it
  // should be added within the hour, not on the brand's next weekly scan.
  const { data: autoRows } = await (admin as any).from('watched_brand').select('*').eq('active', true)
  const automated = ((autoRows ?? []) as unknown as WatchedBrandRow[]).filter(automationOn)
  // Trust is measured once per run, from decisions made before this scan.
  const trust = automated.length || brands.some(automationOn) ? await loadBrandTrust(admin as any) : undefined
  const scanning = new Set(brands.map((w) => w.watched_brand_id))
  for (const w of automated) {
    if (scanning.has(w.watched_brand_id)) continue // swept after its scan below
    if (Date.now() - started > budgetMs / 2) break
    try { await autoKeepForBrand(admin as any, w, trust) } catch { /* its next run tries again */ }
  }
  for (const w of brands) {
    // The rest wait for the next run — they are now the stalest.
    if (Date.now() - started > budgetMs) break
    try {
      const result = await checkWatchedBrand(w)
      const auto = await autoKeepForBrand(admin as any, w, trust)
      if (auto) { result.autoKept = auto.autoKept; result.autoNote = auto.note }
      results.push(result)
    } catch (e) {
      results.push({ name: w.name, scanned: 0, newProducts: 0, queued: 0, belowScore: 0, skippedStock: 0, suppressedByLearning: 0, restocked: 0, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return results
}

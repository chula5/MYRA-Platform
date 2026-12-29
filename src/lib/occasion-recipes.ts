// OCCASION RECIPES — what MYRA dresses an occasion in, said the way Chloe
// would say it (context interview, 2026-12-02).
//
// A search like "something for the office party" used to be read as two
// words: OFFICE (blazers, trenches, a tote) and PARTY (a tag). Nothing knew
// that an office party in December is a satin skirt and a fine knit. A recipe
// is that point of view written down, once, for every surface that answers an
// occasion — Browse and the Events picks read the same one:
//
//   • SECTIONS — the roles the look is built from, the hero first ("the skirt
//     that does the talking", "the quiet top", "the shoe"), each with the
//     pieces that may fill it, the cloths that make a piece right for it, and
//     one line in MYRA's voice on why.
//   • NEVERS — what is plainly wrong for the occasion (a suit for the office
//     party, cream at a wedding, trainers anywhere dressed). One of those and
//     she stops trusting the search, so they are hard gates.
//   • COLD / WARM — December and July are different occasions. The date and
//     the place decide; MYRA never waits to be told it is winter.
//   • MODIFIERS — "in London", "in the country", "smart", "relaxed",
//     "evening", "don't want to look like I tried" shift the answer.
//
// Her taste still wins on style: these say what the occasion needs and how
// dressed she goes; her graph, budget and size gates decide whose pieces.
//
// Pure: no I/O. Tested in __tests__/occasion-recipes.test.ts.

export type Warmth = 'cold' | 'warm'

export interface RecipeSection {
  key: string
  /** Shown above the pieces, in capitals. */
  title: string
  /** One line in MYRA's voice: why this, for this. */
  line: string
  /** The pieces that may fill this role. */
  types: string[]
  /** Words on the label (cloth, name) that make a piece right for this role. */
  words?: string[]
  /** A piece must carry one of `words` to stand here. */
  need?: boolean
  /** Colours that suit the role — lead, never required. */
  colours?: string[]
  /** Colours a piece must be in to stand here. */
  onlyColours?: string[]
  /** Words on the label that keep a piece out of this role, whatever else it says. */
  avoid?: string[]
  /** The quiet half: no shine, no loud print. */
  plain?: boolean
  /** How many pieces the role shows (default 4). */
  max?: number
}

export interface RecipeNevers {
  types?: string[]
  /** Words on the label that rule a piece out. */
  words?: string[]
  colours?: string[]
}

export interface OccasionRecipe {
  key: string
  /** How the occasion is said back to her ("OFFICE PARTY"). */
  title: string
  /** The ways she says it, lower case. The longest phrase found wins. */
  phrases: string[]
  /** How dressed up, 1 casual … 5 black tie — for readers that only want a range. */
  formality: [number, number]
  /** 1 morning … 5 night. */
  time?: number
  sections: { cold: RecipeSection[]; warm: RecipeSection[] }
  /** A dressier version, used when she says "smart", "members' club"… */
  smart?: { cold: RecipeSection[]; warm: RecipeSection[] }
  never: RecipeNevers
  /** Extra nevers for one end of the year. */
  neverCold?: RecipeNevers
  neverWarm?: RecipeNevers
  /** Dressed for heat whatever the month: a beach asked for in December is still a beach. */
  alwaysWarm?: boolean
}

// ── Shared words ──────────────────────────────────────────────────────────────

const SHINE = ['sequin', 'sequinned', 'sequined', 'metallic', 'lame', 'lamé', 'lurex', 'glitter', 'crystal', 'embellished', 'beaded', 'sparkle', 'foil', 'paillette', 'diamante']
const EVENING_CLOTH = ['satin', 'silk', 'velvet', 'charmeuse', 'duchesse', 'taffeta', 'brocade', 'jacquard', 'organza', 'lace', 'crepe', 'crêpe']
const FINE_KNIT = ['cashmere', 'merino', 'fine knit', 'fine-knit', 'silk', 'wool', 'knit', 'rib', 'ribbed']
const DARK = ['black', 'navy', 'burgundy', 'brown', 'grey', 'green', 'purple']
const JEWEL = ['burgundy', 'green', 'navy', 'purple', 'blue', 'red', 'brown']
const QUIET = ['black', 'navy', 'cream', 'white', 'grey', 'camel', 'brown', 'burgundy']

/** The house rules, under every recipe: no activewear, no fuchsia, nothing novelty. */
const HOUSE_NEVER: RecipeNevers = {
  words: ['legging', 'leggings', 'jogger', 'joggers', 'sports bra', 'gym', 'running', 'yoga', 'hoodie', 'sweatshirt', 'sweatpant', 'sweatpants', 'tracksuit', 'fuchsia', 'neon', 'hot pink', 'novelty', 'slogan', 'pyjama', 'pajama', 'swim', 'bikini',
    // Menswear filed beside hers ("Frezzah Men Loafers Man").
    'men', 'mens', 'man', 'homme', 'menswear'],
}
/** Nothing dressed is ever answered with these. */
const NEVER_DRESSED: RecipeNevers = {
  types: ['sneaker', 't-shirt', 'shorts', 'gilet'],
  words: ['cargo', 'denim shirt', 'utility', 'beach', 'flip flop', 'flip-flop', 'slider', 'sliders', 'puffer', 'parka', 'fleece', 'sweat', 'belt bag', 'bum bag', 'backpack'],
}
const NEVER_COLD: RecipeNevers = {
  types: ['sandal'],
  words: ['linen', 'raffia', 'straw', 'espadrille', 'crochet', 'broderie', 'eyelet', 'seersucker', 'sundress', 'sun dress', 'resort', 'tropical', 'gingham', 'cheesecloth'],
}
const NEVER_WARM: RecipeNevers = {
  words: ['velvet', 'wool', 'tweed', 'shearling', 'fur', 'mohair', 'chunky', 'roll neck', 'rollneck', 'turtleneck', 'polo neck', 'corduroy', 'quilted', 'padded', 'flannel', 'thermal'],
}

// ── Sections reused by more than one recipe ──────────────────────────────────

const SMART_SHOE_COLD: RecipeSection = {
  key: 'shoe', title: 'THE SHOE', line: 'A heel or a polished flat — you will be on your feet for hours.',
  types: ['heel', 'flat', 'mule', 'boot'],
  words: ['velvet', 'satin', 'suede', 'patent', 'leather', 'kitten', 'slingback', 'pointed', 'pump', 'loafer', 'embellished', 'crystal', 'heel', 'heeled', 'ballet', 'mary jane'],
  colours: DARK, max: 3,
}
const SMART_SHOE_WARM: RecipeSection = {
  key: 'shoe', title: 'THE SHOE', line: 'A slim heel or a pretty flat, nothing you have to think about.',
  types: ['heel', 'sandal', 'mule', 'flat'],
  words: ['heel', 'heeled', 'kitten', 'slingback', 'strappy', 'satin', 'leather', 'suede', 'pointed', 'ballet', 'mary jane', 'mule'],
  max: 3,
}
const EVENING_BAG: RecipeSection = {
  key: 'bag', title: 'THE BAG', line: 'Small enough to hold in one hand. Never a tote.',
  types: ['clutch', 'shoulder_bag'],
  words: ['clutch', 'pouch', 'mini', 'small', 'evening', 'satin', 'velvet', 'beaded', 'leather', 'suede', 'baguette'],
  max: 3,
}

const ONE_SHINE: RecipeSection = {
  key: 'shine', title: 'THE ONE THAT SHINES', line: 'Full shine — but only one piece of it.',
  types: ['mini_dress', 'midi_dress', 'slip_dress', 'skirt', 'blouse', 'trousers', 'bodysuit', 'corset'],
  words: [...SHINE, 'satin', 'velvet', 'silk', 'lace', 'feather', 'feathers'], need: true, max: 5,
  // A cable-knit dress called "Crystal" is not the one that shines (Chloe, 2026-12-13).
  avoid: ['knit', 'knitted', 'knitwear', 'cable', 'jumper', 'sweater', 'cardigan', 'torsades', 'laine', 'maille', 'tricot', 'lana'],
}
const QUIET_HALF_COLD: RecipeSection = {
  key: 'quiet', title: 'AND EVERYTHING ELSE QUIET', line: 'Black, plain and sharp, so the shine is the only thing anyone sees.',
  types: ['trousers', 'knitwear', 'bodysuit', 'skirt'],
  onlyColours: ['black', 'navy', 'grey', 'brown', 'cream', 'white'], plain: true, max: 3,
}
const QUIET_HALF_WARM: RecipeSection = { ...QUIET_HALF_COLD, types: ['trousers', 'blouse', 'bodysuit', 'skirt'] }
const PARTY_SHOE: RecipeSection = {
  key: 'shoe', title: 'THE SHOE', line: 'A heel with a bit of light in it.',
  types: ['heel', 'mule', 'sandal'],
  words: ['satin', 'velvet', 'crystal', 'embellished', 'patent', 'metallic', 'sequin', 'heel', 'heeled', 'strappy', 'slingback', 'pointed'],
  max: 3,
}

// Dinner — the local restaurant, and the smart one.
const DINNER_COLD: RecipeSection[] = [
  {
    key: 'top', title: 'THE TOP THAT CARRIES IT', line: 'A silk blouse or a good knit does all the work at a table.',
    types: ['blouse', 'knitwear', 'shirt', 'bodysuit'],
    words: ['silk', 'satin', 'cashmere', 'merino', 'lace', 'fine knit', 'sheer', 'pussy bow', 'bow', 'ruffle', 'velvet'], need: true,
    colours: [...DARK, 'cream', 'camel'], max: 5,
  },
  {
    key: 'base', title: 'ON GREAT JEANS OR A GOOD TROUSER', line: 'Dark, clean and well cut — the base nobody notices and everybody clocks.',
    types: ['jeans', 'trousers', 'skirt'],
    words: ['straight', 'wide leg', 'wide-leg', 'tailored', 'pleated', 'slip', 'satin', 'wool', 'flare', 'barrel', 'midi', 'leather'],
    colours: ['black', 'navy', 'blue', 'grey', 'brown', 'camel', 'burgundy'], plain: true, max: 4,
  },
  {
    key: 'shoe', title: 'A LOAFER OR A BOOT', line: 'London shoes: you can walk to the table and still look like you meant it.',
    types: ['flat', 'boot', 'mule', 'heel'],
    words: ['loafer', 'boot', 'ankle', 'slingback', 'kitten', 'pointed', 'leather', 'suede', 'mule', 'heeled'],
    colours: DARK, max: 3,
  },
]
const DINNER_WARM: RecipeSection[] = [
  { ...DINNER_COLD[0], words: ['silk', 'satin', 'lace', 'sheer', 'bow', 'ruffle', 'linen', 'poplin', 'halter', 'cami', 'camisole'], colours: undefined },
  { ...DINNER_COLD[1], colours: undefined, words: ['straight', 'wide leg', 'wide-leg', 'tailored', 'pleated', 'slip', 'satin', 'linen', 'midi', 'flare'] },
  { key: 'shoe', title: 'THE SHOE', line: 'A sandal heel or a slim mule, nothing clunky.', types: ['sandal', 'mule', 'heel', 'flat'], words: ['heel', 'heeled', 'kitten', 'strappy', 'mule', 'slingback', 'leather', 'satin'], max: 3 },
]
const DINNER_SMART_COLD: RecipeSection[] = [
  {
    key: 'hero', title: 'A SLIP SKIRT OR A SHARP TROUSER', line: 'The dressier table: a slip skirt or a tailored trouser, and a heel.',
    types: ['skirt', 'trousers'],
    words: ['slip', 'satin', 'silk', 'velvet', 'tailored', 'wool', 'pleated', 'wide leg', 'wide-leg', 'crepe', 'leather'], need: true,
    colours: DARK, max: 4,
  },
  {
    key: 'top', title: 'WITH A FINE TOP', line: 'Fine and close to the body — cashmere, silk or lace.',
    types: ['knitwear', 'blouse', 'bodysuit', 'shirt'],
    words: ['cashmere', 'merino', 'silk', 'satin', 'lace', 'fine knit', 'sheer', 'velvet'], need: true,
    colours: [...DARK, 'cream'], max: 4,
  },
  { ...SMART_SHOE_COLD, title: 'A HEEL', line: 'It is a heel night.' },
  {
    key: 'coat', title: 'AND THE LONG COAT', line: 'The coat is the outfit on the walk in — long, dark, beautifully cut.',
    types: ['coat'], words: ['wool', 'cashmere', 'long', 'maxi', 'tailored', 'wrap', 'belted', 'double', 'alpaca'],
    colours: DARK.concat('camel'), max: 3,
  },
]
const DINNER_SMART_WARM: RecipeSection[] = [
  { ...DINNER_SMART_COLD[0], colours: undefined, words: ['slip', 'satin', 'silk', 'tailored', 'pleated', 'wide leg', 'wide-leg', 'crepe', 'linen'] },
  { ...DINNER_SMART_COLD[1], types: ['blouse', 'bodysuit', 'knitwear'], words: ['silk', 'satin', 'lace', 'sheer', 'halter', 'cami', 'camisole', 'fine knit'], colours: undefined },
  SMART_SHOE_WARM,
  { key: 'dress', title: 'OR ONE DRESS', line: 'Or one dress in silk, and nothing else to think about.', types: ['slip_dress', 'midi_dress'], words: ['silk', 'satin', 'slip', 'crepe'], need: true, max: 3 },
]

// THE BEACH (Chloe, 2026-12-29: "these aren't beach looks"). She asked for the
// beach and was given black culottes with a check tote, a satin top with
// glitter jeans, and an organza bow blouse with ivory tailoring. Every garment
// has to be a cloth you would wear on sand, the shoe flat, the bag a basket.
const BEACH_CLOTH = ['linen', 'cotton', 'poplin', 'voile', 'crochet', 'gauze', 'broderie', 'cheesecloth', 'seersucker', 'muslin', 'ramie']
const BEACH_LIGHT = ['white', 'cream', 'camel', 'blue', 'yellow', 'orange', 'pink', 'green', 'red', 'multicolour']
const BEACH_TOO_SMART = ['twill', 'sateen', 'faille', 'taffeta', 'culotte', 'chino', 'cargo', 'utility', 'military', 'jersey', 'crop', 'pleat', 'pleated', 'darted', 'leather']
const BEACH: RecipeSection[] = [
  {
    key: 'dress', title: 'THE DRESS YOU THROW ON', line: 'Cotton or linen, loose enough to go over a swimsuit.',
    types: ['maxi_dress', 'midi_dress', 'mini_dress', 'shirt_dress', 'slip_dress'],
    words: [...BEACH_CLOTH, 'beach', 'kaftan', 'caftan', 'sundress'], need: true, colours: BEACH_LIGHT, max: 5,
  },
  {
    key: 'top', title: 'OR A LIGHT TOP', line: 'A cotton vest, a crochet top or a linen shirt left open.',
    types: ['blouse', 'shirt', 't-shirt', 'knitwear'],
    words: [...BEACH_CLOTH, 'tank', 'cami'], need: true, colours: BEACH_LIGHT,
    avoid: ['oxford', 'collar', 'cuff', 'bow', 'crew', 'cardigan', 'winter', 'high neck', 'long sleeve', 'long-sleeve'], max: 4,
  },
  {
    key: 'bottom', title: 'WITH SOMETHING LOOSE', line: 'A cotton skirt or shorts, in a pale or bright colour.',
    types: ['shorts', 'skirt'],
    words: BEACH_CLOTH, need: true, onlyColours: BEACH_LIGHT, avoid: BEACH_TOO_SMART, max: 4,
  },
  {
    // Plain "cotton" on a trouser is most often a tailored one.
    key: 'trouser', title: 'OR A LINEN TROUSER', line: 'Loose and pale, rolled at the ankle.',
    types: ['trousers'],
    words: ['linen', 'voile', 'gauze', 'seersucker', 'cheesecloth', 'muslin', 'ramie', 'crochet', 'broderie', 'drawstring'], need: true,
    onlyColours: BEACH_LIGHT, avoid: BEACH_TOO_SMART, max: 3,
  },
  {
    key: 'shoe', title: 'THE FLAT SANDAL', line: 'Flat, and easy to kick off.',
    types: ['sandal'], avoid: ['heel', 'heeled', 'kitten', 'wedge', 'platform', 'block', 'suede', 'croc', 'croco', 'patent'], words: ['flat', 'slide', 'leather', 'raffia', 'thong'], max: 3,
  },
  {
    key: 'slide', title: 'OR A SLIDE', line: 'A slide or an espadrille.',
    types: ['flat', 'mule'], words: ['slide', 'espadrille', 'espadrilles', 'sandal', 'thong', 'raffia', 'flip flop', 'flip-flop', 'fisherman'], need: true,
    avoid: ['heel', 'heeled', 'wedge', 'platform'], max: 3,
  },
  {
    key: 'bag', title: 'THE BASKET', line: 'Raffia, straw or canvas, big enough for a towel.',
    types: ['tote', 'shoulder_bag', 'structured_bag', 'crossbody'],
    words: ['raffia', 'straw', 'basket', 'crochet', 'canvas', 'linen', 'jute', 'wicker', 'rattan'], need: true,
    avoid: ['laptop', 'lunch', 'case', 'monogram', 'coated', 'bowling', 'travel', 'charm', 'pouch', 'leather', 'moon', 'bows', 'pearls', 'lizard', 'croc'], max: 3,
  },
]

// ── The recipes ───────────────────────────────────────────────────────────────

export const OCCASION_RECIPES: OccasionRecipe[] = [
  {
    key: 'office-party', title: 'OFFICE PARTY',
    phrases: ['office party', 'office christmas party', 'work christmas party', 'work party', 'christmas party', 'xmas party', 'works do', 'work do', 'office do', 'team party', 'company party', 'festive party', 'work drinks', 'office drinks', 'christmas drinks'],
    formality: [3, 4], time: 4,
    sections: {
      cold: [
        {
          key: 'hero', title: 'THE SKIRT THAT DOES THE TALKING', line: 'Satin, sequin or velvet below the waist — let it do the talking and keep everything else quiet.',
          types: ['skirt', 'trousers'],
          words: [...SHINE, 'satin', 'velvet', 'silk', 'leather', 'brocade', 'jacquard', 'taffeta', 'slip'], need: true,
          colours: DARK, max: 5,
        },
        {
          key: 'top', title: 'WITH THE QUIET TOP', line: 'A fine knit or a crisp shirt, so it still reads straight from your desk.',
          types: ['knitwear', 'shirt', 'blouse', 'bodysuit'],
          words: [...FINE_KNIT, 'poplin', 'cotton', 'crisp', 'shirt'], onlyColours: QUIET, plain: true, max: 4,
        },
        {
          key: 'dress', title: 'OR ONE DARK DRESS', line: 'One dark dress in a cloth with some light in it — velvet or satin, never bodycon.',
          types: ['slip_dress', 'midi_dress'],
          words: ['velvet', 'satin', 'silk', 'sequin', 'lace', 'jacquard', 'crepe', 'slip'], need: true,
          onlyColours: [...DARK, 'red'], max: 3,
        },
        SMART_SHOE_COLD,
      ],
      warm: [
        {
          key: 'hero', title: 'THE SKIRT THAT DOES THE TALKING', line: 'A silk or satin skirt with some movement — the summer version of party.',
          types: ['skirt', 'trousers'],
          words: ['satin', 'silk', 'slip', 'pleated', 'sequin', 'metallic', 'organza'], need: true, max: 5,
        },
        {
          key: 'top', title: 'WITH THE QUIET TOP', line: 'A crisp shirt or a fine top — it still has to work at your desk.',
          types: ['shirt', 'blouse', 'bodysuit', 'knitwear'],
          words: ['poplin', 'cotton', 'silk', 'linen', 'fine knit', 'shirt'], onlyColours: QUIET, plain: true, max: 4,
        },
        {
          key: 'dress', title: 'OR ONE DRESS', line: 'A silk midi you can go straight from the office in.',
          types: ['midi_dress', 'slip_dress', 'shirt_dress'], words: ['silk', 'satin', 'slip', 'crepe'], need: true, max: 3,
        },
        SMART_SHOE_WARM,
      ],
    },
    never: { types: ['blazer', 'trench', 'tote', 'maxi_dress', 'mini_dress', 'jeans', 'coat'], words: ['suit', 'bodycon', 'gown', 'floor length', 'maxi', 'bandage', 'jean', 'denim', 'flannel', 'western', 'biker'] },
  },
  {
    key: 'nye', title: "NEW YEAR'S EVE",
    phrases: ['new years eve', 'new year s eve', 'new year eve', 'nye', 'new years', 'new year party', 'new years party', 'hogmanay'],
    formality: [4, 5], time: 5,
    sections: { cold: [ONE_SHINE, QUIET_HALF_COLD, PARTY_SHOE, EVENING_BAG], warm: [ONE_SHINE, QUIET_HALF_WARM, PARTY_SHOE, EVENING_BAG] },
    never: { types: ['tote', 'trench', 'jeans', 'flat'], words: ['suit', 'office', 'work'] },
  },
  {
    key: 'party', title: 'PARTY',
    phrases: ['party', 'birthday party', 'cocktail party', 'drinks party', 'evening party', 'party night', 'house party', 'christmas do'],
    formality: [3, 5], time: 5,
    sections: { cold: [ONE_SHINE, QUIET_HALF_COLD, PARTY_SHOE, EVENING_BAG], warm: [ONE_SHINE, QUIET_HALF_WARM, PARTY_SHOE, EVENING_BAG] },
    never: { types: ['tote', 'trench', 'flat'], words: ['suit', 'office', 'work'] },
  },
  {
    key: 'wedding', title: 'WEDDING GUEST',
    phrases: ['wedding', 'wedding guest', 'winter wedding', 'summer wedding', 'autumn wedding', 'spring wedding', 'christmas wedding', 'church wedding', 'country wedding', 'wedding reception', 'evening reception', 'a wedding'],
    formality: [3, 5], time: 3,
    sections: {
      cold: [
        {
          key: 'dress', title: 'THE DRESS', line: 'Velvet, crepe or heavy satin in a jewel colour or chocolate — weight that looks right in winter light.',
          types: ['midi_dress', 'maxi_dress', 'slip_dress'],
          words: ['velvet', 'crepe', 'crêpe', 'satin', 'silk', 'jacquard', 'brocade', 'taffeta', 'wool', 'lace', 'long sleeve', 'long-sleeve', 'duchesse', 'charmeuse'], need: true,
          colours: JEWEL, max: 5,
        },
        {
          key: 'coat', title: 'THE COAT', line: 'A proper coat — you will be photographed in it outside the church.',
          types: ['coat'], words: ['wool', 'cashmere', 'alpaca', 'tailored', 'wrap', 'belted', 'long', 'boucle', 'bouclé', 'double', 'velvet'],
          colours: [...JEWEL, 'black', 'camel', 'grey'], max: 3,
        },
        {
          key: 'shoe', title: 'THE SHOE', line: 'Suede or velvet, a heel you can stand in through the speeches.',
          types: ['heel', 'mule'],
          words: ['suede', 'velvet', 'satin', 'leather', 'heel', 'heeled', 'pointed', 'slingback', 'kitten', 'pump'], max: 3,
        },
        EVENING_BAG,
      ],
      warm: [
        {
          key: 'dress', title: 'THE DRESS', line: 'Something that moves — silk or a print. Never black, never white.',
          types: ['midi_dress', 'maxi_dress', 'slip_dress'],
          words: ['silk', 'chiffon', 'crepe', 'crêpe', 'satin', 'print', 'printed', 'floral', 'georgette', 'pleated', 'ruffle', 'tiered', 'cotton', 'linen'], need: true, max: 5,
        },
        {
          key: 'shoe', title: 'THE SHOE', line: 'A sandal heel you can stand on grass in.',
          types: ['sandal', 'heel', 'mule'],
          words: ['heel', 'heeled', 'block', 'strappy', 'satin', 'leather', 'kitten', 'slingback'], max: 3,
        },
        EVENING_BAG,
      ],
    },
    // Nothing that reads as the bride: no white or cream, no bridal.
    never: { types: ['jeans', 'tote', 'sneaker', 'trousers', 'shirt', 'blouse', 'knitwear', 'mini_dress'], words: ['bridal', 'bride', 'bridesmaid', 'wedding dress', 'veil', 'white', 'ivory', 'off white', 'ecru', 'cream', 'western', 'biker', 'belt bag', 'bum bag', 'crossbody'], colours: ['white', 'cream'] },
    neverWarm: { colours: ['black'] },
  },
  {
    key: 'registry', title: 'REGISTRY OFFICE WEDDING',
    phrases: ['registry office', 'register office', 'registry office wedding', 'registry wedding', 'civil ceremony', 'town hall wedding', 'city hall wedding', 'courthouse wedding', 'marylebone town hall', 'chelsea old town hall'],
    formality: [3, 4], time: 2,
    sections: {
      cold: [
        {
          key: 'tailoring', title: 'A SHARP SUIT', line: 'Tailoring at a city wedding — cream is allowed, head-to-toe white never.',
          types: ['blazer', 'trousers'], words: ['tailored', 'wool', 'crepe', 'suit', 'double breasted', 'pleated', 'wide leg', 'wide-leg', 'velvet'], need: true, max: 4,
        },
        {
          key: 'dress', title: 'OR A TAILORED DRESS', line: 'Clean lines, a good cloth, nothing frilly.',
          types: ['midi_dress', 'shirt_dress', 'slip_dress'], words: ['crepe', 'crêpe', 'wool', 'tailored', 'satin', 'silk', 'jacquard', 'velvet', 'belted'], need: true, plain: true, max: 4,
        },
        { ...SMART_SHOE_COLD, line: 'A pointed heel or a sleek flat for the steps outside.' },
        EVENING_BAG,
      ],
      warm: [
        {
          key: 'tailoring', title: 'A SHARP SUIT', line: 'Light tailoring — cream is allowed, head-to-toe white never.',
          types: ['blazer', 'trousers'], words: ['tailored', 'crepe', 'linen', 'suit', 'pleated', 'wide leg', 'wide-leg'], need: true, max: 4,
        },
        {
          key: 'dress', title: 'OR A TAILORED DRESS', line: 'Clean lines, a good cloth, nothing frilly.',
          types: ['midi_dress', 'shirt_dress', 'slip_dress'], words: ['crepe', 'crêpe', 'tailored', 'satin', 'silk', 'linen', 'belted'], need: true, plain: true, max: 4,
        },
        SMART_SHOE_WARM,
        EVENING_BAG,
      ],
    },
    never: { types: ['jeans', 'sneaker', 'tote'], words: ['bridal', 'bride', 'veil', 'wedding dress'] },
  },
  {
    key: 'dinner', title: 'DINNER',
    phrases: ['dinner', 'dinner out', 'supper', 'restaurant', 'dinner in london', 'dinner in town', 'dinner party', 'dinner date', 'local restaurant', 'neighbourhood restaurant', 'neighborhood restaurant'],
    formality: [2, 4], time: 4,
    sections: { cold: DINNER_COLD, warm: DINNER_WARM },
    smart: { cold: DINNER_SMART_COLD, warm: DINNER_SMART_WARM },
    never: { types: ['tote', 'trench', 'gilet'], words: ['suit', 'office'] },
  },
  {
    key: 'theatre', title: 'THE THEATRE',
    phrases: ['theatre', 'theater', 'the theatre', 'opera', 'the opera', 'west end', 'a show', 'the ballet'],
    formality: [3, 4], time: 4,
    sections: { cold: DINNER_SMART_COLD, warm: DINNER_SMART_WARM },
    never: { types: ['tote', 'trench', 'jeans'], words: ['suit', 'office'] },
  },
  {
    key: 'girls', title: 'WITH THE GIRLS',
    phrases: ['dinner with the girls', 'drinks with the girls', 'girls night', 'girls night out', 'girls dinner', 'girls drinks', 'night out with the girls', 'night with the girls', 'out with the girls', 'dinner with friends', 'drinks with friends', 'dinner with my friends', 'drinks with my friends', 'night out', 'drinks', 'cocktails', 'girls trip dinner', 'hen do', 'hen party'],
    formality: [2, 4], time: 5,
    sections: {
      cold: [
        {
          key: 'hero', title: 'THE TOP EVERYONE ASKS ABOUT', line: 'The one night a bit of trend is welcome — make it the top.',
          types: ['blouse', 'bodysuit', 'corset', 'knitwear', 'shirt'],
          words: [...SHINE, 'satin', 'silk', 'lace', 'sheer', 'velvet', 'feather', 'ruffle', 'bow', 'print', 'printed', 'leopard', 'animal', 'halter', 'one shoulder', 'asymmetric', 'cut out', 'cut-out', 'corset', 'fringe', 'mesh'], need: true, max: 5,
        },
        {
          key: 'base', title: 'ON SOMETHING SIMPLE', line: 'Keep the bottom half easy: great jeans, a slip skirt or a leather trouser.',
          types: ['jeans', 'skirt', 'trousers'],
          words: ['slip', 'satin', 'leather', 'straight', 'wide leg', 'wide-leg', 'barrel', 'flare', 'denim', 'jean'],
          onlyColours: ['black', 'navy', 'blue', 'brown', 'grey', 'cream', 'white', 'burgundy'], plain: true, max: 4,
        },
        {
          key: 'dress', title: 'OR THE FUN DRESS', line: 'Or one dress with some fun in it — shine, a print, a bit of skin.',
          types: ['mini_dress', 'slip_dress', 'midi_dress'],
          words: [...SHINE, 'satin', 'velvet', 'lace', 'print', 'printed', 'leopard', 'halter', 'slip', 'sheer', 'feather', 'ruffle'], need: true, max: 3,
        },
        { ...PARTY_SHOE, types: ['heel', 'mule', 'boot'], words: [...(PARTY_SHOE.words ?? []), 'boot', 'ankle', 'suede'] },
      ],
      warm: [
        {
          key: 'hero', title: 'THE TOP EVERYONE ASKS ABOUT', line: 'The one night a bit of trend is welcome — make it the top.',
          types: ['blouse', 'bodysuit', 'corset', 'shirt'],
          words: [...SHINE, 'satin', 'silk', 'lace', 'sheer', 'halter', 'one shoulder', 'print', 'printed', 'ruffle', 'bow', 'cut out', 'cut-out', 'corset', 'crochet', 'cami', 'camisole', 'bandeau'], need: true, max: 5,
        },
        {
          key: 'base', title: 'ON SOMETHING SIMPLE', line: 'Easy below: a slip skirt, good jeans or a wide trouser.',
          types: ['jeans', 'skirt', 'trousers'], words: ['slip', 'satin', 'linen', 'straight', 'wide leg', 'wide-leg', 'denim', 'jean'], plain: true, max: 4,
        },
        {
          key: 'dress', title: 'OR THE FUN DRESS', line: 'Or one dress with some fun in it — a print, a halter, a bit of skin.',
          types: ['mini_dress', 'slip_dress', 'midi_dress'], words: [...SHINE, 'satin', 'silk', 'print', 'printed', 'halter', 'slip', 'crochet', 'ruffle'], need: true, max: 3,
        },
        SMART_SHOE_WARM,
      ],
    },
    never: { types: ['tote', 'trench', 'blazer', 'coat'], words: ['suit', 'office', 'work'] },
  },
  {
    key: 'lunch', title: 'LUNCH',
    phrases: ['lunch', 'long lunch', 'sunday lunch', 'weekend lunch', 'saturday lunch', 'ladies lunch', 'lunch with friends', 'lunch with the girls', 'lunch with the in laws', 'lunch with my in laws', 'lunch with the inlaws', 'lunch with my mother in law', 'lunch with family', 'family lunch', 'brunch', 'pub lunch'],
    formality: [2, 3], time: 2,
    sections: {
      cold: [
        {
          key: 'knit', title: 'THE GOOD KNIT', line: 'A soft knit, sleeves pushed up — dressed, but you can actually eat lunch in it.',
          types: ['knitwear'], words: ['cashmere', 'merino', 'wool', 'alpaca', 'rib', 'ribbed', 'crew', 'v neck', 'v-neck', 'cardigan', 'polo'], need: true,
          onlyColours: [...QUIET, 'green', 'blue'], max: 4,
        },
        {
          key: 'midi', title: 'WITH A MIDI SKIRT', line: 'A midi skirt with some swing, or an easy trouser — nothing tight.',
          types: ['skirt', 'trousers', 'jeans'], words: ['midi', 'pleated', 'a line', 'a-line', 'wool', 'satin', 'suede', 'wide leg', 'wide-leg', 'straight', 'tweed', 'barrel'], max: 4,
        },
        {
          key: 'dress', title: 'OR AN EASY DRESS', line: 'Or one relaxed dress — a knit, a wool or a shirt dress.',
          types: ['midi_dress', 'shirt_dress'], words: ['knit', 'wool', 'jersey', 'shirt', 'midi', 'crepe', 'long sleeve', 'long-sleeve'], need: true, max: 3,
        },
        {
          key: 'shoe', title: 'FLATS OR A LOW HEEL', line: 'A loafer, a ballet flat or a low boot.',
          types: ['flat', 'boot', 'mule'], words: ['loafer', 'ballet', 'ballerina', 'mary jane', 'ankle', 'suede', 'leather', 'kitten', 'flat'], max: 3,
        },
      ],
      warm: [
        {
          key: 'top', title: 'THE EASY TOP', line: 'A light knit or a crisp blouse — dressed, but relaxed.',
          types: ['knitwear', 'blouse', 'shirt'], words: ['cotton', 'linen', 'poplin', 'silk', 'fine knit', 'short sleeve', 'crochet', 'polo'], max: 4,
        },
        {
          key: 'midi', title: 'WITH A MIDI SKIRT', line: 'A midi skirt with some swing, or an easy trouser.',
          types: ['skirt', 'trousers'], words: ['midi', 'pleated', 'linen', 'cotton', 'satin', 'wide leg', 'wide-leg', 'print', 'printed'], max: 4,
        },
        {
          key: 'dress', title: 'OR AN EASY DRESS', line: 'Or one relaxed dress that does it all.',
          types: ['midi_dress', 'shirt_dress'], words: ['linen', 'cotton', 'poplin', 'shirt', 'print', 'printed', 'floral', 'midi', 'silk'], need: true, max: 3,
        },
        {
          key: 'shoe', title: 'FLATS OR A LOW HEEL', line: 'A flat sandal, a ballet flat or a low mule.',
          types: ['flat', 'sandal', 'mule'], words: ['ballet', 'ballerina', 'mary jane', 'loafer', 'leather', 'flat', 'mule', 'slide'], max: 3,
        },
      ],
    },
    // Nothing evening, nothing short or sheer — it also has to work for the in-laws.
    never: { types: ['clutch', 'mini_dress', 'maxi_dress', 'corset', 'heel'], words: [...SHINE, 'sheer', 'mesh', 'corset', 'bodycon', 'gown', 'evening', 'cut out', 'cut-out', 'bandeau', 'mini'] },
  },
  {
    key: 'christmas-day', title: 'CHRISTMAS DAY',
    phrases: ['christmas day', 'christmas lunch', 'christmas dinner', 'christmas at home', 'christmas eve', 'boxing day', 'family christmas', 'christmas with family', 'christmas with the family'],
    formality: [2, 3], time: 3,
    sections: {
      cold: [
        {
          key: 'knit', title: 'THE SOFT KNIT', line: 'Cosy but dressed: the best knit you own, in a good colour.',
          types: ['knitwear'], words: ['cashmere', 'merino', 'alpaca', 'mohair', 'wool', 'rib', 'ribbed', 'cardigan'], need: true, plain: true, max: 4,
        },
        {
          key: 'bottom', title: 'WITH A GOOD TROUSER OR KNIT SKIRT', line: 'Something with a bit of give — a velvet trouser or a knitted skirt.',
          types: ['trousers', 'skirt'], words: ['velvet', 'knit', 'knitted', 'wool', 'satin', 'wide leg', 'wide-leg', 'pleated', 'cord', 'corduroy'], need: true, max: 4,
        },
        {
          key: 'shoe', title: 'THE SLIPPER LOAFER', line: 'Indoors all day: a velvet slipper or a soft loafer.',
          types: ['flat', 'mule'], words: ['velvet', 'slipper', 'loafer', 'suede', 'ballet', 'mary jane'], max: 3,
        },
      ],
      warm: [
        { key: 'top', title: 'THE EASY TOP', line: 'Light and pretty — Christmas somewhere warm.', types: ['blouse', 'knitwear'], words: ['silk', 'linen', 'cotton', 'fine knit'], max: 4 },
        { key: 'dress', title: 'OR A DRESS', line: 'One easy dress for the whole day.', types: ['midi_dress', 'shirt_dress'], words: ['silk', 'linen', 'cotton', 'print'], max: 4 },
        SMART_SHOE_WARM,
      ],
    },
    never: { types: ['clutch', 'heel', 'boot', 'blazer', 'trench'], words: ['novelty', 'christmas jumper', 'reindeer', 'snowflake', 'santa', 'elf', 'festive jumper', ...SHINE, 'suit'] },
  },
  {
    key: 'country', title: 'A COUNTRY WEEKEND',
    phrases: ['country weekend', 'weekend in the country', 'countryside', 'in the country', 'country house', 'country pub', 'cotswolds weekend', 'country walk', 'weekend in the cotswolds'],
    formality: [1, 3], time: 2,
    sections: {
      cold: [
        { key: 'knit', title: 'THE BIG KNIT', line: 'Wool against the cold — a fisherman, a cable, a roll neck.', types: ['knitwear'], words: ['wool', 'cashmere', 'merino', 'cable', 'chunky', 'roll neck', 'rollneck', 'turtleneck', 'fisherman', 'alpaca', 'mohair'], need: true, max: 4 },
        { key: 'bottom', title: 'WITH A GOOD TROUSER OR JEAN', line: 'A straight jean or a cord, tucked into boots.', types: ['jeans', 'trousers', 'skirt'], words: ['straight', 'cord', 'corduroy', 'wool', 'tweed', 'moleskin', 'wide leg', 'wide-leg', 'jean', 'denim', 'suede'], max: 4 },
        { key: 'coat', title: 'THE COAT', line: 'Waxed, quilted or a heavy wool — the coat does the walking.', types: ['coat', 'jacket', 'gilet'], words: ['wax', 'waxed', 'barbour', 'quilted', 'wool', 'tweed', 'shearling', 'suede', 'field', 'barn', 'chore'], need: true, max: 3 },
        { key: 'shoe', title: 'THE FLAT BOOT', line: 'A boot you can walk a field in and wear to the pub.', types: ['boot', 'flat'], words: ['boot', 'chelsea', 'ankle', 'riding', 'knee', 'suede', 'leather', 'lug', 'loafer'], max: 3 },
      ],
      warm: [
        { key: 'top', title: 'THE EASY TOP', line: 'Cotton and linen, sleeves rolled.', types: ['shirt', 'blouse', 'knitwear'], words: ['linen', 'cotton', 'poplin', 'stripe', 'fine knit'], max: 4 },
        { key: 'bottom', title: 'WITH A JEAN OR A FULL SKIRT', line: 'A straight jean or a cotton skirt with room to walk.', types: ['jeans', 'skirt', 'trousers'], words: ['straight', 'linen', 'cotton', 'midi', 'jean', 'denim'], max: 4 },
        { key: 'shoe', title: 'THE FLAT', line: 'A flat you can walk in.', types: ['flat', 'sandal', 'sneaker'], words: ['loafer', 'ballet', 'leather', 'espadrille', 'flat'], max: 3 },
      ],
    },
    never: { types: ['clutch', 'heel', 'slip_dress', 'mini_dress'], words: [...SHINE, 'satin', 'stiletto', 'gown', 'evening'] },
  },
  {
    key: 'beach', title: 'THE BEACH',
    phrases: ['beach', 'the beach', 'beach day', 'beach club', 'beach bar', 'beach lunch', 'beach holiday', 'poolside', 'by the pool', 'pool day'],
    formality: [1, 2], time: 2, alwaysWarm: true,
    sections: { cold: BEACH, warm: BEACH },
    never: {
      types: ['blazer', 'jacket', 'coat', 'trench', 'cape', 'gilet', 'boot', 'heel', 'sneaker', 'jeans', 'corset', 'clutch'],
      words: [...SHINE, 'satin', 'organza', 'tailored', 'suit', 'tux', 'tuxedo', 'evening', 'gown', 'pencil', 'bolero', 'cashmere', 'cord', 'velour', 'boucle', 'bouclé', 'denim', 'sweater', 'jumper'],
    },
  },
]

// ── Reading her words ────────────────────────────────────────────────────────

export interface OccasionModifiers {
  city: boolean
  country: boolean
  smart: boolean
  relaxed: boolean
  evening: boolean
  /** "Don't want to look like I tried": one interesting piece, everything else plain. */
  understated: boolean
}

export interface OccasionReading {
  recipe: OccasionRecipe
  warmth: Warmth
  /** Why MYRA chose that warmth: she said a season, or the month says it. */
  warmthFrom: 'said' | 'month' | 'climate'
  modifiers: OccasionModifiers
  /** The sections to answer with, already chosen for warmth and smart. */
  sections: RecipeSection[]
  /** Every never that applies: the recipe's, the season's, the house's. */
  never: Required<RecipeNevers>
  /** The phrase that was read as the occasion. */
  phrase: string
}

const norm = (s: string) => ` ${(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()} `

const PHRASES: Array<{ phrase: string; recipe: OccasionRecipe }> = OCCASION_RECIPES
  .flatMap((recipe) => recipe.phrases.map((p) => ({ phrase: norm(p).trim(), recipe })))
  .sort((a, b) => b.phrase.length - a.phrase.length)

const COLD_WORDS = /\b(winter|wintry|christmas|xmas|december|january|february|november|snow|cold|chilly|freezing|autumn|autumnal|fall)\b/
const WARM_WORDS = /\b(summer|summery|spring|beach|july|august|june|hot|heatwave|sunny|holiday|garden|outdoor|outdoors|terrace|poolside)\b/

/** UK months: October to April dress for the cold. */
export function warmthForMonth(month: number): Warmth {
  return month >= 5 && month <= 9 ? 'warm' : 'cold'
}

function modifiersOf(text: string): OccasionModifiers {
  return {
    city: /\b(london|city|town|soho|mayfair|chelsea|notting hill|marylebone|shoreditch|paris|new york|milan)\b/.test(text),
    country: /\b(country|countryside|cotswolds|pub|village|farm|field|walk)\b/.test(text),
    smart: /\b(smart|dressy|dressed up|fancy|members club|member s club|members|michelin|black tie|glam|glamorous|formal|posh|chic restaurant|smart restaurant|the ivy|annabel s|annabels|5 hertford|claridge s|claridges)\b/.test(text),
    relaxed: /\b(relaxed|casual|easy|laid back|laidback|low key|lowkey|chilled|local)\b/.test(text),
    evening: /\b(evening|night|late|after dark|cocktail)\b/.test(text),
    understated: /\b(understated|effortless|not trying|don t want to look like i tried|dont want to look like i tried|look like i didn t try|without trying|low effort|not too much|not too dressy|nothing too much|subtle|quiet)\b/.test(text),
  }
}

const merge = (...ns: Array<RecipeNevers | undefined>): Required<RecipeNevers> => ({
  types: Array.from(new Set(ns.flatMap((n) => n?.types ?? []))),
  words: Array.from(new Set(ns.flatMap((n) => n?.words ?? []))),
  colours: Array.from(new Set(ns.flatMap((n) => n?.colours ?? []))),
})

export interface ReadOccasionOpts {
  /** Today, for the month when she names no season (default: now). */
  now?: Date
  /** An event's month (1–12), which beats today's. */
  month?: number | null
  /** How the place will feel then (lib/events/brief climate), which beats the month. */
  climate?: 'cold' | 'cool' | 'mild' | 'warm' | 'hot' | null
}

/**
 * The occasion in her words, if MYRA has a recipe for it. The longest phrase
 * wins, so "dinner with the girls" is the girls and not dinner, "christmas
 * party" is the office party and "christmas dinner" is Christmas Day.
 */
export function readOccasion(raw: string, opts: ReadOccasionOpts = {}): OccasionReading | null {
  const text = norm(raw)
  const hit = PHRASES.find(({ phrase }) => text.includes(` ${phrase} `))
    // "Cocktail dress" names no occasion of its own, but it is a party dress
    // (Chloe, 2026-12-13) — unless she said where it is going ("for a wedding").
    ?? (/ cocktails? /.test(text) ? PHRASES.find(({ phrase }) => phrase === 'cocktail party') : undefined)
  if (!hit) return null
  const recipe = hit.recipe
  const modifiers = modifiersOf(text)

  let warmth: Warmth
  let warmthFrom: OccasionReading['warmthFrom']
  const saidCold = COLD_WORDS.test(text)
  const saidWarm = WARM_WORDS.test(text)
  if (recipe.alwaysWarm) { warmth = 'warm'; warmthFrom = 'said' }
  else if (saidCold !== saidWarm) { warmth = saidCold ? 'cold' : 'warm'; warmthFrom = 'said' }
  else if (opts.climate) { warmth = opts.climate === 'warm' || opts.climate === 'hot' ? 'warm' : 'cold'; warmthFrom = 'climate' }
  else { warmth = warmthForMonth(opts.month ?? ((opts.now ?? new Date()).getMonth() + 1)); warmthFrom = 'month' }

  const set = modifiers.smart && recipe.smart ? recipe.smart : recipe.sections
  let sections = set[warmth]
  // In the country, a dinner is the pub: boots and wool, never a slip skirt.
  if (modifiers.country && recipe.key === 'dinner') sections = OCCASION_RECIPES.find((r) => r.key === 'country')!.sections[warmth]
  const never = merge(
    recipe.never,
    warmth === 'cold' ? recipe.neverCold : recipe.neverWarm,
    warmth === 'cold' ? NEVER_COLD : NEVER_WARM,
    HOUSE_NEVER,
    recipe.formality[1] >= 3 ? NEVER_DRESSED : undefined,
  )
  // A country weekend keeps its trainers in summer; everywhere dressed, never.
  if (recipe.key === 'country' && warmth === 'warm') never.types = never.types.filter((t) => t !== 'sneaker')
  return { recipe, warmth, warmthFrom, modifiers, sections, never, phrase: hit.phrase }
}

// ── Holding a piece to a recipe ───────────────────────────────────────────────

export interface RecipePiece {
  product_name?: string | null
  material_primary?: string | null
  item_type?: string | null
  colour_family?: string | null
  /** 1 none … 5 statement pattern. */
  pattern?: number | null
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** A word on the label, whole, with its plain endings (sequin → sequins, sequinned). */
export function labelHas(it: RecipePiece, word: string): boolean {
  const text = `${it.product_name ?? ''} ${it.material_primary ?? ''}`.toLowerCase().replace(/\s+/g, ' ')
  return new RegExp(`(^|[^a-z])${esc(word.toLowerCase())}(s|es|ed|ned)?($|[^a-z])`).test(text)
}

/** Is the piece plainly wrong for the occasion? The reason, or null. */
export function neverReason(it: RecipePiece, never: Required<RecipeNevers>): string | null {
  if (it.item_type && never.types.includes(String(it.item_type))) return `type:${it.item_type}`
  if (it.colour_family && never.colours.includes(String(it.colour_family))) return `colour:${it.colour_family}`
  const w = never.words.find((x) => labelHas(it, x))
  return w ? `word:${w}` : null
}

const isShiny = (it: RecipePiece) => SHINE.some((w) => labelHas(it, w))

/**
 * Can the piece stand in this section? Its type, the colours the role allows,
 * a cloth the role needs, and the quiet half's plainness.
 */
export function fitsSection(it: RecipePiece, s: RecipeSection): boolean {
  if (!s.types.includes(String(it.item_type ?? ''))) return false
  // A jumpsuit filed as a top is not the top of a look.
  if (!s.types.some((t) => t.endsWith('_dress')) && ['jumpsuit', 'playsuit', 'boilersuit'].some((w) => labelHas(it, w))) return false
  if (s.onlyColours && !s.onlyColours.includes(String(it.colour_family ?? ''))) return false
  if (s.need && s.words && !s.words.some((w) => labelHas(it, w))) return false
  if (s.avoid?.some((w) => labelHas(it, w))) return false
  if (s.plain && (isShiny(it) || (typeof it.pattern === 'number' && it.pattern >= 4))) return false
  return true
}

/**
 * How right the piece is for the role, beyond fitting it: the role's words on
 * its label, its colour, and what her modifiers ask ("in London" → dark,
 * "evening" → a bit of light, "understated" → plain). Roughly 0 … 1.5.
 */
export function sectionScore(it: RecipePiece, s: RecipeSection, m?: OccasionModifiers): number {
  let score = 0
  if (s.words?.length) {
    const hits = s.words.filter((w) => labelHas(it, w)).length
    score += Math.min(0.6, hits * 0.3)
  }
  if (s.colours?.includes(String(it.colour_family ?? ''))) score += 0.3
  // The one that shines should actually shine: sequin before satin.
  if (s.key === 'shine' && isShiny(it)) score += 0.4
  if (m) {
    const colour = String(it.colour_family ?? '')
    if (m.city && DARK.includes(colour)) score += 0.15
    if (m.city && ['loafer', 'boot', 'ankle'].some((w) => labelHas(it, w))) score += 0.15
    if (m.country && ['wool', 'tweed', 'cashmere', 'suede', 'boot', 'cord', 'corduroy'].some((w) => labelHas(it, w))) score += 0.2
    if (m.evening && (isShiny(it) || EVENING_CLOTH.some((w) => labelHas(it, w)))) score += 0.15
    if (m.understated) score += isShiny(it) || (typeof it.pattern === 'number' && it.pattern >= 4) ? -0.4 : 0.1
    if (m.relaxed && isShiny(it)) score -= 0.2
  }
  return score
}

/** How the reading is said back to her: OFFICE PARTY · WINTER · IN TOWN. */
export function sayOccasion(r: OccasionReading): string[] {
  return [
    r.recipe.title,
    r.warmth === 'cold' ? 'COLD WEATHER' : 'WARM WEATHER',
    ...(r.modifiers.smart && r.recipe.smart ? ['SMART'] : []),
    ...(r.modifiers.city ? ['IN TOWN'] : []),
    ...(r.modifiers.country ? ['IN THE COUNTRY'] : []),
    ...(r.modifiers.understated ? ['UNDERSTATED'] : []),
  ]
}

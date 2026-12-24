// INSTAGRAM STUDIO — the shapes the THEMES tab and the server share (themes.ts). No server
// code here, so the page can import it.

/** A piece new to the library, as the idea reader is shown it and as a theme keeps it. */
export interface NewPiece { item_id: string; name: string; brand: string; item_type: string; image_url: string; price: string }

/**
 * What a theme is built on, kept in its `meta` column (migration 0135): the taste behind it
 * (`style`, lib/style-note), and, when it is more than a brief, its `format`: labels from the
 * library (YOU NEED TO KNOW: `brands`), a woman and one outfit of hers (GET THE LOOK: `icon`,
 * `look`), or one new piece (3 WAYS TO STYLE: `item`).
 */
export interface ThemeMeta {
  style?: { note: string; asks: string[]; signs: string[]; avoid: string; hers?: boolean }
  format?: 'brand' | 'icon' | 'piece'
  brands?: string[]
  icon?: string
  look?: string
  item?: NewPiece
  [other: string]: unknown
}

export interface StudioTheme {
  theme_id: string
  /** The words for the cover, in capitals. */
  title: string
  kicker: string | null
  /** What Outfit Review is asked to compose. */
  brief: string
  kind: 'looks' | 'three_ways'
  /** One line on why now. */
  angle: string | null
  source: 'feed' | 'calendar' | 'own'
  source_name: string | null
  link: string | null
  status: 'new' | 'made' | 'dismissed'
  project_id: string | null
  created_at: string
  meta?: ThemeMeta | null
  /** A made theme's Outfit Review project: null when the project has been deleted. */
  progress?: { status: string; looks: number; picked: number; photos: number } | null
}

export interface ThemeSource {
  /** Null for a built-in source she has never switched. */
  source_id: string | null
  name: string
  feed_url: string
  kind: 'magazine' | 'newsletter'
  off: boolean
  builtIn: boolean
}

export interface ThemesState {
  themes: StudioTheme[]
  sources: ThemeSource[]
  /** When the feeds last gave a new theme. */
  pulled_at: string | null
  /** Outfit Review projects with photographs that no theme made: a run of posts can be planned from them too. */
  projects?: { projectId: string; title: string; photos: number }[]
  /** Set when the tables are not there yet. */
  setup?: string
}

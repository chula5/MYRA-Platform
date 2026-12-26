// INSTAGRAM STUDIO — the shapes the admin page and the server share. No server code here, so
// the client component can import it.

import type { PhotoPiece } from '@/lib/review-photos'
import type { AppSlide } from './app-views'
import type { PostCover } from './covers'
import type { PostLayout } from './layouts'
import type { PhoneSlide } from './phone-slide'
import type { SlideTag, TagEdits } from './tags'

export interface StudioTemplate {
  template_id: string
  name: string
  image_url: string
  notes: string | null
  use_pieces: boolean
}

export interface PostImage {
  url: string
  template_id: string | null
  template_name: string | null
  /** Words she asked for on the picture, if any. */
  text: string | null
  /** A video post (a reel): the film itself; `url` is then its cover picture. */
  video_url?: string | null
  /** An app slide (app-views.ts): laid out by MYRA, no template and nothing generated. */
  app?: AppSlide | null
  /** The post's cover (covers.ts): a photograph with the title set over it by MYRA. */
  cover?: PostCover | null
  /** A ready template (layouts.ts): her photographs laid out by MYRA, nothing generated. */
  layout?: PostLayout | null
  /** A phone page (phone-slide.ts): an app screen on a phone over a picture, laid out by MYRA. */
  phone?: PhoneSlide | null
  /** A plain photo slide: the photograph it was fitted from, which says whose outfit it is. */
  photo?: string | null
  /** What she changed about the brands tagged on it (tags.ts). */
  tag_edits?: TagEdits | null
}

export type PostStatus = 'generating' | 'ready' | 'failed' | 'posting' | 'posted'

export interface StudioPost {
  post_id: string
  look_id: string | null
  project_id: string | null
  project_title: string | null
  photo_url: string
  pieces: PhotoPiece[]
  images: PostImage[]
  caption: string
  status: PostStatus
  error: string | null
  ig_permalink: string | null
  posted_at: string | null
  created_at: string
  /** The brands on each slide, worked out as the post is read (never stored). Drafts only. */
  tags?: SlideTag[][]
}

/** One post on the profile itself, read from Instagram for the grid. */
export interface AccountMedia {
  id: string
  /** The cover: the picture, or a video's still. */
  url: string
  permalink: string | null
  timestamp: string | null
  carousel: boolean
  video: boolean
}

export interface StudioConnection {
  /** The Instagram app's keys are on this server (INSTAGRAM_APP_ID and friends). */
  configured: boolean
  connected: boolean
  username: string | null
  /** The account MYRA posts to; a sign-in as anyone else is refused. */
  expected: string
  expiresAt: string | null
  /** Why posting is off, in her words; null when it is on. */
  blocked: string | null
}

export interface StudioState {
  templates: StudioTemplate[]
  posts: StudioPost[]
  connection: StudioConnection
  /** Set when the tables are not there yet. */
  setup?: string
}

/** Instagram's own limits. */
export const CAPTION_LIMIT = 2200
export const CAROUSEL_LIMIT = 10

// ─── videos ──────────────────────────────────────────────────────────────────
// A video is made in the browser from a THEME (an Outfit Review project: its pieces and the
// looks composed around them) and a VIDEO TEMPLATE (how the film moves). lib/instagram-studio/reels.

/**
 * The video templates. A new one is a new id here and a new film in reel-engine.
 *  - `uses`: 'pieces' films any look (a look with no model photo is shown as its pieces);
 *    'photos' films only looks already photographed on a model, 'cutouts' those same photos
 *    with the model lifted off the background.
 *  - `min`: the fewest looks it can be made from; `start`: how many it opens with.
 *  - `source`: 'theme' films an Outfit Review project; 'icon' films one person's photographs
 *    (a style influence: lib/instagram-studio/icons).
 *  - `pose`: 'front' for the films that stand cut-out figures side by side: only a figure
 *    standing, full length and facing the camera is put in them (lib/instagram-studio/poses).
 *  - `about`: what the caption writer is told the video shows.
 * Chloe, 2026-12-21, from five reels she sent: the four that are stills cut together are drawn
 * here; the ones where the model really moves need Higgsfield and are not built yet. Front row
 * is from a picture she sent the same day (a row of cut-out models, one stepped forward).
 */
export const VIDEO_TEMPLATES = [
  {
    id: 'piece-to-outfit', source: 'theme', pose: null, name: 'Piece to outfit', uses: 'pieces', min: 3, start: 6,
    line: 'Pieces run down the left. Each one is clicked, and the outfit built around it appears on the right. On the MYRA silver, with the MYRA logo at the bottom.',
    about: 'The pieces run down the left; as each is chosen, the outfit MYRA built around it appears.',
  },
  {
    id: 'flick', source: 'theme', pose: null, name: 'Flick', uses: 'photos', min: 3, start: 8,
    line: 'The looks on a model, filling the screen and cutting fast: each one head to toe, then closer. The MYRA logo on a silver strip at the bottom.',
    about: 'The looks, each photographed on a model, cut quickly one after another, full length then closer.',
  },
  {
    id: 'lookbook', source: 'theme', pose: null, name: 'Lookbook', uses: 'photos', min: 3, start: 5,
    line: 'The looks on a model, filling the screen and unhurried: the camera moves slowly in on each, then cuts to a close-up. The MYRA logo on a silver strip at the bottom.',
    about: 'The looks, each photographed on a model, shown slowly one after another, full length then in close-up.',
  },
  {
    id: 'grid', source: 'theme', pose: null, name: 'Nine', uses: 'photos', min: 5, start: 9,
    line: 'Nine pictures in a grid, changing one at a time, ending on the MYRA logo (and your words, if you give some).',
    about: 'A grid of nine pictures of the looks on a model, changing one at a time, ending on the MYRA logo.',
  },
  {
    id: 'line-up', source: 'theme', pose: 'front', name: 'Line-up', uses: 'cutouts', min: 4, start: 9,
    line: 'Three models side by side on the MYRA silver, their outfits changing in turn. The MYRA logo at the bottom.',
    about: 'Three models stand side by side and their outfits change in turn.',
  },
  {
    id: 'front-row', source: 'theme', pose: 'front', name: 'Front row', uses: 'cutouts', min: 4, start: 7,
    line: 'The models stand in a row on the MYRA silver with one out in front, larger. The one in front changes from look to look, swapping places with someone in the row. The MYRA logo at the bottom.',
    about: 'The models stand in a row with one out in front; the one in front changes from look to look.',
  },
  {
    id: 'icon-edit', source: 'icon', pose: 'front', name: 'The Icon Edit', uses: 'cutouts', min: 4, start: 8,
    line: 'One person and her outfits: cut out of their photographs, they pass across the MYRA silver like a rail, stopping on one, then moving on to the next. THE ICON EDIT at the top with her name under it, the MYRA logo at the bottom.',
    about: 'Outfits worn by one person pass across the screen and stop on some of them.',
  },
] as const
export type VideoTemplateId = (typeof VIDEO_TEMPLATES)[number]['id']
export const videoTemplate = (id: string | null | undefined) => VIDEO_TEMPLATES.find((t) => t.id === id) ?? VIDEO_TEMPLATES[0]

/** One outfit composed around a piece. */
export interface ReelLook {
  look_id: string
  decision: 'pending' | 'picked'
  /** The look photographed on a model, once it has been picked and shot. */
  shoot_url: string | null
  shooting: boolean
  shoot_error: string | null
  /** Every piece in the outfit, the anchor first. */
  pieces: PhotoPiece[]
}

/** One piece of the theme, with the outfits built around it, best first. */
export interface ReelAnchor {
  index: number
  /** Where the piece is worn (outerwear, top, bottom, dress, shoe, bag…), for laying an outfit out. */
  slot: string
  piece: PhotoPiece
  looks: ReelLook[]
}

export interface ReelTheme {
  project_id: string
  title: string
  kind: string
  status: string
  /** Why it has nothing to show, when it has failed. */
  error: string | null
  anchors: number
  anchors_planned: number
  looks: number
  shot: number
  shooting: number
  created_at: string
}

export type IdeaSource = 'season' | 'magazine' | 'library'
export interface ReelIdea {
  /** What she reads on the chip. */
  title: string
  /** What MYRA composes from; the same words Outfit Review would be given. */
  brief: string
  source: IdeaSource
  /** Where it came from: "Vogue", "38 new in the library"… */
  note: string | null
  link: string | null
}

export interface ReelIdeas {
  season: ReelIdea[]
  magazine: ReelIdea[]
  library: ReelIdea[]
  /** When the magazines were last read. */
  read_at: string | null
}

export const REEL_MIN_FRAMES = 3
export const REEL_MAX_FRAMES = 12

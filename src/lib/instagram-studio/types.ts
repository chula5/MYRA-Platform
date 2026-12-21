// INSTAGRAM STUDIO — the shapes the admin page and the server share. No server code here, so
// the client component can import it.

import type { PhotoPiece } from '@/lib/review-photos'
import type { AppSlide } from './app-views'
import type { PostCover } from './covers'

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
  /** An app slide (app-views.ts): laid out by MYRA, no template and nothing generated. */
  app?: AppSlide | null
  /** The post's cover (covers.ts): a photograph with the title set over it by MYRA. */
  cover?: PostCover | null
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

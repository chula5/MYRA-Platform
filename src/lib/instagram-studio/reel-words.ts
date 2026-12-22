// What the caption writer is told a video is. In its own file: the store (rewriting a caption)
// and reels (the first caption) both need it.

import { VIDEO_TEMPLATES } from './types'

/** `template` is the template's name as kept on the post (its id works too). */
export const reelAbout = (title: string, count: number, template?: string | null) => {
  const made = VIDEO_TEMPLATES.find((t) => t.name === template || t.id === template) ?? VIDEO_TEMPLATES[0]
  return `The post: a short video on the theme "${title}", made of ${count} looks. ${made.about} The pieces listed are the piece each look was built around, in order; the rest of each outfit is not listed.`
}

/** The same, for The Icon Edit: one person's outfits, none of them pieces from the library. */
export function iconAbout(name: string, count?: number): string {
  return `The post: a short video called "The Icon Edit", ${count ? `${count} outfits` : 'outfits'} worn by ${name}, passing across the screen and stopping on some of them. No pieces are listed and none are for sale: write about her style and what makes these outfits hers, in MYRA's voice. Do not claim she is connected to MYRA, do not invent facts about her, and name no brands you cannot see named here.`
}

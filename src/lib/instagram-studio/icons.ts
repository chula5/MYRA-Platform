// THE ICON EDIT — a video of one person's outfits. An icon is a style influence (the people
// whose style a client names: table style_influence, pictures in style_influence_image), so
// the pictures Chloe has already gathered for Dua Lipa or Julianne Moore are films waiting to
// be made, and a picture added here is there for the stylist side too. To the VIDEOS tab an
// icon looks like a theme whose every "look" is one photograph of her.
//
// These are real photographs of a real person. Nothing here makes or alters a likeness: the
// photograph is only lifted off its background. Whether a photograph may be posted is the
// owner's question (the photographer or agency), and Chloe's call each time she posts.

import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase-server'
import { cloudinaryConfigured, getCloudinaryConfig } from '@/lib/cloudinary-config'
import { persistImageToCloudinary } from '@/lib/cloudinary-persist'
import { writeCaption } from './caption'
import { reelAddresses, reelCaptionExamples } from './reels'
import { REEL_MAX_FRAMES, videoTemplate, type PostImage, type ReelAnchor, type ReelTheme } from './types'

type Result = { error?: string }
const db = () => createAdminClient() as any
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PREFIX = 'icon:'
const plain = (s: string) => s.replace(/\s+/g, ' ').trim()

export const isIconTheme = (id: string) => id.startsWith(PREFIX)
const iconId = (themeId: string) => { const id = themeId.slice(PREFIX.length); return UUID.test(id) ? id : null }
const folderOf = (id: string) => `influences/${id}`

/** Every person (not the houses), those with the most pictures first. */
export async function listIcons(): Promise<{ themes: ReelTheme[]; error?: string }> {
  const { data, error } = await db().from('style_influence').select('influence_id, name, kind, created_at').neq('kind', 'house').order('created_at', { ascending: false })
  if (error) return { themes: [], error: error.message }
  const people = (data ?? []) as { influence_id: string; name: string; kind: string; created_at: string }[]
  const counts = new Map<string, number>()
  if (people.length) {
    const { data: pictures } = await db().from('style_influence_image').select('influence_id').in('influence_id', people.map((p) => p.influence_id)).neq('status', 'rejected')
    for (const p of (pictures ?? []) as { influence_id: string }[]) counts.set(p.influence_id, (counts.get(p.influence_id) ?? 0) + 1)
  }
  const themes = people.map((p): ReelTheme => {
    const n = counts.get(p.influence_id) ?? 0
    return { project_id: PREFIX + p.influence_id, title: plain(p.name), kind: 'icon', status: 'done', error: null, anchors: n, anchors_planned: n, looks: n, shot: n, shooting: 0, created_at: p.created_at }
  })
  return { themes: themes.sort((a, b) => b.shot - a.shot) }
}

/** An icon's photographs, each as a "piece" with the one look that is the photograph itself. */
export async function getIconFrames(themeId: string): Promise<{ title?: string; anchors: ReelAnchor[]; error?: string }> {
  const id = iconId(themeId)
  if (!id) return { anchors: [], error: 'That is not an icon' }
  const [{ data: person }, { data: pictures, error }] = await Promise.all([
    db().from('style_influence').select('name').eq('influence_id', id).maybeSingle(),
    db().from('style_influence_image').select('image_id, image_url, created_at').eq('influence_id', id).neq('status', 'rejected').order('created_at', { ascending: true }),
  ])
  if (error || !person) return { anchors: [], error: error?.message ?? 'That person is no longer there' }
  const anchors = ((pictures ?? []) as { image_id: string; image_url: string }[]).map((p, index): ReelAnchor => ({
    index, slot: 'look',
    piece: { item_id: p.image_id, image_url: p.image_url, name: `Picture ${index + 1}`, brand: null, price: '', slot: 'anchor' },
    looks: [{ look_id: p.image_id, decision: 'picked', shoot_url: p.image_url, shooting: false, shoot_error: null, pieces: [] }],
  }))
  return { title: plain(person.name), anchors }
}

/** The person by that name, made (as a draft, seen by no member) if she is not there yet. */
export async function startIcon(name: string): Promise<{ project_id?: string; error?: string }> {
  const clean = plain(name).slice(0, 60)
  if (clean.length < 2) return { error: 'Type a name' }
  const slug = clean.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  if (!slug) return { error: 'Type a name' }
  const { data: there } = await db().from('style_influence').select('influence_id').eq('slug', slug).maybeSingle()
  if (there) return { project_id: PREFIX + there.influence_id }
  const { data, error } = await db().from('style_influence').insert({ name: clean, slug, kind: 'celebrity', status: 'draft' }).select('influence_id').single()
  if (error || !data) return { error: error?.message ?? 'She could not be added' }
  return { project_id: PREFIX + data.influence_id }
}

async function keepPicture(id: string, imageUrl: string, sourceUrl: string | null): Promise<Result> {
  const { error } = await db().from('style_influence_image').insert({ influence_id: id, image_url: imageUrl, source_url: sourceUrl })
  return error ? { error: error.message } : {}
}

/** A picture from a link: copied into MYRA's own Cloudinary, then kept against the person. */
export async function addIconPictureFromLink(themeId: string, link: string): Promise<Result> {
  const id = iconId(themeId)
  if (!id) return { error: 'That is not an icon' }
  if (!/^https:\/\/\S+$/i.test(link)) return { error: 'That is not a link to a picture' }
  const url = await persistImageToCloudinary(link, { folder: folderOf(id), publicId: `icon-${Date.now()}-${crypto.randomBytes(3).toString('hex')}` })
  if (!url) return { error: 'That picture could not be fetched. Save it and drop the file in instead' }
  return keepPicture(id, url, link)
}

/** Where the browser may put a picture file dropped in for this person. */
export function signIconUpload(themeId: string): { url: string; fields: Record<string, string> } | { error: string } {
  const id = iconId(themeId)
  if (!id) return { error: 'That is not an icon' }
  if (!cloudinaryConfigured()) return { error: 'Cloudinary is not set up on this server' }
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig()
  const signed: Record<string, string> = {
    folder: folderOf(id),
    public_id: `icon-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: String(Math.floor(Date.now() / 1000)),
  }
  const toSign = Object.keys(signed).sort().map((k) => `${k}=${signed[k]}`).join('&')
  const signature = crypto.createHash('sha1').update(toSign + apiSecret).digest('hex')
  return { url: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, fields: { ...signed, api_key: apiKey, signature } }
}

/** A dropped file, once it is up: kept only if it is where signIconUpload said to put it. */
export async function addIconPictureUploaded(themeId: string, uploadedUrl: string): Promise<Result> {
  const id = iconId(themeId)
  if (!id || !cloudinaryConfigured()) return { error: 'That is not an icon' }
  const head = `https://res.cloudinary.com/${getCloudinaryConfig().cloudName}/image/upload/`
  if (!uploadedUrl.startsWith(head) || !uploadedUrl.includes(`/${folderOf(id)}/icon-`) || /[\s?#]/.test(uploadedUrl)) return { error: 'That picture is not one uploaded here' }
  return keepPicture(id, uploadedUrl, null)
}

/** The made video, kept as a draft post. It has no pieces: it is her own clothes, not the library's. */
export async function createIconPost(input: { themeId: string; imageIds: string[]; uploadedUrl: string; templateId: string; words: string | null }): Promise<Result> {
  const id = iconId(input.themeId)
  if (!id) return { error: 'That is not an icon' }
  const template = videoTemplate(input.templateId)
  const addresses = reelAddresses(input.uploadedUrl)
  if (!addresses) return { error: 'That video is not one made here' }
  const count = Array.from(new Set(input.imageIds)).slice(0, REEL_MAX_FRAMES).length
  if (count < template.min) return { error: `${template.name} needs at least ${template.min} pictures` }
  const { data: person } = await db().from('style_influence').select('name').eq('influence_id', id).maybeSingle()
  if (!person) return { error: 'That person is no longer there' }

  const name = plain(person.name)
  const words = input.words?.trim().slice(0, 60) || null
  const slide: PostImage = { url: addresses.cover, video_url: addresses.video, template_id: null, template_name: template.name, text: words }
  const { data, error } = await db().from('instagram_post').insert({
    look_id: null, project_id: null, project_title: `${template.name}: ${name}`, photo_url: addresses.cover,
    pieces: [], images: [slide], status: 'ready',
  }).select('post_id').single()
  if (error || !data) return { error: error?.message ?? 'The video could not be kept' }

  try {
    const caption = await writeCaption({
      pieces: [], projectTitle: `${template.name}: ${name}`, templateName: null, templateNotes: null, wordsOnPicture: words,
      examples: await reelCaptionExamples(),
      about: `The post: a short video called "The Icon Edit", ${count} outfits worn by ${name}, passing across the screen and stopping on some of them. No pieces are listed and none are for sale: write about her style and what makes these outfits hers, in MYRA's voice. Do not claim she is connected to MYRA, do not invent facts about her, and name no brands you cannot see named here.`,
    })
    await db().from('instagram_post').update({ caption }).eq('post_id', data.post_id).eq('caption', '')
  } catch (err) {
    console.error('[instagram-studio] icon caption', err)
  }
  return {}
}

// INSTAGRAM STUDIO — the pictures and app screens a phone page is made from (phone-slide.ts).
//
// They live in two Cloudinary folders and are listed from there, so there is no table to keep.
// REMOVE marks a picture `hidden` rather than deleting it: a post drawn from it can always be
// drawn again.

import 'server-only'
import crypto from 'node:crypto'
import { getCloudinaryConfig } from '@/lib/cloudinary-config'
import { uploadImageBytesToCloudinary } from '@/lib/cloudinary-persist'
import { assetName, readAssetName, readSlotTag, slotTag, type PhoneAsset, type PhoneLibrary } from './phone-slide'

export const PHONE_FOLDERS = { pictures: 'instagram-phone-pictures', screens: 'instagram-phone-screens', art: 'instagram-art-pictures' } as const
export type PhoneKind = keyof typeof PHONE_FOLDERS
const HIDDEN = 'hidden'
const FRESH_MS = 60_000
let kept: { at: number; library: PhoneLibrary } | null = null

async function list(kind: PhoneKind): Promise<PhoneAsset[]> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig()
  const out: (PhoneAsset & { at: string })[] = []
  let cursor = ''
  do {
    const q = new URLSearchParams({ prefix: `${PHONE_FOLDERS[kind]}/`, max_results: '200', tags: 'true', ...(cursor ? { next_cursor: cursor } : {}) })
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/resources/image/upload?${q}`, {
      headers: { authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` }, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error('The saved pictures could not be read. Try again in a minute')
    const json = await res.json() as { resources?: { public_id: string; secure_url: string; created_at: string; tags?: string[] }[]; next_cursor?: string }
    for (const r of json.resources ?? []) if (!r.tags?.includes(HIDDEN)) out.push({ id: r.public_id, url: r.secure_url, at: r.created_at, slot: readSlotTag(r.tags), ...readAssetName(r.public_id) })
    cursor = json.next_cursor ?? ''
  } while (cursor)
  return out.sort((a, b) => b.at.localeCompare(a.at)).map(({ at: _, ...a }) => a)
}

export async function phoneLibrary(): Promise<PhoneLibrary> {
  if (kept && Date.now() - kept.at < FRESH_MS) return kept.library
  const [pictures, screens, art] = await Promise.all([list('pictures'), list('screens'), list('art')])
  kept = { at: Date.now(), library: { pictures, screens, art } }
  return kept.library
}

export async function addPhoneAsset(kind: PhoneKind, input: { data: Buffer; contentType: string; group: string; label: string; slot?: number[] }): Promise<PhoneAsset | null> {
  const url = await uploadImageBytesToCloudinary(input.data, input.contentType, { folder: PHONE_FOLDERS[kind], publicId: assetName(input.group, input.label, Date.now().toString(36)) })
  kept = null
  if (!url) return null
  const id = decodeURIComponent(url.replace(/^.*\/upload\/(v\d+\/)?/, '').replace(/\.\w+$/, ''))
  if (input.slot && !(await tagAsset(id, slotTag(input.slot)))) return null
  return { id, url, slot: input.slot, ...readAssetName(id) }
}

async function tagAsset(id: string, tag: string): Promise<boolean> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig()
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = crypto.createHash('sha1').update(`command=add&public_ids=${id}&tag=${tag}&timestamp=${timestamp}${apiSecret}`).digest('hex')
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/tags`, {
    method: 'POST', body: new URLSearchParams({ command: 'add', tag, 'public_ids[]': id, timestamp, api_key: apiKey, signature }), signal: AbortSignal.timeout(15_000),
  }).catch(() => null)
  kept = null
  return !!res?.ok
}

/** Take a picture off the list. Posts already made from it keep it. */
export async function hidePhoneAsset(id: string): Promise<boolean> {
  return Object.values(PHONE_FOLDERS).some((f) => id.startsWith(`${f}/`)) && tagAsset(id, HIDDEN)
}

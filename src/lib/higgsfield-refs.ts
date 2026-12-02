// De-identify the reference pictures a Higgsfield shoot is given.
//
// The generator is asked for a brand-new invented model, but when a reference
// is the brand's own photo of its model it copies her face, pose and backdrop
// instead — and leaks whatever else she is wearing into the look. The prompt
// cannot stop that; only a reference without a readable face can. Cloudinary
// pixelates faces on delivery (toHiggsfieldJpg's e_pixelate_faces), but only
// for pictures it hosts, and nearly every item photo lives on the brand's own
// CDN. So every non-Cloudinary reference is re-hosted once (keyed by its URL,
// reused for every later shoot) and then served with the face transform.
//
// Only the REFERENCE is blurred. The picture the shoot produces is a full,
// sharp, invented person.

import 'server-only'
import crypto from 'node:crypto'
import { persistImageToCloudinary, isCloudinaryUrl } from '@/lib/cloudinary-persist'
import { cloudinaryCloudName } from '@/lib/cloudinary-config'
import { toHiggsfieldJpg } from '@/lib/higgsfield-shoot'

const FOLDER = 'shoot-refs'

/** Remembered for the life of the process so a batch of shoots asks Cloudinary once per picture. */
const known = new Map<string, string>()

function publicIdFor(url: string): string {
  return `ref-${crypto.createHash('sha1').update(url).digest('hex').slice(0, 24)}`
}

/** Does Cloudinary already hold this re-hosted reference? (HEAD on the plain delivery URL.) */
async function alreadyHosted(cloud: string, publicId: string): Promise<string | null> {
  const plain = `https://res.cloudinary.com/${cloud}/image/upload/${FOLDER}/${publicId}`
  try {
    const res = await fetch(plain, { method: 'HEAD', signal: AbortSignal.timeout(8000) })
    return res.ok ? plain : null
  } catch {
    return null
  }
}

/**
 * One reference → a Cloudinary URL with faces pixelated. A Cloudinary URL is
 * transformed in place; anything else is re-hosted first (cached). When the
 * re-host fails the original URL is returned so the shoot still runs — the
 * failure is logged, since that shoot may copy the brand's model.
 */
export async function deidentifyReference(url: string): Promise<string> {
  if (!url || !/^https?:\/\//i.test(url)) return url
  if (isCloudinaryUrl(url)) return toHiggsfieldJpg(url)
  const hit = known.get(url)
  if (hit) return hit

  const cloud = cloudinaryCloudName()
  const publicId = publicIdFor(url)
  let hosted = cloud ? await alreadyHosted(cloud, publicId) : null
  if (!hosted) hosted = await persistImageToCloudinary(url, { folder: FOLDER, publicId })
  if (!hosted) {
    console.error('[higgsfield-refs] could not re-host reference — faces will not be blurred:', url.slice(0, 120))
    return url
  }
  const out = toHiggsfieldJpg(hosted)
  known.set(url, out)
  return out
}

/** All of a shoot's references, de-identified in parallel, order kept. */
export async function deidentifyReferences(urls: string[]): Promise<string[]> {
  return Promise.all((urls ?? []).map((u) => deidentifyReference(u)))
}

// Which model photographs can stand in a row. Line-up, Front row and The Icon Edit put cut-out
// figures side by side, and only a figure standing, full length and facing the camera reads
// there: Chloe, 2026-12-21, on the first Front row: a model caught mid-stride came out half the
// height of the rest, and one seen from behind "doesn't look very good". Haiku looks at each
// photograph once (a fraction of a penny); the answer is kept for the life of the server and,
// by the page, in the browser. A check that could not run says nothing, and the photograph is
// then used: this is about how a film looks, not a gate on what members see.

import Anthropic from '@anthropic-ai/sdk'
import { cloudinaryConfigured, getCloudinaryConfig } from '@/lib/cloudinary-config'

export interface Pose { ok: boolean; why: string }

const seen = new Map<string, Pose>()
const MOST = 16

const POSE_READER = `You check fashion photographs for a video in which cut-out figures stand side by side in a row, all the same height.

Judge the main person in each picture. A picture WORKS in the row only when all of this is true:
- she is shown full length: the top of her head and her feet are both in the picture
- she is upright
- her body faces the camera, straight on or turned only a little
- she is standing, or walking towards the camera with a short step (her legs close together)
- nobody and nothing covers part of her, and nobody else stands beside her at the same size (people small in the distance do not matter)

It does NOT work when she is striding with her legs wide apart, is seen side-on or from behind (looking back over a shoulder counts as from behind), is sitting, crouching or leaning far over, is cropped at the knee or closer, or is partly hidden.

Reply with JSON only: {"pictures":[{"n":1,"ok":true,"why":"standing, facing forward"}]}, one entry per picture in order. "why" is at most five plain words for the pose: "standing, facing forward", "walking side-on", "seen from behind", "cropped at the knee", "someone beside her".`

/** Each photograph's pose, for those that could be read. Only MYRA's own Cloudinary pictures are looked at. */
export async function readPoses(urls: string[]): Promise<Record<string, Pose>> {
  const out: Record<string, Pose> = {}
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!cloudinaryConfigured()) return out
  const head = `https://res.cloudinary.com/${getCloudinaryConfig().cloudName}/image/upload/`
  const mine = Array.from(new Set(urls)).filter((u) => typeof u === 'string' && u.startsWith(head) && !/[\s?#]/.test(u))
  for (const u of mine) { const known = seen.get(u); if (known) out[u] = known }
  const fresh = mine.filter((u) => !seen.has(u)).slice(0, MOST)
  if (!fresh.length || !apiKey) return out
  try {
    const client = new Anthropic({ apiKey })
    const response = await client.messages.create({
      model: 'claude-haiku-5-5',
      // A yes or no per picture: no thinking, or the allowance goes on it and no answer comes back.
      thinking: { type: 'disabled' },
      max_tokens: 1500,
      system: POSE_READER,
      messages: [{
        role: 'user',
        content: fresh.flatMap((u, i) => [
          { type: 'text' as const, text: `Picture ${i + 1}` },
          { type: 'image' as const, source: { type: 'url' as const, url: `${head}f_jpg,q_70,w_360,c_limit/${u.slice(head.length)}` } },
        ]),
      }],
    })
    const raw = response.content.filter((b) => b.type === 'text').map((b: any) => b.text).join('\n')
    const first = raw.indexOf('{')
    const last = raw.lastIndexOf('}')
    if (first === -1 || last <= first) return out
    const pictures = JSON.parse(raw.slice(first, last + 1)).pictures
    for (const p of Array.isArray(pictures) ? pictures : []) {
      const url = fresh[Number(p?.n) - 1]
      if (!url || typeof p?.ok !== 'boolean') continue
      const pose = { ok: p.ok, why: typeof p?.why === 'string' ? p.why.replace(/\s+/g, ' ').trim().slice(0, 40) : '' }
      seen.set(url, pose)
      out[url] = pose
    }
  } catch (err) {
    console.error('[instagram-studio] poses', err)
  }
  return out
}

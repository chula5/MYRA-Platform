import { listProjectPhotos } from '@/lib/review-photos'
import { listMadePhotos } from '@/lib/instagram-studio/made-outfits'
import { loadState } from '@/lib/instagram-studio/store'
import InstagramClient from './InstagramClient'

export const dynamic = 'force-dynamic'

// INSTAGRAM STUDIO — a template + an outfit photo from a project → a post for @myraassistant;
// and VIDEOS: an idea → a theme of outfits (an Outfit Review project) → a film of it.
export default async function InstagramStudioPage({ searchParams }: { searchParams: { instagram_error?: string; instagram_connected?: string } }) {
  const [state, photos, made] = await Promise.all([loadState(), listProjectPhotos(), listMadePhotos().catch((err) => { console.error('[instagram-studio] made photos', err); return [] })])
  return (
    <div>
      <div className="mb-6">
        <p className="text-[11px] tracking-[0.113em] text-[#6B6B6B] mb-2">MYRA ADMIN STUDIO</p>
        <h1 className="text-[28px] tracking-[0.045em] text-[#4A4E57]">INSTAGRAM</h1>
        <p className="mt-3 max-w-[760px] text-[12px] tracking-[0.04em] text-[#6B6B6B] leading-relaxed">
          THEMES brings in ideas for posts every morning; press one and MYRA composes outfits around it. Or choose a template and an outfit photo:
          MYRA remakes the template with that outfit and writes the caption. Any draft can be given a cover, chosen from five. Under VIDEOS, a theme
          or an icon becomes a short film. 3 WAYS
          styles one piece for three occasions and makes the posts in batches. PHONE SCREENS puts any screen of the app on a phone over a wardrobe picture. WRITING holds carousels carried by their words. Nothing goes to Instagram until you press POST or give it a time.
        </p>
      </div>
      <InstagramClient
        initial={state}
        groups={[...photos.groups, ...made]}
        photosError={photos.error ?? null}
        notice={{ error: searchParams.instagram_error ?? null, connected: searchParams.instagram_connected === '1' }}
      />
    </div>
  )
}

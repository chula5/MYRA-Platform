import { listProjectPhotos } from '@/lib/review-photos'
import { loadState } from '@/lib/instagram-studio/store'
import InstagramClient from './InstagramClient'

export const dynamic = 'force-dynamic'

// INSTAGRAM STUDIO — a template + an outfit photo from a project → a post for @myraassistant;
// and VIDEOS: an idea → a theme of outfits (an Outfit Review project) → a film of it.
export default async function InstagramStudioPage({ searchParams }: { searchParams: { instagram_error?: string; instagram_connected?: string } }) {
  const [state, photos] = await Promise.all([loadState(), listProjectPhotos()])
  return (
    <div>
      <div className="mb-6">
        <p className="text-[11px] tracking-[0.113em] text-[#6B6B6B] mb-2">MYRA ADMIN STUDIO</p>
        <h1 className="text-[28px] tracking-[0.045em] text-[#4A4E57]">INSTAGRAM</h1>
        <p className="mt-3 max-w-[760px] text-[12px] tracking-[0.04em] text-[#6B6B6B] leading-relaxed">
          Choose a template and an outfit photo from a project. MYRA remakes the template with that outfit, writes the caption from its pieces, and
          keeps it here as a draft. Under VIDEOS, an idea becomes a theme of outfits and a film of them. Nothing goes to Instagram until you press POST.
        </p>
      </div>
      <InstagramClient
        initial={state}
        groups={photos.groups}
        photosError={photos.error ?? null}
        notice={{ error: searchParams.instagram_error ?? null, connected: searchParams.instagram_connected === '1' }}
      />
    </div>
  )
}

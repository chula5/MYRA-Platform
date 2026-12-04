import Navigation from '@/components/navigation/Navigation'
import { getOutfit } from '@/lib/admin-queries'
import OutfitDetailClient from './OutfitDetailClient'

export const dynamic = 'force-dynamic'
// A tap on a piece may wait on MYRA's eye; the route needs the minute, not the seconds a page normally gets.
export const maxDuration = 60

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ styleItem?: string; itemType?: string; mode?: string }>
}

export default async function OutfitDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { styleItem, itemType, mode } = await searchParams

  // Service-role read so all of the outfit's items (and hotspots) show, even
  // when an item's status would hide it from anonymous RLS.
  const outfit = await getOutfit(id)

  return (
    <>
      <Navigation />
      <main className="pt-16 min-h-screen bg-white">
        {!outfit ? (
          <p className="text-[16px] text-[#5B5F66] py-24 text-center">Outfit not found</p>
        ) : (
          <OutfitDetailClient
            outfitId={id}
            initialOutfit={outfit}
            showBrowseButtons
            styleItemId={styleItem}
            itemType={itemType}
            mode={mode as 'similar' | 'explore' | undefined}
          />
        )}
      </main>
    </>
  )
}

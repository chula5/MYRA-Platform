import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import AppFirstOpen from '@/components/me/AppFirstOpen'
import { loadMyLooks, markNotificationsRead } from './actions'
import MyLooksClient, { type LooksLanding } from './MyLooksClient'

export const dynamic = 'force-dynamic'

// Her ask composes in the background once the response has gone out; the
// route needs the minutes for that, not the seconds a page normally gets.
export const maxDuration = 300

const SHELF_KEYS = ['emailed', 'asked', 'inspiration', 'new', 'saved'] as const

export default async function MyLooksPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  // LOOKS is where she lands (Chloe, 2026-11-29), so her first time — the
  // welcome, then the tour — starts here, as it used to from For You.
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/signin')
  const isAdmin = user.id === process.env.ADMIN_USER_ID
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  if (!isAdmin && !meta.welcomed_at && !meta.toured_at) redirect('/me/welcome')
  const appWelcomed = isAdmin || !!meta.app_welcomed_at
  const sp = (await searchParams) ?? {}
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : undefined)
  const view = await loadMyLooks()
  // Seeing the page is reading the notification.
  if (view.unread) await markNotificationsRead()
  // A link from an email: ?look=<id> opens that outfit, ?emailed=<delivery>&piece=<item>
  // opens that note's outfits for one piece, ?saved=1 says SAVE worked.
  const shelf = SHELF_KEYS.find((k) => k === one('shelf'))
  const landing: LooksLanding | undefined = one('look') || one('emailed') || shelf || one('saved')
    ? { look: one('look'), emailed: one('emailed'), piece: one('piece'), shelf, saved: one('saved') === '1' }
    : undefined
  return (
    <>
      <AppFirstOpen welcomed={appWelcomed} />
      <MyLooksClient view={view} initialQuery={one('q') ?? ''} landing={landing} />
    </>
  )
}

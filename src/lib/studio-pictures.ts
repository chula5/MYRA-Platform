import { createAdminClient } from '@/lib/supabase-server'

/** Outfits MYRA's studio shot on models — the newest live outfits on the
 *  feed, each a real styled look. Used where a page wants a model picture
 *  (the welcome's backdrop, For You's TRY IT). None → empty list. */
export async function studioPictures(limit = 6): Promise<string[]> {
  try {
    const { data } = await (createAdminClient() as any)
      .from('outfit')
      .select('image_url')
      .eq('status', 'live')
      .not('image_url', 'is', null)
      .order('published_at', { ascending: false })
      .limit(limit)
    return ((data ?? []) as { image_url: string | null }[]).map((r) => r.image_url).filter((u): u is string => !!u)
  } catch {
    return []
  }
}

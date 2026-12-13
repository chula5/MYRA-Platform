// TIDIED AWAY — what a member has removed from her Looks (migration 0129).
// Removing is a date on the row, never a delete, so Undo always works and her
// answers keep teaching. Read through here so every page agrees.

/** The deliveries (occasions, inspirations) she has removed. Empty when none — or before migration 0129. */
export async function tidiedDeliveries(admin: any, memberId: string): Promise<Set<string>> {
  const { data, error } = await admin.from('pilot_delivery').select('delivery_id').eq('member_id', memberId).not('hidden_at', 'is', null)
  if (error) return new Set()
  return new Set(((data ?? []) as any[]).map((d) => d.delivery_id as string))
}

/** The inspiration pictures she has removed. */
export async function tidiedInspirations(admin: any, memberId: string): Promise<Set<string>> {
  const { data, error } = await admin.from('member_inspiration').select('inspiration_id').eq('member_id', memberId).not('hidden_at', 'is', null)
  if (error) return new Set()
  return new Set(((data ?? []) as any[]).map((d) => d.inspiration_id as string))
}

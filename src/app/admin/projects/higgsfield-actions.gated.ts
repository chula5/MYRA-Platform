'use server'

// The browser-callable surface of ./higgsfield-actions.ts — admin only. Every export here
// checks the admin before doing anything. Server code that runs without an
// admin session (cron, lib, /me actions) imports ./higgsfield-actions directly instead.

import { assertAdmin } from '@/lib/admin-audit'
import * as impl from './higgsfield-actions'

export async function generateHiggsfieldShoot(...args: Parameters<typeof impl.generateHiggsfieldShoot>): Promise<Awaited<ReturnType<typeof impl.generateHiggsfieldShoot>>> {
  await assertAdmin()
  // The browser never chooses the Higgsfield model or hands it file paths (the 4th argument is server-only).
  return impl.generateHiggsfieldShoot(args[0], args[1], args[2])
}

export async function generateHiggsfieldShootForOutfit(...args: Parameters<typeof impl.generateHiggsfieldShootForOutfit>): Promise<Awaited<ReturnType<typeof impl.generateHiggsfieldShootForOutfit>>> {
  await assertAdmin()
  return impl.generateHiggsfieldShootForOutfit(...args)
}

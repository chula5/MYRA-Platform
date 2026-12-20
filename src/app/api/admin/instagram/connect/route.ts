// INSTAGRAM STUDIO — "Connect @myraassistant". Admin only. The same Instagram sign-in the
// Archival Looks connect uses, asked for the posting permission as well, with the same
// signed state + cookie nonce; the shared callback (/api/instagram/callback) sees the
// 'instagram_house' kind and keeps the sign-in for the house instead of a member.

import { NextResponse, type NextRequest } from 'next/server'
import crypto from 'node:crypto'
import { isAdminRequest } from '@/lib/admin-request'
import { instagramAuthUrl, instagramConfigured } from '@/lib/archival/instagram'
import { emailSecretsConfigured, signState } from '@/lib/email/secrets'
import { HOUSE_SCOPE } from '@/lib/instagram-studio/publish'

export const dynamic = 'force-dynamic'

const RETURN_TO = '/admin/instagram'

export async function GET(req: NextRequest) {
  const back = (msg: string) => NextResponse.redirect(new URL(`${RETURN_TO}?instagram_error=${encodeURIComponent(msg)}`, req.url))
  if (!(await isAdminRequest())) return back('Sign in to the admin first')
  if (!instagramConfigured() || !emailSecretsConfigured()) return back('The Instagram app is not set up on this server yet')

  const nonce = crypto.randomBytes(16).toString('hex')
  const res = NextResponse.redirect(instagramAuthUrl(signState({ memberId: 'house', returnTo: RETURN_TO, nonce, kind: 'instagram_house' }), HOUSE_SCOPE))
  res.cookies.set('myra_ig_nonce', nonce, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/' })
  return res
}

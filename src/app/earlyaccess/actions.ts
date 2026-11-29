'use server'

import { MEMBER_HOME } from '@/lib/member-home'
import { redirect } from 'next/navigation'
import { createServerClient, createAdminClient } from '@/lib/supabase-server'
import { recordEarlyAccessLogin } from './activity'
import { recordLandingEvent } from '@/app/actions/landing-analytics'
import { EARLY_ACCESS_INVITE_CODE } from './invite'
import { recordSignOn } from '@/lib/sign-on'

const ROLE = 'early_access'

export async function earlyAccessSignIn(formData: FormData) {
  const email = ((formData.get('email') as string) || '').trim().toLowerCase()
  const password = (formData.get('password') as string) || ''

  if (!email || !password) {
    redirect(`/signin?error=${encodeURIComponent('Enter your email and password')}`)
  }

  const supabase = await createServerClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    await recordSignOn({ step: 'sign_in_failed', ok: false, email, detail: 'password' })
    redirect(`/signin?error=${encodeURIComponent('Incorrect email or password')}`)
  }

  if (data.user) {
    await recordEarlyAccessLogin(data.user.id)
    await recordSignOn({ step: 'signed_in', authUserId: data.user.id, email, detail: 'password' })
  }

  // Where she was on her way to — the Mirror connect flow, for one — wins
  // over the member home. Only a same-origin path is honoured.
  const next = ((formData.get('next') as string) || '').trim()
  if (next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) redirect(next)
  // Accepted members land in the private member area; anyone else is turned
  // away by the /me layout.
  redirect(MEMBER_HOME)
}

// Public self-sign-up via the shareable invite link (/earlyaccess/join?key=…).
export async function earlyAccessSignUp(formData: FormData) {
  const key = ((formData.get('key') as string) || '').trim()
  const email = ((formData.get('email') as string) || '').trim().toLowerCase()
  const password = (formData.get('password') as string) || ''
  const confirm = (formData.get('confirm') as string) || ''

  const back = (msg: string) =>
    redirect(`/earlyaccess/join?key=${encodeURIComponent(key)}&error=${encodeURIComponent(msg)}`)

  if (key !== EARLY_ACCESS_INVITE_CODE) back('This sign-up link is invalid')
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back('Enter a valid email address')
  if (!password || password.length < 8) back('Password must be at least 8 characters')
  if (password !== confirm) back('Passwords do not match')

  const admin = createAdminClient()
  const { error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // no email step — they can sign in immediately
    user_metadata: { role: ROLE },
  })
  if (createErr) {
    if (/already|exists|registered/i.test(createErr.message)) {
      redirect(`/signin?error=${encodeURIComponent('You already have an account — sign in below')}`)
    }
    back('Could not create your account — please try again')
  }

  // Sign them straight in and send them to The Edit.
  const supabase = await createServerClient()
  const { data, error: signErr } = await supabase.auth.signInWithPassword({ email, password })
  if (signErr) {
    redirect(`/signin?error=${encodeURIComponent('Account created — please sign in')}`)
  }
  if (data.user) await recordEarlyAccessLogin(data.user.id)
  await recordLandingEvent('account_signup')
  redirect(MEMBER_HOME)
}

// Open, public sign-up (no invite key) — lets anyone create a login from the
// landing page to start saving outfits and get personalised recommendations.
export async function publicSignUp(formData: FormData) {
  const email = ((formData.get('email') as string) || '').trim().toLowerCase()
  const password = (formData.get('password') as string) || ''
  const confirm = (formData.get('confirm') as string) || ''
  const ref = ((formData.get('ref') as string) || '').trim() || null

  const back = (msg: string) => redirect(`/signin?mode=signup&error=${encodeURIComponent(msg)}`)

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back('Enter a valid email address')
  if (!password || password.length < 8) back('Password must be at least 8 characters')
  if (password !== confirm) back('Passwords do not match')

  const admin = createAdminClient()
  const { error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { role: ROLE },
  })
  if (createErr) {
    if (/already|exists|registered/i.test(createErr.message)) {
      redirect(`/signin?error=${encodeURIComponent('You already have an account — sign in')}`)
    }
    back('Could not create your account — please try again')
  }

  const supabase = await createServerClient()
  const { data, error: signErr } = await supabase.auth.signInWithPassword({ email, password })
  if (signErr) redirect(`/signin?error=${encodeURIComponent('Account created — please sign in')}`)
  if (data.user) await recordEarlyAccessLogin(data.user.id)
  await recordLandingEvent('account_signup', '/', ref)
  // A sign-up from the middle of another flow (Mirror connect) returns there.
  const next = ((formData.get('next') as string) || '').trim()
  if (next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) redirect(next)
  redirect(MEMBER_HOME)
}

export async function earlyAccessSignOut() {
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) await recordSignOn({ step: 'signed_out', authUserId: user.id, email: user.email })
  await supabase.auth.signOut()
  redirect('/signin')
}

import { MEMBER_HOME } from '@/lib/member-home'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase-server'
import AuthForm from '@/app/earlyaccess/AuthForm'
import { resolveClientMember } from '@/lib/client-member'
import AppDoor from '@/components/AppDoor'
import WebOnly from '@/components/WebOnly'

export const dynamic = 'force-dynamic'

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; mode?: string; next?: string }>
}) {
  const { error, mode, next } = await searchParams

  // Where she was on her way to — the Mirror connect flow, for one. Only a
  // same-origin path is ever honoured, never an off-site address.
  const back = next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : null

  // Already signed in → straight to the private member area, or back to
  // wherever she was heading.
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const isAdmin = user.id === process.env.ADMIN_USER_ID
    if (isAdmin || (await resolveClientMember())) redirect(back ?? MEMBER_HOME)
    redirect('/')
  }

  return (
    <>
      {/* Inside the iPhone app this page is the front door: logo, SIGN IN, CREATE ACCOUNT — never the website. */}
      <AppDoor state="out" error={error} />
      {/* The website's page — white ground and form — is invisible in the app
          from the first paint (WebOnly), so the wait is the door's pearl. */}
      <WebOnly>
        {/* The same silver ground as the landing page, the form on the house's
            soft white card (as on the invite login). */}
        <main className="normal-case [&_*]:normal-case min-h-screen myra-texture flex flex-col items-center justify-center px-5 py-12">
          <div className="myra-silver-card w-full max-w-[clamp(600px,42vw,1100px)] flex justify-center px-4 sm:px-[clamp(56px,4vw,110px)] py-10 sm:py-[clamp(56px,4vw,110px)]">
            <AuthForm initialMode={mode === 'signup' ? 'signup' : 'signin'} error={error} next={back} />
          </div>
          <Link href="/" className="mt-[clamp(40px,2.6vw,70px)] text-[clamp(15px,1.2vw,30px)] font-medium text-[#5B5F66] hover:text-[#0B0C0E] transition-colors">
            ← Back to MYRA
          </Link>
        </main>
      </WebOnly>
    </>
  )
}

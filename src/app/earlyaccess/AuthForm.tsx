'use client'

import { useState, useEffect } from 'react'
import { earlyAccessSignIn, publicSignUp } from './actions'
import { getStoredRef } from '@/lib/ref'
import { createClient } from '@/lib/supabase'
import CodeSignIn from '@/app/signin/CodeSignIn'

const INPUT =
  'w-full border border-[#E2E0DB] bg-white rounded-[clamp(14px,1vw,28px)] px-[clamp(20px,1.5vw,40px)] py-[clamp(16px,1.1vw,30px)] text-[clamp(17px,1.3vw,34px)] tracking-[0.03em] text-[#2B2B2B] placeholder:text-[#A8A8A4] focus:outline-none focus:border-[#0A0A0A] transition-colors'

// ENTER, and then the mirror: from the press until her page arrives the
// mirror wiggles here, the way it does everywhere else in the house, so the
// door is never a button that seems to do nothing.
function EnterButton({ pending }: { pending: boolean }) {
  return (
    <>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="mt-2 bg-[#0A0A0A] text-white rounded-[clamp(14px,1vw,28px)] py-[clamp(16px,1.2vw,32px)] text-[clamp(15px,1.2vw,30px)] tracking-[0.12em] hover:bg-[#333] transition-colors duration-300 disabled:opacity-80"
      >
        {pending ? 'OPENING YOUR WARDROBE…' : 'ENTER'}
      </button>
      {pending && (
        <div className="text-center mt-3" aria-live="polite">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/myra-mirror-transparent.png" alt="" className="myra-mirror-wiggle h-14 w-auto mx-auto" />
        </div>
      )}
    </>
  )
}

// appDoor: inside the iPhone app's front door the logo is already above the
// form and there is no account to create from here (a login without an
// invite has nowhere to go) — so no mirror and no sign-up tab.
export default function AuthForm({ initialMode = 'signin', error, next, appDoor = false }: { initialMode?: 'signin' | 'signup'; error?: string; next?: string; appDoor?: boolean }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>(initialMode)
  const isSignup = mode === 'signup'
  // Email first, then a code: the app's door opens on it (a member Chloe has
  // written down needs no password yet); the website offers it under the
  // password form. A password error sent back by the server reopens the
  // password form, where it belongs.
  const [codeMode, setCodeMode] = useState(appDoor && !error)
  // From ENTER until her page arrives: the server action runs and redirects,
  // so this is only ever reset by the page that comes back (an error returns
  // a fresh form).
  const [entering, setEntering] = useState(false)
  // Carry the referral code into the sign-up so it can be attributed to a source.
  const [refCode, setRefCode] = useState('')
  useEffect(() => { setRefCode(getStoredRef() ?? '') }, [])

  // Forgot-password state
  const [resetEmail, setResetEmail] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const [resetErr, setResetErr] = useState<string | null>(null)

  async function sendReset(e: React.FormEvent) {
    e.preventDefault()
    if (resetBusy || !resetEmail.trim()) return
    setResetBusy(true)
    setResetErr(null)
    try {
      const supabase = createClient()
      const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (error) setResetErr('Could not send the reset email — please try again')
      else setResetSent(true)
    } catch {
      setResetErr('Could not send the reset email — please try again')
    }
    setResetBusy(false)
  }

  return (
    <div className="w-full max-w-[clamp(460px,32vw,880px)]">
      <div className="text-center mb-[clamp(36px,2.6vw,70px)]">
        {!appDoor && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/myra-mirror-transparent.png" alt="MYRA" className="h-[clamp(80px,7vw,190px)] w-auto mx-auto mb-[clamp(24px,1.8vw,48px)]" />
        )}
        <h1 className="text-[clamp(26px,2.6vw,66px)] tracking-[0.05em] text-[#4A4E57]">
          {mode === 'reset' ? 'RESET PASSWORD' : isSignup ? 'CREATE YOUR LOGIN' : codeMode ? 'SIGN IN' : 'WELCOME BACK'}
        </h1>
        <p className="mt-[clamp(16px,1.1vw,30px)] text-[clamp(16px,1.25vw,30px)] tracking-[0.03em] text-[#6B6B6B] leading-relaxed">
          {mode === 'reset'
            ? 'Enter your email and we’ll send you a link to reset your password.'
            : isSignup
              ? 'Save outfits and we’ll learn your taste to recommend looks made for you.'
              : codeMode
                ? 'Enter the email MYRA has for you and we’ll send you a code.'
                : 'Sign in to your wardrobe and personalised edit.'}
        </p>
      </div>

      {mode === 'reset' ? (
        <>
          {resetSent ? (
            <p className="text-[clamp(16px,1.25vw,30px)] tracking-[0.03em] text-[#4A4E57] leading-relaxed text-center py-4">
              If an account exists for <span className="text-[#0A0A0A]">{resetEmail.toUpperCase()}</span>, a reset link is on its way. Check your inbox.
            </p>
          ) : (
            <form onSubmit={sendReset} className="flex flex-col gap-[clamp(12px,0.9vw,24px)]">
              <input
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="EMAIL"
                className={INPUT}
              />
              {resetErr && <p className="text-[clamp(15px,1.1vw,26px)] tracking-[0.04em] text-[#B83A3A]">{resetErr.toUpperCase()}</p>}
              <button
                type="submit"
                disabled={resetBusy}
                className="mt-2 bg-[#0A0A0A] text-white rounded-[clamp(14px,1vw,28px)] py-[clamp(16px,1.2vw,32px)] text-[clamp(15px,1.2vw,30px)] tracking-[0.12em] hover:bg-[#333] transition-colors duration-300 disabled:opacity-50"
              >
                {resetBusy ? 'SENDING…' : 'SEND RESET LINK'}
              </button>
            </form>
          )}
          <button
            onClick={() => { setMode('signin'); setResetSent(false); setResetErr(null) }}
            className="mt-6 w-full text-center text-[clamp(15px,1.1vw,26px)] tracking-[0.1em] text-[#6B6B6B] hover:text-[#4A4E57]"
          >
            ← BACK TO SIGN IN
          </button>
        </>
      ) : (
        <>
          {/* Tabs */}
          {!appDoor && <div className="flex gap-1 p-1 bg-[#F2F2F2] rounded-full mb-[clamp(24px,1.6vw,44px)]">
            {(['signin', 'signup'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`flex-1 py-[clamp(12px,0.9vw,24px)] text-[13px] sm:text-[clamp(15px,1.1vw,26px)] tracking-[0.04em] sm:tracking-[0.06em] whitespace-nowrap rounded-full transition-colors ${
                  mode === m ? 'bg-white text-[#4A4E57] shadow-sm' : 'text-[#A8A8A4]'
                }`}
              >
                {m === 'signin' ? 'SIGN IN' : 'CREATE ACCOUNT'}
              </button>
            ))}
          </div>}

          {isSignup ? (
            <form action={publicSignUp} className="flex flex-col gap-[clamp(12px,0.9vw,24px)]">
              <input type="hidden" name="ref" value={refCode} readOnly />
              <input type="hidden" name="next" value={next ?? ''} readOnly />
              <input type="email" name="email" required autoComplete="email" placeholder="EMAIL" className={INPUT} />
              <input type="password" name="password" required autoComplete="new-password" placeholder="PASSWORD (MIN 8 CHARS)" className={INPUT} />
              <input type="password" name="confirm" required autoComplete="new-password" placeholder="CONFIRM PASSWORD" className={INPUT} />
              {error && <p className="text-[clamp(15px,1.1vw,26px)] tracking-[0.04em] text-[#B83A3A]">{error.toUpperCase()}</p>}
              <button type="submit" className="mt-2 bg-[#0A0A0A] text-white rounded-[clamp(14px,1vw,28px)] py-[clamp(16px,1.2vw,32px)] text-[clamp(15px,1.2vw,30px)] tracking-[0.12em] hover:bg-[#333] transition-colors duration-300">
                CREATE ACCOUNT
              </button>
            </form>
          ) : codeMode ? (
            <CodeSignIn next={next} onPassword={() => setCodeMode(false)} />
          ) : (
            <form action={earlyAccessSignIn} onSubmit={() => setEntering(true)} className="flex flex-col gap-[clamp(12px,0.9vw,24px)]">
              <input type="hidden" name="next" value={next ?? ''} readOnly />
              <input type="email" name="email" required autoComplete="email" placeholder="EMAIL" className={INPUT} />
              <input type="password" name="password" required autoComplete="current-password" placeholder="PASSWORD" className={INPUT} />
              {error && <p className="text-[clamp(15px,1.1vw,26px)] tracking-[0.04em] text-[#B83A3A]">{error.toUpperCase()}</p>}
              <EnterButton pending={entering} />
              <button
                type="button"
                onClick={() => { setMode('reset'); setResetErr(null) }}
                className="mt-2 text-center text-[clamp(15px,1.1vw,26px)] tracking-[0.09em] text-[#7C838B] hover:text-[#4A4E57]"
              >
                FORGOT PASSWORD?
              </button>
              <button
                type="button"
                onClick={() => setCodeMode(true)}
                className="mt-1 text-center text-[clamp(15px,1.1vw,26px)] tracking-[0.1em] text-[#7C838B] hover:text-[#4A4E57]"
              >
                EMAIL ME A CODE INSTEAD
              </button>
            </form>
          )}
        </>
      )}
    </div>
  )
}

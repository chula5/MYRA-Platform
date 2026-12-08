'use client'

// TRY MYRA — the quick way in.
//
// Opens on the 'myra:open-try' event (every TRY MYRA button). One calm page
// over the website: the MYRA mirror, "MYRA STYLES FOR …" flicking through its
// occasions, and an email box. She types her email, Continue sends a code, the
// code signs her in — a new email is given an account on the spot (the open
// door in signin/code-actions), a known one simply comes back in.

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import StylesFor from '@/components/StylesFor'
import CodeSignIn from '@/app/signin/CodeSignIn'
import { MEMBER_HOME } from '@/lib/member-home'

export default function TryModal({ signedIn = false }: { signedIn?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<'email' | 'code' | 'password'>('email')

  useEffect(() => {
    const onOpen = () => {
      // Already a member: nothing to ask her, straight to her rooms.
      if (signedIn) { router.push(MEMBER_HOME); return }
      setStep('email')
      setOpen(true)
    }
    window.addEventListener('myra:open-try', onOpen)
    return () => window.removeEventListener('myra:open-try', onOpen)
  }, [signedIn, router])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Try MYRA"
      className="fixed inset-0 z-[90] myra-pearl overflow-y-auto overscroll-contain"
      data-lenis-prevent
    >
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-label="Close"
        className="absolute right-[clamp(16px,2vw,48px)] top-[clamp(16px,2vw,48px)] flex items-center justify-center rounded-full bg-white/80 text-[#2B2B2B] hover:bg-white transition-colors w-[clamp(48px,3.4vw,84px)] h-[clamp(48px,3.4vw,84px)] text-[clamp(22px,1.7vw,42px)] leading-none shadow-[0_10px_24px_-12px_rgba(0,0,0,0.35)]"
      >
        ×
      </button>

      <div className="min-h-full flex flex-col items-center justify-center px-5 py-[clamp(72px,8vh,160px)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/myra-mirror-transparent.png" alt="MYRA" className="h-[clamp(96px,9vw,230px)] w-auto" />

        <div className="mt-[clamp(28px,2.4vw,64px)] w-full">
          <StylesFor compact />
        </div>

        <div className="mt-[clamp(40px,3.6vw,96px)] w-full max-w-[clamp(320px,30vw,820px)] [&_input]:!rounded-full [&_input]:!border-transparent [&_input]:shadow-[0_10px_24px_-14px_rgba(124,131,139,0.7)] [&_button[type=submit]]:!rounded-full">
          {step === 'email' && (
            <p className="mb-[clamp(14px,1.1vw,28px)] text-center normal-case text-[clamp(16px,1.25vw,30px)] text-[#4A4E57]">
              Log in or create an account
            </p>
          )}
          <CodeSignIn quick onStep={setStep} />
        </div>
      </div>
    </div>
  )
}

'use client'

// EMAIL → CODE → (FIRST TIME) PASSWORD. The door's own three steps; the
// server actions decide everything, this only asks and moves on.

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { requestSignInCode, verifySignInCode, setFirstPassword } from './code-actions'

const INPUT =
  'w-full border border-[#E2E0DB] bg-white rounded-[clamp(14px,1vw,28px)] px-[clamp(16px,1.5vw,40px)] py-[clamp(14px,1.1vw,30px)] text-[clamp(17px,1.3vw,34px)] normal-case text-[#0B0C0E] placeholder:text-[#7C838B] placeholder:normal-case focus:outline-none focus:border-[#0A0A0A] transition-colors'
const BUTTON =
  'mt-2 bg-[#0B0C0E] text-white rounded-[clamp(14px,1vw,28px)] py-[clamp(14px,1.2vw,32px)] text-[clamp(16px,1.2vw,30px)] font-semibold normal-case hover:bg-[#3A3D42] transition-colors duration-300 disabled:opacity-60'
const LINK = 'mt-1 text-center text-[clamp(15px,1.1vw,26px)] font-medium normal-case text-[#5B5F66] hover:text-[#0B0C0E]'
const NOTE = 'text-[clamp(16px,1.25vw,30px)] leading-relaxed normal-case text-[#3A3D42]'
const ERR = 'text-[clamp(15px,1.1vw,26px)] leading-relaxed normal-case text-[#B83A3A]'

type Step = 'email' | 'code' | 'password'

// quick: the TRY MYRA pop-up. One button (Continue), and no password to
// choose on the way in — the code is her key, a password can come later.
export default function CodeSignIn({ next, onPassword, quick = false, onStep }: { next?: string | null; onPassword?: () => void; quick?: boolean; onStep?: (step: 'email' | 'code' | 'password') => void }) {
  const router = useRouter()
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => { onStep?.(step) }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault()
    if (busy) return
    setBusy(true); setMsg(null); setNote(null)
    try {
      const r = await requestSignInCode({ email })
      if (!r.ok) { setMsg(r.message); return }
      setEmail(r.email); setCode(''); setStep('code')
    } catch {
      setMsg('Could not send the code — please try again')
    } finally { setBusy(false) }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setMsg(null)
    try {
      const r = await verifySignInCode({ email, code, next: next ?? undefined })
      if (!r.ok) { setMsg(r.message); setBusy(false); return }
      if (r.next === 'password' && !quick) { setStep('password'); setBusy(false); return }
      // /me sends a first-time login on to her welcome.
      router.replace(r.next === 'password' ? '/me' : r.next)
      router.refresh()
    } catch {
      setMsg("That code didn't work — check it, or ask for a new one"); setBusy(false)
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setMsg(null)
    try {
      const r = await setFirstPassword({ password, confirm })
      if (!r.ok) { setMsg(r.message); setBusy(false); return }
      router.replace('/me/welcome')
      router.refresh()
    } catch {
      setMsg('Could not save that password — please try again'); setBusy(false)
    }
  }

  if (step === 'password') {
    return (
      <form onSubmit={savePassword} className="flex flex-col gap-[clamp(12px,0.9vw,24px)]">
        <p className={`${NOTE} text-center mb-1`}>You&rsquo;re in. Choose a password for next time — or sign in with a code again whenever you like.</p>
        <input type="email" value={email} readOnly autoComplete="username" className="sr-only" tabIndex={-1} aria-hidden />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" placeholder="Password (8+ characters)" className={INPUT} />
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} autoComplete="new-password" placeholder="Type it once more" className={INPUT} />
        {msg && <p className={ERR}>{msg}</p>}
        <button type="submit" disabled={busy} className={BUTTON}>{busy ? 'Saving…' : 'Save and come in'}</button>
      </form>
    )
  }

  if (step === 'code') {
    return (
      <form onSubmit={verify} className="flex flex-col gap-[clamp(12px,0.9vw,24px)]">
        <p className={`${NOTE} text-center mb-1`}>
          We&rsquo;ve sent a code to <span className="normal-case text-[#0B0C0E]">{email}</span>. Type it here.
        </p>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          required
          autoFocus
          placeholder="Code"
          className={`${INPUT} text-center tracking-[0.08em]`}
        />
        {msg && <p className={ERR}>{msg}</p>}
        {note && <p className={NOTE}>{note}</p>}
        <button type="submit" disabled={busy || code.length < 6} className={BUTTON}>{busy ? 'Checking…' : 'Enter'}</button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => { await sendCode(); setNote('A new code is on its way.') }}
          className={LINK}
        >
          Send a new code
        </button>
        <button type="button" onClick={() => { setStep('email'); setMsg(null); setNote(null) }} className={LINK}>
          ← Different email
        </button>
      </form>
    )
  }

  return (
    <form onSubmit={sendCode} className="flex flex-col gap-[clamp(12px,0.9vw,24px)]">
      <input
        type="email"
        name="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        autoComplete="email"
        autoCapitalize="none"
        autoFocus={quick}
        placeholder="Email"
        className={INPUT}
      />
      {msg && <p className={ERR}>{msg}</p>}
      <button type="submit" disabled={busy} className={BUTTON}>{busy ? 'Sending…' : quick ? 'Continue' : 'Send me a code'}</button>
      {onPassword && (
        <button type="button" onClick={onPassword} className={LINK}>
          Sign in with password
        </button>
      )}
    </form>
  )
}

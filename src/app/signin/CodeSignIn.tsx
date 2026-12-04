'use client'

// EMAIL → CODE → (FIRST TIME) PASSWORD. The door's own three steps; the
// server actions decide everything, this only asks and moves on.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { requestSignInCode, verifySignInCode, setFirstPassword } from './code-actions'

const INPUT =
  'w-full border border-[#E2E0DB] bg-white rounded-[14px] px-4 py-3.5 text-[17px] normal-case text-[#0B0C0E] placeholder:text-[#7C838B] placeholder:normal-case focus:outline-none focus:border-[#0A0A0A] transition-colors'
const BUTTON =
  'mt-2 bg-[#0B0C0E] text-white rounded-[14px] py-3.5 text-[16px] font-semibold normal-case hover:bg-[#3A3D42] transition-colors duration-300 disabled:opacity-60'
const LINK = 'mt-1 text-center text-[15px] font-medium normal-case text-[#5B5F66] hover:text-[#0B0C0E]'
const NOTE = 'text-[15px] leading-relaxed normal-case text-[#3A3D42]'
const ERR = 'text-[15px] leading-relaxed normal-case text-[#B83A3A]'

type Step = 'email' | 'code' | 'password'

export default function CodeSignIn({ next, onPassword }: { next?: string | null; onPassword?: () => void }) {
  const router = useRouter()
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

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
      if (r.next === 'password') { setStep('password'); setBusy(false); return }
      router.replace(r.next)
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
      <form onSubmit={savePassword} className="flex flex-col gap-3">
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
      <form onSubmit={verify} className="flex flex-col gap-3">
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
    <form onSubmit={sendCode} className="flex flex-col gap-3">
      <input
        type="email"
        name="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        autoComplete="email"
        autoCapitalize="none"
        placeholder="Email"
        className={INPUT}
      />
      {msg && <p className={ERR}>{msg}</p>}
      <button type="submit" disabled={busy} className={BUTTON}>{busy ? 'Sending…' : 'Send me a code'}</button>
      {onPassword && (
        <button type="button" onClick={onPassword} className={LINK}>
          Sign in with password
        </button>
      )}
    </form>
  )
}

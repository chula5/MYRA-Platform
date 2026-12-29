import 'server-only'
import { sendStudioEmail, emailShell, emailButton, siteUrl } from './email'

// SOMEONE MADE AN ACCOUNT — a note to Chloe the moment a new person comes
// through the open door (email → code, no application). Studio kind: goes out
// as MYRA Studio to STUDIO_EMAIL_TO. Best effort; the door never waits on it
// failing. It replaces the old "someone applied" note now nobody applies.

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function newSignupHtml(email: string, at = new Date()): string {
  const when = at.toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  const body = `
  <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#2b2b2b;"><strong>${esc(email)}</strong> has just made a MYRA account.</p>
  <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#4a4e57;">${esc(when)}. The welcome email has gone to them, and the welcome steps are waiting in the app: no brands or sizes yet until they fill those in.</p>
  <p style="margin:0;">${emailButton(siteUrl('/admin/private-stylist'), 'See your members')}</p>`
  return emailShell('NEW SIGN-UP', body)
}

export async function sendNewSignupEmail(email: string) {
  return sendStudioEmail({ kind: 'account_signup', subject: `New sign-up: ${email}`, html: newSignupHtml(email), meta: { email } })
}

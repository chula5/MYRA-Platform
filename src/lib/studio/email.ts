// Studio email — one sender, consistent subject prefixes ("MYRA review —",
// "MYRA stock —") so they're filterable. Sent via the Resend HTTP API (no SDK
// dep); silently no-ops with a console error when RESEND_API_KEY is unset so
// nothing else breaks in an environment without email.
//
// Every send is written to email_log — the ledger that also enforces the
// "never more than 2 review digests a day" cap.

import 'server-only'
import { createAdminClient } from '@/lib/supabase-server'
import { memberForEmail, trackEmailLinks } from '@/lib/email-click'

const TO = process.env.STUDIO_EMAIL_TO ?? 'chloe@myraassistant.co.uk'
const FROM = process.env.STUDIO_EMAIL_FROM ?? 'MYRA Studio <studio@myraassistant.co.uk>'
// What a member sees: MYRA herself, and a reply lands with Chloe (Chloe's ask, 2026-10-11).
const MEMBER_FROM = process.env.MEMBER_EMAIL_FROM ?? 'MYRA <myra@myraassistant.co.uk>'
const MEMBER_REPLY_TO = process.env.MEMBER_EMAIL_REPLY_TO ?? 'chloe@myraassistant.co.uk'
// The bare domain fails the TLS handshake (checked 2026-10-11); www is the one that answers.
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.myraassistant.co.uk'

export function siteUrl(path: string): string {
  return `${SITE.replace(/\/$/, '')}${path}`
}

export type EmailKind =
  | 'review_digest' | 'stock_report' | 'calibration_report'
  // Someone pressed APPLY NOW on the landing page: a note to Chloe with what she wrote.
  | 'application_received'
  // Shopper-facing sends (stock alerts on saved pieces). Same transport, and
  // logged in the same ledger, but never subject to the studio digest caps.
  | 'shopper_stock_digest' | 'shopper_stock_urgent'
  // The morning after the overnight sweep: the pieces MYRA styled for her while she slept.
  | 'shopper_ways_digest'
  // New options for the events she has coming up (weekly, after the Monday upload).
  | 'shopper_event_picks'
  // Her welcome: the three steps, sent as MYRA when she is let in.
  | 'shopper_welcome'
  // Her invitation: ACCEPT on /admin/applications made her a member; this carries her /join link.
  | 'shopper_invitation'
  // Her account is set up: TestFlight, then the MYRA app on her iPhone.
  | 'shopper_app_ready'
  // The week's new brands, sent when Chloe presses SEND on /admin/new-brands.
  | 'shopper_new_brands'
  // To Chloe, Saturday night: the week's new-brands note is drafted and waiting for her.
  | 'new_brands_draft'
  // The Black Friday announcement: sale edit, wait-for-sale, saved searches, screenshots.
  | 'shopper_black_friday'
  // To Chloe: who the Black Friday email went to.
  | 'black_friday_report'
  // Monday morning: her looks this week, new at her brands, and the sale prices at her brands.
  | 'shopper_monday_edit'
  | 'shopper_brand_discovery'
  | 'shopper_party_looks'
  | 'shopper_black_friday_finds'
  // The new look of the app, and how much faster looks and the avatar now arrive.
  | 'shopper_app_refresh'

/** Shopper-facing kinds go out as MYRA, with replies to Chloe; the studio kinds stay MYRA Studio. */
const isMemberKind = (kind: EmailKind) => kind.startsWith('shopper_')

export async function countEmailsToday(kind: EmailKind): Promise<number> {
  try {
    const admin = createAdminClient()
    const midnight = new Date()
    midnight.setUTCHours(0, 0, 0, 0)
    const { count } = await admin
      .from('email_log' as any)
      .select('*', { count: 'exact', head: true })
      .eq('kind', kind)
      .gte('sent_at', midnight.toISOString())
    return count ?? 0
  } catch {
    return 0
  }
}

export async function sendStudioEmail(opts: {
  kind: EmailKind
  subject: string
  html: string
  meta?: Record<string, unknown>
  /** Override the recipient (test sends only — the digests always use TO). */
  to?: string
}): Promise<{ sent: boolean; error?: string; id?: string; from?: string; to?: string }> {
  const key = process.env.RESEND_API_KEY
  const to = opts.to ?? TO
  const from = isMemberKind(opts.kind) ? MEMBER_FROM : FROM
  const replyTo = isMemberKind(opts.kind) ? MEMBER_REPLY_TO : undefined
  if (!key) {
    console.error('[sendStudioEmail] RESEND_API_KEY not set — skipping:', opts.subject)
    return { sent: false, error: 'RESEND_API_KEY not set' }
  }
  // A member email's links go through /e, so the JOURNEY tab can tell which
  // email brought her back. Trial and sample sends go to Chloe and would
  // count as the member's clicks, so they are left as they are.
  let html = opts.html
  if (isMemberKind(opts.kind) && !opts.meta?.trial && !opts.meta?.sample) {
    const memberId = await memberForEmail(opts.meta)
    if (memberId) html = trackEmailLinks(html, { memberId, kind: opts.kind, site: siteUrl('') })
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: opts.subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
    })
    const raw = await res.text()
    if (!res.ok) {
      // Surface Resend's own words — "domain not verified", "invalid from"
      // etc. are the usual causes and are far more useful than a bare code.
      console.error('[sendStudioEmail]', res.status, raw.slice(0, 300))
      return { sent: false, error: `Resend ${res.status}: ${raw.slice(0, 300)}`, from, to }
    }
    let id: string | undefined
    try { id = JSON.parse(raw)?.id } catch { /* id is a convenience only */ }
    try {
      const admin = createAdminClient()
      await (admin.from('email_log') as any).insert({
        kind: opts.kind, subject: opts.subject, meta: opts.meta ?? null,
      })
    } catch { /* ledger failure never blocks the send result */ }
    return { sent: true, id, from, to }
  } catch (err) {
    console.error('[sendStudioEmail]', err)
    return { sent: false, error: err instanceof Error ? err.message : 'send failed' }
  }
}

// ── Shared HTML bits (email-client-safe: tables + inline styles) ─────────────

// Sentence case for a label written in capitals (titles, buttons, footers).
// Mixed-case text is left exactly as written; MYRA and a few proper names keep
// their own casing; tags and entities are never touched.
const PROPER: [RegExp, string][] = [
  [/\bmyra\b/g, 'MYRA'], [/\biphone\b/g, 'iPhone'], [/\bsafari\b/g, 'Safari'], [/\bchrome\b/g, 'Chrome'],
  [/\btestflight\b/g, 'TestFlight'], [/\bgmail\b/g, 'Gmail'], [/\binstagram\b/g, 'Instagram'],
  [/\bblack friday\b/g, 'Black Friday'], [/\bmonday\b/g, 'Monday'], [/\bclaude\b/g, 'Claude'], [/\bchatgpt\b/g, 'ChatGPT'], [/\buk\b/g, 'UK'],
]
export function sentenceCase(s: string): string {
  const text = String(s ?? '').replace(/<[^>]*>/g, '').replace(/&[a-z#0-9]+;/gi, '')
  if (/[a-z]/.test(text) || !/[A-Z]/.test(text)) return s
  let first = true
  return s.replace(/(<[^>]*>|&[a-z#0-9]+;)|([^<&]+)/gi, (_m, tag: string | undefined, txt: string | undefined) => {
    if (tag) return tag
    let t = (txt ?? '').toLowerCase()
    for (const [re, w] of PROPER) t = t.replace(re, w)
    if (first && /[a-z]/i.test(t)) { t = t.replace(/[a-z]/i, (c) => c.toUpperCase()); first = false }
    return t
  })
}

export function emailShell(title: string, bodyHtml: string, footer = 'MYRA studio · automated'): string {
  return `<!doctype html><html><head><meta charset="utf-8" /></head><body style="margin:0;padding:0;background:#f2f2f2;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e0db;border-radius:12px;overflow:hidden;">
<tr><td style="padding:28px 32px 8px 32px;font-family:Helvetica,Arial,sans-serif;">
  <p style="margin:0 0 4px 0;font-size:13px;letter-spacing:0.14em;color:#4a4e57;">MYRA</p>
  <p style="margin:0;font-size:15px;font-weight:600;color:#5b5f66;">${sentenceCase(title)}</p>
</td></tr>
<tr><td style="padding:16px 32px 32px 32px;font-family:Helvetica,Arial,sans-serif;color:#4a4e57;font-size:15px;line-height:1.6;">
${bodyHtml}
</td></tr>
</table>
<p style="font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#7c838b;margin-top:14px;">${sentenceCase(footer)}</p>
</td></tr></table></body></html>`
}

/** The MYRA wordmark with the mirror for a Y, served from the live site (public/myra-logo-black.png). */
export const LOGO_URL = 'https://www.myraassistant.co.uk/myra-logo-black.png'

/**
 * The member card Chloe asked for on 15 Nov 2026 ("a bit like the styled
 * overnight one, with the MYRA logo top left"): the grey page, the white
 * rounded card, the logo at the top left with a small tracked subtitle under
 * it, 15px text. Pieces go in thumbnail rows (lib/studio/monday-edit).
 */
export function memberCardShell(subtitle: string, bodyHtml: string, footer = 'MYRA &middot; Your private stylist'): string {
  const font = 'font-family:Helvetica,Arial,sans-serif;'
  return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body style="margin:0;padding:0;background:#f2f2f2;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e2e0db;border-radius:12px;">
<tr><td style="padding:28px 32px 8px 32px;${font}">
  <a href="https://www.myraassistant.co.uk/me" style="text-decoration:none;"><img src="${LOGO_URL}" width="112" alt="MYRA" style="display:block;width:112px;height:auto;border:0;" /></a>
  <p style="margin:10px 0 0 0;font-size:15px;font-weight:600;color:#5b5f66;">${sentenceCase(subtitle)}</p>
</td></tr>
<tr><td style="padding:14px 32px 32px 32px;${font}color:#2b2b2b;font-size:15px;line-height:1.6;">
${bodyHtml}
</td></tr>
</table>
<p style="${font}font-size:13px;color:#7c838b;margin:14px 0 0 0;">${sentenceCase(footer)}</p>
</td></tr></table></body></html>`
}

/**
 * The member layout Chloe approved from the Black Friday preview (9 Nov 2026):
 * white, no card, MYRA at 26px, 16px text, tracked uppercase headings, signed
 * off "MYRA · YOUR PRIVATE STYLIST". The studio shell above is for her own reports.
 */
export function memberEmailShell(bodyHtml: string, footer = 'MYRA &middot; Your private stylist'): string {
  const font = 'font-family:Helvetica,Arial,sans-serif;'
  return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
<tr><td style="padding:0 0 28px 0;${font}font-size:26px;letter-spacing:0.14em;color:#2b2b2b;">MYRA</td></tr>
<tr><td>
${bodyHtml}
</td></tr>
<tr><td style="padding:28px 0 0 0;${font}font-size:13px;color:#7c838b;">${sentenceCase(footer)}</td></tr>
</table>
</td></tr></table></body></html>`
}

export function emailButton(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:10px;font-size:15px;font-weight:600;">${sentenceCase(label)}</a>`
}

export function thumbCell(src: string | null, size = 96): string {
  const img = src
    ? `<img src="${src}" width="${size}" style="display:block;width:${size}px;height:auto;border-radius:6px;border:0;" />`
    : ''
  return `<td style="padding:4px;">${img}</td>`
}

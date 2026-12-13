import 'server-only'
import { sendStudioEmail, siteUrl } from './email'
import { BLACK_FRIDAY } from '@/lib/sales/detect'

// HER INVITATION — sent by ACCEPT on /admin/applications, and by the sign-up
// form itself when AUTO-ACCEPT is on, as MYRA through Resend. The words follow
// Chloe's hand-sent invitations (Landing Page folder, arthur-thompson-
// invitation-draft.html, 2026-11-29, the App Store version): Step 1 the app
// from the App Store, Step 2 sign in with her own email (her door email opens
// by code, so there is no link to press) and her brands, Step 3 the rooms with
// their icons, Step 4 two things
// worth doing first, Step 5 NEW THIS MONTH (avatar, wait for sale, and Black
// Friday only inside the sales window), Step 6 the Mirror with its picture,
// Step 7 Claude/ChatGPT.

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const YOU_ICON = '<img src="https://res.cloudinary.com/dugby2pow/image/upload/w_72,h_72,c_fit/v1792338836/myra/email/you-icon.png" width="18" height="18" alt="the person icon" style="display:inline-block;vertical-align:-3px;width:18px;height:18px;border:0;" />'
const B = (t: string) => `<strong style="color:#2b2b2b;">${t}</strong>`
const P = (t: string, margin = '0 0 10px 0') => `<p style="margin:${margin};font-size:15px;color:#4a4e57;">${t}</p>`
const BUTTON = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;padding:13px 28px;border-radius:10px;font-size:15px;font-weight:600;">${label}</a>`
const step = (n: number | string, title: string, body: string, first = false) => `
<p style="margin:${first ? 26 : 30}px 0 2px 0;font-size:15px;font-weight:600;color:#5b5f66;">${n}</p>
<p style="margin:0 0 10px 0;font-size:19px;color:#2b2b2b;">${title}</p>
${body}`

/** MYRA Assistant on the App Store (live since 2026-11-29). */
export const APP_STORE_URL = 'https://apps.apple.com/gb/app/myra-assistant/id6817475700'

/** The old TestFlight link (NEXT_PUBLIC_MIRROR_IOS_URL); only the app-ready email still reads it. */
export const testflightUrl = (): string => (process.env.NEXT_PUBLIC_MIRROR_IOS_URL ?? '').trim()

// Pictures Chloe chose for these emails (2026-11-17): the brown-look avatar
// and the Mirror styling a coat. Hosted on Cloudinary like the room icons.
const AVATAR_PICTURE = 'https://res.cloudinary.com/dugby2pow/image/upload/v1794955221/myra/email/avatar-brown-look.jpg'
const MIRROR_PICTURE = 'https://res.cloudinary.com/dugby2pow/image/upload/v1794955223/myra/email/mirror-style-this.jpg'
const ROOM = (key: string, v: string) => `https://res.cloudinary.com/dugby2pow/image/upload/${v}/myra/email/room-${key}.png`
const ROOMS: { icon: string; name: string; line: string }[] = [
  { icon: ROOM('for_you', 'v1792611058'), name: 'For You', line: 'What MYRA did while you shopped: more of the same, more from your brands, and the pieces you saved, already styled.' },
  { icon: ROOM('browse', 'v1792611059'), name: 'Browse', line: 'Ask for anything in your own words: “a wedding in June”, typed or spoken.' },
  { icon: ROOM('all_looks', 'v1792611060'), name: 'Looks', line: 'Every outfit MYRA has made for you. Thumbs up or down and MYRA learns; the ones you loved, sorted by occasion, each piece in your size with a link to buy.' },
  { icon: ROOM('dressing_room', 'v1792611060'), name: 'Dressing Room', line: 'Your own wardrobe pieces, the pieces you saved while shopping and your latest ordered items. Tap any piece to see it styled.' },
  { icon: ROOM('events', 'v1792611062'), name: 'Events', line: 'Your calendar. Three outfits for each day worth dressing for, every Monday.' },
  { icon: ROOM('sharing', 'v1792611062'), name: 'Sharing', line: 'Friends on MYRA. Send them a look or a piece and talk it over. The speech bubbles in the top corner.' },
  { icon: ROOM('profile', 'v1792611064'), name: 'You', line: 'Your sizes, your brands, your inspiration and what MYRA has learned. The person icon in the top corner.' },
]

const roomsTable = () => `
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;background:#f7f7f6;border-radius:10px;margin:0 0 10px 0;">
<tr><td style="padding:18px 20px 18px 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;">
${ROOMS.map((r, i) => `<tr>
  <td style="padding:${i ? 14 : 0}px 14px 0 0;vertical-align:top;width:36px;"><img src="${r.icon}" width="36" height="36" alt="" style="display:block;width:36px;height:36px;border:0;" /></td>
  <td style="padding:${i ? 14 : 0}px 0 0 0;vertical-align:top;font-size:15px;line-height:1.6;color:#4a4e57;">${B(r.name)}<br>${r.line}</td>
</tr>`).join('')}
</table>
</td></tr>
</table>`

/** The Black Friday line only while the sales window is open (lib/sales/detect). */
const inSaleWindow = (d = new Date()) => {
  const day = d.toISOString().slice(0, 10)
  return day >= BLACK_FRIDAY.from && day <= BLACK_FRIDAY.to
}

/**
 * `walkedIn`: she came through the open door (TRY MYRA, no application), so
 * MYRA has no name she gave and no brands yet: the greeting is plain and Step 2
 * asks her to choose her brands instead of checking them.
 */
export function invitationEmailHtml(name: string, email: string, opts: { now?: Date; walkedIn?: boolean } = {}): string {
  const now = opts.now ?? new Date()
  const first = esc((name ?? '').trim().split(/\s+/)[0] ?? '')
  const greeting = opts.walkedIn || !first ? 'Hello,' : `Dear ${first},`
  const brandsLine = opts.walkedIn
    ? 'Choose the brands you love from the brand selection, then have a look around.'
    : 'The brands you told me about are already in. Check them, and feel free to add any more you would like from the brand selection, then have a look around.'
  const door = esc((email ?? '').trim())
  const web = `<p style="margin:0;font-size:14px;color:#5b5f66;">It works on your computer too, at <a href="${siteUrl('/signin')}" style="color:#2b2b2b;text-decoration:underline;">www.myraassistant.co.uk</a>, and looks exactly the same on both.</p>`

  const newThisMonth =
    P(`${B('Your own avatar.')} In the ${B('Dressing Room')}, press ${B('Make my avatar')}. MYRA builds an avatar of you from your own photos, in your real shape. Dress it in your pieces: tuck a top, button a jacket, swap the shoes, and see the whole outfit before you get dressed.`) +
    `<p style="margin:0 0 16px 0;"><img src="${AVATAR_PICTURE}" width="320" alt="A MYRA avatar in a brown knit, a camel skirt and green heels" style="display:block;width:100%;max-width:320px;height:auto;margin:0 auto;border-radius:10px;border:0;" /></p>` +
    P(`${B('Wait for the sale.')} Love something but not the price? Save it, then tap ${B('Wait for sale')} under it in your Dressing Room. MYRA watches the price and tells you the moment it drops, and if it is running low in your size.`, inSaleWindow(now) ? '0 0 10px 0' : '0') +
    (inSaleWindow(now)
      ? P(`${B('Black Friday, at your brands only.')} Tap ${B('Black Friday')} on your For You page to see what is on sale at your brands, in your size and under your budget, with the pieces your wardrobe is missing first. When one of your brands goes on sale, MYRA tells you once.`, '0')
      : '')

  const body = `
<p style="margin:0 0 6px 0;font-size:15px;color:#2b2b2b;">${greeting}</p>
${P(`Thank you so much for being one of MYRA’s very first users. It means a great deal to me, and I would love to get you properly set up. Below is everything you need, step by step.${opts.walkedIn ? '' : ' It is just for you, so please do not forward it.'}`, '0 0 12px 0')}

${step('Step 1', 'Get MYRA on your iPhone',
  P(opts.walkedIn
    ? `MYRA is on the ${B('App Store')}. If you do not have it yet, download it on your iPhone. It is free.`
    : `MYRA is now on the ${B('App Store')}. Download it on your iPhone. It is free.`, '0 0 16px 0') +
  `<p style="margin:0;">${BUTTON(APP_STORE_URL, 'Download MYRA')}</p>`, true)}

${step('Step 2', 'Come in',
  P(`Open MYRA and sign in with ${door ? B(door) : 'the email you applied with'}. MYRA sends a code to that address, then walks you through a two-minute welcome. ${brandsLine}`) + web)}

${step('Step 3', 'Your rooms, in one line each', roomsTable())}

${step('Step 4', 'Two things worth doing first',
  P(`${B('Upload your wardrobe.')} In the ${B('Dressing Room')}, add photos of the pieces you already own. From then on every outfit can be built around what is already in your cupboard.`) +
  P(`${B('Connect Instagram.')} In the ${B('Dressing Room')}, press the Instagram circle. MYRA keeps the outfits you have already worn as inspiration, and learns your taste from them.`, '0'))}

${step('Step 5', 'New this month', newThisMonth)}

${step('Step 6', 'Do not forget the MYRA Mirror', `
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin:0 0 14px 0;">
<tr>
  <td style="padding:0 16px 0 0;vertical-align:top;width:72px;">
    <img src="${siteUrl('/Mirror.png')}" width="72" alt="The MYRA Mirror" style="display:block;width:72px;height:auto;border-radius:8px;border:0;" />
  </td>
  <td style="vertical-align:top;">
    ${P(`The browser add-on that puts every shop in your order, with ${B('Save')} and ${B('Wear it with')} on every item. It only looks at the shop pages you open, and you can switch it off at any time.`, '0')}
  </td>
</tr>
</table>
${P('On any piece, MYRA shows you what to wear with it, from your brands and in your size. Save the look, or try it on your avatar.', '0 0 6px 0')}
<p style="margin:0 0 16px 0;"><img src="${MIRROR_PICTURE}" width="496" alt="The MYRA Mirror beside a coat on a shop page, showing what to wear with it" style="display:block;width:100%;max-width:496px;height:auto;border-radius:10px;border:0;" /></p>
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;background:#f7f7f6;border-radius:10px;margin:0 0 10px 0;">
<tr><td style="padding:18px 20px 16px 20px;">
  <p style="margin:0 0 6px 0;font-size:15px;font-weight:600;color:#5b5f66;">On your iPhone (Safari)</p>
  <p style="margin:0 0 16px 0;font-size:15px;line-height:1.7;color:#4a4e57;">The Mirror comes inside the app. Go to ${B('Settings › Apps › Safari › Extensions')}, turn on ${B('MYRA Mirror')}, choose ${B('All Websites')}, then in MYRA open ${B('You')} ${YOU_ICON} and press ${B('Connect')}.</p>
  <p style="margin:0 0 6px 0;font-size:15px;font-weight:600;color:#5b5f66;">On your computer (Chrome)</p>
  <p style="margin:0;font-size:15px;line-height:1.7;color:#4a4e57;">In MYRA open ${B('You')} ${YOU_ICON}, find ${B('MYRA in Safari and Chrome')}, press ${B('Add in Chrome')}, say yes to Chrome, then come back and press ${B('Connect Chrome')}.</p>
</td></tr>
</table>`)}

${step('Step 7', 'Ask MYRA from Claude or ChatGPT',
  P(`In ${B('You')} ${YOU_ICON}, find ${B('MYRA in Claude or ChatGPT')}, copy your private link and add it as a connector in your AI. Then simply type “What should I wear to dinner?” and it answers with real outfits from your MYRA, in your size.`, '0'))}

${P('If anything is unclear at any point, just reply to this email or ring me. I would much rather talk you through it than have you stuck.', '30px 0 10px 0')}
<p style="margin:0;font-size:15px;color:#2b2b2b;">With love,<br>Chloe</p>`

  // Same shell as the hand-made emails: logo, kicker, 15px body, silver footer.
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Your MYRA invitation</title></head><body style="margin:0;padding:0;background:#f2f2f2;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e0db;border-radius:12px;overflow:hidden;">
<tr><td style="padding:28px 32px 8px 32px;font-family:Helvetica,Arial,sans-serif;">
  <img src="${siteUrl('/myra-logo-black.png')}" width="118" alt="MYRA" style="display:block;width:118px;height:auto;border:0;margin:0 0 10px 0;" />
  <p style="margin:0;font-size:15px;font-weight:600;color:#5b5f66;">${opts.walkedIn ? 'Welcome' : 'Your invitation'} · how to use MYRA</p>
</td></tr>
<tr><td style="padding:16px 32px 32px 32px;font-family:Helvetica,Arial,sans-serif;color:#4a4e57;font-size:15px;line-height:1.6;">
${body}
</td></tr>
</table>
<p style="font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#7c838b;margin-top:14px;">MYRA · Your stylist</p>
</td></tr></table></body></html>`
}

export const INVITATION_SUBJECT = 'Your MYRA invitation'

/** `inviteUrl` (her /join link) is no longer printed: she signs in with her email. Kept on the record. */
export async function sendInvitationEmail(to: string, name: string, inviteUrl: string) {
  return sendStudioEmail({ kind: 'shopper_invitation', to, subject: INVITATION_SUBJECT, html: invitationEmailHtml(name, to), meta: { to, name, inviteUrl } })
}

export const WALKED_IN_SUBJECT = 'Welcome to MYRA: how to get started'

/** The same email for someone who walked in through the open door: sent once, when her member record is made. */
export async function sendWalkedInWelcomeEmail(to: string) {
  return sendStudioEmail({ kind: 'shopper_invitation', to, subject: WALKED_IN_SUBJECT, html: invitationEmailHtml('', to, { walkedIn: true }), meta: { to, walkedIn: true } })
}

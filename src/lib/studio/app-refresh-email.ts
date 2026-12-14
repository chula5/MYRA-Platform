import 'server-only'
import { sendStudioEmail, siteUrl } from './email'
import { greetingName } from './black-friday-email'

// MYRA HAS A NEW LOOK — the redesigned app (Looks first, the new rooms) and the
// speed work: looks styled in seconds, the avatar dressed in seconds. Same
// format as the Black Friday announcement: white page, MYRA wordmark, numbered
// sections, screenshots of the app under each one. Sent as MYRA, replies to Chloe.
//
// Screenshots live in public/email/app-refresh-*.png. The timings below are the
// ones to check before sending (LOOK_SECONDS, AVATAR_SECONDS).

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Composer went from 13.7s to 6.2s per look (PR #106), then the Sonnet eye and
// cached sizes cut the cold-start minute (4980aff). Confirm both on a phone.
export const LOOK_SECONDS = 'about 6'
export const AVATAR_SECONDS = 'about 20'

export const APP_REFRESH_SUBJECT = 'MYRA has a new look, and it’s much faster'

const FONT = 'font-family:Helvetica,Arial,sans-serif;'
const p = (t: string) => `<p style="margin:0 0 16px 0;${FONT}font-size:16px;line-height:1.6;color:#2b2b2b;">${t}</p>`
const h = (t: string) => `<p style="margin:30px 0 10px 0;${FONT}font-size:18px;font-weight:700;line-height:1.4;color:#0a0a0a;">${t}</p>`
const b = (t: string) => `<strong style="color:#0a0a0a;">${t}</strong>`

/** One app screenshot, phone-width and centred, so it reads as the app. */
const shot = (file: string, alt: string) =>
  `<img src="${siteUrl(`/email/${file}`)}" width="280" alt="${esc(alt)}" style="display:block;width:100%;max-width:280px;height:auto;border-radius:18px;margin:4px auto 8px auto;border:1px solid #e2e0db;" />`

/** Two screenshots side by side (stacks on narrow mail apps that ignore widths). */
const pair = (a: [string, string], c: [string, string]) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 8px 0;"><tr>
<td width="50%" style="padding:0 6px 0 0;vertical-align:top;"><img src="${siteUrl(`/email/${a[0]}`)}" width="240" alt="${esc(a[1])}" style="display:block;width:100%;max-width:240px;height:auto;border-radius:16px;border:1px solid #e2e0db;" /></td>
<td width="50%" style="padding:0 0 0 6px;vertical-align:top;"><img src="${siteUrl(`/email/${c[0]}`)}" width="240" alt="${esc(c[1])}" style="display:block;width:100%;max-width:240px;height:auto;border-radius:16px;border:1px solid #e2e0db;" /></td>
</tr></table>`

export function appRefreshEmailHtml(name: string): string {
  const first = greetingName(name)
  const greeting = first ? `Hello ${esc(first)},` : 'Hello,'

  const body = `
${p(greeting)}
${p('MYRA has had a face lift. The app looks new, it&rsquo;s simpler to find your way around, and it&rsquo;s a lot faster. Here&rsquo;s what&rsquo;s changed.')}

${h('1. A new look')}
${p(`When you open MYRA you now land straight on ${b('Looks')}: outfits put together for you, shot on a model, one tap to open. Swipe through them, and tap ${b('Style it')} on any piece to see it worn another way.`)}
${p(`Everything else is a tap away in the bar at the bottom: ${b('For You')}, ${b('Browse')}, ${b('Events')} and your ${b('Dressing Room')}. The sale, your wardrobe and chat with me sit in the round buttons at the top of every page.`)}
${pair(['app-refresh-looks.png', 'The new Looks page in the MYRA app'], ['app-refresh-look.png', 'A look open full screen in the MYRA app'])}

${h(`2. Looks in ${LOOK_SECONDS} seconds`)}
${p(`Ask MYRA for an outfit, for a dinner, a wedding or just Tuesday, and it&rsquo;s ready in ${b(`${LOOK_SECONDS} seconds`)}. It used to take up to a minute. Every piece is still checked against your size and your budget before you see it.`)}
${shot('app-refresh-new-look.png', 'Asking MYRA for a new look')}

${h(`3. Your avatar, dressed in ${AVATAR_SECONDS} seconds`)}
${p(`Tap ${b('Try it on')} under any piece and it&rsquo;s on your avatar in ${b(`${AVATAR_SECONDS} seconds`)}. You can now add bags and belts too, so you see the whole outfit before you get dressed.`)}
${p(`No avatar yet? Tap ${b('Make my avatar')} in your Dressing Room and add three or four photos of yourself.`)}
${shot('app-refresh-avatar.png', 'A MYRA avatar wearing an outfit from her wardrobe')}

${p('Open MYRA to have a look. If anything feels odd or slow, just reply to this email and tell me.')}
${p('With love,<br>Chloe')}`

  return `<!doctype html><html><body style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
<tr><td style="padding:0 0 28px 0;${FONT}font-size:26px;letter-spacing:0.14em;color:#2b2b2b;">MYRA</td></tr>
<tr><td>
${body}
</td></tr>
<tr><td style="padding:28px 0 0 0;${FONT}font-size:13px;color:#7c838b;">MYRA &middot; Your private stylist</td></tr>
</table>
</td></tr></table></body></html>`
}

export async function sendAppRefreshEmail(to: string, name: string, meta: Record<string, unknown> = {}) {
  return sendStudioEmail({
    kind: 'shopper_app_refresh', to, subject: APP_REFRESH_SUBJECT,
    html: appRefreshEmailHtml(name), meta: { to, name, ...meta },
  })
}

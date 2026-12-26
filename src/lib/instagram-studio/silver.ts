// INSTAGRAM STUDIO — MYRA's colour: the app's own silver (.myra-app in globals.css), a fade from
// top to foot (Chloe, 2026-12-26: "I want the app silver to like be my colour"). Every slide on a
// plain ground stands on it; it replaced the flat grey #D2D2D6. No server code here.

const STOPS = [['#F1F2F4', 0], ['#E4E5E8', 45], ['#D3D5D9', 100]] as const

/** The middle of the fade, where only one flat colour can be given. */
export const SILVER = STOPS[1][0]
/** For a page's `background`. */
export const SILVER_CSS = `linear-gradient(180deg, ${STOPS.map(([c, at]) => `${c} ${at}%`).join(', ')})`
/** The whole ground as a drawing, for sharp. */
export const silverSvg = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="silver" x1="0" y1="0" x2="0" y2="1">${STOPS.map(([c, at]) => `<stop offset="${at / 100}" stop-color="${c}"/>`).join('')}</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#silver)"/></svg>`

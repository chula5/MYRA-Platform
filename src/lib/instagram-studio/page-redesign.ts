// INSTAGRAM STUDIO — one page of a post while it is being designed again (RedesignPage). Pure:
// the page draws its preview from this and the server draws the same thing (store.redesignSlide).
// Outfit photographs and brand pictures are kept apart, so looking at the other kind loses nothing.

import { cleanLayout, isBrandLayout, layoutDef, layoutPicked, layoutWants, pieceLine, startLayout, type LayoutId, type LayoutPiece, type PhoneScreen, type PostLayout } from './layouts'
import type { PostImage } from './types'

/** A picture in a place: an outfit's photograph (its look) or a brand's picture (its brand). */
export interface Placed { url: string; lookId?: string; brand?: string }

export interface PageDraft {
  layout: LayoutId
  lastOutfit: LayoutId
  lastBrand: LayoutId
  outfitPlaces: (Placed | null)[]
  brandPlaces: (Placed | null)[]
  /** Whose pictures are offered. */
  brand: string
  cutouts: LayoutPiece[]
  pieceIds: string[]
  title: string
  kicker: string
  captions: string[]
  screen: PhoneScreen
}

type LookPieces = { item_id: string; image_url: string; brand: string | null; name: string; price: string; slot: string }[]

/** How many places this page has: a template of a slide each has one here; the phone, only when it shows a photograph. */
export function placesOf(id: LayoutId, screen: PhoneScreen): number {
  const def = layoutDef(id)!
  if (def.screen) return screen === 'photo' ? 1 : 0
  return def.each ? 1 : Math.max(1, def.photos)
}

/** The page as it is now, ready to change. A cover, an app slide or a remade picture opens on one photo. */
export function openPage(slide: PostImage | undefined): PageDraft {
  const l = slide?.layout ?? null
  const def = l ? layoutDef(l.layout) : null
  const brand = !!l && isBrandLayout(l.layout)
  // The 3 ways templates need three outfits of one piece, which is their own tab's work.
  const id: LayoutId = l && def && !def.ways ? l.layout : 'photo'
  const start = startLayout(id)
  const names = l?.captions.some(Boolean) ? l.captions : []
  return {
    layout: id, lastOutfit: brand ? 'photo' : id, lastBrand: brand ? id : 'brand-name',
    outfitPlaces: l && !brand ? l.photos.map((url) => ({ url })) : [],
    brandPlaces: l && brand ? l.photos.map((url, i) => ({ url, brand: names[i] || (l.layout === 'brand-cover' ? '' : l.title) })) : [],
    brand: l && brand && l.layout !== 'brand-cover' ? names[0] || l.title : '',
    cutouts: l && brand ? l.pieces : [], pieceIds: [],
    title: l?.title ?? slide?.cover?.title ?? start.title, kicker: l ? l.kicker ?? '' : slide?.cover?.kicker ?? start.kicker ?? '',
    captions: l && def?.captions ? l.captions : start.captions, screen: l?.screen ?? 'logo',
  }
}

/** Another template: pictures and words stay where the new one has room for them. */
export function withTemplate(d: PageDraft, id: LayoutId): PageDraft {
  if (id === d.layout) return d
  const from = layoutDef(d.layout)!, to = layoutDef(id)!, start = startLayout(id)
  const brand = isBrandLayout(id), crossed = brand !== isBrandLayout(d.layout)
  // A cover's title is the post's, not a brand's name.
  const fresh = crossed || (brand && (id === 'brand-cover') !== (d.layout === 'brand-cover'))
  const own = d.title && d.title !== from.title && !fresh
  return {
    ...d, layout: id, ...(brand ? { lastBrand: id } : { lastOutfit: id }), pieceIds: [],
    title: brand && id !== 'brand-cover' ? (own ? d.title : d.brand) : own && to.titleLabel ? d.title : start.title,
    kicker: d.kicker && d.kicker !== (startLayout(d.layout).kicker ?? '') && !fresh ? d.kicker : start.kicker ?? '',
    captions: to.captions ? start.captions : [],
  }
}

/** The places of the template she is on, filled or empty. */
export function pagePlaces(d: PageDraft): (Placed | null)[] {
  const have = isBrandLayout(d.layout) ? d.brandPlaces : d.outfitPlaces
  return Array.from({ length: placesOf(d.layout, d.screen) }, (_, i) => have[i] ?? null)
}

/** What she has chosen, as a layout that can be drawn. `look`: the pieces of the outfit in the first place. */
export function pageLayout(d: PageDraft, look: LookPieces = []): PostLayout {
  const def = layoutDef(d.layout)!
  const filled = pagePlaces(d).filter((p): p is Placed => !!p)
  const brands = Array.from(new Set(filled.map((p) => p.brand).filter(Boolean)))
  const named = def.id === 'brand-four' && brands.length > 1
  return cleanLayout({
    layout: d.layout, photos: filled.map((p) => p.url), title: named ? '' : d.title, kicker: d.kicker, screen: d.screen,
    captions: named ? filled.map((p) => p.brand ?? '') : def.captions ? d.captions : def.names && look.length ? [pieceLine(look)] : [],
    pieces: def.brand ? d.cutouts : def.pieces ? layoutPicked(def, look, d.pieceIds) : [],
    // Four pictures of one brand carry that brand's name, whatever the page said before.
    ...(def.id === 'brand-four' && brands.length === 1 ? { title: brands[0] } : {}),
  })
}

/** What is still missing, in her words; null when the page can be made. */
export function pageWants(d: PageDraft, l: PostLayout): string | null {
  const def = layoutDef(d.layout)!
  if (def.screen) return layoutWants(l)
  const filled = pagePlaces(d).filter(Boolean).length
  const least = def.id === 'brand-cover' ? 0 : def.each ? 1 : Math.max(1, def.min)
  if (def.brand && !d.brand && !filled && least) return 'Search for a brand'
  if (filled < least) { const n = least - filled; return `Choose ${n === 1 && least === 1 ? (def.brand ? 'a picture' : 'an outfit') : `${n} more ${def.brand ? 'picture' : 'outfit'}${n === 1 ? '' : 's'}`}` }
  return layoutWants(l)
}

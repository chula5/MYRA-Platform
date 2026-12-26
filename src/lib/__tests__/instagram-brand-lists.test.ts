import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
const rows = new Map<string, any>()
vi.mock('@/lib/supabase-server', () => ({
  createAdminClient: () => ({
    // Just enough of the client for a post read by its id and written back.
    from: () => {
      const q: any = { id: '', patch: null, only: null }
      const run = () => {
        const r = rows.get(q.id)
        if (!r || (q.only && !q.only.includes(r.status))) return { data: null, error: null }
        if (q.patch) Object.assign(r, q.patch)
        return { data: structuredClone(r), error: null }
      }
      Object.assign(q, { select: () => q, update: (p: any) => { q.patch = p; return q }, eq: (_: string, id: string) => { q.id = id; return q }, in: (_: string, s: string[]) => { q.only = s; return q }, maybeSingle: async () => run(), then: (ok: any) => Promise.resolve(run()).then(ok) })
      return q
    },
  }),
}))
vi.mock('@/lib/cloudinary-persist', () => ({ uploadImageBytesToCloudinary: async (_: unknown, __: string, o: { publicId: string }) => `https://res.cloudinary.com/${o.publicId}.jpg` }))
vi.mock('../instagram-studio/brand-pieces', () => ({ piecesForBrandPost: async () => ({ items: [{ item_id: 'coat', product_name: 'Coat', image_url: null, price_gbp: 500, item_type: 'coat' }], added: 0 }) }))
vi.mock('../instagram-studio/layout-draw', async (actual) => { const real = await actual<typeof import('../instagram-studio/layout-draw')>(); return { ...real, composeLayout: async (l: any) => (l.photos.length ? Buffer.from('x') : real.composeLayout(l)) } })
import { filled, labelRows, listTitle, oneBrand, onLists, shelfOf, type ShelfBrand } from '../instagram-studio/brand-lists'
import { captionWith, joinSlides } from '../instagram-studio/post-join'
import { composeLayout } from '../instagram-studio/layout-draw'
import { cleanLayout, layoutWants } from '../instagram-studio/layouts'
import { createBrandPost, joinPosts } from '../instagram-studio/store'

const row = (name: string, o = {}) => ({ brand_id: name, name, aliases: [], vector_item_count: 10, ...o })
const shelf = (r: any[]) => shelfOf(r).map((b): ShelfBrand => ({ ...b, pictures: [] }))
const shots = (n: number, p: string) => Array.from({ length: n }, (_, i) => ({ url: `https://cdn.shopify.com/${p}${i}.jpg`, name: `${p}${i}` }))

describe('the lists brands are picked from', () => {
  it('sorts a label by its group and written price, whatever the library calls it', () => {
    const [b] = shelf([row('THE POSSE', { median_price_overall: 9000 })])
    expect([b.name, b.style, b.price]).toEqual(['Posse', 'parisian', 2])
  })
  it('makes one brand of two rows, and leaves out shops', () => {
    expect(shelf([row('Heirlome', { vector_item_count: 0 }), row('heirlome.com'), row('Hurr')]).map((b) => b.name)).toEqual(['Heirlome'])
  })
  it('uses the library when no group names the label', () => {
    const [b] = shelf([row('Unheard Of', { core_category: 'bags', median_price_overall: 500 })])
    expect([b.makes, b.price, b.style, b.known]).toEqual(['bags', 3, null, false])
  })
  it('narrows across rows and widens within one', () => {
    const all = shelf([row('Caro Editions'), row('Acne Studios'), row('Posse'), row('Khaite')])
    expect(onLists(all, ['style:scandi']).map((b) => b.name)).toEqual(['Acne Studios', 'Caro Editions'])
    expect(onLists(all, ['style:scandi', 'niche:small']).map((b) => b.name)).toEqual(['Caro Editions'])
    expect(onLists(all, ['style:scandi', 'style:parisian', 'price:2']).map((b) => b.name)).toEqual(['Caro Editions', 'Posse'])
  })
  it('names the post after the list', () => {
    expect(listTitle(5, ['style:scandi'])).toBe('5 SCANDI BRANDS')
    expect(listTitle(4, ['style:scandi', 'style:parisian'])).toBe('4 BRANDS')
    expect(listTitle(3, [])).toBe('3 BRANDS')
  })
  it('finds every row of a label by any spelling', () => {
    const all = [row('Sirthelabel', { aliases: ['SIR.'] }), row('TOVE Studio'), row('THE POSSE'), row('Tory Burch')]
    expect(labelRows(all, 'SIR.').map((r) => r.name)).toEqual(['Sirthelabel'])
    expect(labelRows(all, 'Tove').map((r) => r.name)).toEqual(['TOVE Studio'])
    expect(labelRows(all, 'Posse').map((r) => r.name)).toEqual(['THE POSSE'])
  })
})

describe('slides that fill themselves in', () => {
  const from = { photos: shots(12, 'a'), alone: shots(5, 'p') }
  it('one brand comes in every style, each on pictures of its own', () => {
    const made = oneBrand('Caro Editions', from)
    expect(made.every(({ l }) => layoutWants(l) === null && l.title === 'Caro Editions')).toBe(true)
    const used = made.filter((m) => m.on).flatMap((m) => m.l.photos)
    expect(new Set(used).size).toBe(used.length)
    expect(new Set(made.flatMap((m) => m.l.pieces.map((p) => p.image))).size).toBe(4)
  })
  it('moves on to other pictures, and stands with none', () => {
    expect(filled('brand-name', 'X', from, 1).photos).not.toEqual(filled('brand-name', 'X', from, 0).photos)
    expect(filled('brand-four', 'X', { photos: [], alone: [] }).photos).toEqual([])
  })
  it('draws a cover with no photograph', async () => {
    const jpeg = await composeLayout(cleanLayout({ layout: 'brand-cover', title: 'caro editions', kicker: 'YOU NEED TO KNOW' }))
    expect(jpeg.length).toBeGreaterThan(10_000)
  }, 30_000)
})

describe('one post into another', () => {
  const img = (url: string, o = {}) => ({ url, template_id: null, template_name: null, text: null, ...o }) as any
  const brand = (title: string) => img(`${title}.jpg`, { layout: cleanLayout({ layout: 'brand-name', title, photos: ['https://cdn.shopify.com/a.jpg'] }) })
  const end = img('app.jpg', { app: { button: true } })
  const post = (id: string, images: any[], o = {}) => rows.set(id, { post_id: id, images, pieces: [], caption: '', status: 'ready', ...o })
  it('keeps the download slide last', () => {
    expect(joinSlides([img('1'), end], [img('2')]).map((s) => s.url)).toEqual(['1', '2', 'app.jpg'])
  })
  it('adds the brand names under the others, once', () => {
    expect(captionWith('Hello.\n\nPOSSE\n\nSave this.', ['Posse', 'Caro Editions'], ['Posse'])).toBe('Hello.\n\nPOSSE\nCARO EDITIONS\n\nSave this.')
    expect(captionWith('Hello.', [])).toBe('Hello.')
  })
  it('copies the slides and leaves the first post alone', async () => {
    post('a', [brand('Caro Editions'), end], { pieces: [{ item_id: 'x' }] })
    post('b', [brand('Posse'), end], { caption: 'Two.\n\nPOSSE' })
    expect(await joinPosts('a', 'b', [0, 1])).toEqual({})
    expect(rows.get('b').images.map((s: any) => s.url)).toEqual(['Posse.jpg', 'Caro Editions.jpg', 'app.jpg'])
    expect(rows.get('b')).toMatchObject({ status: 'ready', caption: 'Two.\n\nPOSSE\nCARO EDITIONS', pieces: [{ item_id: 'x' }] })
    expect(rows.get('a').images).toHaveLength(2)
  })
  it('takes new brand slides from the BRANDS tab, without their cover', async () => {
    post('b', [brand('Posse'), end], { caption: 'Two.\n\nPOSSE' })
    const slides = [cleanLayout({ layout: 'brand-cover', title: 'Caro Editions' }), cleanLayout({ layout: 'brand-name', title: 'Caro Editions', photos: ['https://cdn.shopify.com/a.jpg'] })]
    expect(await createBrandPost({ title: 'x', slides, endWithApp: true, addTo: 'b' })).toEqual({})
    const b = rows.get('b')
    expect(b.images.map((s: any) => s.layout?.title ?? 'app')).toEqual(['Posse', 'Caro Editions', 'app'])
    expect(b.pieces.map((p: any) => p.item_id)).toEqual(['coat'])
    expect(b.caption).toContain('CARO EDITIONS')
  })
  it('refuses what will not fit, a posted post and itself, and frees the draft', async () => {
    post('a', [brand('A'), brand('B')]); post('full', Array.from({ length: 9 }, (_, i) => img(`${i}`))); post('gone', [img('1')], { status: 'posted' })
    expect((await joinPosts('a', 'full', [0, 1])).error).toBe('That post has room for 1 more slide')
    expect(rows.get('full')).toMatchObject({ status: 'ready' })
    expect((await joinPosts('a', 'gone', [0])).error).toBeTruthy()
    expect((await joinPosts('a', 'a', [0])).error).toBeTruthy()
  })
})

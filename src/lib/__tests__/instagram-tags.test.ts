import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('../instagram-studio/brand-handles', () => ({ BRAND_HANDLES: { lemaire: 'lemaire_official', skallstudio: 'skallstudio', soeur: 'soeur_paris' } }))
vi.mock('@/lib/email/secrets', () => ({ decryptSecret: () => 'token', encryptSecret: (s: string) => s, emailSecretsConfigured: () => true }))
vi.mock('@/lib/archival/instagram', () => ({ instagramConfigured: () => true, refreshInstagramToken: async () => null }))
vi.mock('@/lib/supabase-server', () => ({ createAdminClient: () => { const q: any = { from: () => q, select: () => q, ilike: () => q, maybeSingle: async () => ({ data: { ig_user_id: '1', username: 'myraassistant', token_enc: 'x', token_expires_at: new Date(Date.now() + 50 * 86_400_000).toISOString() } }) }; return q } }))

import { publishToInstagram } from '../instagram-studio/publish'
import { slotAt } from '../instagram-studio/schedule-plan'
import { brandKey, brandsOnSlide, cleanHandle, editTags, handlesToSend, placeTags, refusedNames, tagsOnSlide, typedHandles } from '../instagram-studio/tags'

const piece = (item_id: string, brand: string | null) => ({ item_id, brand, image_url: `https://x/${item_id}.jpg`, name: item_id, price: '', slot: 'top' })
const slide = (o: any = {}) => ({ url: 'https://x/s.jpg', template_id: null, template_name: null, text: null, ...o })
const layout = (o: any = {}) => ({ layout: 'four', photos: [], pieces: [], kicker: null, title: '', captions: [], screen: 'for-you', ...o })
const post = (o: any = {}) => ({ look_id: null, pieces: [piece('a', 'Lemaire'), piece('b', 'Skall Studio'), piece('c', 'Sœur'), piece('d', null)], images: [], ...o }) as any

describe('which brands a slide is tagged with', () => {
  it('tags each page with what its own photograph shows', () => {
    const one = slide({ layout: layout({ photos: ['p1'] }) }), two = slide({ layout: layout({ photos: ['p2'] }) })
    const p = post({ images: [one, two] }), shown = new Map([['p1', ['a']], ['p2', ['b', 'a']]])
    expect(brandsOnSlide(p, one, shown)).toEqual(['Lemaire'])
    expect(brandsOnSlide(p, two, shown)).toEqual(['Lemaire', 'Skall Studio'])
  })
  it('leaves a page out when its outfit is unknown, unless it is the only one', () => {
    const one = slide({ layout: layout({ photos: ['p1'] }) }), two = slide({ layout: layout({ photos: ['p2'] }) })
    expect(brandsOnSlide(post({ images: [one, two] }), one)).toEqual([])
    expect(brandsOnSlide(post({ images: [one] }), one)).toHaveLength(3)
    expect(brandsOnSlide(post({ images: [one, two], look_id: 'l' }), one)).toHaveLength(3)
  })
  it('tags a brand page with its brand, and never a cover or an app page', () => {
    const p = post()
    expect(brandsOnSlide(p, slide({ layout: layout({ layout: 'brand-name', title: 'Diotima' }) }))).toEqual(['Diotima'])
    expect(brandsOnSlide(p, slide({ layout: layout({ layout: 'brand-four', captions: ['Conner Ives', 'Liberowe'] }) }))).toEqual(['Conner Ives', 'Liberowe'])
    expect(brandsOnSlide(p, slide({ layout: layout({ layout: 'brand-cover', title: 'ON OUR RADAR' }) }))).toEqual([])
    expect(brandsOnSlide(p, slide({ cover: {} }))).toEqual([])
    expect(brandsOnSlide(p, slide({ app: {} }))).toEqual([])
  })
  it('never guesses a name, and keeps to what she changed', () => {
    const s = slide({ layout: layout({ layout: 'brand-four', captions: ['LEMAIRE', 'Nobody Knows', 'constructor'] }) })
    expect(tagsOnSlide(post(), s).map((t) => t.handle)).toEqual(['lemaire_official', null, null])
    const edited = { ...s, tag_edits: editTags(editTags(null, 'Lemaire', { off: true }), 'Nobody Knows', { handle: 'nobody' }) }
    const tags = tagsOnSlide(post(), edited)
    expect(handlesToSend([tags])).toEqual([['nobody']])
    expect(typedHandles([{ images: [edited] }])).toEqual({ nobodyknows: 'nobody' })
    expect(tagsOnSlide(post(), { ...edited, tag_edits: editTags(edited.tag_edits, 'Lemaire', { off: false }) })[0].off).toBe(false)
  })
  it('stops at twenty for the post and keeps every tag on the picture', () => {
    const many = (n: number, k: string) => Array.from({ length: n }, (_, i) => ({ brand: k + i, handle: `${k}${i}`, off: false }))
    expect(handlesToSend([many(15, 'a'), many(15, 'b')]).map((s) => s.length)).toEqual([15, 5])
    const at = placeTags(Array.from({ length: 20 }, (_, i) => `n${i}`))
    expect(at.every((t) => t.x > 0 && t.x < 1 && t.y > 0 && t.y < 1)).toBe(true)
    expect(new Set(at.map((t) => `${t.x},${t.y}`)).size).toBe(20)
  })
  it('reads names however they are typed', () => {
    expect(cleanHandle(' @Lemaire_Official ')).toBe('lemaire_official')
    expect(cleanHandle('https://www.instagram.com/skallstudio/?hl=en')).toBe('skallstudio')
    expect(cleanHandle('two words')).toBeNull()
    expect(brandKey('Déhanche')).toBe('dehanche')
    expect(refusedNames('The following user(s) cannot be accessed: a_b, c.d')).toEqual(['a_b', 'c.d'])
  })
  it('makes a time from a day and a clock', () => {
    expect(slotAt('2026-12-27', '18:00')?.getHours()).toBe(18)
    expect(slotAt('', '18:00')).toBeNull()
  })
})

describe('posting with tags', () => {
  const sent: any[] = []
  let refuse: string[] = []
  beforeEach(() => {
    sent.length = 0; refuse = []
    vi.stubGlobal('fetch', async (url: string, init?: any) => {
      const body = init?.body ? JSON.parse(init.body) : null
      const say = (j: any, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => j })
      if (url.includes('fields=username')) return say({ username: 'myraassistant' })
      if (url.includes('fields=status_code')) return say({ status_code: 'FINISHED' })
      if (url.includes('fields=permalink')) return say({ permalink: 'https://ig/p' })
      sent.push({ url, ...body })
      const bad = (body?.user_tags ?? []).map((t: any) => t.username).filter((n: string) => refuse.includes(n))
      if (bad.length) return say({ error: { message: 'Invalid user id', error_user_msg: `The following user(s) cannot be accessed: ${bad.join(', ')}` } }, false)
      return say({ id: `c${sent.length}` })
    })
  })
  const published = () => sent.filter((s) => s.url.endsWith('media_publish')).length

  it('puts each page\u2019s tags on that page only', async () => {
    await publishToInstagram(['1', '2'], 'hi', undefined, [['a'], []])
    expect(sent[0].user_tags).toEqual([{ username: 'a', x: 0.5, y: 0.9 }])
    expect(sent[1].user_tags).toBeUndefined()
    expect(sent[2]).toMatchObject({ media_type: 'CAROUSEL' })
    expect(sent[2].user_tags).toBeUndefined()
    expect(published()).toBe(1)
  })
  it('still posts, once, without the name Instagram refuses', async () => {
    refuse = ['gone']
    const r = await publishToInstagram(['1'], 'hi', undefined, [['a', 'gone']])
    expect(r.untagged).toEqual(['gone'])
    expect(sent[1].user_tags.map((t: any) => t.username)).toEqual(['a'])
    expect(published()).toBe(1)
  })
  it('tags a film with names alone', async () => {
    await publishToInstagram(['cover'], 'hi', { videoUrl: 'v' }, [['a', 'b']])
    expect(sent[0].user_tags).toEqual([{ username: 'a' }, { username: 'b' }])
  })
})

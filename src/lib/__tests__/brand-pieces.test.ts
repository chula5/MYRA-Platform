import { describe, expect, it } from 'vitest'
import { matchHeld, sameName, sameShopPicture, type HeldPiece } from '../instagram-studio/brand-piece-match'
import { mensByAddress } from '../brand-watch-gender'
import { pickGenderCollections } from '../brand-watch-collections'

const piece = (o: Partial<HeldPiece>): HeldPiece => ({ item_id: 'a', brand_id: 'b', product_name: 'RAJA JACKET', image_url: null, retailer_url: null, price: null, currency: null, price_gbp: 1, item_type: 'jacket', status: 'ready', stock_status: 'in_stock', ...o })
const CDN = 'https://cdn.shopify.com/s/files/1/0552/9387/0133/files/'

describe('a brand post\u2019s piece in MYRA', () => {
  it('is known by its picture at any size', () => {
    expect(sameShopPicture(`${CDN}08SKT03.jpg?width=300`, `${CDN}08SKT03.jpg`)).toBe(true)
    expect(sameShopPicture(`${CDN}08SKT03_600x.jpg`, `${CDN}08SKT03.jpg`)).toBe(true)
    expect(sameShopPicture(`${CDN}LAVESTE-2_verde.jpg`, `${CDN}LAVESTE-4_verde.jpg`)).toBe(false)
    expect(sameShopPicture(null, '')).toBe(false)
  })
  it('is known by its whole name, never part of it', () => {
    expect(sameName('INGRID SKIRT IN CHENILLE TWEED', 'Ingrid skirt in chenille tweed')).toBe(true)
    expect(sameName('INGRID SKIRT IN PEARL CHENILLE', 'INGRID SKIRT IN CHENILLE TWEED')).toBe(false)
    expect(matchHeld([piece({})], { image: '', name: '' })).toBeNull()
  })
  it('prefers the one that can be bought', () => {
    const got = matchHeld([piece({ item_id: 'gone', status: 'out_of_stock' }), piece({ item_id: 'here' })], { image: '', name: 'Raja Jacket' })
    expect(got?.item_id).toBe('here')
  })
})

describe('menswear by the shop\u2019s own code', () => {
  it('reads each shop\u2019s code', () => {
    expect(mensByAddress('https://apcstore.co.uk/products/jean-rescue-bac-cohpq-h09010')).toBe(true)
    expect(mensByAddress('https://apcstore.co.uk/products/short-brown-leather-jacket-caa-pxcdg-f32052')).toBe(false)
    expect(mensByAddress('https://apcstore.co.uk/products/fairfax-jeans-jab-cohrv-m09156')).toBe(false)
    expect(mensByAddress('https://mosmosh.com/products/mmgbassey-pant', 'MMGBassey Pant')).toBe(true)
    expect(mensByAddress('https://mosmosh.com/products/reloved-mmginah-ramie-jacket-l', 'ReLoved - MMGinah Ramie Jacket / L')).toBe(false)
    expect(mensByAddress('https://www.lemaire.fr/products/buttoned-dress-men-re401-acajou-lk1063-re401')).toBe(false)
    expect(mensByAddress('https://www.acnestudios.com/uk/en/washed-logo-jacket-black/B90863-900.html')).toBe(true)
    expect(mensByAddress('https://harriswharflondon.com/products/ae1579mlk-120')).toBe(false)
    expect(mensByAddress('https://intl.isabelmarant.com/products/pu0080haa1l79h50cm-benny-sweater-camel')).toBe(true)
    expect(mensByAddress('https://intl.isabelmarant.com/products/bo0236fac4a13s67do-rejen-boots-dark-olive')).toBe(false)
  })
  it('reads a men\u2019s section, and leaves women\u2019s and other shops alone', () => {
    expect(mensByAddress('https://www.cos.com/en-gb/men/accessories/shoes/product/ruched-leather-loafers-black-1352657001')).toBe(true)
    expect(mensByAddress('https://www.agnesb.com/en-uk/women/clothing/men/x.html')).toBe(false)
    expect(mensByAddress('https://joseph-fashion.com/products/adel-knit-weave-plisse-skirt-brown-jm0000440167')).toBe(false)
    expect(mensByAddress('https://www.toteme.com/products/menswear-inspired-coat')).toBe(false)
    expect(mensByAddress(null)).toBe(false)
  })
})

describe('a shop\u2019s own Men section', () => {
  const pick = (...names: [string, string][]) => pickGenderCollections(names.map(([handle, title]) => ({ handle, title })))
  it('is read by its name, apart from hers', () => {
    expect(pick(['men', 'Men'], ['mens-coats', 'Coats'], ['women', 'Women'], ['womens-coats', 'Coats'], ['coats', 'Coats'])).toEqual({ men: ['men', 'mens-coats'], women: ['women', 'womens-coats'] })
  })
  it('is not a menswear-inspired edit, a gift list or a shared one', () => {
    expect(pick(['menswear-inspired', 'Menswear Inspired'], ['gifts-for-men', 'Gifts'], ['men-women', 'Men & Women'], ['new-mens-unisex', 'Unisex']).men).toEqual([])
  })
})

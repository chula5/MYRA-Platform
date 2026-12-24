// INSTAGRAM STUDIO — collections of brands, ready to open on the BRANDS tab.
//
// Every brand here is one MYRA stocks, with pictures chosen by eye from the brand's own shop on
// 2026-12-22. A brand can take a picture down: that slide then says so, and CHANGE PICTURES
// offers what the shop shows now.

import type { LayoutId } from './layouts'

export interface CollectionSlide { layout: LayoutId; brand: string; names?: string[]; photos: string[]; pieces?: { image: string; name: string }[] }
export interface BrandCollection {
  id: string; kicker: string; title: string
  /** The photograph the cover's title sits on: one of these brands' own, not one already on a slide. */
  cover?: string
  slides: CollectionSlide[]
}

export const BRAND_COLLECTIONS: BrandCollection[] = [
  {
    id: 'niche-five', kicker: 'YOU NEED TO KNOW', title: '5 NICHE BRANDS',
    cover: 'https://cdn.shopify.com/s/files/1/0649/4758/5278/files/HEIRLOME-RS27_007.jpg',
    slides: [
      {
        layout: 'brand-name', brand: 'Heirlome',
        photos: [
          'https://cdn.shopify.com/s/files/1/0649/4758/5278/files/HEIRLOME-RS27_010_e33cae8b-52d8-446f-904f-b4057b32e4be.jpg',
        ],
      },
      {
        layout: 'brand-collage', brand: 'La Veste',
        photos: [
          'https://cdn.shopify.com/s/files/1/0613/9497/6976/files/187_1e9aff07-fb94-4374-9665-c0a9b84b7e09.jpg',
          'https://cdn.shopify.com/s/files/1/0613/9497/6976/files/lv_day02-65_1.jpg',
        ],
        pieces: [
          { name: 'Mont Blanc Green Pants', image: 'https://cdn.shopify.com/s/files/1/0613/9497/6976/files/LAVESTE-4_85445eb5-fceb-4ee1-8b9b-365257c34113.jpg' },
          { name: 'Pippi Travel Bag Green', image: 'https://cdn.shopify.com/s/files/1/0613/9497/6976/files/LAVESTE-2_verde.jpg' },
        ],
      },
      {
        layout: 'brand-side', brand: 'Jacques Wei',
        photos: [
          'https://cdn.shopify.com/s/files/1/0676/8931/6540/files/jw-editorial-red-20261014.jpg',
        ],
      },
      {
        layout: 'brand-over', brand: 'Siedrés',
        photos: [
          'https://cdn.shopify.com/s/files/1/0330/8624/2952/files/Basliksiz-1-01_87e015c1-6a4c-48ab-ba7b-bc2f099268cf.jpg',
        ],
        pieces: [
          { name: 'AURELIA - Rosette pouch with beaded fringe', image: 'https://cdn.shopify.com/s/files/1/0330/8624/2952/files/WD2CEBG09-AURELIA_1.jpg' },
          { name: 'Choco Mouse', image: 'https://cdn.shopify.com/s/files/1/0330/8624/2952/files/WCL12BG02.jpg' },
        ],
      },
      {
        layout: 'brand-name', brand: 'Diotima',
        photos: [
          'https://cdn.shopify.com/s/files/1/0519/3711/6355/files/DIOTIMAFW26_LK_MG_3579_09be121e-d397-4594-810b-3db1e2221bb0.jpg',
        ],
      },
    ],
  },
  {
    id: 'radar', kicker: 'THIS WEEK', title: 'ON OUR RADAR',
    cover: 'https://cdn.shopify.com/s/files/1/0627/9295/8143/files/DSC_3417_SHOPIFY_sRGB.jpg',
    slides: [
      {
        layout: 'brand-collage', brand: 'Kallmeyer',
        photos: [
          'https://cdn.shopify.com/s/files/1/0743/5708/0376/files/KALLMEYER_RT27_LOOK_07.jpg',
          'https://cdn.shopify.com/s/files/1/0743/5708/0376/files/KALLMEYER_RT27_LOOK_026.jpg',
        ],
        pieces: [
          { name: 'Paulene Cummerbund Dress in Double Georgette', image: 'https://cdn.shopify.com/s/files/1/0743/5708/0376/files/KAL0238_DKRT27SE2068_Paulene_Cummerbund_Dress_Double_Georgette_Ristretto_Front_1_7d9be9a3-d5ac-46af-91ac-217a80f02b07.jpg' },
          { name: 'Magazine Tote in Suede', image: 'https://cdn.shopify.com/s/files/1/0743/5708/0376/files/KAL0211_DKRT27LA0154_Magazine_Tote_Calf_Suede_Espresso_Suede_Front_1.jpg' },
        ],
      },
      {
        layout: 'brand-side', brand: 'Tove',
        photos: [
          'https://cdn.shopify.com/s/files/1/0155/8868/7920/files/4.RayaDress_Gold_TOVE_3.jpg',
        ],
      },
      {
        layout: 'brand-name', brand: 'Rhúne',
        photos: [
          'https://cdn.shopify.com/s/files/1/0627/9295/8143/files/MOBILE_HOME.jpg',
        ],
      },
      {
        layout: 'brand-collage', brand: 'Fforme',
        photos: [
          'https://cdn.shopify.com/s/files/1/0645/6642/7881/files/260527_TURNER_FFORME_Creative_49_287_3bd252d7-89e7-44bc-b8bd-c307b71eb933.jpg',
          'https://cdn.shopify.com/s/files/1/0645/6642/7881/files/sale_block.jpg',
        ],
        pieces: [
          { name: 'Leonora Dress in Grass Green', image: 'https://cdn.shopify.com/s/files/1/0645/6642/7881/files/LEONORADRAPEDCOLUMNJERSEYDRESS_GRASSGREEN_0039.jpg' },
          { name: 'Sadie Dress in Dark Bordeaux', image: 'https://cdn.shopify.com/s/files/1/0645/6642/7881/files/Fforme_PS27_FF00875-VI2514-628_SADIE.DRESS_DARK.BORDEAUX_GHOST_017_5aecaf4b-31b9-4353-9794-4e97d23fe703.jpg' },
        ],
      },
      {
        layout: 'brand-four', brand: 'Maria McManus',
        photos: [
          'https://cdn.shopify.com/s/files/1/0462/0042/2559/files/MM-PS27-11_69929551-3408-4d28-a2f1-4611dac4fb72.jpg',
          'https://cdn.shopify.com/s/files/1/0462/0042/2559/files/Mariamcmanus6a1a0fa6b28a396a1a0fa6b2a97.041651096a1a0fa6b2a97.jpg',
          'https://cdn.shopify.com/s/files/1/0462/0042/2559/files/MM-PS27-06_2f5f46b5-502b-4830-b1f9-839cf2c7ede3.jpg',
          'https://cdn.shopify.com/s/files/1/0462/0042/2559/files/Mariamcmanus6b11abcdbe3ef66b11abcdbe5c7.717911726b11abcdbe5c7.jpg',
        ],
      },
    ],
  },
  {
    id: 'bags-shoes', kicker: 'BEYOND THE BIG NAMES', title: '5 ACCESSORY BRANDS',
    cover: 'https://cdn.shopify.com/s/files/1/0613/8869/files/AW26_Refresh-47.jpg',
    slides: [
      {
        layout: 'brand-name', brand: 'Yuzefi',
        photos: [
          'https://cdn.shopify.com/s/files/1/0613/8869/files/Gifting-108.jpg',
        ],
      },
      {
        layout: 'brand-collage', brand: 'Emme Parsons',
        photos: [
          'https://cdn.shopify.com/s/files/1/2246/7919/files/Girona_Black.jpg',
          'https://cdn.shopify.com/s/files/1/2246/7919/files/VENETO_CARMEN_RED_A.jpg',
        ],
        pieces: [
          { name: 'High Stretch Boot in Espresso Calf', image: 'https://cdn.shopify.com/s/files/1/2246/7919/files/HIGH_STRETCH_BOOT_ESPRESSO_NAPPA_SIDE.jpg' },
          { name: 'Veneto in Carmen Red Nappa', image: 'https://cdn.shopify.com/s/files/1/2246/7919/files/VENETO_CARMEN_RED_TOP.jpg' },
        ],
      },
      {
        layout: 'brand-four', brand: 'Liffner',
        photos: [
          'https://cdn.shopify.com/s/files/1/0108/5022/files/Paper_Clutch_Gold_Eel_copy_a0111e83-7c4e-453f-9065-5204793cf1da.jpg',
          'https://cdn.shopify.com/s/files/1/0108/5022/files/Pushlock_Pouch_Black_Crushed_Velvet_1.jpg',
          'https://cdn.shopify.com/s/files/1/0108/5022/files/LIFFNER_STILLLIFE18_35MM_02.jpg',
          'https://cdn.shopify.com/s/files/1/0108/5022/files/Pushlock_Clutch_Ivory_Crushed_Velvet.jpg',
        ],
      },
      {
        layout: 'brand-name', brand: 'A.Emery',
        photos: [
          'https://cdn.shopify.com/s/files/1/0479/8283/7926/files/R27_Nav_Crops_0000_260423_AEMERY_R27_JB_21_764_0001_260423_AEMERY_R27_JB_24_874.jpg',
        ],
      },
      {
        layout: 'brand-four', brand: 'Déhanche',
        photos: [
          'https://cdn.shopify.com/s/files/1/0585/5251/6775/files/DEHANCHE_REVENGE_BLACK_SILVER_2-RECROP.jpg',
          'https://cdn.shopify.com/s/files/1/0585/5251/6775/files/DEHANCHE_KORU-CHANDELIER-EARRING_GOLD_1.jpg',
          'https://cdn.shopify.com/s/files/1/0585/5251/6775/files/Dehanche-Mija-Tip-Sarangeti-Cheetah-Pale-Gold-Buckle-4353.jpg',
          'https://cdn.shopify.com/s/files/1/0585/5251/6775/files/DEHANCHE_UNDONE_CORSET_BLACK_1-RECROP.jpg',
        ],
      },
    ],
  },
  {
    id: 'learn-the-name', kicker: 'BEFORE EVERYONE ELSE', title: 'LEARN THE NAME',
    cover: 'https://cdn.shopify.com/s/files/1/0552/9387/0133/files/LIBEROWE_LOOK_BOOK_HR_JEAN_MARQUES-33_62a5cb13-b77c-43e7-bfb9-c5c963099dc5.jpg',
    slides: [
      {
        layout: 'brand-four', brand: '', names: ['Conner Ives', 'Liberowe', 'Julie Kegels', 'Caro Editions'],
        photos: [
          'https://cdn.shopify.com/s/files/1/0573/7663/7120/files/D3E79F42-1062-481E-B680-FE9A63F7818E.jpg',
          'https://cdn.shopify.com/s/files/1/0552/9387/0133/files/LIBEROWE_LOOK_BOOK_HR_JEAN_MARQUES-22.jpg',
          'https://cdn.shopify.com/s/files/1/0863/4538/4239/files/JulieKegels_FW2627_SPARROWSMALL_GOLD_FRONT.jpg',
          'https://cdn.shopify.com/s/files/1/0610/9436/3363/files/R0005924.jpg',
        ],
      },
      {
        layout: 'brand-four', brand: 'Conner Ives',
        photos: [
          'https://cdn.shopify.com/s/files/1/0573/7663/7120/files/A0020453.jpg',
          'https://cdn.shopify.com/s/files/1/0573/7663/7120/files/63541D83-11FC-4B3E-A884-D7CBA9F4048C.jpg',
          'https://cdn.shopify.com/s/files/1/0573/7663/7120/files/02177BC7-1F3F-4A07-A985-D9DBC9D92784.jpg',
          'https://cdn.shopify.com/s/files/1/0573/7663/7120/files/5B514644-13B1-4D40-81E8-6B06F1FA2F06.jpg',
        ],
      },
      {
        layout: 'brand-collage', brand: 'Liberowe',
        photos: [
          'https://cdn.shopify.com/s/files/1/0552/9387/0133/files/LIBEROWE_LOOK_BOOK_HR_JEAN_MARQUES-22.jpg',
          'https://cdn.shopify.com/s/files/1/0552/9387/0133/files/09ACC01WOOMU01-SMALLBROOCH_0019.jpg',
        ],
        pieces: [
          { name: 'INGRID SKIRT IN CHENILLE TWEED', image: 'https://cdn.shopify.com/s/files/1/0552/9387/0133/files/08SKT03POLGR03-INGRIDSKIRT1.jpg' },
          { name: 'BLACK CROPPED RAJA JACKET', image: 'https://cdn.shopify.com/s/files/1/0552/9387/0133/files/JKT2WVB_-_FRONT_WITH_VELVET_POCKETS.png' },
        ],
      },
      {
        layout: 'brand-four', brand: 'Julie Kegels',
        photos: [
          'https://cdn.shopify.com/s/files/1/0863/4538/4239/files/JulieKegels_FW2627_SPARROWSMALL_GOLD_FRONT.jpg',
          'https://cdn.shopify.com/s/files/1/0863/4538/4239/files/Pre-collectie_Drop_SS27_JK16698.jpg',
          'https://cdn.shopify.com/s/files/1/0863/4538/4239/files/Pre-collectie_Drop_SS27_JK16841.jpg',
          'https://cdn.shopify.com/s/files/1/0863/4538/4239/files/JulieKegels_FW26276478_ca773ea5-73a5-4362-a8fd-9765d376ef2f.png',
        ],
      },
      {
        layout: 'brand-name', brand: 'Caro Editions',
        photos: [
          'https://cdn.shopify.com/s/files/1/0610/9436/3363/files/R0006150.jpg',
        ],
      },
    ],
  },
]

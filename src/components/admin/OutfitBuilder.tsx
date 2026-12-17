'use client'

import { useState, useEffect, useRef } from 'react'
import { thumbUrl } from '@/lib/image-utils'
import { useRouter } from 'next/navigation'
import type { OutfitWithItems } from '@/types/database'
import ScoreInput from '@/components/admin/ScoreInput'
import StatusBadge from '@/components/admin/StatusBadge'
import StockBadge from '@/components/admin/StockBadge'
import SizeOverrideControl from '@/components/admin/SizeOverrideControl'
import { analyseOutfit } from '@/app/admin/ai/analyse-outfit.gated'
import type { OutfitAnalysis, DetectedItem } from '@/app/admin/ai/analyse-outfit'
import { scrapeProductInfo } from '@/app/admin/ai/scrape-product'
import { scrapeAndUploadToCloudinary } from '@/app/admin/items/cloudinary-upload.gated'
import { quickAddItemToOutfit, updateQuickItem, reorderOutfitItems, addItemToOutfit, searchItemInventory, getInventoryFilterOptions, updateOutfitTags } from '@/app/admin/projects/actions'
import { generateCanvaDeck } from '@/app/admin/projects/canva-actions'
import { generateHiggsfieldShoot } from '@/app/admin/projects/higgsfield-actions.gated'
import { generateOccasionTags } from '@/app/admin/ai/occasion-tags.gated'
import {
  HIGGSFIELD_POSE_OPTIONS,
  buildGenerationPrompt,
  buildReferenceUrls,
  type HiggsfieldCombo,
  type ShootItem,
} from '@/lib/higgsfield-shoot'
import { addOutfitToLookbook, removeOutfitFromLookbook } from '@/app/admin/lookbooks/actions'
import type { Lookbook } from '@/types/database'

const inputClass =
  'w-full border border-[#E2E0DB] bg-white px-4 py-2.5 text-[12px] tracking-[0.045em] text-[#4A4E57] focus:outline-none focus:border-[#0A0A0A] transition-colors duration-300'
const labelClass = 'text-[10px] tracking-[0.09em] text-[#6B6B6B] mb-1.5 block'
const sectionHeadingClass =
  'text-[10px] tracking-[0.113em] text-[#6B6B6B] mb-6 pb-3 border-b border-[#E2E0DB]'
const sectionClass = 'mb-10'

const SLOTS = ['outerwear', 'top', 'bottom', 'dress', 'shoe', 'bag', 'jewellery', 'accessory'] as const

const SLOT_TYPES: Record<string, string[]> = {
  outerwear: ['coat', 'trench', 'jacket', 'blazer', 'gilet', 'cape'],
  top: ['shirt', 'blouse', 't-shirt', 'knitwear', 'corset', 'bodysuit'],
  bottom: ['trousers', 'jeans', 'shorts', 'skirt'],
  dress: ['mini_dress', 'midi_dress', 'maxi_dress', 'shirt_dress', 'slip_dress'],
  shoe: ['boot', 'heel', 'flat', 'sneaker', 'mule', 'sandal'],
  bag: ['tote', 'shoulder_bag', 'clutch', 'crossbody', 'structured_bag'],
  jewellery: ['necklace', 'earrings', 'bracelet', 'ring', 'brooch'],
  accessory: ['belt', 'scarf', 'hat', 'gloves', 'sunglasses', 'hair_accessory'],
}

interface OutfitBuilderProps {
  outfit?: OutfitWithItems
  projectId: string
  createAction: (projectId: string, formData: FormData) => Promise<{ outfitId?: string; error?: string }>
  updateAction: (outfitId: string, formData: FormData) => Promise<{ error?: string }>
  removeItemAction: (outfitItemId: string, outfitId: string) => Promise<{ error?: string }>
  lookbooks?: Lookbook[]
  outfitLookbookIds?: string[]
}

export default function OutfitBuilder({
  outfit,
  projectId,
  createAction,
  updateAction,
  removeItemAction,
  lookbooks = [],
  outfitLookbookIds = [],
}: OutfitBuilderProps) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [tags, setTags] = useState<string[]>(outfit?.occasion_tags ?? [])
  const [imageUrl, setImageUrl] = useState(outfit?.image_url ?? '')
  const imageUrlRef = useRef<HTMLInputElement>(null)
  const [additionalImages, setAdditionalImages] = useState<string[]>(
    ((outfit as any)?.additional_images ?? []) as string[]
  )
  const [extraImageInput, setExtraImageInput] = useState('')
  const [aestheticLabel, setAestheticLabel] = useState(outfit?.aesthetic_label ?? '')
  const [celebrityName, setCelebrityName] = useState((outfit as any)?.celebrity_name ?? '')

  // AI state
  const [analysing, setAnalysing] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [detectedItems, setDetectedItems] = useState<DetectedItem[]>([])
  const [itemInputs, setItemInputs] = useState<Record<number, { itemType: string; productName: string; brandName: string; imageUrl: string; retailerUrl: string; adding: boolean; added: boolean; error: string | null }>>({})

  const [scores, setScores] = useState<Partial<OutfitAnalysis>>({
    formality: outfit?.formality ?? 3,
    planning: outfit?.planning ?? 3,
    wearer_priority: outfit?.wearer_priority ?? 3,
    time_of_day: outfit?.time_of_day ?? 3,
    construction: outfit?.construction ?? 3,
    surface_story: outfit?.surface_story ?? 3,
    volume: outfit?.volume ?? 3,
    colour_story: outfit?.colour_story ?? 3,
    intent: outfit?.intent ?? 3,
    outerwear_construction: outfit?.outerwear_construction ?? null,
    outerwear_volume: outfit?.outerwear_volume ?? null,
    outerwear_material_weight: outfit?.outerwear_material_weight ?? null,
    outerwear_material_formality: outfit?.outerwear_material_formality ?? null,
    top_construction: outfit?.top_construction ?? null,
    top_volume: outfit?.top_volume ?? null,
    top_material_weight: outfit?.top_material_weight ?? null,
    top_material_formality: outfit?.top_material_formality ?? null,
    bottom_construction: outfit?.bottom_construction ?? null,
    bottom_volume: outfit?.bottom_volume ?? null,
    bottom_rise: outfit?.bottom_rise ?? null,
    bottom_leg_opening: outfit?.bottom_leg_opening ?? null,
    bottom_material_weight: outfit?.bottom_material_weight ?? null,
    dress_construction: (outfit as any)?.dress_construction ?? null,
    dress_volume: (outfit as any)?.dress_volume ?? null,
    dress_length: (outfit as any)?.dress_length ?? null,
    dress_material_weight: (outfit as any)?.dress_material_weight ?? null,
    dress_material_formality: (outfit as any)?.dress_material_formality ?? null,
    shoe_formality: outfit?.shoe_formality ?? null,
    shoe_style: outfit?.shoe_style ?? null,
    bag_formality: outfit?.bag_formality ?? null,
    jewellery_scale: outfit?.jewellery_scale ?? null,
    jewellery_formality: outfit?.jewellery_formality ?? null,
  })

  // Edit state for existing outfit items
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editFields, setEditFields] = useState<Record<string, string>>({})
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  // Ordered items (local state — sorted by sort_order, falling back to DB order)
  type OI = NonNullable<OutfitWithItems['outfit_item']>[number]
  const sortedSource = [...(outfit?.outfit_item ?? [])].sort(
    (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)
  )
  const [orderedItems, setOrderedItems] = useState<OI[]>(sortedSource)
  const [savingOrder, setSavingOrder] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)

  // Keep orderedItems in sync when outfit prop changes (e.g. after add/remove)
  useEffect(() => {
    const sorted = [...(outfit?.outfit_item ?? [])].sort(
      (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)
    )
    setOrderedItems(sorted)
  }, [outfit?.outfit_item])

  // When outfit items change (e.g. after delete), reset detected item cards whose slot is no longer filled
  useEffect(() => {
    if (detectedItems.length === 0) return
    const filledSlots = new Set((outfit?.outfit_item ?? []).map((oi) => oi.slot))
    setItemInputs((prev) => {
      const next = { ...prev }
      detectedItems.forEach((detected, i) => {
        if (next[i]?.added && !filledSlots.has(detected.slot as string)) {
          next[i] = { ...next[i], added: false }
        }
      })
      return next
    })
  }, [outfit?.outfit_item, detectedItems])

  function startEdit(oi: { outfit_item_id: string; item?: { item_id: string; product_name: string; image_url: string; retailer_url: string; brand?: { name: string } | null } | null }) {
    setEditingItemId(oi.outfit_item_id)
    setEditError(null)
    setEditFields({
      productName: oi.item?.product_name ?? '',
      brandName: oi.item?.brand?.name ?? '',
      imageUrl: oi.item?.image_url ?? '',
      retailerUrl: oi.item?.retailer_url ?? '',
    })
  }

  async function handleSaveEdit(outfitItemId: string, itemId: string) {
    if (!outfit) return
    setSavingEdit(true)
    setEditError(null)
    const result = await updateQuickItem(
      itemId,
      outfit.outfit_id,
      editFields.productName,
      editFields.brandName,
      editFields.imageUrl,
      editFields.retailerUrl
    )
    setSavingEdit(false)
    if (result.error) { setEditError(result.error); return }
    setEditingItemId(null)
    router.refresh()
  }

  function moveItem(index: number, dir: -1 | 1) {
    const next = [...orderedItems]
    const swap = index + dir
    if (swap < 0 || swap >= next.length) return
    ;[next[index], next[swap]] = [next[swap], next[index]]
    setOrderedItems(next)
  }

  async function handleSaveOrder() {
    if (!outfit) return
    setSavingOrder(true)
    setOrderError(null)
    const result = await reorderOutfitItems(outfit.outfit_id, orderedItems.map((i) => i.outfit_item_id))
    setSavingOrder(false)
    if (result.error) { setOrderError(result.error); return }
    router.refresh()
  }

  // Manual quick-add form state
  const [manualSlot, setManualSlot] = useState<string>('top')
  const [manualItemType, setManualItemType] = useState<string>((SLOT_TYPES['top'] ?? ['shirt'])[0])
  const [manualProductName, setManualProductName] = useState('')
  const [manualBrandName, setManualBrandName] = useState('')
  const [manualImageUrl, setManualImageUrl] = useState('')
  const [manualRetailerUrl, setManualRetailerUrl] = useState('')
  const [manualAdding, setManualAdding] = useState(false)
  const [manualError, setManualError] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  // Lookbook state
  const [checkedLookbooks, setCheckedLookbooks] = useState<Set<string>>(new Set(outfitLookbookIds))
  const [lookbookLoading, setLookbookLoading] = useState<Set<string>>(new Set())
  const [lookbookError, setLookbookError] = useState<string | null>(null)

  // ── Occasion tags (add / remove / AI suggest) ──────────────────
  const [tagsBusy, setTagsBusy] = useState(false)
  const [tagsError, setTagsError] = useState<string | null>(null)
  const [tagsSaved, setTagsSaved] = useState(false)

  // Set the tags and, for a saved outfit, persist immediately (so a delete/add
  // sticks without needing the full Save Outfit button).
  async function persistTags(next: string[]) {
    setTags(next)
    setTagsError(null)
    if (!outfit) return // unsaved outfit — Save Outfit will persist them
    const res = await updateOutfitTags(outfit.outfit_id, next)
    if (res.error) { setTagsError(res.error); return }
    setTagsSaved(true)
    setTimeout(() => setTagsSaved(false), 1500)
  }

  async function handleSuggestTags() {
    if (!outfit || tagsBusy) return
    setTagsBusy(true)
    setTagsError(null)
    const res = await generateOccasionTags(outfit.outfit_id)
    setTagsBusy(false)
    if (res.error) { setTagsError(res.error); return }
    if (res.tags) { setTags(res.tags); setTagsSaved(true); setTimeout(() => setTagsSaved(false), 1500) }
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      const val = tagInput.trim().toLowerCase()
      if (val && !tags.includes(val)) {
        void persistTags([...tags, val])
      }
      setTagInput('')
    }
  }

  function removeTag(tag: string) {
    void persistTags(tags.filter((t) => t !== tag))
  }

  async function handleAnalyse() {
    // Fall back to the real DOM value in case React state is stale (e.g. after paste/autofill)
    const urlToAnalyse = imageUrlRef.current?.value || imageUrl
    if (!urlToAnalyse) return
    if (urlToAnalyse !== imageUrl) setImageUrl(urlToAnalyse)
    setAnalysing(true)
    setAiError(null)
    const result = await analyseOutfit(urlToAnalyse)
    setAnalysing(false)
    if (result.error) {
      setAiError(result.error)
      return
    }
    if (result.data) {
      const d = result.data
      setAestheticLabel(d.aesthetic_label)
      setTags(d.occasion_tags)
      setScores(d)
      const items = d.detected_items ?? []
      setDetectedItems(items)
      const inputs: typeof itemInputs = {}
      items.forEach((_, i) => {
        const defaultType = (SLOT_TYPES[items[i].slot] ?? ['coat'])[0]
      inputs[i] = { itemType: defaultType, productName: '', brandName: '', imageUrl: '', retailerUrl: '', adding: false, added: false, error: null }
      })
      setItemInputs(inputs)
    }
  }

  function updateItemInput(index: number, field: string, value: string) {
    setItemInputs((prev) => ({ ...prev, [index]: { ...prev[index], [field]: value } }))
  }

  async function handleRetailerUrlBlur(index: number, url: string) {
    if (!url || !url.startsWith('http')) return
    const inp = itemInputs[index]
    // Skip only if everything is already filled
    if (inp?.productName && inp?.brandName && inp?.imageUrl) return
    setItemInputs((prev) => ({ ...prev, [index]: { ...prev[index], scraping: true } }))

    // Run product-info scrape and image-upload in parallel
    const [infoResult, imageResult] = await Promise.all([
      (inp?.productName && inp?.brandName) ? Promise.resolve({ data: undefined }) : scrapeProductInfo(url),
      inp?.imageUrl ? Promise.resolve({ cloudinaryUrl: undefined }) : scrapeAndUploadToCloudinary(url),
    ])

    setItemInputs((prev) => {
      const cur = prev[index]
      return {
        ...prev,
        [index]: {
          ...cur,
          scraping: false,
          productName: cur?.productName || infoResult.data?.productName || '',
          brandName: cur?.brandName || infoResult.data?.brandName || '',
          imageUrl: cur?.imageUrl || imageResult.cloudinaryUrl || '',
        },
      }
    })
  }

  // Canva export state
  const [canvaCopied, setCanvaCopied] = useState(false)
  const [canvaPromptOpen, setCanvaPromptOpen] = useState(false)
  const [canvaPromptText, setCanvaPromptText] = useState('')

  // Look Shopper (Claude design) prompt state — same paste-into-Claude flow as Canva
  const [lookShopperOpen, setLookShopperOpen] = useState(false)
  const [lookShopperText, setLookShopperText] = useState('')
  const [lookShopperCopied, setLookShopperCopied] = useState(false)
  const [canvaJobStatus, setCanvaJobStatus] = useState<
    'idle' | 'pending' | 'running' | 'complete' | 'failed'
  >('idle')
  const [canvaJobError, setCanvaJobError] = useState<string | null>(null)
  const [canvaEditUrl, setCanvaEditUrl] = useState<string | null>(null)
  const [canvaPreviewUrl, setCanvaPreviewUrl] = useState<string | null>(null)

  // Higgsfield shoot state — busyKey is the pose currently generating (null = idle)
  const [higgsfieldBusyKey, setHiggsfieldBusyKey] = useState<string | null>(null)
  const higgsfieldBusy = higgsfieldBusyKey !== null
  const [higgsfieldError, setHiggsfieldError] = useState<string | null>(null)
  const [higgsfieldResult, setHiggsfieldResult] = useState<string | null>(null)
  const [higgsfieldCombo, setHiggsfieldCombo] = useState('')

  function buildCanvaPrompt(): string {
    if (!outfit) return ''
    const items = orderedItems
      .filter((oi) => oi.item)
      .map((oi, idx) => {
        const it: any = oi.item
        const br: any = it?.brand
        return `${idx + 1}. ${(it?.product_name ?? 'Unknown product').toUpperCase()} — ${br?.name ?? 'Unknown brand'}
   SLOT: ${oi.slot}
   IMAGE: ${it?.image_url ?? '(none)'}
   RETAILER: ${it?.retailer_url ?? '(none)'}
   PRICE: ${it?.price ? `${it.price}${it?.currency ? ' ' + it.currency : ''}` : '(scrape from retailer URL)'}`
      })
      .join('\n\n')

    const allImgs = [outfit.image_url, ...(((outfit as any).additional_images) ?? [])].filter(Boolean)
    const modelImages = allImgs.map((u: string, i: number) => `   ${i === 0 ? 'MAIN' : 'EXTRA ' + i}: ${u}`).join('\n')

    return `Please use the Canva skill to create a new design based on the template called "Template Design" with the following content.

DESIGN TITLE: ${aestheticLabel || 'Untitled outfit'}${celebrityName ? ' — ' + celebrityName : ''}

OCCASION TAGS: ${tags.join(', ') || '(none)'}

MODEL IMAGES (replace the hero photo with the MAIN image; additional images can be placed in supporting slots):
${modelImages}

PRODUCTS (${orderedItems.length} items — populate the product grid in order):

${items || '(no items yet)'}

STEPS:
1. Duplicate the "Template Design" Canva template into a new design.
2. Rename the new design to the DESIGN TITLE above.
3. Replace the hero/model image slot with the MAIN model image.
4. For each product in order, populate the next product slot with the product image, brand name, product name, and price. If price is "(scrape from retailer URL)", fetch the retailer URL and extract the price before inserting.
5. Export a PNG preview and give me the Canva edit link + the preview URL when done.`
  }

  async function handleCanvaExport() {
    if (!outfit) return
    setCanvaJobError(null)
    setCanvaEditUrl(null)
    setCanvaPreviewUrl(null)
    setCanvaJobStatus('pending')

    const res = await generateCanvaDeck(outfit.outfit_id)
    if (res.error || !res.job_id) {
      setCanvaJobStatus('failed')
      setCanvaJobError(res.error ?? 'Failed to start job')
      return
    }

    setCanvaJobStatus('running')
    const jobId = res.job_id

    // Poll every 2.5s for up to ~3 minutes
    const start = Date.now()
    const poll = async () => {
      if (Date.now() - start > 180_000) {
        setCanvaJobStatus('failed')
        setCanvaJobError('Timed out waiting for Canva')
        return
      }
      try {
        const r = await fetch(`/api/canva/job-status?job_id=${jobId}`)
        const j = await r.json()
        const job = j.job
        if (!job) throw new Error(j.error ?? 'No job data')

        if (job.status === 'complete') {
          setCanvaEditUrl(job.edit_url ?? null)
          setCanvaPreviewUrl(job.preview_url ?? null)
          setCanvaJobStatus('complete')
          return
        }
        if (job.status === 'failed') {
          setCanvaJobError(job.error ?? 'Canva job failed')
          setCanvaJobStatus('failed')
          return
        }
        setTimeout(poll, 2500)
      } catch (err) {
        setCanvaJobError(err instanceof Error ? err.message : 'Polling failed')
        setCanvaJobStatus('failed')
      }
    }
    setTimeout(poll, 2500)
  }

  // Fallback: copy prompt for manual/Claude workflow (kept in case OAuth not set up)
  async function handleCanvaPromptFallback() {
    const prompt = buildCanvaPrompt()
    setCanvaPromptText(prompt)
    try {
      await navigator.clipboard.writeText(prompt)
      setCanvaCopied(true)
      setTimeout(() => setCanvaCopied(false), 2500)
    } catch { /* ignore */ }
    setCanvaPromptOpen(true)
  }

  // ── Look Shopper (Claude design) ───────────────────────────────
  // Builds a ready-to-paste prompt that tells Claude to populate the
  // "Look Shopper" design with this outfit's hero image + each item's
  // brand, product name, price, image and website link (for the + ADD link).
  function buildLookShopperPrompt(): string {
    if (!outfit) return ''
    const products = orderedItems
      .filter((oi) => oi.item)
      .map((oi, idx) => {
        const it: any = oi.item
        const br: any = it?.brand
        return `${idx + 1}. ${(it?.product_name ?? 'Unknown product').toUpperCase()}
   BRAND: ${br?.name ?? 'Unknown brand'}
   PRICE: ${it?.price ? `${it?.currency ? it.currency + ' ' : ''}${it.price}` : '(scrape from website link)'}
   PRODUCT IMAGE: ${it?.image_url ?? '(none)'}
   WEBSITE LINK (for + ADD): ${it?.retailer_url ?? '(none)'}`
      })
      .join('\n\n')

    const heroImage = outfit.image_url || '(no display image set)'

    return `Please use the "Look Shopper" design and create a new version populated with this outfit.

HERO IMAGE (the full-height model/outfit photo behind the cards):
${heroImage}

SHOP THE LOOK — ${orderedItems.length} PRODUCT${orderedItems.length === 1 ? '' : 'S'} (one card each, in this order):

${products || '(no items added yet)'}

INSTRUCTIONS:
1. Use the existing "Look Shopper" design as the template.
2. Set the background hero image to the HERO IMAGE above.
3. Set the "SHOP THE LOOK" count to ${orderedItems.length}.
4. For each product, create/populate a card with: the product image thumbnail, the BRAND (small caps), the product NAME (bold), the PRICE, and a "+ ADD" button that links to the WEBSITE LINK. If a price says "(scrape from website link)", fetch the website link and extract the current price first.
5. Keep the "ADD LOOK TO CART" button at the bottom.
6. Present the finished design.`
  }

  async function handleLookShopperPrompt() {
    const prompt = buildLookShopperPrompt()
    setLookShopperText(prompt)
    try {
      await navigator.clipboard.writeText(prompt)
      setLookShopperCopied(true)
      setTimeout(() => setLookShopperCopied(false), 2500)
    } catch { /* ignore */ }
    setLookShopperOpen(true)
  }

  // ── Higgsfield editorial shoot ─────────────────────────────────
  // Normalise this outfit's items into the shared lib's ShootItem shape, so the
  // pose buttons and the composer auto-trigger build identical prompts/refs.
  function higgsfieldShootItems(): ShootItem[] {
    return orderedItems
      .filter((oi) => oi.item)
      .map((oi) => {
        const it: any = oi.item
        return {
          product_name: it?.product_name,
          item_type: it?.item_type,
          material_primary: it?.material_primary,
          slot: oi.slot,
          image_url: it?.image_url,
          brand_name: it?.brand?.name ?? null,
        }
      })
  }

  async function handleHiggsfieldShoot(combo: HiggsfieldCombo) {
    if (!outfit || higgsfieldBusy) return
    const shootItems = higgsfieldShootItems()
    const prompt = buildGenerationPrompt(combo, shootItems)
    const refs = buildReferenceUrls(combo, shootItems)

    setHiggsfieldCombo(combo.combo)
    setHiggsfieldError(null)
    setHiggsfieldResult(null)
    setHiggsfieldBusyKey(combo.key)

    const res = await generateHiggsfieldShoot(outfit.outfit_id, prompt, refs)
    setHiggsfieldBusyKey(null)
    if (res.error) { setHiggsfieldError(res.error); return }
    if (res.imageUrl) {
      setHiggsfieldResult(res.imageUrl)
      // Surface it immediately in the PHOTOS strip (server already saved it too).
      setAdditionalImages((prev) => (prev.includes(res.imageUrl!) ? prev : [...prev, res.imageUrl!]))
    }
  }

  // Manual add retailer URL blur handler — same flow: scrape info + upload image to Cloudinary
  const [manualScraping, setManualScraping] = useState(false)

  // ── Inventory search state ──────────────────────────────────
  type InvItem = {
    item_id: string
    product_name: string
    image_url: string | null
    item_type: string
    brand_name: string | null
    price: string | null
    currency: string | null
  }
  const [invOpen, setInvOpen] = useState(false)
  const [invTargetSlot, setInvTargetSlot] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle')
  const [invQuery, setInvQuery] = useState('')
  const [invResults, setInvResults] = useState<InvItem[]>([])
  const [invLoading, setInvLoading] = useState(false)
  const [invSelectedSlot, setInvSelectedSlot] = useState<string>('top')
  const [invAddingIds, setInvAddingIds] = useState<Set<string>>(new Set())
  const [invError, setInvError] = useState<string | null>(null)
  // Filters
  const [invBrand, setInvBrand] = useState('')
  const [invType, setInvType] = useState('')
  const [invColour, setInvColour] = useState('')
  const [invOptions, setInvOptions] = useState<{ brands: string[]; itemTypes: string[]; colours: string[] }>({ brands: [], itemTypes: [], colours: [] })

  async function runInventorySearch() {
    setInvLoading(true)
    const res = await searchItemInventory({ query: invQuery, brand: invBrand, itemType: invType, colour: invColour })
    setInvLoading(false)
    if (res.error) { setInvError(res.error); return }
    setInvResults(res.data ?? [])
  }

  // Load all items on open + re-search as query/filters change (debounced)
  useEffect(() => {
    if (!invOpen) return
    const t = setTimeout(() => { runInventorySearch() }, 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invOpen, invQuery, invBrand, invType, invColour])

  // Load the filter dropdown options once when the picker first opens.
  useEffect(() => {
    if (!invOpen) return
    if (invOptions.brands.length || invOptions.itemTypes.length || invOptions.colours.length) return
    getInventoryFilterOptions().then((o) => {
      if (!o.error) setInvOptions({ brands: o.brands, itemTypes: o.itemTypes, colours: o.colours })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invOpen])

  // Map DB item_type to outfit slot so imported items dock into the right spot
  function slotForItemType(itemType: string): string {
    const t = itemType.toLowerCase()
    if (['coat','trench','jacket','blazer','gilet','cape'].includes(t)) return 'outerwear'
    if (['shirt','blouse','t-shirt','knitwear','corset','bodysuit'].includes(t)) return 'top'
    if (['trousers','jeans','shorts','skirt'].includes(t)) return 'bottom'
    if (['mini_dress','midi_dress','maxi_dress','shirt_dress','slip_dress'].includes(t)) return 'dress'
    if (['boot','heel','flat','sneaker','mule','sandal'].includes(t)) return 'shoe'
    if (['tote','shoulder_bag','clutch','crossbody','structured_bag'].includes(t)) return 'bag'
    if (['necklace','earrings','bracelet','ring','brooch'].includes(t)) return 'jewellery'
    return 'accessory'
  }

  async function handleAddFromInventory(item: InvItem) {
    if (!outfit) return
    setInvError(null)
    setInvAddingIds((prev) => new Set(prev).add(item.item_id))
    const slot = invTargetSlot ?? slotForItemType(item.item_type)
    const res = await addItemToOutfit(outfit.outfit_id, item.item_id, slot)
    setInvAddingIds((prev) => { const n = new Set(prev); n.delete(item.item_id); return n })
    if (res.error) { setInvError(res.error); return }
    router.refresh()
  }

  function openInventoryFor(slot: string | null) {
    setInvTargetSlot(slot)
    setInvQuery('')
    setInvError(null)
    setInvOpen(true)
  }

  async function handleCopyItemsTable() {
    if (orderedItems.length === 0) return
    const headers = ['ITEM TYPE', 'PRODUCT NAME', 'BRAND', 'COST', 'RETAILER URL', 'IMAGE URL']
    const rows = orderedItems.map((oi) => {
      const it = oi.item
      const cost = it?.price ? `${it.currency ?? ''} ${it.price}`.trim() : ''
      return [
        it?.item_type?.replace(/_/g, ' ') ?? '',
        it?.product_name ?? '',
        it?.brand?.name ?? '',
        cost,
        it?.retailer_url ?? '',
        it?.image_url ?? '',
      ]
        .map((v) => String(v).replace(/\t/g, ' ').replace(/\r?\n/g, ' '))
        .join('\t')
    })
    const tsv = [headers.join('\t'), ...rows].join('\n')
    try {
      await navigator.clipboard.writeText(tsv)
      setCopyState('copied')
      setTimeout(() => setCopyState('idle'), 2000)
    } catch (err) {
      console.error('[handleCopyItemsTable]', err)
      setCopyState('error')
      setTimeout(() => setCopyState('idle'), 2500)
    }
  }
  async function handleManualRetailerBlur(url: string) {
    if (!url || !url.startsWith('http')) return
    if (manualProductName && manualBrandName && manualImageUrl) return
    setManualScraping(true)
    const [infoResult, imageResult] = await Promise.all([
      (manualProductName && manualBrandName) ? Promise.resolve({ data: undefined }) : scrapeProductInfo(url),
      manualImageUrl ? Promise.resolve({ cloudinaryUrl: undefined }) : scrapeAndUploadToCloudinary(url),
    ])
    if (!manualProductName && infoResult.data?.productName) setManualProductName(infoResult.data.productName)
    if (!manualBrandName && infoResult.data?.brandName) setManualBrandName(infoResult.data.brandName)
    if (!manualImageUrl && imageResult.cloudinaryUrl) setManualImageUrl(imageResult.cloudinaryUrl)
    setManualScraping(false)
  }

  async function handleQuickAdd(index: number) {
    if (!outfit) return
    const input = itemInputs[index]
    const detected = detectedItems[index]
    setItemInputs((prev) => ({ ...prev, [index]: { ...prev[index], adding: true, error: null } }))
    console.log('[handleQuickAdd] input:', input)
    const result = await quickAddItemToOutfit(
      outfit.outfit_id,
      detected.slot,
      input.itemType,
      input.productName,
      input.brandName,
      input.imageUrl,
      input.retailerUrl
    )
    if (result.error) {
      setItemInputs((prev) => ({ ...prev, [index]: { ...prev[index], adding: false, error: result.error! } }))
      return
    }
    setItemInputs((prev) => ({ ...prev, [index]: { ...prev[index], adding: false, added: true } }))
    router.refresh()
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    const formData = new FormData(e.currentTarget)
    // Inject controlled state
    formData.set('occasion_tags', tags.join(','))
    formData.set('aesthetic_label', aestheticLabel)
    formData.set('celebrity_name', celebrityName)
    formData.set('additional_images', JSON.stringify(additionalImages))

    let result: { error?: string; outfitId?: string }
    if (outfit) {
      result = await updateAction(outfit.outfit_id, formData)
    } else {
      result = await createAction(projectId, formData)
    }
    setSubmitting(false)

    if (result?.error) {
      setError(result.error)
      return
    }

    if (!outfit && result.outfitId) {
      router.push(`/admin/projects/${projectId}/outfits/${result.outfitId}/edit`)
      return
    }
    router.refresh()
  }

  async function handleManualAdd() {
    if (!outfit) return
    setManualAdding(true)
    setManualError(null)
    const result = await quickAddItemToOutfit(
      outfit.outfit_id,
      manualSlot,
      manualItemType,
      manualProductName,
      manualBrandName,
      manualImageUrl,
      manualRetailerUrl,
    )
    setManualAdding(false)
    if (result.error) { setManualError(result.error); return }
    setManualProductName('')
    setManualBrandName('')
    setManualImageUrl('')
    setManualRetailerUrl('')
    router.refresh()
  }

  async function handleRemoveItem(outfitItemId: string) {
    if (!outfit) return
    setRemovingId(outfitItemId)
    await removeItemAction(outfitItemId, outfit.outfit_id)
    setRemovingId(null)
    router.refresh()
  }

  async function handleToggleLookbook(lookbookId: string) {
    if (!outfit) return
    setLookbookLoading((prev) => new Set([...prev, lookbookId]))
    setLookbookError(null)
    const isChecked = checkedLookbooks.has(lookbookId)
    const result = isChecked
      ? await removeOutfitFromLookbook(outfit.outfit_id, lookbookId)
      : await addOutfitToLookbook(outfit.outfit_id, lookbookId)
    setLookbookLoading((prev) => { const n = new Set(prev); n.delete(lookbookId); return n })
    if (result.error) { setLookbookError(result.error); return }
    setCheckedLookbooks((prev) => {
      const n = new Set(prev)
      isChecked ? n.delete(lookbookId) : n.add(lookbookId)
      return n
    })
  }

  return (
    <div className="grid grid-cols-[1fr_360px] gap-10">
      {/* Main form */}
      <form onSubmit={handleSubmit}>
        {/* IMAGE & IDENTITY */}
        <div className={sectionClass}>
          <p className={sectionHeadingClass}>IMAGE & IDENTITY</p>
          <div className="mb-4">
            <label className={labelClass}>IMAGE URL</label>
            <div className="flex gap-3 items-start">
              <div className="flex-1">
                <input
                  ref={imageUrlRef}
                  name="image_url"
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  onInput={(e) => setImageUrl((e.target as HTMLInputElement).value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={handleAnalyse}
                  disabled={analysing}
                  className="mt-2 bg-[#0A0A0A] text-white px-5 py-2 text-[10px] tracking-[0.09em] transition-colors duration-300 hover:bg-[#333] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {analysing ? 'ANALYSING...' : 'ANALYSE WITH AI →'}
                </button>
                {aiError && (
                  <p className="mt-2 text-[9px] tracking-[0.054em] text-red-500">{aiError}</p>
                )}
              </div>
            </div>
          </div>

          {/* ── PHOTOS ────────────────────────────────────────── */}
          <div className="mb-4">
            <label className={labelClass}>PHOTOS — CLICK TO SET AS DISPLAY</label>
            <div className="flex flex-wrap gap-3 mb-2">
              {/* Display photo (current image_url) */}
              {imageUrl && (
                <div className="flex flex-col gap-1">
                  <div className="relative w-24 h-28 border-2 border-[#0A0A0A] bg-white overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageUrl} alt="Display" className="w-full h-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-[#0A0A0A] text-white text-[8px] tracking-[0.068em] py-1 text-center">
                      DISPLAY
                    </span>
                  </div>
                </div>
              )}

              {/* Extra photos — click to promote to display */}
              {additionalImages.map((url, idx) => (
                <div key={idx} className="flex flex-col gap-1">
                  <div className="relative w-24 h-28 border border-[#E2E0DB] bg-white overflow-hidden group">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`Extra ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => {
                        const previousMain = imageUrl
                        setImageUrl(url)
                        setAdditionalImages((prev) =>
                          prev.map((u, i) => (i === idx ? previousMain : u)).filter((u) => u),
                        )
                      }}
                      className="absolute inset-x-0 bottom-0 bg-black/80 hover:bg-black text-white text-[8px] tracking-[0.068em] py-1 transition-colors"
                      aria-label="Set as display photo"
                    >
                      SET AS DISPLAY
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdditionalImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-0.5 right-0.5 bg-black/70 hover:bg-black text-white text-[10px] w-5 h-5 flex items-center justify-center"
                      aria-label="Remove"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="PASTE IMAGE URL…"
                value={extraImageInput}
                onChange={(e) => setExtraImageInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    const v = extraImageInput.trim()
                    if (v) {
                      setAdditionalImages((prev) => [...prev, v])
                      setExtraImageInput('')
                    }
                  }
                }}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => {
                  const v = extraImageInput.trim()
                  if (!v) return
                  setAdditionalImages((prev) => [...prev, v])
                  setExtraImageInput('')
                }}
                className="shrink-0 bg-[#0A0A0A] text-white px-5 py-2 text-[10px] tracking-[0.09em] transition-colors duration-300 hover:bg-[#333]"
              >
                + ADD PHOTO
              </button>
            </div>
          </div>

          <div className="mb-4">
            <label className={labelClass}>AESTHETIC LABEL</label>
            <input
              name="aesthetic_label"
              type="text"
              value={aestheticLabel}
              onChange={(e) => setAestheticLabel(e.target.value)}
              className={inputClass}
              required
            />
          </div>
          <div className="mb-4">
            <label className={labelClass}>CELEBRITY NAME</label>
            <input
              name="celebrity_name"
              type="text"
              value={celebrityName}
              onChange={(e) => setCelebrityName(e.target.value)}
              placeholder="E.G. EMILY RATAJKOWSKI"
              className={inputClass}
            />
          </div>
          <div className="mb-4">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <label className={`${labelClass} mb-0`}>OCCASION TAGS</label>
                {tagsSaved && (
                  <span className="text-[9px] tracking-[0.081em] text-[#3A6B3A]">SAVED ✓</span>
                )}
              </div>
              {outfit && (
                <button
                  type="button"
                  onClick={handleSuggestTags}
                  disabled={tagsBusy}
                  title="Generate occasion/season tags from this outfit's items with AI"
                  className="text-[9px] tracking-[0.081em] text-[#6B6B6B] hover:text-[#4A4E57] border border-[#E2E0DB] hover:border-[#0A0A0A] px-2.5 py-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {tagsBusy ? 'SUGGESTING…' : '✦ SUGGEST TAGS'}
                </button>
              )}
            </div>
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              placeholder="TYPE TAG AND PRESS ENTER OR COMMA"
              className={inputClass}
            />
            {tagsError && (
              <p className="mt-1.5 text-[9px] tracking-[0.054em] text-red-500">{tagsError}</p>
            )}
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center bg-[#F2F2F0] border border-[#E2E0DB] pl-2.5 text-[9px] tracking-[0.068em] text-[#6B6B6B]"
                  >
                    {tag.toUpperCase()}
                    <button
                      type="button"
                      aria-label={`Remove ${tag}`}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); removeTag(tag) }}
                      className="ml-1 px-2 py-1.5 text-[14px] leading-none text-[#A8A8A4] hover:text-[#B83A3A] cursor-pointer transition-colors"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="mb-4">
            <label className={labelClass}>STATUS</label>
            <select
              name="status"
              defaultValue={outfit?.status || 'draft'}
              className={inputClass}
            >
              <option value="draft">DRAFT</option>
              <option value="in_review">IN REVIEW</option>
              <option value="live">LIVE</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>ADMIN NOTES</label>
            <textarea
              name="admin_notes"
              rows={3}
              defaultValue={outfit?.admin_notes || ''}
              className={`${inputClass} resize-none`}
            />
          </div>
        </div>

        {/* OCCASION SCORING */}
        <div className={sectionClass}>
          <p className={sectionHeadingClass}>OCCASION SCORING</p>
          <div className="grid grid-cols-2 gap-x-8">
            <ScoreInput label="FORMALITY" description="1=CASUAL → 5=BLACK TIE" name="formality" value={scores.formality ?? 3} required />
            <ScoreInput label="PLANNING" description="1=SPONTANEOUS → 5=DESTINATION" name="planning" value={scores.planning ?? 3} required />
            <ScoreInput label="WEARER PRIORITY" description="1=MAX COMFORT → 5=SACRIFICIAL IMPACT" name="wearer_priority" value={scores.wearer_priority ?? 3} required />
            <ScoreInput label="TIME OF DAY" description="1=DAY → 5=NIGHT" name="time_of_day" value={scores.time_of_day ?? 3} required />
          </div>
        </div>

        {/* OUTFIT SCORING */}
        <div className={sectionClass}>
          <p className={sectionHeadingClass}>OUTFIT SCORING</p>
          <div className="grid grid-cols-2 gap-x-8">
            <ScoreInput label="CONSTRUCTION" description="1=TAILORED → 5=RELAXED" name="construction" value={scores.construction ?? 3} required />
            <ScoreInput label="SURFACE STORY" description="1=CLEAN → 5=HIGHLY PATTERNED" name="surface_story" value={scores.surface_story ?? 3} required />
            <ScoreInput label="VOLUME" description="1=FITTED → 5=OVERSIZED" name="volume" value={scores.volume ?? 3} required />
            <ScoreInput label="COLOUR STORY" description="1=PURE NEUTRAL → 5=BOLD COLOUR" name="colour_story" value={scores.colour_story ?? 3} required />
            <ScoreInput label="INTENT" description="1=BACKGROUND → 5=DOMINANT FOCAL" name="intent" value={scores.intent ?? 3} required />
          </div>
        </div>

        {/* SLOT SCORING */}
        <div className={sectionClass}>
          <p className={sectionHeadingClass}>SLOT SCORING</p>

          <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mb-3">OUTERWEAR</p>
          <div className="grid grid-cols-2 gap-x-8 mb-6">
            <ScoreInput label="CONSTRUCTION" description="1=TAILORED → 5=RELAXED" name="outerwear_construction" value={scores.outerwear_construction ?? null} />
            <ScoreInput label="VOLUME" description="1=FITTED → 5=OVERSIZED" name="outerwear_volume" value={scores.outerwear_volume ?? null} />
            <ScoreInput label="MATERIAL WEIGHT" description="1=SHEER → 5=STRUCTURAL" name="outerwear_material_weight" value={scores.outerwear_material_weight ?? null} />
            <ScoreInput label="MATERIAL FORMALITY" description="1=CASUAL → 5=OCCASION" name="outerwear_material_formality" value={scores.outerwear_material_formality ?? null} />
          </div>

          <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mb-3">TOP</p>
          <div className="grid grid-cols-2 gap-x-8 mb-6">
            <ScoreInput label="CONSTRUCTION" description="1=TAILORED → 5=RELAXED" name="top_construction" value={scores.top_construction ?? null} />
            <ScoreInput label="VOLUME" description="1=FITTED → 5=OVERSIZED" name="top_volume" value={scores.top_volume ?? null} />
            <ScoreInput label="MATERIAL WEIGHT" description="1=SHEER → 5=STRUCTURAL" name="top_material_weight" value={scores.top_material_weight ?? null} />
            <ScoreInput label="MATERIAL FORMALITY" description="1=CASUAL → 5=OCCASION" name="top_material_formality" value={scores.top_material_formality ?? null} />
          </div>

          <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mb-3">DRESS</p>
          <div className="grid grid-cols-2 gap-x-8 mb-6">
            <ScoreInput label="CONSTRUCTION" description="1=TAILORED → 5=RELAXED" name="dress_construction" value={(scores as any).dress_construction ?? null} />
            <ScoreInput label="VOLUME" description="1=FITTED → 5=OVERSIZED" name="dress_volume" value={(scores as any).dress_volume ?? null} />
            <ScoreInput label="LENGTH" description="1=MICRO/MINI → 5=MAXI/FLOOR" name="dress_length" value={(scores as any).dress_length ?? null} />
            <ScoreInput label="MATERIAL WEIGHT" description="1=SHEER → 5=STRUCTURAL" name="dress_material_weight" value={(scores as any).dress_material_weight ?? null} />
            <ScoreInput label="MATERIAL FORMALITY" description="1=CASUAL → 5=OCCASION" name="dress_material_formality" value={(scores as any).dress_material_formality ?? null} />
          </div>

          <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mb-3">BOTTOM</p>
          <div className="grid grid-cols-2 gap-x-8 mb-6">
            <ScoreInput label="CONSTRUCTION" description="1=TAILORED → 5=RELAXED" name="bottom_construction" value={scores.bottom_construction ?? null} />
            <ScoreInput label="VOLUME" description="1=FITTED → 5=OVERSIZED" name="bottom_volume" value={scores.bottom_volume ?? null} />
            <ScoreInput label="RISE" description="1=ULTRA LOW → 5=ULTRA HIGH" name="bottom_rise" value={scores.bottom_rise ?? null} />
            <ScoreInput label="LEG OPENING" description="1=NARROW → 5=FLARED" name="bottom_leg_opening" value={scores.bottom_leg_opening ?? null} />
            <ScoreInput label="MATERIAL WEIGHT" description="1=SHEER → 5=STRUCTURAL" name="bottom_material_weight" value={scores.bottom_material_weight ?? null} />
          </div>

          <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mb-3">SHOE</p>
          <div className="grid grid-cols-2 gap-x-8 mb-6">
            <ScoreInput label="FORMALITY" description="1=CASUAL → 5=OCCASION" name="shoe_formality" value={scores.shoe_formality ?? null} />
            <ScoreInput label="STYLE" description="1=FLAT/CASUAL → 5=HEEL/STATEMENT" name="shoe_style" value={scores.shoe_style ?? null} />
          </div>

          <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mb-3">BAG</p>
          <div className="grid grid-cols-2 gap-x-8 mb-6">
            <ScoreInput label="FORMALITY" description="1=CASUAL → 5=OCCASION" name="bag_formality" value={scores.bag_formality ?? null} />
          </div>

          <p className="text-[9px] tracking-[0.09em] text-[#A8A8A4] mb-3">JEWELLERY</p>
          <div className="grid grid-cols-2 gap-x-8 mb-6">
            <ScoreInput label="SCALE" description="1=MICRO → 5=SCULPTURAL" name="jewellery_scale" value={scores.jewellery_scale ?? null} />
            <ScoreInput label="FORMALITY" description="1=EVERYDAY → 5=HAUTE JOAILLERIE" name="jewellery_formality" value={scores.jewellery_formality ?? null} />
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 border border-red-200 bg-red-50">
            <p className="text-[10px] tracking-[0.068em] text-red-600">{error}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="bg-[#0A0A0A] text-white px-8 py-3.5 text-[11px] tracking-[0.09em] transition-colors duration-400 hover:bg-[#333] disabled:opacity-50"
        >
          {submitting ? 'SAVING...' : 'SAVE OUTFIT'}
        </button>
      </form>

      {/* Right panel — Items */}
      <div>
        <div className="sticky top-6">
          {/* Large outfit image preview */}
          {imageUrl && (
            <div className="mb-6">
              <img
                src={imageUrl}
                alt="Outfit preview"
                className="w-full object-contain border border-[#E2E0DB] max-h-[520px]"
              />
            </div>
          )}
          <div className={sectionClass}>
            {detectedItems.length > 0 && (
            <div className="mb-8">
              <p className={sectionHeadingClass}>AI DETECTED ITEMS</p>
              <div className="space-y-4">
                {detectedItems.map((item, i) => {
                  const inp = itemInputs[i] ?? { productName: '', brandName: '', imageUrl: '', retailerUrl: '', adding: false, added: false, error: null }
                  return (
                    <div key={i} className={`border p-4 ${inp.added ? 'border-[#0A0A0A] bg-[#F8F8F6] opacity-60' : 'border-[#E2E0DB] bg-white'}`}>
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-[9px] tracking-[0.09em] text-[#A8A8A4]">{item.slot.toUpperCase()}</span>
                        {inp.added && <span className="text-[9px] tracking-[0.068em] text-[#4A4E57]">ADDED ✓</span>}
                      </div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <p className="text-[10px] tracking-[0.045em] text-[#6B6B6B] italic flex-1">{item.description}</p>
                        <a
                          href={`https://www.google.com/search?q=${encodeURIComponent(item.description)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 border border-[#E2E0DB] px-2.5 py-1 text-[9px] tracking-[0.068em] text-[#6B6B6B] hover:border-[#0A0A0A] hover:text-[#4A4E57] transition-colors duration-300 whitespace-nowrap"
                        >
                          SEARCH →
                        </a>
                      </div>
                      {!inp.added && (
                        <>
                          <div className="space-y-2 mb-3">
                            <select
                              defaultValue={(SLOT_TYPES[item.slot] ?? ['coat'])[0]}
                              onChange={(e) => updateItemInput(i, 'itemType', e.target.value)}
                              className={inputClass}
                            >
                              {(SLOT_TYPES[item.slot] ?? []).map((t) => (
                                <option key={t} value={t}>{t.replace(/_/g, ' ').toUpperCase()}</option>
                              ))}
                            </select>
                            <input
                              type="text"
                              placeholder="PRODUCT NAME"
                              value={inp.productName}
                              onChange={(e) => updateItemInput(i, 'productName', e.target.value)}
                              className={inputClass}
                            />
                            <input
                              type="text"
                              placeholder="BRAND NAME"
                              value={inp.brandName}
                              onChange={(e) => updateItemInput(i, 'brandName', e.target.value)}
                              className={inputClass}
                            />
                            <input
                              type="url"
                              placeholder="IMAGE URL"
                              value={inp.imageUrl}
                              onChange={(e) => updateItemInput(i, 'imageUrl', e.target.value)}
                              className={inputClass}
                            />
                            <div className="relative">
                              <input
                                type="url"
                                placeholder="RETAILER / SHOP URL"
                                value={inp.retailerUrl}
                                onChange={(e) => updateItemInput(i, 'retailerUrl', e.target.value)}
                                onBlur={(e) => handleRetailerUrlBlur(i, e.target.value)}
                                className={inputClass}
                              />
                              {(inp as any).scraping && (
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] tracking-[0.054em] text-[#A8A8A4]">
                                  FETCHING...
                                </span>
                              )}
                            </div>
                          </div>
                          {inp.error && (
                            <p className="text-[9px] tracking-[0.054em] text-red-500 mb-2">{inp.error}</p>
                          )}
                          {!outfit ? (
                            <p className="text-[9px] tracking-[0.054em] text-[#A8A8A4]">SAVE OUTFIT FIRST TO ADD ITEMS.</p>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(i)}
                              disabled={inp.adding}
                              className="w-full bg-[#0A0A0A] text-white py-2 text-[10px] tracking-[0.09em] transition-colors duration-300 hover:bg-[#333] disabled:opacity-40"
                            >
                              {inp.adding ? 'ADDING...' : 'ADD ITEM →'}
                            </button>
                          )}

                          {outfit && (
                            <button
                              type="button"
                              onClick={() => openInventoryFor(item.slot)}
                              className="w-full mt-2 border border-[#0A0A0A] text-[#4A4E57] py-2 text-[10px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors duration-200"
                            >
                              PICK FROM INVENTORY →
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mb-6 pb-3 border-b border-[#E2E0DB] gap-2">
            <p className="text-[10px] tracking-[0.113em] text-[#6B6B6B]">ITEMS IN THIS OUTFIT</p>
            {outfit && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyItemsTable}
                  disabled={orderedItems.length === 0}
                  title="Copy as a tab-separated table for Sheets / Excel / Numbers"
                  className="text-[9px] tracking-[0.09em] border border-[#E2E0DB] px-3 py-1.5 text-[#6B6B6B] hover:border-[#0A0A0A] hover:text-[#4A4E57] disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-200"
                >
                  {copyState === 'copied'
                    ? 'COPIED ✓'
                    : copyState === 'error'
                    ? 'COPY FAILED'
                    : '⎘ COPY ITEMS'}
                </button>
                <button
                  type="button"
                  onClick={() => openInventoryFor(null)}
                  className="text-[9px] tracking-[0.09em] border border-[#0A0A0A] px-3 py-1.5 text-[#4A4E57] hover:bg-[#0A0A0A] hover:text-white transition-colors duration-200"
                >
                  + FROM INVENTORY
                </button>
              </div>
            )}
          </div>
            {!outfit ? (
              <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4]">
                SAVE THE OUTFIT FIRST TO ADD ITEMS.
              </p>
            ) : (
              <>
                {/* Current items */}
                {orderedItems.length > 0 ? (
                  <div className="mb-6">
                    <div className="space-y-3 mb-3">
                      {orderedItems.map((oi, idx) => (
                        <div key={oi.outfit_item_id} className="border border-[#E2E0DB] bg-white">
                          {editingItemId === oi.outfit_item_id ? (
                            <div className="p-3">
                              <div className="flex items-center justify-between mb-3">
                                <StatusBadge status={oi.slot} />
                                <button type="button" onClick={() => setEditingItemId(null)} className="text-[9px] tracking-[0.068em] text-[#A8A8A4] hover:text-[#4A4E57]">CANCEL</button>
                              </div>
                              <div className="space-y-2">
                                <input type="text" placeholder="PRODUCT NAME" value={editFields.productName} onChange={(e) => setEditFields((p) => ({ ...p, productName: e.target.value }))} className={inputClass} />
                                <input type="text" placeholder="BRAND NAME" value={editFields.brandName} onChange={(e) => setEditFields((p) => ({ ...p, brandName: e.target.value }))} className={inputClass} />
                                <input type="url" placeholder="IMAGE URL" value={editFields.imageUrl} onChange={(e) => setEditFields((p) => ({ ...p, imageUrl: e.target.value }))} className={inputClass} />
                                <input type="url" placeholder="RETAILER URL" value={editFields.retailerUrl} onChange={(e) => setEditFields((p) => ({ ...p, retailerUrl: e.target.value }))} className={inputClass} />
                              </div>
                              {editError && <p className="mt-2 text-[9px] tracking-[0.054em] text-red-500">{editError}</p>}
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(oi.outfit_item_id, oi.item?.item_id ?? '')}
                                disabled={savingEdit}
                                className="mt-3 w-full bg-[#0A0A0A] text-white py-2 text-[10px] tracking-[0.09em] hover:bg-[#333] disabled:opacity-40"
                              >
                                {savingEdit ? 'SAVING...' : 'SAVE CHANGES'}
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 p-3">
                              {/* Up/down controls */}
                              <div className="flex flex-col gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => moveItem(idx, -1)}
                                  disabled={idx === 0}
                                  className="w-5 h-5 flex items-center justify-center text-[#A8A8A4] hover:text-[#4A4E57] disabled:opacity-20 transition-colors text-[10px]"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveItem(idx, 1)}
                                  disabled={idx === orderedItems.length - 1}
                                  className="w-5 h-5 flex items-center justify-center text-[#A8A8A4] hover:text-[#4A4E57] disabled:opacity-20 transition-colors text-[10px]"
                                >
                                  ▼
                                </button>
                              </div>
                              {oi.item?.image_url ? (
                                <img
                                  src={thumbUrl(oi.item.image_url, 600)}
                                  alt={oi.item.product_name}
                                  className="w-[64px] h-[80px] object-cover border border-[#E2E0DB] shrink-0 bg-white"
                                />
                              ) : (
                                <div className="w-[64px] h-[80px] bg-[#F2F2F0] border border-[#E2E0DB] shrink-0 flex items-center justify-center">
                                  <span className="text-[8px] tracking-[0.045em] text-[#A8A8A4]">NO IMG</span>
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-[9px] tracking-[0.068em] text-[#A8A8A4] mb-0.5">{oi.item?.brand?.name?.toUpperCase()}</p>
                                <p className="text-[10px] tracking-[0.054em] text-[#4A4E57] truncate">{oi.item?.product_name?.toUpperCase()}</p>
                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                  <StatusBadge status={oi.slot} />
                                  {oi.item?.stock_status && oi.item.stock_status !== 'in_stock' && (
                                    <StockBadge status={oi.item.stock_status} size="sm" />
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1.5 shrink-0">
                                <button type="button" onClick={() => startEdit(oi)} className="text-[9px] tracking-[0.068em] text-[#6B6B6B] hover:text-[#4A4E57] transition-colors">EDIT</button>
                                {oi.item?.image_url && (
                                  <a
                                    href={`/api/admin/item-image?url=${encodeURIComponent(oi.item.image_url)}&name=${encodeURIComponent([oi.item.brand?.name, oi.item.product_name].filter(Boolean).join(' '))}`}
                                    download
                                    title="Download this item's photo"
                                    className="text-[9px] tracking-[0.068em] text-[#6B6B6B] hover:text-[#4A4E57] transition-colors"
                                  >
                                    ↓ DOWNLOAD
                                  </a>
                                )}
                                {/* Keep an out-of-size piece on purpose, with a
                                    note she'll see in the sourcing panel. */}
                                <SizeOverrideControl
                                  outfitItemId={oi.outfit_item_id}
                                  initialOn={(oi as any).size_override === true}
                                  initialNote={(oi as any).size_override_note ?? null}
                                />
                                <button type="button" onClick={() => handleRemoveItem(oi.outfit_item_id)} disabled={removingId === oi.outfit_item_id} className="text-[#A8A8A4] hover:text-[#4A4E57] transition-colors text-[16px]">×</button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    {orderedItems.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={handleSaveOrder}
                          disabled={savingOrder}
                          className="w-full border border-[#0A0A0A] text-[#4A4E57] py-2 text-[10px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors duration-300 disabled:opacity-40"
                        >
                          {savingOrder ? 'SAVING ORDER...' : 'SAVE ORDER'}
                        </button>
                        {orderError && (
                          <p className="mt-2 text-[9px] tracking-[0.054em] text-red-500">{orderError}</p>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4] mb-6">
                    NO ITEMS ADDED YET.
                  </p>
                )}

                {/* Manual quick-add form */}
                <div className="border border-[#E2E0DB] bg-[#F8F8F6] p-4">
                  <p className="text-[9px] tracking-[0.09em] text-[#6B6B6B] mb-3">ADD ITEM MANUALLY</p>
                  <div className="space-y-2 mb-3">
                    <select
                      value={manualSlot}
                      onChange={(e) => {
                        setManualSlot(e.target.value)
                        setManualItemType((SLOT_TYPES[e.target.value] ?? ['coat'])[0])
                      }}
                      className={inputClass}
                    >
                      {SLOTS.map((s) => (
                        <option key={s} value={s}>{s.toUpperCase()}</option>
                      ))}
                    </select>
                    <select
                      value={manualItemType}
                      onChange={(e) => setManualItemType(e.target.value)}
                      className={inputClass}
                    >
                      {(SLOT_TYPES[manualSlot] ?? []).map((t) => (
                        <option key={t} value={t}>{t.replace(/_/g, ' ').toUpperCase()}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="PRODUCT NAME"
                      value={manualProductName}
                      onChange={(e) => setManualProductName(e.target.value)}
                      className={inputClass}
                    />
                    <input
                      type="text"
                      placeholder="BRAND NAME"
                      value={manualBrandName}
                      onChange={(e) => setManualBrandName(e.target.value)}
                      className={inputClass}
                    />
                    <input
                      type="url"
                      placeholder="IMAGE URL"
                      value={manualImageUrl}
                      onChange={(e) => setManualImageUrl(e.target.value)}
                      className={inputClass}
                    />
                    <div className="relative">
                      <input
                        type="url"
                        placeholder="RETAILER / SHOP URL"
                        value={manualRetailerUrl}
                        onChange={(e) => setManualRetailerUrl(e.target.value)}
                        onBlur={(e) => handleManualRetailerBlur(e.target.value)}
                        className={inputClass}
                      />
                      {manualScraping && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] tracking-[0.054em] text-[#A8A8A4]">
                          FETCHING...
                        </span>
                      )}
                    </div>
                  </div>
                  {manualError && (
                    <p className="text-[9px] tracking-[0.054em] text-red-500 mb-2">{manualError}</p>
                  )}
                  <button
                    type="button"
                    onClick={handleManualAdd}
                    disabled={manualAdding}
                    className="w-full bg-[#0A0A0A] text-white py-2.5 text-[10px] tracking-[0.09em] transition-colors duration-300 hover:bg-[#333] disabled:opacity-40"
                  >
                    {manualAdding ? 'ADDING...' : 'ADD TO OUTFIT'}
                  </button>

                  {outfit && (
                    <button
                      type="button"
                      onClick={() => openInventoryFor(manualSlot)}
                      className="w-full mt-2 border border-[#0A0A0A] text-[#4A4E57] py-2 text-[10px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors duration-200"
                    >
                      PICK FROM INVENTORY →
                    </button>
                  )}
                </div>
              </>
            )}

            {/* ── LOOKBOOKS ─────────────────────────────────────── */}
            {lookbooks.length > 0 && (
              <div className="mt-10">
                <p className={sectionHeadingClass}>LOOKBOOKS</p>
                {!outfit ? (
                  <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4]">
                    SAVE THE OUTFIT FIRST TO ADD TO A LOOKBOOK.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {lookbooks.map((lb) => {
                      const checked = checkedLookbooks.has(lb.lookbook_id)
                      const loading = lookbookLoading.has(lb.lookbook_id)
                      return (
                        <button
                          key={lb.lookbook_id}
                          type="button"
                          onClick={() => handleToggleLookbook(lb.lookbook_id)}
                          disabled={loading}
                          className={`w-full flex items-center justify-between px-4 py-3 border text-left transition-colors duration-200 disabled:opacity-50 ${
                            checked
                              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                              : 'border-[#E2E0DB] bg-white text-[#4A4E57] hover:border-[#0A0A0A]'
                          }`}
                        >
                          <span className="text-[10px] tracking-[0.081em]">
                            {lb.title.toUpperCase()}
                          </span>
                          <span className="text-[12px]">
                            {loading ? '···' : checked ? '✓' : '+'}
                          </span>
                        </button>
                      )
                    })}
                    {lookbookError && (
                      <p className="text-[9px] tracking-[0.054em] text-red-500">{lookbookError}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── CANVA EXPORT ──────────────────────────────────── */}
            <div className="mt-10">
              <p className={sectionHeadingClass}>CANVA TEMPLATE</p>
              {!outfit ? (
                <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4]">
                  SAVE THE OUTFIT FIRST TO GENERATE.
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleCanvaExport}
                    disabled={canvaJobStatus === 'pending' || canvaJobStatus === 'running'}
                    className="w-full bg-[#0A0A0A] text-white py-3 text-[10px] tracking-[0.09em] transition-colors duration-300 hover:bg-[#333] disabled:opacity-60"
                  >
                    {canvaJobStatus === 'pending' && 'STARTING…'}
                    {canvaJobStatus === 'running' && 'GENERATING ON CANVA… ⟳'}
                    {canvaJobStatus === 'complete' && '✓ DECK READY — REGENERATE'}
                    {canvaJobStatus === 'failed' && 'RETRY →'}
                    {canvaJobStatus === 'idle' && 'GENERATE CANVA DECK →'}
                  </button>

                  {canvaJobStatus === 'running' && (
                    <p className="mt-2 text-[9px] tracking-[0.054em] text-[#A8A8A4] leading-relaxed">
                      Working in the background. You&rsquo;ll be notified here when done — safe to keep editing.
                    </p>
                  )}

                  {canvaJobStatus === 'complete' && canvaEditUrl && (
                    <div className="mt-3 border border-green-300 bg-green-50 p-3">
                      <p className="text-[10px] tracking-[0.081em] text-green-800 mb-2">
                        ✓ YOUR DECK IS READY
                      </p>
                      {canvaPreviewUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={canvaPreviewUrl}
                          alt="Canva deck preview"
                          className="w-full h-auto border border-green-200 mb-2"
                        />
                      )}
                      <a
                        href={canvaEditUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-full bg-[#0A0A0A] text-white text-center py-2 text-[10px] tracking-[0.09em] hover:bg-[#333] transition-colors"
                      >
                        OPEN IN CANVA →
                      </a>
                    </div>
                  )}

                  {canvaJobStatus === 'failed' && canvaJobError && (
                    <p className="mt-2 text-[9px] tracking-[0.054em] text-red-500 leading-relaxed">
                      {canvaJobError}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={handleCanvaPromptFallback}
                    className="mt-3 w-full text-[9px] tracking-[0.068em] text-[#6B6B6B] hover:text-[#4A4E57] underline"
                  >
                    or copy Claude prompt instead
                  </button>
                </>
              )}
            </div>

            {/* ── HIGGSFIELD SHOOT ──────────────────────────────── */}
            <div className="mt-10">
              <p className={sectionHeadingClass}>HIGGSFIELD SHOOT</p>
              {!outfit ? (
                <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4]">
                  SAVE THE OUTFIT FIRST TO GENERATE.
                </p>
              ) : (
                <>
                  <p className="text-[9px] tracking-[0.081em] text-[#A8A8A4] mb-2 leading-relaxed">
                    CHOOSE A POSE — EACH GENERATES A SHOOT FROM THIS OUTFIT&rsquo;S ITEM PHOTOS (~1 CREDIT)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {HIGGSFIELD_POSE_OPTIONS.map((opt) => {
                      const isThis = higgsfieldBusyKey === opt.key
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => handleHiggsfieldShoot(opt)}
                          disabled={higgsfieldBusy || orderedItems.length === 0}
                          title={opt.combo}
                          className={`flex flex-col items-start text-left border px-3 py-2 transition-colors duration-200 disabled:cursor-not-allowed ${
                            isThis
                              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                              : 'border-[#E2E0DB] bg-white text-[#4A4E57] hover:border-[#0A0A0A] disabled:opacity-40'
                          }`}
                        >
                          <span className="text-[10px] tracking-[0.068em]">
                            {isThis ? 'GENERATING… ⟳' : opt.label}
                          </span>
                          <span className={`text-[8px] tracking-[0.054em] mt-0.5 ${isThis ? 'text-white/70' : 'text-[#A8A8A4]'}`}>
                            {opt.sublabel}
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  {orderedItems.length === 0 && (
                    <p className="mt-2 text-[9px] tracking-[0.054em] text-[#A8A8A4]">ADD ITEM PHOTOS TO THE OUTFIT FIRST.</p>
                  )}

                  {higgsfieldBusy && (
                    <p className="mt-2 text-[9px] tracking-[0.054em] text-[#A8A8A4] leading-relaxed animate-pulse">
                      {higgsfieldCombo ? higgsfieldCombo + ' — ' : ''}generating on your Higgsfield account… (~30–60s)
                    </p>
                  )}

                  {higgsfieldResult && !higgsfieldBusy && (
                    <div className="mt-3 border border-green-300 bg-green-50 p-3">
                      <p className="text-[10px] tracking-[0.081em] text-green-800 mb-1">✓ ADDED TO THIS OUTFIT&rsquo;S PHOTOS</p>
                      {higgsfieldCombo && (
                        <p className="text-[8px] tracking-[0.054em] text-green-700 mb-2">{higgsfieldCombo}</p>
                      )}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={higgsfieldResult} alt="Higgsfield shoot" className="w-full h-auto border border-green-200 mb-2" />
                      <p className="text-[9px] tracking-[0.054em] text-[#6B6B6B]">
                        It&rsquo;s in the PHOTOS strip above — click SET AS DISPLAY to make it the hero image, or pick another pose to generate again.
                      </p>
                    </div>
                  )}

                  {higgsfieldError && !higgsfieldBusy && (
                    <p className="mt-2 text-[9px] tracking-[0.054em] text-red-500 leading-relaxed">{higgsfieldError}</p>
                  )}
                </>
              )}
            </div>

            {/* ── SOCIAL MEDIA POST (Look Shopper) ───────────────── */}
            <div className="mt-10">
              <p className={sectionHeadingClass}>SOCIAL MEDIA POST</p>
              {!outfit ? (
                <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4]">
                  SAVE THE OUTFIT FIRST TO GENERATE.
                </p>
              ) : (
                <>
                  <p className="text-[9px] tracking-[0.081em] text-[#A8A8A4] mb-2 leading-relaxed">
                    OPEN THIS OUTFIT AS A 3:4 SHOP-THE-LOOK POST — BUILT AUTOMATICALLY FROM THE DISPLAY IMAGE
                    + EACH ITEM&rsquo;S BRAND, NAME, PRICE &amp; PHOTO. SCREEN-RECORD IT FOR A REEL.
                  </p>
                  <a
                    href={`/admin/social/${outfit.outfit_id}`}
                    className="block w-full text-center bg-[#0A0A0A] text-white py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#333] transition-colors"
                  >
                    OPEN AS SOCIAL POST →
                  </a>
                  <button
                    type="button"
                    onClick={handleLookShopperPrompt}
                    disabled={orderedItems.length === 0}
                    className="mt-2 w-full text-[9px] tracking-[0.068em] text-[#6B6B6B] hover:text-[#4A4E57] underline disabled:opacity-40 disabled:cursor-not-allowed disabled:no-underline"
                  >
                    {lookShopperCopied ? '✓ COPIED — PASTE INTO CLAUDE' : 'or copy prompt for the Claude design instead'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Canva prompt modal */}
      {canvaPromptOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6"
          onClick={() => setCanvaPromptOpen(false)}
        >
          <div
            className="bg-white max-w-[720px] w-full max-h-[80vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E0DB]">
              <p className="text-[11px] tracking-[0.113em] text-[#4A4E57]">CANVA SKILL PROMPT</p>
              <button
                type="button"
                onClick={() => setCanvaPromptOpen(false)}
                className="text-[#6B6B6B] hover:text-[#4A4E57] text-[18px] leading-none"
              >
                ×
              </button>
            </div>
            <div data-lenis-prevent className="flex-1 overflow-auto p-6">
              <p className="text-[10px] tracking-[0.068em] text-[#6B6B6B] mb-3">
                {canvaCopied ? 'COPIED — PASTE INTO CLAUDE' : 'COPY THIS AND PASTE INTO CLAUDE'}
              </p>
              <pre className="text-[11px] leading-relaxed text-[#4A4E57] whitespace-pre-wrap break-words font-mono bg-[#F8F8F6] p-4 border border-[#E2E0DB]">
                {canvaPromptText}
              </pre>
            </div>
            <div className="flex gap-2 px-6 py-4 border-t border-[#E2E0DB]">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(canvaPromptText)
                    setCanvaCopied(true)
                    setTimeout(() => setCanvaCopied(false), 2500)
                  } catch { /* ignore */ }
                }}
                className="flex-1 bg-[#0A0A0A] text-white py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#333] transition-colors"
              >
                {canvaCopied ? '✓ COPIED' : 'COPY TO CLIPBOARD'}
              </button>
              <button
                type="button"
                onClick={() => setCanvaPromptOpen(false)}
                className="flex-1 border border-[#0A0A0A] text-[#4A4E57] py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Look Shopper prompt modal */}
      {lookShopperOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6"
          onClick={() => setLookShopperOpen(false)}
        >
          <div
            className="bg-white max-w-[720px] w-full max-h-[80vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E0DB]">
              <p className="text-[11px] tracking-[0.113em] text-[#4A4E57]">LOOK SHOPPER PROMPT</p>
              <button
                type="button"
                onClick={() => setLookShopperOpen(false)}
                className="text-[#6B6B6B] hover:text-[#4A4E57] text-[18px] leading-none"
              >
                ×
              </button>
            </div>
            <div data-lenis-prevent className="flex-1 overflow-auto p-6">
              <p className="text-[10px] tracking-[0.068em] text-[#6B6B6B] mb-3">
                {lookShopperCopied ? 'COPIED — PASTE INTO YOUR LOOK SHOPPER CLAUDE DESIGN' : 'COPY THIS AND PASTE INTO YOUR LOOK SHOPPER CLAUDE DESIGN'}
              </p>
              <pre className="text-[11px] leading-relaxed text-[#4A4E57] whitespace-pre-wrap break-words font-mono bg-[#F8F8F6] p-4 border border-[#E2E0DB]">
                {lookShopperText}
              </pre>
            </div>
            <div className="flex gap-2 px-6 py-4 border-t border-[#E2E0DB]">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(lookShopperText)
                    setLookShopperCopied(true)
                    setTimeout(() => setLookShopperCopied(false), 2500)
                  } catch { /* ignore */ }
                }}
                className="flex-1 bg-[#0A0A0A] text-white py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#333] transition-colors"
              >
                {lookShopperCopied ? '✓ COPIED' : 'COPY TO CLIPBOARD'}
              </button>
              <button
                type="button"
                onClick={() => setLookShopperOpen(false)}
                className="flex-1 border border-[#0A0A0A] text-[#4A4E57] py-2.5 text-[10px] tracking-[0.09em] hover:bg-[#0A0A0A] hover:text-white transition-colors"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inventory search modal */}
      {invOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6"
          onClick={() => setInvOpen(false)}
        >
          <div
            className="bg-white max-w-[800px] w-full max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E0DB]">
              <div>
                <p className="text-[11px] tracking-[0.113em] text-[#4A4E57]">ITEM INVENTORY</p>
                {invTargetSlot && (
                  <p className="mt-1 text-[9px] tracking-[0.09em] text-[#6B6B6B]">
                    ADDING TO SLOT · {invTargetSlot.toUpperCase()}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInvOpen(false)}
                className="text-[#6B6B6B] hover:text-[#4A4E57] text-[18px] leading-none"
              >
                ×
              </button>
            </div>

            <div className="px-6 pt-4 pb-2">
              <input
                type="text"
                autoFocus
                placeholder="SEARCH BY PRODUCT NAME…"
                value={invQuery}
                onChange={(e) => setInvQuery(e.target.value)}
                className={inputClass}
              />
              {/* Brand / product type / colour filters */}
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={invBrand}
                  onChange={(e) => setInvBrand(e.target.value)}
                  className="border border-[#E2E0DB] rounded-[8px] px-3 py-2 text-[10px] tracking-[0.08em] text-[#4A4E57] bg-white focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="">ALL BRANDS</option>
                  {invOptions.brands.map((b) => (
                    <option key={b} value={b}>{b.toUpperCase()}</option>
                  ))}
                </select>
                <select
                  value={invType}
                  onChange={(e) => setInvType(e.target.value)}
                  className="border border-[#E2E0DB] rounded-[8px] px-3 py-2 text-[10px] tracking-[0.08em] text-[#4A4E57] bg-white focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="">ALL TYPES</option>
                  {invOptions.itemTypes.map((t) => (
                    <option key={t} value={t}>{t.replace(/_/g, ' ').toUpperCase()}</option>
                  ))}
                </select>
                <select
                  value={invColour}
                  onChange={(e) => setInvColour(e.target.value)}
                  className="border border-[#E2E0DB] rounded-[8px] px-3 py-2 text-[10px] tracking-[0.08em] text-[#4A4E57] bg-white focus:outline-none focus:border-[#0A0A0A]"
                >
                  <option value="">ALL COLOURS</option>
                  {invOptions.colours.map((c) => (
                    <option key={c} value={c}>{c.replace(/_/g, ' ').toUpperCase()}</option>
                  ))}
                </select>
              </div>
              {(invBrand || invType || invColour) && (
                <button
                  type="button"
                  onClick={() => { setInvBrand(''); setInvType(''); setInvColour('') }}
                  className="mt-2 text-[9px] tracking-[0.1em] text-[#B83A3A] hover:underline"
                >
                  CLEAR FILTERS ×
                </button>
              )}
              {invError && (
                <p className="mt-2 text-[9px] tracking-[0.054em] text-red-500">{invError}</p>
              )}
            </div>

            <div data-lenis-prevent className="flex-1 overflow-auto px-6 pb-6">
              {invLoading ? (
                <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4] py-6 text-center">LOADING…</p>
              ) : invResults.length === 0 ? (
                <p className="text-[10px] tracking-[0.068em] text-[#A8A8A4] py-6 text-center">
                  {invQuery.trim() || invBrand || invType || invColour ? 'NO ITEMS MATCH THESE FILTERS.' : 'NO ITEMS IN INVENTORY YET.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {invResults.map((it) => {
                    const adding = invAddingIds.has(it.item_id)
                    const alreadyAdded = orderedItems.some((oi) => oi.item_id === it.item_id)
                    return (
                      <button
                        key={it.item_id}
                        type="button"
                        onClick={() => !alreadyAdded && handleAddFromInventory(it)}
                        disabled={adding || alreadyAdded}
                        className={`group text-left border transition-colors duration-200 overflow-hidden ${
                          alreadyAdded
                            ? 'border-[#E2E0DB] opacity-50 cursor-not-allowed'
                            : 'border-[#E2E0DB] hover:border-[#0A0A0A] bg-white'
                        }`}
                      >
                        <div className="aspect-square bg-[#F8F8F6] overflow-hidden">
                          {it.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumbUrl(it.image_url, 600)} alt={it.product_name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[9px] tracking-[0.068em] text-[#A8A8A4]">NO IMAGE</div>
                          )}
                        </div>
                        <div className="p-2.5">
                          <p className="text-[10px] tracking-[0.045em] text-[#4A4E57] truncate">
                            {it.product_name.toUpperCase()}
                          </p>
                          {it.brand_name && (
                            <p className="text-[9px] tracking-[0.045em] text-[#6B6B6B] truncate mt-0.5">
                              {it.brand_name}
                            </p>
                          )}
                          <div className="flex items-center justify-between mt-1.5">
                            <span className="text-[8px] tracking-[0.068em] text-[#A8A8A4]">
                              {it.item_type.replace(/_/g, ' ').toUpperCase()}
                            </span>
                            {it.price && (
                              <span className="text-[9px] tracking-[0.045em] text-[#4A4E57]">
                                {it.currency ?? ''} {it.price}
                              </span>
                            )}
                          </div>
                          <p className="mt-2 text-[9px] tracking-[0.068em] text-center">
                            {alreadyAdded
                              ? 'ADDED ✓'
                              : adding
                                ? 'ADDING…'
                                : <span className="text-[#4A4E57] group-hover:underline">+ ADD TO OUTFIT</span>
                            }
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

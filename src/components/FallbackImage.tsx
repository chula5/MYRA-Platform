'use client'

import { useEffect, useState } from 'react'
import { thumbUrl } from '@/lib/image-utils'

/**
 * <img> with a graceful degradation ladder for outfit/product photos:
 *
 *   1. The optimized thumbnail (Cloudinary transform, or Next's /_next/image
 *      proxy for everything else) — the fast path, served as WebP/AVIF.
 *   2. The RAW source URL, fetched directly by the user's browser with no
 *      referrer. Retailer CDNs and other bot-protected hosts often reject the
 *      server-side optimizer fetch (step 1 comes back as an error → the broken
 *      image icon) while happily serving a real browser — this step covers
 *      exactly that case.
 *
 * RULE (Chloe, 2026-12-02/04): a member never sees a broken picture or an
 * empty frame. If both steps fail (or there is no src) the image renders
 * NOTHING, and a card that passes onGone is told, so it can drop the whole tile.
 */
export default function FallbackImage({
  src,
  thumbWidth = 600,
  placeholder: _placeholder,
  onExhausted,
  onGone,
  alt = '',
  ...imgProps
}: {
  src: string | null | undefined
  /** Target display width for the optimized thumbnail (step 1). */
  thumbWidth?: number
  /** Ignored — kept so existing callers still compile. Dead pictures render nothing. */
  placeholder?: string
  /** Called once when even the raw source failed. */
  onExhausted?: () => void
  /** Called once when the picture is dead for good (or there is none); the
   *  image renders nothing so the parent can remove its tile. */
  onGone?: () => void
} & Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'placeholder'>) {
  void _placeholder // accepted for old callers, never shown
  // 0 = optimized thumb, 1 = raw source, 2 = gone (render nothing)
  const [stage, setStage] = useState<0 | 1 | 2>(0)
  useEffect(() => setStage(0), [src])
  useEffect(() => { if (!src) onGone?.() }, [src]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!src || stage === 2) return null

  const optimized = thumbUrl(src, thumbWidth)
  const current = stage === 0 ? optimized : src

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...imgProps}
      src={current}
      alt={alt}
      // Hotlink protection usually keys off the Referer header — drop it when
      // we retry with the raw source so the CDN treats it as a direct visit.
      referrerPolicy={stage === 1 ? 'no-referrer' : imgProps.referrerPolicy}
      onError={() => {
        if (stage === 0 && optimized !== src) { setStage(1); return }
        onExhausted?.()
        onGone?.()
        setStage(2)
      }}
    />
  )
}

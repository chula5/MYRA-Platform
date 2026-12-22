'use client'

// The film, playing. One canvas: a still of the opening while idle, the whole film in a loop
// while `playing`. `pixels` is how wide the canvas is drawn (a card needs far fewer than the
// editor); the film itself is always laid out at 1080 × 1920.

import { useEffect, useRef } from 'react'
import { REEL_H, REEL_W, drawReel, filmSeconds, type Scene } from './reel-engine'

export default function ReelPlayer({ scene, playing, pixels = 360, label, className = '' }: {
  scene: Scene | null; playing: boolean; pixels?: number; label?: string | null; className?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    // No film (a card whose template has changed, or one with too few pictures): nothing left showing from the last one.
    if (!scene) { ctx.clearRect(0, 0, canvas.width, canvas.height); return }
    if (!playing || scene.frames.length < 2) { drawReel(ctx, scene, 0); return }
    const seconds = filmSeconds(scene)
    const began = performance.now()
    let frame = 0
    const tick = () => {
      drawReel(ctx, scene, ((performance.now() - began) / 1000) % seconds)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [scene, playing])

  return (
    <div className={`relative aspect-[9/16] overflow-hidden rounded-[12px] bg-[#E4E5E8] ${className}`}>
      <canvas ref={ref} width={pixels} height={Math.round((pixels * REEL_H) / REEL_W)} className="h-full w-full" />
      {label && <span className="absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] tracking-[0.14em] text-[#7C838B]">{label}</span>}
    </div>
  )
}

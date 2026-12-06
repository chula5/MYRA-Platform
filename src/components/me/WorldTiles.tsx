'use client'

// STYLE WORLDS AS TILES — the welcome's brand step (Chloe's mock-up, 2026-12-06).
//
// Two columns of worlds. A tap on a world's name takes ALL of its brands; the
// arrow opens the world across the full width, every brand a pill she can turn
// on or off, with Select all beside the title. A chosen world goes black and
// says how many of its brands are hers.
//
// The saving rules are StyleWorlds': a whole world is ONE server call (each
// save re-seeds her brand model), saves run in order, and a server read never
// undoes a tap still waiting to save. Unticking a brand in a world she took
// whole is a real no (brands_never); in a world she didn't, it just un-loves it.

import { useEffect, useRef, useState } from 'react'
import { loadMyBrands, addMyBrands, removeMyBrands, setMyBrandsNever, type MyBrandsView, type PickerBrand } from '@/app/me/brand-actions'

const fold = (s: string) => s.trim().toLowerCase()
type World = MyBrandsView['groups'][number]
const all = (w: World): PickerBrand[] => [...w.brands, ...w.more]

const Chevron = ({ up }: { up: boolean }) => (
  <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={up ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} />
  </svg>
)

export default function WorldTiles({ testMemberId, onChange }: { testMemberId?: string; onChange?: (brands: number, worlds: number) => void }) {
  const [view, setView] = useState<MyBrandsView | null | undefined>(undefined)
  const [loved, setLoved] = useState<Set<string>>(new Set())
  const [never, setNever] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const pending = useRef(0)

  const adopt = (v: MyBrandsView | null) => {
    setView(v)
    if (!v || pending.current > 0) return
    setLoved(new Set(v.favourites.map((b) => fold(b.name))))
    setNever(new Set(v.never.map(fold)))
  }
  useEffect(() => { void loadMyBrands(testMemberId).then(adopt).catch(() => setView(null)) }, [testMemberId]) // eslint-disable-line react-hooks/exhaustive-deps

  const isLoved = (n: string) => loved.has(fold(n))
  const isNever = (n: string) => never.has(fold(n))
  const lovedIn = (w: World) => all(w).filter((b) => isLoved(b.name)).length

  useEffect(() => {
    if (view) onChange?.(loved.size, view.groups.filter((w) => lovedIn(w) > 0).length)
  }, [loved, view]) // eslint-disable-line react-hooks/exhaustive-deps

  function save(fn: () => Promise<any>) {
    setNote(null)
    pending.current += 1
    queue.current = queue.current.then(async () => {
      try {
        const r = await fn()
        if (r?.error) setNote(r.error)
      } catch {
        setNote('Something went wrong. Try that again.')
      } finally {
        pending.current -= 1
      }
      if (pending.current > 0) return
      try { adopt(await loadMyBrands(testMemberId)) } catch { /* keep what she sees */ }
    })
  }

  /** Everything in the world loved (or turned down): unticking is then a real no. */
  const whole = (w: World) => lovedIn(w) > 0 && all(w).every((b) => isLoved(b.name) || isNever(b.name))

  function setWorld(w: World, on: boolean) {
    const names = all(w).map((b) => b.name)
    if (on) {
      const take = names.filter((x) => !isLoved(x))
      if (!take.length) return
      setLoved((s) => { const n = new Set(s); take.forEach((x) => n.add(fold(x))); return n })
      setNever((s) => { const n = new Set(s); take.forEach((x) => n.delete(fold(x))); return n })
      save(() => addMyBrands(take, testMemberId))
    } else {
      const drop = names.filter(isLoved)
      if (!drop.length) return
      setLoved((s) => { const n = new Set(s); drop.forEach((x) => n.delete(fold(x))); return n })
      save(() => removeMyBrands(drop, testMemberId))
    }
  }

  function toggleBrand(name: string, inWhole: boolean) {
    const k = fold(name)
    if (isLoved(name)) {
      setLoved((s) => { const n = new Set(s); n.delete(k); return n })
      if (inWhole) {
        setNever((s) => new Set(s).add(k))
        save(() => setMyBrandsNever([name], true, testMemberId))
      } else {
        save(() => removeMyBrands([name], testMemberId))
      }
    } else {
      setNever((s) => { const n = new Set(s); n.delete(k); return n })
      setLoved((s) => new Set(s).add(k))
      save(() => addMyBrands([name], testMemberId))
    }
  }

  if (view === undefined) return <p className="text-[15px] text-[#5B5F66]">Opening the worlds…</p>
  if (view === null) return <p className="text-[15px] text-[#5B5F66]">The worlds did not load. Pull down to try again.</p>

  return (
    <div className="flex flex-col gap-2">
      {note && <p className="text-[15px] text-[#9B3A3A]">{note}</p>}
      <div className="grid grid-cols-2 gap-2">
        {view.groups.map((w) => {
          const list = all(w)
          const n = lovedIn(w)
          const every = n === list.length
          const on = n > 0
          const isOpen = open === w.key
          const dark = on && !isOpen
          return (
            <div
              key={w.key}
              className={`flex flex-col rounded-[16px] ${isOpen ? 'col-span-2' : ''} ${dark ? 'bg-[#0B0C0E] text-white' : 'bg-white text-[#0B0C0E]'} ${on && isOpen ? 'ring-2 ring-inset ring-[#0B0C0E]' : ''}`}
            >
              <div className="flex items-stretch">
                <button type="button" onClick={() => setWorld(w, !on)} aria-pressed={on} className="flex-1 min-w-0 min-h-[62px] py-[9px] pl-3 text-left flex flex-col justify-center gap-0.5">
                  <span className="text-[16px] font-bold tracking-[-0.01em] leading-[1.15]">{w.name}</span>
                  <span className={`text-[14px] truncate max-w-full ${dark ? 'text-[#D3D5D9]' : 'text-[#5B5F66]'}`}>
                    {every ? `All ${list.length} brands` : on ? `${n} of ${list.length} brands` : isOpen ? `${list.length} brands` : list.slice(0, 3).map((b) => b.name).join(', ')}
                  </span>
                </button>
                {isOpen && (
                  <button
                    type="button"
                    onClick={() => setWorld(w, !every)}
                    aria-pressed={every}
                    className={`shrink-0 self-center min-h-[44px] px-4 rounded-full text-[15px] font-semibold ${every ? 'bg-[#0B0C0E] text-white' : 'bg-[#EEEFF1] text-[#0B0C0E]'}`}
                  >
                    {every ? 'All selected' : 'Select all'}
                  </button>
                )}
                <button type="button" onClick={() => setOpen(isOpen ? null : w.key)} aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Open'} ${w.name}`} className="shrink-0 w-11 min-h-[44px] grid place-items-center">
                  <Chevron up={isOpen} />
                </button>
              </div>
              {isOpen && (
                <div className="px-3 pb-3 pt-0.5 flex flex-wrap gap-1.5">
                  {list.map((b) => {
                    const yes = isLoved(b.name)
                    return (
                      <button
                        key={b.name}
                        type="button"
                        onClick={() => toggleBrand(b.name, whole(w))}
                        aria-pressed={yes}
                        className={`min-h-[44px] px-3.5 rounded-full text-[15px] font-semibold ${yes ? 'bg-[#0B0C0E] text-white' : 'bg-[#EEEFF1] text-[#0B0C0E]'}`}
                      >
                        {b.name}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

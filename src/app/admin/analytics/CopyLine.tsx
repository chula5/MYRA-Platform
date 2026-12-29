'use client'

import { useState } from 'react'

/** A line of text to paste somewhere else, with a COPY button. */
export default function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch { /* clipboard blocked: the text is still selectable */ }
  }
  return (
    <div className="mt-3 flex items-stretch gap-3">
      <p className="flex-1 min-w-0 border border-[#DCDEE1] bg-[#F4F4F6] rounded-[10px] px-4 py-3 font-mono text-[16px] leading-relaxed text-[#0A0A0A] break-all select-all normal-case">
        {text}
      </p>
      <button
        type="button"
        onClick={copy}
        className="shrink-0 rounded-[10px] bg-[#0A0A0A] text-white px-5 text-[16px] tracking-[0.1em] hover:opacity-85 transition-opacity"
      >
        {copied ? 'COPIED' : 'COPY'}
      </button>
    </div>
  )
}

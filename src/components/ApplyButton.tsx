'use client'

// Opens the application pop-out (ApplyModal listens for this event). Used
// wherever an APPLY NOW appears — the scatter hero, under the mirror, anywhere.
export function openApply() {
  window.dispatchEvent(new CustomEvent('myra:open-apply'))
}

// Opens the TRY MYRA pop-up (TryModal): her email, a code, and she is in.
export function openTry() {
  window.dispatchEvent(new CustomEvent('myra:open-try'))
}

// The big APPLY FOR ACCESS pill — shared by the hero and every repeat of it.
export const BIG_APPLY_CLASS =
  'pointer-events-auto inline-flex items-center justify-center gap-[0.6em] rounded-full bg-[#0A0A0A] text-white w-[clamp(280px,33vw,900px)] py-[clamp(18px,1.55vw,42px)] text-[clamp(16px,1.45vw,38px)] tracking-[0.18em] shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45)] hover:scale-[1.02] transition-transform'

export default function ApplyButton({
  className,
  label = 'APPLY NOW',
  opens = 'apply',
}: {
  className?: string
  label?: string
  /** 'try' opens the quick email sign-up instead of the application. */
  opens?: 'apply' | 'try'
}) {
  return (
    <button
      type="button"
      onClick={opens === 'try' ? openTry : openApply}
      className={
        className ??
        'inline-flex items-center gap-3 rounded-full bg-[#0A0A0A] text-white px-11 py-5 text-[13px] tracking-[0.2em] hover:opacity-85 transition-opacity'
      }
    >
      {label} <span aria-hidden>→</span>
    </button>
  )
}

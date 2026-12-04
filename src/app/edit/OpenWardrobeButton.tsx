'use client'

// Opens the slide-out Wardrobe from anywhere (the Wardrobe listens for this
// event). Gives a clearly discoverable entry point in the header, in addition
// to the right-edge handle.
export default function OpenWardrobeButton() {
  return (
    <button
      type="button"
      onClick={() => { try { window.dispatchEvent(new CustomEvent('myra:open-wardrobe')) } catch { /* ignore */ } }}
      className="normal-case text-[15px] font-medium text-[#3A3D42] hover:text-[#0B0C0E] transition-colors"
    >
      My wardrobe
    </button>
  )
}

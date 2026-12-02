'use client'

// WHAT SHE SEES THE MOMENT SHE TAPS A ROOM. Before this existed a tap did
// nothing visible until the server had finished the whole page — on a phone
// that was seconds of a dead screen, and the natural response (tap it again)
// restarted the wait. Now the page changes at the tap.
//
// Every room, For You included, draws a small mirror in the page with the
// tab bar still live under her thumb (2026-12-02: no full-screen curtain).
export default function RoomLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center" aria-busy="true" aria-label="Loading">
      <img src="/myra-mirror-transparent.png" alt="" className="myra-curtain-mirror h-36 w-auto opacity-80" />
    </div>
  )
}

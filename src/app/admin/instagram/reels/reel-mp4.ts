// REEL MP4 — the smallest MP4 file that holds one H.264 picture track.
//
// The browser's own encoder (WebCodecs) hands back the film one compressed frame at a time;
// this puts them in a file: the frames end to end, then the index that says where each one is
// and that every one lasts exactly one thirtieth of a second. No sound, no B-frames (the
// browser's encoder makes none), so the order they were made in is the order they are shown.

export interface Mp4Sample { data: Uint8Array; key: boolean }
export interface Mp4Colour { primaries?: string | null; transfer?: string | null; matrix?: string | null; fullRange?: boolean | null }

type Part = number[] | Uint8Array

const u16 = (n: number) => [(n >>> 8) & 255, n & 255]
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const text = (s: string) => Array.from(s, (c) => c.charCodeAt(0))
const zeros = (n: number) => new Array<number>(n).fill(0)

function box(type: string, ...parts: Part[]): Uint8Array {
  const size = 8 + parts.reduce((a, p) => a + p.length, 0)
  const out = new Uint8Array(size)
  out.set(u32(size), 0)
  out.set(text(type), 4)
  let at = 8
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const full = (type: string, version: number, flags: number, ...parts: Part[]) => box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts)

const MATRIX = [...u32(0x00010000), ...zeros(12), ...u32(0x00010000), ...zeros(12), ...u32(0x40000000)]

/** How the colours were written down, when the encoder says: without it a player has to guess. */
function colr(c: Mp4Colour | null | undefined): Uint8Array | null {
  if (!c) return null
  const primaries = ({ bt709: 1, bt470bg: 5, smpte170m: 6 } as Record<string, number>)[c.primaries ?? '']
  const transfer = ({ bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 } as Record<string, number>)[c.transfer ?? '']
  const matrix = ({ rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 } as Record<string, number>)[c.matrix ?? '']
  if (primaries == null || transfer == null || matrix == null) return null
  return box('colr', text('nclx'), u16(primaries), u16(transfer), u16(matrix), [c.fullRange ? 0x80 : 0])
}

export function writeMp4(samples: Mp4Sample[], opts: { width: number; height: number; fps: number; avcC: Uint8Array; colour?: Mp4Colour | null }): Blob {
  const { width, height, fps, avcC } = opts
  const TICK = 1000
  const timescale = fps * TICK
  const duration = samples.length * TICK

  const ftyp = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'))
  const bytes = samples.reduce((a, s) => a + s.data.length, 0)
  const mdatHead = new Uint8Array([...u32(8 + bytes), ...text('mdat')])

  const colour = colr(opts.colour)
  const avc1 = box('avc1',
    zeros(6), u16(1), // reserved, data reference
    zeros(16),
    u16(width), u16(height),
    u32(0x00480000), u32(0x00480000), // 72 dpi
    zeros(4), u16(1), // one frame per sample
    zeros(32), // no compressor name
    u16(0x0018), [0xff, 0xff],
    box('avcC', avcC),
    ...(colour ? [colour] : []),
  )
  const keys = samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean)
  const stbl = box('stbl',
    full('stsd', 0, 0, u32(1), avc1),
    full('stts', 0, 0, u32(1), u32(samples.length), u32(TICK)),
    full('stss', 0, 0, u32(keys.length), keys.flatMap(u32)),
    full('stsc', 0, 0, u32(1), u32(1), u32(samples.length), u32(1)), // one run holding every frame
    full('stsz', 0, 0, u32(0), u32(samples.length), samples.flatMap((s) => u32(s.data.length))),
    full('stco', 0, 0, u32(1), u32(ftyp.length + mdatHead.length)),
  )
  const minf = box('minf',
    full('vmhd', 0, 1, zeros(8)),
    box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
    stbl,
  )
  const mdia = box('mdia',
    full('mdhd', 0, 0, zeros(8), u32(timescale), u32(duration), u16(0x55c4), u16(0)),
    full('hdlr', 0, 0, zeros(4), text('vide'), zeros(12), text('MYRA\0')),
    minf,
  )
  const trak = box('trak',
    full('tkhd', 0, 3, zeros(8), u32(1), zeros(4), u32(duration), zeros(8), zeros(8), MATRIX, u32(width << 16), u32(height << 16)),
    mdia,
  )
  const moov = box('moov',
    full('mvhd', 0, 0, zeros(8), u32(timescale), u32(duration), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(2)),
    trak,
  )
  return new Blob([ftyp, mdatHead, ...samples.map((s) => s.data), moov] as BlobPart[], { type: 'video/mp4' })
}

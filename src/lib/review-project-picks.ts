// Which of a brief's matches a project is built on, from their names alone. Pure, so it can be
// tested (lib/review-projects plans with it, lib/review-project-suggest offers the rest).

export interface PickablePiece {
  item_id: string
  product_name?: string | null
  brand?: { name?: string | null } | null
}

const flat = (s: unknown) => String(s ?? '').toLowerCase().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const labelOf = (p: PickablePiece) => flat(p.brand?.name).replace(/^the /, '')

/** The same coat in another colour or another listing: "COVY CREPE GEORGETTE - BURGUNDY" and "… - BLACK". */
export function styleKey(p: PickablePiece): string {
  const name = flat(p.product_name)
  return `${labelOf(p)}|${name.split(/\s+[-–|/]\s+/)[0] || name}`
}

/**
 * The same order, with nothing said twice until everything has been said once: each style once,
 * and a label once before any label twice. Chloe, 2026-12-24: eight places for satin and silk
 * coats went to two colours of one MKDT coat and two Ciao Lucias, and the Posse one was left out.
 */
export function oneOfEach<T extends PickablePiece>(items: T[]): T[] {
  const styles = new Set<string>()
  const first: T[] = [], repeats: T[] = []
  for (const it of items) {
    const key = styleKey(it)
    ;(styles.has(key) ? repeats : first).push(it)
    styles.add(key)
  }
  const rounds: T[][] = []
  const per = new Map<string, number>()
  for (const it of first) {
    // A piece with no label stands alone.
    const label = labelOf(it) || it.item_id
    const n = per.get(label) ?? 0
    per.set(label, n + 1)
    ;(rounds[n] ??= []).push(it)
  }
  return [...rounds.flat(), ...repeats]
}

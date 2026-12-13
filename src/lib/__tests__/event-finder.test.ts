import { describe, it, expect } from 'vitest'
import { finderQueries, namedWords, namesAPiece, occasionFor } from '@/lib/events/finder'

describe('event finder: her words read with the event', () => {
  it('never searches the occasion word on its own', () => {
    // "cocktail" alone answered with cocktail rings, a cocktail bag and a cocktail belt.
    expect(finderQueries('Cocktail dress')).not.toContain('Cocktail')
    expect(finderQueries('party dress')).not.toContain('party')
  })
  it('still tries the cloth or print on its own', () => {
    expect(finderQueries('tartan dress')).toEqual(['tartan dress', 'tartan skirt', 'tartan'])
  })
  it('does not ask for the occasion word in the name', () => {
    expect(namedWords('cocktail dress')).toEqual([])
    expect(namedWords('tartan dress')).toEqual(['tartan'])
  })
  it('knows a piece from an occasion', () => {
    expect(namesAPiece('Cocktail dress')).toBe(true)
    expect(namesAPiece('party')).toBe(false)
  })
  it('reads the occasion and its season from the event', () => {
    const jan = occasionFor('Friend’s Birthday Party', 'Cocktail dress', '2027-01-15')
    expect(jan?.recipe.key).toBe('party')
    expect(jan?.warmth).toBe('cold')
    expect(occasionFor('Summer drinks', 'cocktail dress', '2027-07-10')?.warmth).toBe('warm')
    expect(occasionFor('Julia birthday', '', '2027-02-20')?.recipe.key).toBe('party')
    expect(occasionFor('Birthday lunch', '', '2027-02-20')?.recipe.key).toBe('lunch')
    expect(occasionFor('Florence', '', '2027-02-20')).toBeNull()
  })
})

describe('the party shine role', () => {
  it('keeps a knit dress out, even one named Crystal', async () => {
    const { fitsSection } = await import('@/lib/occasion-recipes')
    const shine = occasionFor('Friend’s Birthday Party', 'Cocktail dress', '2027-01-15')!.sections[0]
    expect(fitsSection({ item_type: 'mini_dress', product_name: 'Robe à torsades et col camionneur en laine - CRYSTAL' }, shine)).toBe(false)
    expect(fitsSection({ item_type: 'mini_dress', product_name: 'Robe courte à sequins - CAME' }, shine)).toBe(true)
  })
})

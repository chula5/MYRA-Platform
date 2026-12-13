import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/supabase-server', () => ({ createAdminClient: () => ({}) }))
import { checkRenderFidelity, fidelityHolds } from '../render-fidelity'

const f = (o: object) => ({ passed: false, score: 0.5, issues: [], ...o }) as any

describe('may this picture be shown', () => {
  it('yes when the check passed, or at 80% with every piece there', () => {
    expect(fidelityHolds(f({ passed: true, score: 0.9 }))).toBe(true)
    expect(fidelityHolds(f({ score: 0.85, issues: [{ field: 'cut' }] }))).toBe(true)
  })
  it('no under the bar, or with a piece missing', () => {
    expect(fidelityHolds(f({ score: 0.72 }))).toBe(false)
    expect(fidelityHolds(f({ score: 0.85, issues: [{ field: 'missing' }] }))).toBe(false)
  })
  it('a check that did not run is never a pass', async () => {
    expect(fidelityHolds(f({ passed: true, score: 1, error: 'down' }))).toBe(false)
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    expect(fidelityHolds(await checkRenderFidelity('https://x/y.jpg', []))).toBe(false)
    vi.unstubAllEnvs()
  })
})

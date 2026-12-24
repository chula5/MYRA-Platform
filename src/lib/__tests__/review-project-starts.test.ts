import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// Why this file exists: on 2026-12-24 Chloe loaded ten themes from the Instagram
// studio and none came back with a look chosen and queued for its photo. The
// Outfit Review form switched MYRA PICKS on; the two Instagram doors did not.
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), 'src', rel), 'utf8')
const startsIn = (src: string) => src.split('\n').filter((l) => /createReviewProject\(\{/.test(l))

describe('every door that starts a project', () => {
  it('Instagram themes and reels start with MYRA PICKS on', () => {
    for (const file of ['lib/instagram-studio/themes.ts', 'lib/instagram-studio/reels.ts']) {
      const starts = startsIn(read(file))
      expect(starts.length, file).toBeGreaterThan(0)
      for (const line of starts) expect(line, file).toMatch(/autoPick: true/)
    }
  })

  it('the Outfit Review form passes its own switch on every path', () => {
    const src = read('app/api/admin/review-projects/route.ts')
    expect(src).toMatch(/const autoPick = String\(fd\.get\('auto'\) \?\? '1'\) !== '0'/)
    const calls = src.split('createReviewProject({').slice(1).map((c) => c.slice(0, c.indexOf('})')))
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) expect(call).toMatch(/\bautoPick\b/)
  })
})

describe('the brief reader', () => {
  it('answers with thinking off, so its short reply is never spent before it starts', () => {
    const src = read('lib/review-projects.ts')
    const call = src.slice(src.indexOf('export async function expandBrief'))
    const request = call.slice(call.indexOf('client.messages.create({'), call.indexOf('messages: ['))
    expect(request).toMatch(/thinking: \{ type: 'disabled' \}/)
    expect(Number(request.match(/max_tokens: (\d+)/)?.[1])).toBeGreaterThanOrEqual(1000)
  })
})

import { describe, expect, it } from 'vitest'
import { shouldPrompt } from '../src/shared/updatePrompt'
import type { UpdateInfo } from '../src/shared/types'

const info = (version?: string): UpdateInfo => ({ checked: 1, current: '0.8.6', latest: version ? { version, url: 'u', prerelease: false, notes: '' } : undefined })

describe('update prompt', () => {
  it('prompts for a new version and not when there is none', () => {
    expect(shouldPrompt(info('0.8.7'), { later: new Set() })).toBe(true)
    expect(shouldPrompt(info(), { later: new Set() })).toBe(false)
    expect(shouldPrompt(undefined, { later: new Set() })).toBe(false)
  })
  it('stays quiet after Later for that version in this session', () => {
    expect(shouldPrompt(info('0.8.7'), { later: new Set(['0.8.7']) })).toBe(false)
    expect(shouldPrompt(info('0.8.8'), { later: new Set(['0.8.7']) })).toBe(true)
  })
  it('stays quiet for a skipped version but prompts for a newer one', () => {
    expect(shouldPrompt(info('0.8.7'), { skipped: '0.8.7', later: new Set() })).toBe(false)
    expect(shouldPrompt(info('0.9.0'), { skipped: '0.8.7', later: new Set() })).toBe(true)
  })
})

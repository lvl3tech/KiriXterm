import { describe, expect, it } from 'vitest'
import { isFullYes, isSingleKeyPrompt, isYes, singleKeyAnswer } from '../src/shared/prompts'
import { effectiveOptions } from '../src/main/library'
import { DEFAULT_SETTINGS, type Folder, type Host } from '../src/shared/types'

describe('single-key y/n prompts', () => {
  it('detects the first-time trust prompt only', () => {
    expect(isSingleKeyPrompt("Key fingerprint is SHA256:abc.\r\nTrust this host? (y/n): ")).toBe(true)
    expect(isSingleKeyPrompt('Type yes to trust the new key anyway, or no to cancel (yes/no): ')).toBe(false)
    expect(isSingleKeyPrompt("admin@10.0.0.1's password: ")).toBe(false)
  })
  it.each([['y', 'yes'], ['Y', 'yes'], ['n', 'no'], ['N', 'no']])('%s answers %s', (k, a) => expect(singleKeyAnswer(k)).toBe(a))
  it.each(['a', '\r', ' ', 'yy', ''])('%j is ignored', (k) => expect(singleKeyAnswer(k)).toBeUndefined())
  it('a changed host key needs the whole word yes', () => {
    expect(isFullYes('yes')).toBe(true)
    expect(isFullYes(' YES ')).toBe(true)
    expect(isFullYes('y')).toBe(false)
    expect(isYes('y')).toBe(true)
  })
  it('is on by default', () => expect(DEFAULT_SETTINGS.singleKeyYesNo).toBe(true))
})

describe('color scheme per host and folder', () => {
  const folders: Folder[] = [
    { id: 'prod', name: 'Prod', defaults: { options: { termScheme: 'dracula' } } },
    { id: 'lab', name: 'Lab' }
  ]
  const host = (folderId: string, termScheme?: string): Host => ({ id: 'h', name: 'h', folderId, protocol: 'ssh', options: termScheme ? { termScheme } : undefined })
  it('is unset (use Settings) when nothing chooses one', () => {
    expect(effectiveOptions({ folders }, host('lab'), DEFAULT_SETTINGS).termScheme).toBeUndefined()
  })
  it('comes from the folder, and a host overrides it', () => {
    expect(effectiveOptions({ folders }, host('prod'), DEFAULT_SETTINGS).termScheme).toBe('dracula')
    expect(effectiveOptions({ folders }, host('prod', 'nord'), DEFAULT_SETTINGS).termScheme).toBe('nord')
  })
})

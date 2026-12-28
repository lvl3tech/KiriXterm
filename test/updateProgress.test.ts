import { describe, expect, it } from 'vitest'
import { applyProgress, progressLabel } from '../src/shared/updateProgress'
import type { UpdateInfo } from '../src/shared/types'

const base: UpdateInfo = { checked: 1, current: '0.8.7', latest: { version: '0.8.8', url: 'u', prerelease: false, notes: '' }, downloading: true }

describe('update progress', () => {
  it('tracks the download percentage and clamps it', () => {
    expect(applyProgress(base, { percent: 41.6 }).percent).toBe(42)
    expect(applyProgress(base, { percent: 140 }).percent).toBe(100)
    expect(applyProgress(base, { percent: -3 }).percent).toBe(0)
  })
  it('marks the update ready at 100 percent', () => {
    const r = applyProgress({ ...base, error: 'old' }, { ready: true })
    expect(r).toMatchObject({ ready: true, downloading: false, percent: 100, error: undefined })
  })
  it('reports a failed download and clears the bar', () => {
    const r = applyProgress({ ...base, percent: 30 }, { error: 'offline' })
    expect(r.downloading).toBe(false)
    expect(r.percent).toBeUndefined()
    expect(r.error).toContain('offline')
  })
  it('labels each stage', () => {
    expect(progressLabel({ ...base, percent: 7 })).toBe('Downloading… 7%')
    expect(progressLabel({ ...base, ready: true })).toMatch(/Starting the install/)
    expect(progressLabel({ ...base, ready: true, installing: true })).toMatch(/restart by itself/)
  })
})

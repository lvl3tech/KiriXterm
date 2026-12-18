import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { chooseUserDataDir, storeFileIn } from '../src/main/dataDir'

const has = (...paths: string[]) => (p: string) => paths.map((x) => x.replace(/\//g, '\\')).includes(p.replace(/\//g, '\\'))

describe('data folder', () => {
  const ad = '/appdata'
  it('keeps using the KiriXterm folder when only it holds a store, so saved passwords still decrypt', () => {
    expect(chooseUserDataDir(ad, 'KiriXshell', (p) => p.endsWith('kirixterm.json'))).toBe(join(ad, 'KiriXterm'))
  })
  it('uses the new folder once it has its own store', () => {
    expect(chooseUserDataDir(ad, 'KiriXshell', (p) => p.endsWith('kirixshell.json') || p.endsWith('kirixterm.json'))).toBeUndefined()
  })
  it('does nothing on a fresh PC', () => {
    expect(chooseUserDataDir(ad, 'KiriXshell', () => false)).toBeUndefined()
    expect(has()('x')).toBe(false)
  })
  it('creates kirixshell.json from kirixterm.json once and leaves the old file alone', () => {
    const d = mkdtempSync(join(tmpdir(), 'kx-'))
    writeFileSync(join(d, 'kirixterm.json'), '{"version":2,"hosts":[{"id":"a"}]}')
    const f = storeFileIn(d)
    expect(f).toBe(join(d, 'kirixshell.json'))
    expect(JSON.parse(readFileSync(f, 'utf8')).hosts).toHaveLength(1)
    writeFileSync(f, '{"version":2,"hosts":[]}')
    storeFileIn(d)
    expect(JSON.parse(readFileSync(f, 'utf8')).hosts).toHaveLength(0)
    expect(existsSync(join(d, 'kirixterm.json'))).toBe(true)
  })
})

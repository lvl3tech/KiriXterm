import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { autoBackup, backupNow, listBackups, readBackup, restoreBackup } from '../src/main/backup'
import { compareVersions, parseSettingsJson } from '../src/shared/settingsJson'

describe('settings JSON', () => {
  it('accepts known settings with the right kinds of values and refuses the rest', () => {
    expect(parseSettingsJson('{"fontSize": 15, "theme": "dark"}')).toEqual({ settings: { fontSize: 15, theme: 'dark' }, errors: [] })
    const bad = parseSettingsJson('{"fontSize": "big", "nope": 1, "buttons": {}}')
    expect(bad.settings).toBeUndefined()
    expect(bad.errors).toHaveLength(3)
    expect(parseSettingsJson('[1]').errors[0]).toMatch(/one JSON object/)
    expect(parseSettingsJson('{').errors[0]).toMatch(/Not valid JSON/)
  })
})

describe('versions', () => {
  it('orders releases and betas', () => {
    expect(compareVersions('v0.5.0', '0.4.9')).toBe(1)
    expect(compareVersions('0.5.0-beta.2', '0.5.0')).toBe(-1)
    expect(compareVersions('0.5.0-beta.10', '0.5.0-beta.2')).toBe(1)
    expect(compareVersions('1.0.0', 'v1.0.0')).toBe(0)
  })
})

describe('backups', () => {
  it('backs up, keeps a limited number of daily copies, and restores with a safety copy', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kx-'))
    const data = join(dir, 'kirixterm.json')
    writeFileSync(data, JSON.stringify({ version: 2, hosts: [{ id: 'a' }], folders: [], settings: {} }))
    expect(autoBackup(data, dir, 3)).toMatch(/kirixshell-auto-/)
    expect(autoBackup(data, dir, 3)).toBeUndefined() // once a day
    const manual = backupNow(data, dir)
    expect(listBackups(dir)).toHaveLength(2)
    expect(readBackup(manual)).toEqual({ hosts: 1, folders: 0 })
    writeFileSync(data, JSON.stringify({ version: 2, hosts: [], folders: [], settings: {} }))
    const safety = restoreBackup(manual, data, dir)
    expect(JSON.parse(readFileSync(data, 'utf8')).hosts).toHaveLength(1)
    expect(JSON.parse(readFileSync(safety, 'utf8')).hosts).toHaveLength(0)
    const junk = join(dir, 'junk.json')
    writeFileSync(junk, '{"hello": 1}')
    expect(() => restoreBackup(junk, data, dir)).toThrow(/isn't a KiriXshell backup/)
  })
})

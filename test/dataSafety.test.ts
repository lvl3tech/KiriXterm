import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

let userData = ''
vi.mock('electron', () => ({
  app: { getPath: () => userData },
  safeStorage: { isEncryptionAvailable: () => false }
}))

import { readDataFile, takeLoadProblem } from '../src/main/store'
import { checkHostKey, forgetHostKey, listKnownHosts, trustHostKey } from '../src/main/knownHosts'

beforeEach(() => {
  userData = mkdtempSync(join(tmpdir(), 'kx-'))
})

describe('data file recovery (H1)', () => {
  it('starts fresh when there is no file', () => {
    expect(readDataFile(join(userData, 'kirixshell.json'))).toBeUndefined()
    expect(takeLoadProblem()).toBeUndefined()
  })

  it('reads a good file as is', () => {
    const f = join(userData, 'kirixshell.json')
    writeFileSync(f, JSON.stringify({ version: 2, hosts: [{ id: 'a' }] }))
    expect(readDataFile(f)?.hosts).toHaveLength(1)
  })

  it('keeps a corrupt file aside instead of leaving it to be overwritten, and restores the newest valid backup', () => {
    const f = join(userData, 'kirixshell.json')
    writeFileSync(f, '{"version":2,"hosts":[{"id":"a"') // half-written
    const b = join(userData, 'backups')
    mkdirSync(b)
    writeFileSync(join(b, 'kirixshell-auto-2026-01-01-00-00-00.json'), JSON.stringify({ version: 2, hosts: [{ id: 'old' }], settings: {} }))
    const got = readDataFile(f)
    expect(got?.hosts).toEqual([{ id: 'old' }])
    expect(existsSync(f)).toBe(false) // nothing left in place to be replaced by an empty library
    const aside = readdirSync(userData).filter((n) => n.includes('.corrupt-'))
    expect(aside).toHaveLength(1)
    expect(readFileSync(join(userData, aside[0]), 'utf8')).toContain('"hosts"') // original bytes preserved
    expect(takeLoadProblem()).toMatch(/restored from the backup/)
    expect(takeLoadProblem()).toBeUndefined() // told once
  })

  it('still keeps the bad file when no backup exists', () => {
    const f = join(userData, 'kirixshell.json')
    writeFileSync(f, 'not json')
    expect(readDataFile(f)).toBeUndefined()
    expect(readdirSync(userData).some((n) => n.includes('.corrupt-'))).toBe(true)
    expect(takeLoadProblem()).toMatch(/No usable backup/)
  })

  it('treats valid JSON that is not an object as damaged', () => {
    const f = join(userData, 'kirixshell.json')
    writeFileSync(f, 'null')
    readDataFile(f)
    expect(readdirSync(userData).some((n) => n.includes('.corrupt-'))).toBe(true)
  })
})

describe('known_hosts.json', () => {
  const key = Buffer.from('server-key-bytes')
  it('trusts, matches, detects a change and forgets', () => {
    expect(checkHostKey('h:22', key)).toBe('new')
    trustHostKey('h:22', key)
    expect(checkHostKey('h:22', key)).toBe('match')
    expect(checkHostKey('h:22', Buffer.from('other'))).toBe('changed')
    expect(listKnownHosts()).toHaveLength(1)
    expect(forgetHostKey('h:22')).toBe(true)
    expect(checkHostKey('h:22', key)).toBe('new')
  })
  it('keeps a damaged file aside rather than silently overwriting it', () => {
    const f = join(userData, 'known_hosts.json')
    writeFileSync(f, '{broken')
    expect(checkHostKey('h:22', key)).toBe('new')
    expect(readdirSync(userData).some((n) => n.startsWith('known_hosts.json.corrupt-'))).toBe(true)
    trustHostKey('h:22', key)
    expect(readdirSync(userData).filter((n) => n.includes('.tmp'))).toEqual([]) // temp file renamed into place
    expect(readdirSync(userData).filter((n) => n.includes('.corrupt-'))).toHaveLength(1)
  })
})

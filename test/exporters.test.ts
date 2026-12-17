import { describe, expect, it } from 'vitest'
import * as lib from '../src/main/library'
import { parseKiri, pickScope, toCsv, toKiri, toMobaXterm, toOpenSsh } from '../src/main/exporters'
import { parseMobaXterm } from '../src/main/importers/mobaxterm'
import { parseOpenSsh } from '../src/main/importers/openssh'
import type { Credential, Host } from '../src/shared/types'

function sample() {
  const l: lib.Library = { hosts: [], folders: [], credentials: [], vault: {}, credVault: {}, aiProviders: [], aiKeys: {}, trash: [] }
  const idfs = lib.ensureFolderPath(l, 'TEAM 2 / ANTIOCH HS 93 / IDFS')!
  const team = l.folders.find((f) => f.name === 'TEAM 2')!.id
  const cred: Credential = { id: 'c1', name: 'netadmin', username: 'netadmin', kind: 'password', hasSecret: true }
  l.credentials.push(cred)
  const hosts: Host[] = [
    { id: 'a', name: '93IDF1', protocol: 'ssh', host: '10.0.3.1', username: 'netadmin', folderId: idfs, hasSavedPassword: true },
    { id: 'b', name: 'core sw', protocol: 'ssh', host: '10.0.0.1', port: 2222, folderId: team, credentialId: 'c1' },
    { id: 'c', name: '=cmd|calc', protocol: 'telnet', host: '10.0.0.9' },
    { id: 'd', name: 'console', protocol: 'serial', host: 'COM3' }
  ]
  l.hosts.push(...hosts)
  return { l, idfs, team }
}

describe('export', () => {
  it('picks a folder with everything under it, keeping the folder as the top level', () => {
    const { l, team } = sample()
    const p = pickScope(l, { kind: 'folder', id: team })
    expect(p.label).toBe('TEAM 2')
    expect(p.hosts.map((x) => [x.host.name, x.path.join(' / ')])).toEqual([
      ['93IDF1', 'TEAM 2 / ANTIOCH HS 93 / IDFS'],
      ['core sw', 'TEAM 2']
    ])
    expect(pickScope(l, { kind: 'all' }).hosts).toHaveLength(4)
    expect(pickScope(l, { kind: 'host', id: 'b' }).hosts[0].path).toEqual([])
  })

  it('round-trips a KiriXterm file with passwords behind a passphrase', () => {
    const { l } = sample()
    const text = toKiri(pickScope(l, { kind: 'all' }), l.credentials, {
      passphrase: 'correct horse',
      hostPassword: (id) => (id === 'a' ? 'pw-A' : undefined),
      credSecret: () => 'cred-secret'
    })
    expect(text).not.toContain('pw-A')
    expect(text).not.toContain('cred-secret')
    const locked = parseKiri(text)
    expect(locked.result.hasSecrets).toBe(true)
    expect(locked.result.unlocked).toBeFalsy()
    expect(locked.extras.hostPasswords).toEqual({})
    expect(() => parseKiri(text, 'wrong one')).toThrow(/passphrase/)
    const { result, extras } = parseKiri(text, 'correct horse')
    expect(result.unlocked).toBe(true)
    expect(result.hosts[0]).toMatchObject({ name: '93IDF1', group: 'TEAM 2 / ANTIOCH HS 93 / IDFS', host: '10.0.3.1' })
    expect(result.hosts[1].credentialName).toBe('netadmin')
    expect(extras.hostPasswords).toEqual({ 0: 'pw-A' })
    expect(extras.credSecrets).toEqual({ netadmin: 'cred-secret' })
    expect(extras.credentials[0]).toMatchObject({ name: 'netadmin', username: 'netadmin' })
  })

  it('carries enable credentials and folder settings by name, not by id', () => {
    const { l, idfs } = sample()
    l.credentials.push({ id: 'c2', name: 'enable', kind: 'password' })
    l.hosts[0].enableCredentialId = 'c2'
    const f = l.folders.find((x) => x.id === idfs)!
    f.color = '#f80'
    f.defaults = { username: 'netadmin', options: { legacyAlgorithms: true } as never }
    const text = toKiri(pickScope(l, { kind: 'all' }), l.credentials)
    expect(text).not.toContain('"c2"')
    const { result, extras } = parseKiri(text)
    expect(result.hosts[0].enableCredentialName).toBe('enable')
    expect(extras.folders).toEqual([
      { path: 'TEAM 2 / ANTIOCH HS 93 / IDFS', color: '#f80', username: 'netadmin', options: { legacyAlgorithms: true } }
    ])
  })

  it('writes no passwords at all without a passphrase', () => {
    const { l } = sample()
    const text = toKiri(pickScope(l, { kind: 'all' }), l.credentials)
    expect(JSON.parse(text).secrets).toBeUndefined()
    expect(text).not.toMatch(/hasSavedPassword|"id"/)
  })

  it('writes MobaXterm sessions that MobaXterm-format import reads back', () => {
    const { l } = sample()
    const { text, skipped } = toMobaXterm(pickScope(l, { kind: 'all' }))
    expect(skipped).toEqual(['console'])
    const back = parseMobaXterm(text)
    const byName = Object.fromEntries(back.hosts.map((h) => [h.name, h]))
    expect(byName['93IDF1']).toMatchObject({ protocol: 'ssh', host: '10.0.3.1', port: 22, username: 'netadmin', group: 'TEAM 2 / ANTIOCH HS 93 / IDFS' })
    expect(byName['core sw']).toMatchObject({ port: 2222, group: 'TEAM 2' })
    expect(back.hosts.find((h) => h.protocol === 'telnet')?.host).toBe('10.0.0.9')
  })

  it('writes an OpenSSH config with SSH hosts only', () => {
    const { l } = sample()
    const { text, skipped } = toOpenSsh(pickScope(l, { kind: 'all' }))
    expect(skipped).toEqual(['=cmd|calc', 'console'])
    const back = parseOpenSsh(text)
    expect(back.hosts.map((h) => [h.name, h.host, h.port ?? 22])).toEqual([
      ['93IDF1', '10.0.3.1', 22],
      ['core-sw', '10.0.0.1', 2222]
    ])
  })

  it('writes CSV that spreadsheets will not run as a formula', () => {
    const { l } = sample()
    const csv = toCsv(pickScope(l, { kind: 'all' }), l.credentials)
    expect(csv).toContain("'=cmd|calc")
    expect(csv).toContain('core sw,TEAM 2,ssh,10.0.0.1,2222,,,netadmin')
  })
})

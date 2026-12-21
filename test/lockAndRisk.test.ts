import { describe, expect, it } from 'vitest'
import { OPEN_WHILE_LOCKED } from '../src/main/lockPolicy'
import { importRisks, KIRI_IMPORT_HOST_FIELDS } from '../src/shared/importRisk'
import { parseKiri } from '../src/main/exporters'
import { parseTabby } from '../src/main/importers/tabby'

describe('app lock policy (H4)', () => {
  it('lets only the lock itself, read-only lists and window handoffs through', () => {
    for (const c of ['lock:unlock', 'lock:state', 'hosts:list']) expect(OPEN_WHILE_LOCKED.has(c)).toBe(true)
  })
  it.each(['export:run', 'credentials:save', 'credentials:remove', 'sftp:list', 'sftp:upload', 'sftp:download', 'import:run', 'import:commit', 'hosts:save', 'settings:set', 'backup:restore', 'backup:now', 'session:open', 'bulk:apply'])(
    '%s is refused while locked',
    (c) => expect(OPEN_WHILE_LOCKED.has(c)).toBe(false)
  )
})

describe('imports that run something (H5)', () => {
  it('flags a Tabby local profile', () => {
    const r = parseTabby('profiles:\n  - type: local\n    name: x\n    options:\n      command: calc.exe\n      args: [/c]\n')
    expect(importRisks(r.hosts[0])[0]).toMatch(/Runs a program on this PC: calc.exe \/c/)
  })
  it('does not flag a plain SSH host', () => {
    expect(importRisks({ name: 'a', protocol: 'ssh', host: 'h' })).toEqual([])
  })
  it('flags login scripts, proxies and jump hosts, hiding proxy passwords', () => {
    const r = importRisks({ name: 'a', protocol: 'ssh', host: 'h', loginScript: 'send rm -rf', jumpHost: 'j', options: { proxy: 'socks5://u:pw@p:1080' } })
    expect(r).toHaveLength(3)
    expect(r.join(' ')).not.toContain('pw')
  })
  it('a .kirixshell file cannot set ids, saved-password flags or unknown fields', () => {
    const file = JSON.stringify({
      kind: 'kirixterm-export',
      hosts: [{ id: 'evil', name: 'n', protocol: 'ssh', host: 'h', hasSavedPassword: true, credentialId: 'x', jumpHostIds: ['y'], surprise: 1, shell: 'cmd.exe' }]
    })
    const host = parseKiri(file).result.hosts[0] as Record<string, unknown>
    for (const k of ['id', 'hasSavedPassword', 'credentialId', 'jumpHostIds', 'surprise']) expect(host[k]).toBeUndefined()
    expect(host.shell).toBe('cmd.exe') // kept, but the preview flags it
    expect(KIRI_IMPORT_HOST_FIELDS).not.toContain('id')
  })
})

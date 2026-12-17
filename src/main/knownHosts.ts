import { app } from 'electron'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Trust-on-first-use store of SSH host key fingerprints, keyed by "host:port". */
const file = () => join(app.getPath('userData'), 'known_hosts.json')

/** Entries are a fingerprint, or (newer) a fingerprint with the day it was first trusted. */
type Entry = string | { fp: string; added?: string }
const fpOf = (e: Entry | undefined) => (typeof e === 'string' ? e : e?.fp)

function read(): Record<string, Entry> {
  try {
    return JSON.parse(readFileSync(file(), 'utf8'))
  } catch {
    return {}
  }
}

export function fingerprint(key: Buffer) {
  return 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
}

export function checkHostKey(hostPort: string, key: Buffer): 'match' | 'new' | 'changed' {
  const known = fpOf(read()[hostPort])
  if (!known) return 'new'
  return known === fingerprint(key) ? 'match' : 'changed'
}

export function trustHostKey(hostPort: string, key: Buffer) {
  const all = read()
  all[hostPort] = { fp: fingerprint(key), added: new Date().toISOString() }
  writeFileSync(file(), JSON.stringify(all, null, 2))
}

export function listKnownHosts(): { hostPort: string; fingerprint: string; added?: string }[] {
  return Object.entries(read())
    .map(([hostPort, e]) => ({ hostPort, fingerprint: fpOf(e) ?? '', added: typeof e === 'string' ? undefined : e.added }))
    .sort((a, b) => a.hostPort.localeCompare(b.hostPort, undefined, { numeric: true }))
}

/** Forgets a host key; the next connection asks again. */
export function forgetHostKey(hostPort: string): boolean {
  const all = read()
  if (!(hostPort in all)) return false
  delete all[hostPort]
  writeFileSync(file(), JSON.stringify(all, null, 2))
  return true
}

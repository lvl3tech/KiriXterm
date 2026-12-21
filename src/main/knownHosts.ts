import { app } from 'electron'
import { createHash } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Trust-on-first-use store of SSH host key fingerprints, keyed by "host:port". */
const file = () => join(app.getPath('userData'), 'known_hosts.json')

/** Entries are a fingerprint, or (newer) a fingerprint with the day it was first trusted. */
type Entry = string | { fp: string; added?: string }
const fpOf = (e: Entry | undefined) => (typeof e === 'string' ? e : e?.fp)

/** A damaged file is kept aside, not treated as "no hosts are known" and then overwritten. */
function read(path = file()): Record<string, Entry> {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw e
  }
  try {
    const v = JSON.parse(text)
    if (v && typeof v === 'object' && !Array.isArray(v)) return v
  } catch {
    /* damaged */
  }
  renameSync(path, `${path}.corrupt-${Date.now()}`)
  return {}
}

/** Writes through a temp file so a crash never leaves half a file. */
function write(all: Record<string, Entry>, path = file()) {
  const tmp = path + '.tmp'
  writeFileSync(tmp, JSON.stringify(all, null, 2))
  renameSync(tmp, path)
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
  write(all)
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
  write(all)
  return true
}

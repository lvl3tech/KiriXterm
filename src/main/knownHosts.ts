import { app } from 'electron'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Trust-on-first-use store of SSH host key fingerprints, keyed by "host:port". */
const file = () => join(app.getPath('userData'), 'known_hosts.json')

function read(): Record<string, string> {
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
  const known = read()[hostPort]
  if (!known) return 'new'
  return known === fingerprint(key) ? 'match' : 'changed'
}

export function trustHostKey(hostPort: string, key: Buffer) {
  const all = read()
  all[hostPort] = fingerprint(key)
  writeFileSync(file(), JSON.stringify(all, null, 2))
}

import type { ImportResult } from '@shared/types'

interface SessionRow {
  name?: unknown
  group?: unknown
  hostname?: unknown
  username?: unknown
  port?: unknown
  fingerprint?: unknown
}

export function parseKiriXshell(text: string): ImportResult {
  const data = JSON.parse(text)
  if (data?.format !== 'kirixshell-sessions-v1' || !Array.isArray(data.sessions) || data.sessions.length > 500) {
    throw new Error('Choose a KiriXshell JSON export with up to 500 sessions.')
  }
  const result: ImportResult = { source: 'kirixshell', hosts: [], skipped: [] }
  for (const row of data.sessions) {
    const { name, group, hostname, username, port, fingerprint }: SessionRow = row ?? {}
    if (typeof name !== 'string' || !name.trim() || name.length > 100 ||
        typeof hostname !== 'string' || !/^[a-zA-Z0-9._:%-]{1,253}$/.test(hostname) ||
        typeof username !== 'string' || username.length > 100 ||
        typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535 ||
        (fingerprint !== undefined && fingerprint !== '' &&
          (typeof fingerprint !== 'string' || !/^SHA256:[A-Za-z0-9+/]{43}$/.test(fingerprint)))) {
      result.skipped.push({ name: typeof name === 'string' ? name : 'Unnamed session', reason: 'Invalid connection details' })
      continue
    }
    result.hosts.push({
      protocol: 'ssh',
      name: name.trim(),
      host: hostname,
      username: username.trim() || undefined,
      port,
      group: typeof group === 'string' && group.trim() ? group.trim().slice(0, 100) : undefined,
      hostKeyFingerprint: typeof fingerprint === 'string' && fingerprint ? fingerprint : undefined,
      source: 'kirixshell'
    })
  }
  return result
}

import type { ImportResult, Protocol } from '@shared/types'

/**
 * Parses one SecureCRT session .ini file (%APPDATA%\VanDyke\Config\Sessions\**\*.ini).
 * Lines look like:  S:"Hostname"=example.com   D:"[SSH2] Port"=00000016 (hex)
 */
export function parseSecureCrtSession(text: string, name: string, group?: string): ImportResult {
  const result: ImportResult = { source: 'securecrt', hosts: [], skipped: [] }
  const v: Record<string, string> = {}
  for (const l of text.split(/\r?\n/)) {
    const m = /^([SD]):"([^"]+)"=(.*)$/.exec(l.trim())
    if (m) v[m[2]] = m[1] === 'D' ? String(parseInt(m[3], 16)) : m[3]
  }
  const proto = (v['Protocol Name'] ?? '').toUpperCase()
  const protocol: Protocol | undefined = proto.startsWith('SSH') ? 'ssh' : proto === 'TELNET' ? 'telnet' : undefined
  if (!v.Hostname) {
    result.skipped.push({ name, reason: 'No host name set' })
  } else if (!protocol) {
    result.skipped.push({ name, reason: `Protocol "${proto || 'unknown'}" is not supported yet` })
  } else {
    const keyPath = v['Identity Filename V2']?.split(':')[0] || undefined
    result.hosts.push({
      name,
      group,
      protocol,
      host: v.Hostname,
      port: Number(v['[SSH2] Port'] ?? v.Port) || (protocol === 'ssh' ? 22 : 23),
      username: v.Username || undefined,
      auth: keyPath ? 'key' : 'password',
      keyPath,
      source: 'securecrt'
    })
  }
  return result
}

export function mergeResults(source: ImportResult['source'], parts: ImportResult[]): ImportResult {
  return {
    source,
    hosts: parts.flatMap((p) => p.hosts),
    skipped: parts.flatMap((p) => p.skipped)
  }
}

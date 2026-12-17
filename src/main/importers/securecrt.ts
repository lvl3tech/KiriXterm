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
  if (proto === 'SERIAL') {
    const port = v['Com Port']
    if (!port) result.skipped.push({ name, reason: 'No COM port set' })
    else
      result.hosts.push({
        name,
        group,
        protocol: 'serial',
        host: port,
        serial: {
          baudRate: Number(v['Baud Rate']) || 9600,
          dataBits: ([5, 6, 7, 8].includes(Number(v['Data Bits'])) ? Number(v['Data Bits']) : 8) as 5 | 6 | 7 | 8,
          parity: (['none', 'odd', 'even', 'mark', 'space'] as const)[Number(v.Parity ?? 0)] ?? 'none',
          stopBits: v['Stop Bits'] === '2' ? 2 : v['Stop Bits'] === '1' ? 1.5 : 1,
          flowControl: v['CTS Flow'] === '1' ? 'rtscts' : v['XON Flow'] === '1' ? 'xonxoff' : 'none'
        },
        username: v.Username || undefined,
        source: 'securecrt'
      })
    return result
  }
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

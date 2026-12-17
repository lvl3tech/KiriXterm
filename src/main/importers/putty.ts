import type { ImportResult, Protocol } from '@shared/types'

/**
 * Parses a `reg export` of HKCU\Software\SimonTatham\PuTTY\Sessions
 * (also works for KiTTY, which uses the same value names).
 */
export function parsePuttyReg(text: string): ImportResult {
  const result: ImportResult = { source: 'putty', hosts: [], skipped: [] }
  const blocks = text.split(/\r?\n(?=\[)/)
  for (const block of blocks) {
    const head = /^\[HKEY_CURRENT_USER\\Software\\(?:SimonTatham\\PuTTY|9bis\.com\\KiTTY)\\Sessions\\([^\]]+)\]/.exec(block.trim())
    if (!head) continue
    const name = decodeURIComponent(head[1].replace(/%(?![0-9A-Fa-f]{2})/g, '%25'))
    if (name === 'Default Settings') continue
    const v = readValues(block)
    const proto = (v.Protocol ?? 'ssh').toLowerCase()
    const hostField = v.HostName ?? ''
    if (proto === 'serial') {
      const parity = (['none', 'odd', 'even', 'mark', 'space'] as const)[Number(v.SerialParity ?? 0)] ?? 'none'
      const flow = Number(v.SerialFlowControl ?? 1)
      result.hosts.push({
        name,
        protocol: 'serial',
        host: v.SerialLine,
        serial: {
          baudRate: Number(v.SerialSpeed) || 9600,
          dataBits: ([5, 6, 7, 8].includes(Number(v.SerialDataBits)) ? Number(v.SerialDataBits) : 8) as 5 | 6 | 7 | 8,
          parity,
          // PuTTY stores stop bits in halves: 2 = 1, 3 = 1.5, 4 = 2.
          stopBits: v.SerialStopHalfbits === '4' ? 2 : v.SerialStopHalfbits === '3' ? 1.5 : 1,
          flowControl: flow === 2 ? 'rtscts' : flow === 1 ? 'xonxoff' : 'none'
        },
        source: 'putty'
      })
      continue
    }
    if (!hostField) {
      result.skipped.push({ name, reason: 'No host name set' })
      continue
    }
    const protocol: Protocol | undefined = proto === 'ssh' ? 'ssh' : proto === 'telnet' ? 'telnet' : undefined
    if (!protocol) {
      result.skipped.push({ name, reason: `Protocol "${proto}" is not supported yet` })
      continue
    }
    // PuTTY allows "user@host" in the HostName field.
    const at = hostField.lastIndexOf('@')
    const username = v.UserName || (at > 0 ? hostField.slice(0, at) : undefined)
    const host = at > 0 ? hostField.slice(at + 1) : hostField
    const keyPath = v.PublicKeyFile || undefined
    result.hosts.push({
      name,
      protocol,
      host,
      port: v.PortNumber !== undefined ? Number(v.PortNumber) : protocol === 'ssh' ? 22 : 23,
      username,
      auth: keyPath ? 'key' : 'password',
      keyPath,
      source: 'putty'
    })
  }
  return result
}

function readValues(block: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of block.split(/\r?\n/)) {
    const m = /^"([^"]+)"=(.*)$/.exec(line.trim())
    if (!m) continue
    const [, key, raw] = m
    if (raw.startsWith('"')) out[key] = raw.slice(1, -1).replace(/\\\\/g, '\\').replace(/\\"/g, '"')
    else if (raw.startsWith('dword:')) out[key] = String(parseInt(raw.slice(6), 16))
  }
  return out
}

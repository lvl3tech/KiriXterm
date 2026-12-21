import type { ImportResult, Protocol } from '@shared/types'
import { parseIni } from './ini'

// MobaXterm session type codes (second #-field of a bookmark value).
const TYPES: Record<string, { protocol?: Protocol; label: string; port: number }> = {
  '0': { protocol: 'ssh', label: 'SSH', port: 22 },
  '1': { protocol: 'telnet', label: 'Telnet', port: 23 },
  '4': { label: 'RDP', port: 3389 }, // KiriXshell cannot open RDP, so it is listed as skipped rather than saved as a dead entry
  '5': { label: 'VNC', port: 5900 },
  '6': { label: 'FTP', port: 21 },
  '7': { protocol: 'ssh', label: 'SFTP (imported as SSH)', port: 22 }, // the file panel works on any SSH tab
  '8': { protocol: 'serial', label: 'Serial', port: 0 },
  '12': { protocol: 'ssh', label: 'Mosh (imported as SSH)', port: 22 }
}

const BAUDS = [300, 1200, 2400, 4800, 9600, 14400, 19200, 38400, 57600, 115200, 230400, 460800, 921600]

/**
 * Parses MobaXterm.ini or an exported .mxtsessions file.
 * Bookmarks live in [Bookmarks], [Bookmarks_1], ... with SubRep=<folder path>.
 * Each session line is: Name=#icon#type%host%port%user%...
 */
export function parseMobaXterm(text: string): ImportResult {
  const result: ImportResult = { source: 'mobaxterm', hosts: [], skipped: [] }
  for (const sec of parseIni(text)) {
    if (!/^Bookmarks(_\d+)?$/i.test(sec.name)) continue
    const group = sec.values.SubRep ? sec.values.SubRep.replace(/\\/g, ' / ') : undefined
    for (const [name, value] of Object.entries(sec.values)) {
      if (name === 'SubRep' || name === 'ImgNum') continue
      const m = /^#\d+#(\d+)%(.*)$/.exec(value)
      if (!m) continue
      const t = TYPES[m[1]]
      const parts = m[2].split('%')
      if (!t?.protocol) {
        result.skipped.push({ name, reason: `${t?.label ?? 'Session type ' + m[1]} is not supported yet` })
        continue
      }
      const [host, port, user] = parts
      if (t.protocol === 'serial') {
        // The port is saved with its description, like "COM3  (USB Serial Port (COM3))".
        const com = /COM\d+/i.exec(host ?? '')?.[0]?.toUpperCase() ?? host?.trim()
        const baud = Number(port)
        result.hosts.push({
          name,
          group,
          protocol: 'serial',
          host: com,
          serial: { baudRate: BAUDS.includes(baud) ? baud : 9600, dataBits: 8, parity: 'none', stopBits: 1, flowControl: 'none' },
          source: 'mobaxterm'
        })
        continue
      }
      if (!host) {
        result.skipped.push({ name, reason: 'No host name set' })
        continue
      }
      const keyPath = parts.find((p) => /\.(ppk|pem|key)$|[\\/]id_(rsa|ed25519|ecdsa|dsa)$/i.test(p))
      result.hosts.push({
        name,
        group,
        protocol: t.protocol,
        host,
        port: Number(port) || t.port,
        username: user || undefined,
        auth: keyPath ? 'key' : 'password',
        keyPath: keyPath?.replace(/^_ProfileDir_/, '%USERPROFILE%'),
        source: 'mobaxterm'
      })
    }
  }
  return result
}

import type { ImportResult } from '@shared/types'
import { parseIni } from './ini'

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** Parses WinSCP.ini, or a `reg export` of HKCU\Software\Martin Prikryl\WinSCP 2\Sessions. */
export function parseWinScp(text: string): ImportResult {
  const result: ImportResult = { source: 'winscp', hosts: [], skipped: [] }
  const sessions: { name: string; v: Record<string, string> }[] = []
  if (text.includes('Windows Registry Editor')) {
    for (const block of text.split(/\r?\n(?=\[)/)) {
      const head = /^\[HKEY_CURRENT_USER\\Software\\Martin Prikryl\\WinSCP 2\\Sessions\\([^\]]+)\]/.exec(block.trim())
      if (!head) continue
      const v: Record<string, string> = {}
      for (const l of block.split(/\r?\n/)) {
        const m = /^"([^"]+)"=(?:"(.*)"|dword:([0-9a-f]+))$/i.exec(l.trim())
        if (m) v[m[1]] = m[2] !== undefined ? m[2].replace(/\\\\/g, '\\') : String(parseInt(m[3], 16))
      }
      sessions.push({ name: head[1], v })
    }
  } else {
    for (const s of parseIni(text)) {
      const m = /^Sessions\\(.+)$/.exec(s.name)
      if (m) sessions.push({ name: m[1], v: s.values })
    }
  }
  for (const { name: rawName, v } of sessions) {
    const full = decode(rawName)
    if (full === 'Default Settings') continue
    const slash = full.lastIndexOf('/')
    const name = slash >= 0 ? full.slice(slash + 1) : full
    const group = slash >= 0 ? full.slice(0, slash).replace(/\//g, ' / ') : undefined
    if (!v.HostName) {
      result.skipped.push({ name, reason: 'No host name set' })
      continue
    }
    // FSProtocol: 0 SCP, 1/2 SFTP, 5 FTP, 6 WebDAV, 7 S3. Default is SFTP.
    const fs = v.FSProtocol ?? '2'
    if (!['0', '1', '2'].includes(fs)) {
      result.skipped.push({ name, reason: 'FTP, WebDAV and S3 sessions are not supported yet' })
      continue
    }
    const keyPath = v.PublicKeyFile ? decode(v.PublicKeyFile) : undefined
    result.hosts.push({
      name,
      group,
      protocol: 'ssh',
      host: decode(v.HostName),
      port: v.PortNumber ? Number(v.PortNumber) : 22,
      username: v.UserName ? decode(v.UserName) : undefined,
      auth: keyPath ? 'key' : 'password',
      keyPath,
      source: 'winscp'
    })
  }
  return result
}

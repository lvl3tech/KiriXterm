import type { ImportResult, Protocol } from '@shared/types'

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()]
  )

/** True when the text is a SuperPuTTY Sessions.xml (so a PuTTY import can hand it over). */
export function looksLikeSuperPutty(text: string): boolean {
  return /<ArrayOfSessionData[\s>]|<SessionData[\s>]/.test(text)
}

/**
 * Parses SuperPuTTY's Sessions.xml (File > Export in SuperPuTTY). Each session is
 * <SessionData SessionId="Folder/Sub/Name" SessionName="Name" Host=".." Port="22" Proto="SSH" Username=".." />.
 * The folders are the parts of SessionId before the last slash. SuperPuTTY never stores passwords.
 */
export function parseSuperPutty(text: string): ImportResult {
  const result: ImportResult = { source: 'superputty', hosts: [], skipped: [] }
  for (const tag of text.matchAll(/<SessionData\b([^>]*?)\/?>/g)) {
    const a: Record<string, string> = {}
    for (const m of tag[1].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[m[1]] = unescapeXml(m[2] ?? m[3] ?? '')
    const parts = (a.SessionId ?? '').split(/[\\/]/).filter(Boolean)
    const name = a.SessionName || parts[parts.length - 1] || a.Host || 'Session'
    const group = parts.length > 1 ? parts.slice(0, -1).join(' / ') : undefined
    const proto = (a.Proto ?? 'SSH').trim().toLowerCase()
    const host = (a.Host ?? '').trim()
    if (!host) {
      result.skipped.push({ name, reason: 'No host name set' })
      continue
    }
    // "-i key.ppk" and "-l user" in ExtraArgs are the ones worth keeping.
    const extra = a.ExtraArgs ?? ''
    const key = /(?:^|\s)-i\s+(?:"([^"]+)"|(\S+))/.exec(extra)
    const keyPath = key ? (key[1] ?? key[2]) : undefined
    const username = a.Username || /(?:^|\s)-l\s+(\S+)/.exec(extra)?.[1] || undefined
    if (proto === 'serial') {
      result.hosts.push({
        name,
        group,
        protocol: 'serial',
        host,
        serial: { baudRate: Number(a.Port) || 9600, dataBits: 8, parity: 'none', stopBits: 1, flowControl: 'none' },
        source: 'superputty'
      })
      continue
    }
    const protocol: Protocol | undefined = proto === 'ssh' || proto === 'ssh2' || proto === 'ssh1' ? 'ssh' : proto === 'telnet' ? 'telnet' : undefined
    if (!protocol) {
      result.skipped.push({ name, reason: `Protocol "${a.Proto ?? ''}" is not supported yet` })
      continue
    }
    result.hosts.push({
      name,
      group,
      protocol,
      host,
      port: Number(a.Port) || (protocol === 'ssh' ? 22 : 23),
      username,
      auth: keyPath ? 'key' : 'password',
      keyPath,
      source: 'superputty'
    })
  }
  return result
}

import { parse } from 'yaml'
import type { ImportResult } from '@shared/types'

interface TabbyProfile {
  type?: string
  name?: string
  group?: string
  color?: string
  options?: {
    host?: string
    port?: number
    user?: string
    auth?: string | null
    privateKeys?: string[]
    jumpHost?: string | null
    command?: string
    args?: string[]
  }
}

/** Parses Tabby's config.yaml (%APPDATA%\tabby\config.yaml). */
export function parseTabby(text: string): ImportResult {
  const result: ImportResult = { source: 'tabby', hosts: [], skipped: [] }
  const cfg = (parse(text) ?? {}) as { profiles?: TabbyProfile[]; groups?: { id: string; name: string }[] }
  const groupNames = new Map((cfg.groups ?? []).map((g) => [g.id, g.name]))
  for (const p of cfg.profiles ?? []) {
    const name = p.name ?? p.options?.host ?? 'Unnamed'
    const group = p.group ? groupNames.get(p.group) ?? p.group : undefined
    const o = p.options ?? {}
    if (p.type === 'ssh' || p.type === 'telnet') {
      if (!o.host) {
        result.skipped.push({ name, reason: 'No host name set' })
        continue
      }
      const key = o.privateKeys?.[0]?.replace(/^file:\/\//, '')
      result.hosts.push({
        name,
        group,
        color: p.color,
        protocol: p.type,
        host: o.host,
        port: o.port ?? (p.type === 'ssh' ? 22 : 23),
        username: o.user,
        auth: o.auth === 'publicKey' || key ? 'key' : o.auth === 'agent' ? 'agent' : o.auth === 'keyboardInteractive' ? 'interactive' : 'password',
        keyPath: key,
        source: 'tabby'
      })
    } else if (p.type === 'local' && o.command) {
      result.hosts.push({ name, group, protocol: 'local', shell: o.command, shellArgs: o.args, source: 'tabby' })
    } else {
      result.skipped.push({ name, reason: `Profile type "${p.type}" is not supported yet` })
    }
  }
  return result
}

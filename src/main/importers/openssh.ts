import type { ImportResult } from '@shared/types'

/**
 * Parses an OpenSSH client config (~/.ssh/config). Wildcard Host patterns are
 * treated as defaults and merged into concrete hosts, as ssh itself does
 * (first value wins). `includes` resolves Include directives to file text.
 */
export function parseOpenSsh(text: string, includes: (pattern: string) => string[] = () => []): ImportResult {
  const result: ImportResult = { source: 'openssh', hosts: [], skipped: [] }
  const blocks: { patterns: string[]; opts: Record<string, string> }[] = []
  let cur: { patterns: string[]; opts: Record<string, string> } = { patterns: ['*'], opts: {} }
  blocks.push(cur)

  const lines: string[] = []
  const expand = (t: string, depth: number) => {
    for (const l of t.split(/\r?\n/)) {
      const m = /^\s*Include\s+(.+)$/i.exec(l)
      if (m && depth < 5) for (const p of m[1].trim().split(/\s+/)) for (const inc of includes(p)) expand(inc, depth + 1)
      else lines.push(l)
    }
  }
  expand(text, 0)

  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim()
    if (!line) continue
    const m = /^(\S+)\s*=?\s*(.*)$/.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    const val = m[2].replace(/^"(.*)"$/, '$1')
    if (key === 'host') {
      cur = { patterns: val.split(/\s+/), opts: {} }
      blocks.push(cur)
    } else if (key === 'match') {
      cur = { patterns: [], opts: {} } // Match blocks are not evaluated
      blocks.push(cur)
    } else if (!(key in cur.opts)) {
      cur.opts[key] = val
    }
  }

  const isWild = (p: string) => /[*?!]/.test(p)
  const matches = (pattern: string, alias: string) =>
    new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(alias)

  for (const b of blocks) {
    for (const alias of b.patterns.filter((p) => !isWild(p))) {
      const opts: Record<string, string> = {}
      for (const other of blocks) {
        const applies =
          other === b ||
          (other.patterns.some((p) => !p.startsWith('!') && matches(p, alias)) &&
            !other.patterns.some((p) => p.startsWith('!') && matches(p.slice(1), alias)))
        if (!applies) continue
        for (const [k, v] of Object.entries(other.opts)) if (!(k in opts)) opts[k] = v
      }
      const keyPath = opts.identityfile
      result.hosts.push({
        name: alias,
        protocol: 'ssh',
        host: opts.hostname ?? alias,
        port: opts.port ? Number(opts.port) : 22,
        username: opts.user,
        auth: keyPath ? 'key' : 'agent',
        keyPath,
        jumpHost: opts.proxyjump,
        source: 'openssh'
      })
    }
  }
  return result
}

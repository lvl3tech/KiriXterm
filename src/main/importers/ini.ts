/** Minimal INI parser that keeps section order and tolerates duplicate keys (last wins). */
export function parseIni(text: string): { name: string; values: Record<string, string> }[] {
  const sections: { name: string; values: Record<string, string> }[] = []
  let cur = { name: '', values: {} as Record<string, string> }
  sections.push(cur)
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith(';')) continue
    const sec = /^\[(.*)\]$/.exec(line)
    if (sec) {
      cur = { name: sec[1], values: {} }
      sections.push(cur)
      continue
    }
    const eq = raw.indexOf('=')
    if (eq > 0) cur.values[raw.slice(0, eq).trim()] = raw.slice(eq + 1).trim()
  }
  return sections.filter((s) => s.name || Object.keys(s.values).length)
}

/** Decodes a file that may be UTF-16LE (regedit exports) or UTF-8. */
export function decodeText(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le')
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8')
  return buf.toString('utf8')
}

import { createWriteStream, mkdirSync, type WriteStream } from 'node:fs'
import { dirname, isAbsolute, join, normalize } from 'node:path'

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
export const stamp = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

/** Replaces %VAR% and a leading ~ in a folder path. */
export function expandPath(p: string, env: Record<string, string | undefined>, home: string): string {
  return p.trim().replace(/^~(?=$|[\\/])/, home).replace(/%([^%]+)%/g, (m, k: string) => {
    const key = Object.keys(env).find((x) => x.toLowerCase() === k.toLowerCase())
    return key ? (env[key] ?? m) : m
  })
}

/**
 * Builds a log file path from a pattern such as "{folder}/{host}_{date}_{time}.log".
 * Names are cleaned so they are valid on Windows, and the result can't climb out of the logs folder.
 */
export function logFilePath(
  baseDir: string,
  pattern: string,
  vars: { host: string; address?: string; folder?: string; protocol?: string },
  now = new Date()
): string {
  const clean = (s: string) => s.replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/\s+$/g, '').replace(/^\.+/, '_') || '_'
  const values: Record<string, string> = {
    host: vars.host,
    address: vars.address ?? '',
    // A host's folder path becomes subfolders, like "Team 2/Antioch HS 93".
    folder: vars.folder ?? '',
    protocol: vars.protocol ?? '',
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  }
  const filled = (pattern.trim() || '{host}_{date}_{time}.log').replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? values[k] : m))
  const parts = filled
    .split(/[\\/]+/)
    .map((x) => x.trim())
    .filter((x) => x && x !== '.' && x !== '..')
    .map(clean)
  if (!parts.length) parts.push('session.log')
  if (!/\.\w{1,5}$/.test(parts[parts.length - 1])) parts[parts.length - 1] += '.log'
  const full = normalize(join(baseDir, ...parts))
  return full
}

/**
 * Turns terminal output into readable lines: drops escape codes (colors, cursor moves), applies
 * backspaces, and joins CR LF. Calls onLine for each finished line.
 */
export function makePlainText(onLine: (line: string) => void) {
  // The current line as cells plus a cursor, so CR, backspace and erase work like on screen.
  // That keeps pager prompts ("--More--", "-- MORE --, next page: Space") out of the log once erased.
  let cells: string[] = []
  let col = 0
  let carry = ''
  const flush = () => {
    onLine(cells.join('').replace(/\s+$/, ''))
    cells = []
    col = 0
  }
  const esc = /\x1b(?:\[([0-?]*)[ -/]*([@-~])|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()][0-9A-Za-z]|[@-Z\\-_=>])/y
  return {
    write(chunk: string) {
      let s = carry + chunk
      carry = ''
      // Keep an escape sequence cut off at the end of the chunk for next time.
      const cut = /\x1b(?:\[[0-?]*[ -/]*|\][^\x07\x1b]*(?:\x1b)?|[()])?$/.exec(s)
      if (cut) {
        carry = cut[0]
        s = s.slice(0, cut.index)
      }
      for (let i = 0; i < s.length; i++) {
        const c = s[i]
        if (c === '\x1b') {
          esc.lastIndex = i
          const m = esc.exec(s)
          if (!m) continue
          i = esc.lastIndex - 1
          const [, params, final] = m
          if (final === 'K') {
            // Erase in line: 0 = to the end, 1 = to the start, 2 = all.
            if (params === '2') cells = []
            else if (params === '1') for (let k = 0; k <= col && k < cells.length; k++) cells[k] = ' '
            else cells.length = Math.min(cells.length, col)
          } else if (final === 'G' || (final === 'H' && !params)) col = Math.max(0, Number(params || 1) - 1)
          else if (final === 'D') col = Math.max(0, col - Number(params || 1))
          else if (final === 'C') col += Number(params || 1)
          continue
        }
        if (c === '\n') flush()
        else if (c === '\r') col = 0
        else if (c === '\b') col = Math.max(0, col - 1)
        else if (c === '\t' || c >= ' ') {
          while (cells.length < col) cells.push(' ')
          cells[col++] = c
        }
      }
    },
    /** The unfinished last line, for when the log closes. */
    end() {
      if (cells.length) flush()
    }
  }
}

export interface LogOptions {
  timestamps: boolean
  raw: boolean
}

/** One open session log. Plain logs are line-based with an optional timestamp per line. */
export class SessionLog {
  private out: WriteStream
  private plain?: ReturnType<typeof makePlainText>

  constructor(
    readonly path: string,
    private opts: LogOptions,
    header: string
  ) {
    if (!isAbsolute(path)) throw new Error('Log path must be absolute')
    mkdirSync(dirname(path), { recursive: true })
    this.out = createWriteStream(path, { flags: 'a' })
    this.out.on('error', () => {})
    this.out.write(`===== ${header} · started ${stamp(new Date())} =====\r\n`)
    if (!opts.raw)
      this.plain = makePlainText((l) => this.out.write((this.opts.timestamps ? `[${stamp(new Date())}] ` : '') + l + '\r\n'))
  }

  write(text: string) {
    if (this.plain) this.plain.write(text)
    else this.out.write(text)
  }

  close(reason = 'stopped') {
    this.plain?.end()
    this.out.end(`\r\n===== ${reason} ${stamp(new Date())} =====\r\n`)
  }
}

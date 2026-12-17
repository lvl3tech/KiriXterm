/**
 * Keyword highlighting for terminal output, like SecureCRT's keyword highlighting and MobaXterm's
 * syntax highlighting. Colors are ANSI colors, so they follow the terminal theme.
 */

export type HighlightColor = 'red' | 'green' | 'yellow' | 'blue' | 'magenta' | 'cyan'

export interface HighlightRule {
  /** Words, or a regular expression when `regex` is set. */
  text: string
  color: HighlightColor
  regex?: boolean
  caseSensitive?: boolean
  bold?: boolean
}

export interface HighlightSet {
  id: string
  name: string
  description: string
  rules: HighlightRule[]
}

const r = (text: string, color: HighlightColor, bold = false): HighlightRule => ({ text, color, regex: true, bold })

/** Built-in rule sets. Order matters: earlier rules win where two match the same text. */
export const HIGHLIGHT_SETS: HighlightSet[] = [
  {
    id: 'aruba',
    name: 'Aruba (AOS-CX and AOS-S)',
    description: 'Port and link states, STP, loop protect, PoE faults and AOS-S event log levels.',
    rules: [
      // AOS-S event log: "W 12/17/26 10:02:11 00076 ports: port 1/1 is now off-line"
      r('^\\s*[EC] \\d\\d/\\d\\d/\\d\\d \\d\\d:\\d\\d:\\d\\d.*$', 'red'),
      r('^\\s*[WM] \\d\\d/\\d\\d/\\d\\d \\d\\d:\\d\\d:\\d\\d.*$', 'yellow'),
      r('\\b(?:off-line|err-?disabled|loop[- ]?protect(?:ed)?|loop detected|blocking|blocked|BPDU (?:guard|filter)|disabled by \\S+|PoE (?:fault|denied)|over[- ]?current|link flap(?:ping)?|port[- ]security violation|Intrusion)\\b', 'red', true),
      r('\\b(?:Administratively down|Waiting for link|Admin down|Not Present|No Link|Learning|Listening)\\b', 'yellow'),
      r('\\b(?:on-line|Forwarding|Delivering|Searching)\\b', 'green'),
      // AOS-CX log severities
      r('\\b(?:LOG_ERR|LOG_CRIT|LOG_ALERT|LOG_EMERG|ERR|CRIT)\\|', 'red'),
      r('\\b(?:LOG_WARN|WARN)\\|', 'yellow')
    ]
  },
  {
    id: 'cisco',
    name: 'Cisco (IOS, IOS-XE, NX-OS)',
    description: 'Syslog severities, interface and line protocol states, err-disabled, errors counters.',
    rules: [
      // %LINK-3-UPDOWN: severity 0 to 3 red, 4 yellow
      r('%[A-Z0-9_]+-[0-3]-[A-Z0-9_]+', 'red', true),
      r('%[A-Z0-9_]+-4-[A-Z0-9_]+', 'yellow', true),
      r('%[A-Z0-9_]+-5-[A-Z0-9_]+', 'cyan'),
      r('\\b(?:err-disabled|errdisable|line protocol is down|is down|BLK|Bkn|bpduguard|Invalid input detected|Authorization failed|Authentication failed|% Bad (?:passwords?|secrets?))\\b', 'red', true),
      r('\\b(?:administratively down|notconnect|disabled|suspended|inactive|% Incomplete command|% Ambiguous command)\\b', 'yellow'),
      r('\\b(?:line protocol is up|is up|connected|FWD)\\b', 'green'),
      // Non-zero error counters: "12 input errors, 3 CRC"
      r('\\b[1-9]\\d* (?:input errors|output errors|CRC|runts|giants|collisions|late collision|interface resets|drops|output drops)\\b', 'red')
    ]
  },
  {
    id: 'common',
    name: 'Common',
    description: 'Up/down words, errors and failures, IP and MAC addresses.',
    rules: [
      r('\\b(?:down|failed|failure|fail|error|errors|critical|fatal|denied|refused|unreachable|timed? ?out|offline|lost)\\b', 'red'),
      r('\\b(?:warning|warn|degraded|retry|retrying|standby)\\b', 'yellow'),
      r('\\b(?:up|ok|success|successful|online|established)\\b', 'green'),
      // IPv4 with optional /prefix
      r('\\b(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)(?:/\\d{1,2})?\\b', 'cyan'),
      // MAC addresses: aa:bb:cc:dd:ee:ff, aabb.ccdd.eeff (Cisco), aabbcc-ddeeff (Aruba AOS-S)
      r('\\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\\b|\\b[0-9a-f]{4}\\.[0-9a-f]{4}\\.[0-9a-f]{4}\\b|\\b[0-9a-f]{6}-[0-9a-f]{6}\\b', 'magenta')
    ]
  }
]

const SGR: Record<HighlightColor, number> = { red: 31, green: 32, yellow: 33, blue: 34, magenta: 35, cyan: 36 }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface Compiled {
  re: RegExp
  /** For each rule: the capture group index that marks it, and its color codes. */
  groups: { index: number; open: string }[]
}

/**
 * Builds one regular expression from all rules. Built-in rules are matched case-insensitively,
 * except where a rule says otherwise; your own rules follow their own case setting.
 */
export function compileRules(rules: HighlightRule[]): Compiled | undefined {
  const parts: string[] = []
  const groups: Compiled['groups'] = []
  let index = 1
  for (const rule of rules) {
    const text = rule.text.trim()
    if (!text) continue
    let src = rule.regex ? text : `\\b${escapeRe(text)}\\b`
    // Allow \b only next to word characters, so "% Incomplete" or "ip:" still match.
    if (!rule.regex) src = src.replace(/^\\b(?=\W)/, '').replace(/(\W)\\b$/, '$1')
    try {
      new RegExp(src)
    } catch {
      continue // A broken custom pattern is skipped, never fatal.
    }
    const inner = new RegExp(src + '|').exec('')!.length - 1
    // Case-insensitive per rule: emulate with an inline (?i:) group where supported, else lowercase both sides.
    parts.push(rule.caseSensitive ? `(${src})` : `(${caseless(src)})`)
    groups.push({ index, open: `\x1b[${rule.bold ? '1;' : ''}${SGR[rule.color] ?? 33}m` })
    index += 1 + inner
  }
  if (!parts.length) return undefined
  return { re: new RegExp(parts.join('|'), 'gm'), groups }
}

/** Turns letters into [aA] classes so one regex can mix case-sensitive and case-insensitive rules. */
export function caseless(src: string): string {
  let out = ''
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '\\') {
      // Keep escapes as they are (\b, \d, \S, \x1b, ...).
      const n = src[i + 1] === 'x' ? 3 : src[i + 1] === 'u' ? 5 : 1
      out += src.slice(i, i + 1 + n)
      i += n
      continue
    }
    if (c === '[') {
      // A character class: add the other case of every unescaped letter, ranges included ([a-f] -> [a-fA-F]).
      let j = i + 1
      let body = ''
      while (j < src.length && src[j] !== ']') {
        if (src[j] === '\\') {
          body += src.slice(j, j + 2)
          j += 2
        } else body += src[j++]
      }
      out += '[' + body + otherCase(body) + ']'
      i = j
      continue
    }
    const lo = c.toLowerCase()
    const up = c.toUpperCase()
    out += lo !== up ? `[${lo}${up}]` : c
  }
  return out
}

/** The other-case twins of the letters and letter ranges in a character class body. */
function otherCase(body: string): string {
  let extra = ''
  let i = body[0] === '^' ? 1 : 0
  const flip = (c: string) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())
  const isLetter = (c?: string) => !!c && /[A-Za-z]/.test(c)
  while (i < body.length) {
    if (body[i] === '\\') {
      i += 2
      continue
    }
    const a = body[i]
    if (body[i + 1] === '-' && body[i + 2] && body[i + 2] !== '\\') {
      const b = body[i + 2]
      if (isLetter(a) && isLetter(b)) extra += flip(a) + '-' + flip(b)
      i += 3
      continue
    }
    if (isLetter(a)) extra += flip(a)
    i++
  }
  return extra
}

/** Colors matches in plain text. Escape sequences are never touched. */
export function highlightText(text: string, c: Compiled | undefined): string {
  if (!c || !text) return text
  // Split into escape sequences and plain runs; only plain runs are searched.
  const esc = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g
  let out = ''
  let last = 0
  let m: RegExpExecArray | null
  const plain = (s: string) => {
    c.re.lastIndex = 0
    return s.replace(c.re, (...args) => {
      const match = args[0] as string
      if (!match) return match
      const g = c.groups.find((x) => args[x.index] !== undefined)
      return g ? `${g.open}${match}\x1b[22;39m` : match
    })
  }
  while ((m = esc.exec(text))) {
    out += plain(text.slice(last, m.index)) + m[0]
    last = m.index + m[0].length
  }
  return out + plain(text.slice(last))
}

/**
 * Highlights a stream of output chunks. Whole lines are colored at once; a trailing partial line
 * waits briefly in case the rest of a word is on its way (serial consoles send a few bytes at a time).
 */
export function makeHighlighter(c: Compiled | undefined, write: (s: string) => void, waitMs = 25) {
  let pending = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    timer = undefined
    if (pending) write(highlightText(pending, c))
    pending = ''
  }
  return {
    push(chunk: string) {
      if (!c) return write(chunk)
      pending += chunk
      const nl = pending.lastIndexOf('\n')
      if (nl >= 0) {
        write(highlightText(pending.slice(0, nl + 1), c))
        pending = pending.slice(nl + 1)
      }
      if (timer) clearTimeout(timer)
      // Don't hold the screen back: a long partial line or an escape-heavy redraw goes out now.
      if (pending.length > 2000) flush()
      else if (pending) timer = setTimeout(flush, waitMs)
    },
    flush,
    dispose() {
      if (timer) clearTimeout(timer)
      flush()
    }
  }
}

/** The rules a tab uses: its rule sets in order, then your own words first of all. */
export function rulesFor(setIds: string[], custom: HighlightRule[]): HighlightRule[] {
  const sets = setIds.map((id) => HIGHLIGHT_SETS.find((s) => s.id === id)).filter(Boolean) as HighlightSet[]
  return [...custom, ...sets.flatMap((s) => s.rules)]
}

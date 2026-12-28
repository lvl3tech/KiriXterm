/**
 * Snippets: saved text (often a few CLI lines) sent to one or many tabs. A snippet can show as a
 * button in the button bar, for every host or only for hosts in one folder (and its subfolders).
 *
 * Variables are written {{name}} or {{name:default}}. host, address, user, folder, protocol, date
 * and time are filled in for each tab; any other name is asked for once before sending.
 */
export type SnippetPlatform = 'aos-switch' | 'aos-cx' | 'arubaos-8'

export interface Snippet {
  id: string
  name: string
  text: string
  platform?: SnippetPlatform
  /** Show in the button bar. */
  button?: boolean
  /** Only for hosts in this folder (and the folders inside it). Empty means everywhere. */
  folderId?: string
  /** Press Enter after the last line. */
  enter?: boolean
  color?: string
  /** A multi-line script (Aruba CX config, for example), listed by the script shortcut. */
  script?: boolean
  /** What the script does, shown in the picker and the confirm step. */
  description?: string
  /** Show the filled-in lines and ask before anything is sent. */
  confirm?: boolean
  /** Pause after each line, in ms. Never shorter than the host's own paste pause. */
  lineDelayMs?: number
}

export interface SnippetContext {
  host?: string
  address?: string
  user?: string
  folder?: string
  protocol?: string
}

export const BUILTIN_VARS = ['host', 'address', 'user', 'folder', 'protocol', 'date', 'time'] as const

const VAR = /\{\{\s*([A-Za-z_][\w-]*)\s*(?::([^}]*))?\}\}/g

/** The variables the user has to fill in, with their defaults, in order of first use. */
export function askedVars(text: string): { name: string; def: string }[] {
  const out: { name: string; def: string }[] = []
  for (const m of text.matchAll(VAR)) {
    const name = m[1]
    if ((BUILTIN_VARS as readonly string[]).includes(name.toLowerCase())) continue
    if (!out.some((v) => v.name === name)) out.push({ name, def: (m[2] ?? '').trim() })
  }
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Fills in variables. Built-ins come from ctx; the rest from answers (else their default). */
export function fillSnippet(text: string, ctx: SnippetContext, answers: Record<string, string> = {}, now = new Date()): string {
  const builtins: Record<string, string> = {
    host: ctx.host ?? '',
    address: ctx.address ?? '',
    user: ctx.user ?? '',
    folder: ctx.folder ?? '',
    protocol: ctx.protocol ?? '',
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  }
  return text.replace(VAR, (_m, name: string, def?: string) => {
    const b = builtins[name.toLowerCase()]
    if (b !== undefined) return b
    return answers[name] ?? (def ?? '').trim()
  })
}

/**
 * Turns snippet or composed text into what a terminal expects: lines end with CR. A trailing
 * newline, or `enter`, presses Enter after the last line.
 */
export function toKeystrokes(text: string, enter = false): string {
  const t = text.replace(/\r\n?/g, '\n')
  const ends = t.endsWith('\n')
  const body = (ends ? t.slice(0, -1) : t).replace(/\n/g, '\r')
  return body + (ends || enter ? '\r' : '')
}

/** Snippets for the button bar of a host whose folder path (outermost first) is given. */
export function buttonsFor(snippets: Snippet[], folderIds: string[]): Snippet[] {
  return snippets.filter((s) => s.button && (!s.folderId || folderIds.includes(s.folderId)))
}

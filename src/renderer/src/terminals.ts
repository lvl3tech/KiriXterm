import type { Terminal } from '@xterm/xterm'

/** Live xterm instances by tab id, so the AI panel can read output and insert commands. */
export const terminals = new Map<
  string,
  {
    term: Terminal
    sessionId?: string
    paste?: (text: string) => void
    serialize?: () => string
    /** Types the host's enable password (it never reaches this window). */
    sendEnable?: () => void
    /** Serial: sends a break. */
    sendBreak?: () => void
  }
>()

/** Tabs moving to another window: closing them here must not end their session. */
export const handedOff = new Set<string>()

export function readContext(tabId: string | undefined, lines = 60): string {
  const t = tabId ? terminals.get(tabId) : undefined
  if (!t) return ''
  const sel = t.term.getSelection()
  if (sel.trim()) return sel
  const buf = t.term.buffer.active
  const end = buf.baseY + buf.cursorY
  const out: string[] = []
  for (let i = Math.max(0, end - lines); i <= end; i++) out.push(buf.getLine(i)?.translateToString(true) ?? '')
  return out.join('\n').trimEnd()
}

/** Types text into the terminal without pressing Enter: the user reviews and runs it. */
export function insertIntoTerminal(tabId: string | undefined, text: string) {
  const t = tabId ? terminals.get(tabId) : undefined
  if (!t?.sessionId) return false
  window.kiri.session.write(t.sessionId, text.replace(/\r?\n$/, '').replace(/\r?\n/g, '\r'))
  t.term.focus()
  return true
}

/**
 * Send to many. targets are tab ids. While mirror is on, every key typed in one of those tabs
 * also goes to the others.
 */
export const broadcast = {
  mirror: false,
  targets: new Set<string>()
}

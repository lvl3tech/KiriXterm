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
    /** Opens the host again if its connection has ended. */
    reconnect?: () => void
    /** Serial: sends a break. */
    sendBreak?: () => void
    /** Starts or stops the session log. */
    toggleLog?: () => void
    /** Opens the find bar. */
    openFind?: () => void
    /** Opens the snippet picker for this tab. */
    openSnippets?: () => void
  }
>()

/**
 * Live mirror ("send keystrokes to many"): while on, typing in any target tab is also sent to the
 * other targets. Off by default, and the command bar shows a warning while it is on.
 */
export const mirror = { on: false, targets: new Set<string>() }

/** Sends text to a tab's session, paced by the host's paste delays. */
export function sendToTab(tabId: string, text: string): Promise<void> {
  const t = terminals.get(tabId)
  if (!t?.sessionId) return Promise.reject(new Error('Not connected'))
  return window.kiri.session.sendText(t.sessionId, text)
}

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

/** Asks the AI chat about a tab's selection or recent output (the AI panel opens and sends it). */
export function askAiAbout(tabId: string | undefined, label: string, lines = 60) {
  const out = readContext(tabId, lines)
  if (!out.trim()) return false
  const prompt = `Explain this output from ${label}. Point out errors, interfaces or neighbors that are down, and anything unusual. If something needs checking, suggest the next command (don't run anything).`
  window.dispatchEvent(new CustomEvent('kiri:ask', { detail: { prompt, output: out, tabId } }))
  return true
}

/** Types text into the terminal without pressing Enter: the user reviews and runs it. */
export function insertIntoTerminal(tabId: string | undefined, text: string) {
  const t = tabId ? terminals.get(tabId) : undefined
  if (!t?.sessionId) return false
  window.kiri.session.write(t.sessionId, text.replace(/\r?\n$/, '').replace(/\r?\n/g, '\r'))
  t.term.focus()
  return true
}

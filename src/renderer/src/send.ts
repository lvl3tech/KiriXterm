import { terminals } from './terminals'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Types lines into a session one at a time. A line that is only {wait N} pauses N seconds.
 * Used for paced pastes, the button bar and Send to many.
 */
export async function sendLines(
  sessionId: string,
  text: string,
  opts: { enter: boolean; lineDelayMs: number; signal?: { cancelled: boolean } }
) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (opts.signal?.cancelled) return
    const wait = /^\s*\{wait\s+(\d+(?:\.\d+)?)\}\s*$/i.exec(lines[i])
    if (wait) {
      await sleep(Math.min(600, Number(wait[1])) * 1000)
      continue
    }
    const last = i === lines.length - 1
    window.kiri.session.write(sessionId, lines[i] + (opts.enter || !last ? '\r' : ''))
    if (!last && opts.lineDelayMs > 0) await sleep(opts.lineDelayMs)
  }
}

/** Sends to several tabs at once; returns how many tabs it reached. */
export async function sendToTabs(tabIds: string[], text: string, opts: { enter: boolean; lineDelayMs: number }) {
  const targets = tabIds.map((id) => terminals.get(id)?.sessionId).filter((s): s is string => !!s)
  await Promise.all(targets.map((sid) => sendLines(sid, text, opts)))
  return targets.length
}

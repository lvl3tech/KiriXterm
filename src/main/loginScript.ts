import { parseScript } from '@shared/loginScript'

export interface ScriptIo {
  write(text: string): void
  /** Subscribe to what the device prints; returns an unsubscribe. */
  onData(cb: (d: string) => void): () => void
  /** Types the enable password; returns an error message if there is none. */
  sendEnable(): string | undefined
  /** Shown in the terminal, dimmed. */
  note(text: string): void
  isOpen(): boolean
}

const strip = (s: string) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')

/** Runs a login script against a live session. Stops quietly if the session ends. */
export async function runLoginScript(src: string, io: ScriptIo, expectTimeoutMs = 30000) {
  const { steps, errors } = parseScript(src)
  if (errors.length) return io.note(`Login script not run: ${errors[0]}`)
  let seen = ''
  const off = io.onData((d) => {
    seen = (seen + strip(d)).slice(-8192)
  })
  try {
    for (const step of steps) {
      if (!io.isOpen()) return
      if (step.op === 'expect') {
        const start = Date.now()
        while (!seen.includes(step.text)) {
          if (!io.isOpen()) return
          if (Date.now() - start > expectTimeoutMs) return io.note(`Login script stopped at line ${step.line}: “${step.text}” did not appear within ${expectTimeoutMs / 1000} s.`)
          await new Promise((r) => setTimeout(r, 50))
        }
        // Later expects only look at output that came after this match.
        seen = seen.slice(seen.indexOf(step.text) + step.text.length)
      } else if (step.op === 'send') io.write(step.text + (step.enter ? '\r' : ''))
      else if (step.op === 'wait') await new Promise((r) => setTimeout(r, step.seconds * 1000))
      else if (step.op === 'enable') {
        const err = io.sendEnable()
        if (err) return io.note(`Login script stopped at line ${step.line}: ${err}`)
      }
    }
  } finally {
    off()
  }
}

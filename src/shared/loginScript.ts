/**
 * Login scripts run once a connection is up, like SecureCRT's logon actions:
 *
 *   expect Username:     wait until this text appears (30 seconds at most)
 *   send admin           type this and press Enter
 *   type terminal len 0  type this without pressing Enter
 *   wait 2               pause 2 seconds
 *   enable               type the enable password (as Ctrl+Shift+E does)
 *   # a comment
 */

export type ScriptStep =
  | { op: 'expect'; text: string; line: number }
  | { op: 'send'; text: string; enter: boolean; line: number }
  | { op: 'wait'; seconds: number; line: number }
  | { op: 'enable'; line: number }

export function parseScript(src: string): { steps: ScriptStep[]; errors: string[] } {
  const steps: ScriptStep[] = []
  const errors: string[] = []
  src.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1
    const s = raw.replace(/^\s+/, '')
    if (!s || s.startsWith('#')) return
    const m = /^(\S+)(?:\s(.*))?$/.exec(s)!
    const op = m[1].toLowerCase()
    const arg = m[2] ?? ''
    if (op === 'expect') {
      if (!arg.trim()) errors.push(`Line ${line}: expect needs the text to wait for.`)
      else steps.push({ op, text: arg.trim(), line })
    } else if (op === 'send' || op === 'type') steps.push({ op: 'send', text: arg, enter: op === 'send', line })
    else if (op === 'wait') {
      const n = Number(arg)
      if (!(n >= 0 && n <= 600)) errors.push(`Line ${line}: wait needs a number of seconds (0 to 600).`)
      else steps.push({ op, seconds: n, line })
    } else if (op === 'enable') steps.push({ op, line })
    else errors.push(`Line ${line}: “${m[1]}” is not a script command. Use expect, send, type, wait or enable.`)
  })
  return { steps, errors }
}

import { AI_INTEGRATIONS_ENABLED } from './features'

/** Keyboard shortcuts the user can change in Settings, Keyboard. */
export interface ShortcutAction {
  id: string
  label: string
  /** Default combo, like "Ctrl+Shift+E". */
  key: string
  /** app: anywhere in the window. terminal: only while a terminal has focus. global: from any app (registered with Windows). */
  scope: 'app' | 'terminal' | 'global'
}

const ALL_SHORTCUTS: ShortcutAction[] = [
  { id: 'showHide', label: 'Show or hide KiriXterm (from any app)', key: '', scope: 'global' },
  { id: 'palette', label: 'Connect to a host or open a shell', key: 'Ctrl+K', scope: 'app' },
  { id: 'settings', label: 'Open Settings', key: 'Ctrl+,', scope: 'app' },
  { id: 'newShell', label: 'New local shell', key: 'Ctrl+Shift+T', scope: 'app' },
  { id: 'closeTab', label: 'Close tab', key: 'Ctrl+Shift+W', scope: 'app' },
  { id: 'nextTab', label: 'Next tab', key: 'Ctrl+Tab', scope: 'app' },
  { id: 'prevTab', label: 'Previous tab', key: 'Ctrl+Shift+Tab', scope: 'app' },
  { id: 'split', label: 'Split right', key: 'Ctrl+Shift+D', scope: 'app' },
  { id: 'ai', label: 'Show or hide the AI panel', key: 'Ctrl+Shift+A', scope: 'app' },
  { id: 'sftp', label: 'Show or hide the file browser', key: 'Ctrl+Shift+F', scope: 'app' },
  { id: 'askAi', label: 'Ask AI about the selection or recent output', key: 'Ctrl+Shift+X', scope: 'app' },
  { id: 'lockNow', label: 'Lock KiriXterm now', key: 'Ctrl+Alt+L', scope: 'app' },
  { id: 'commandBar', label: 'Send to many tabs (command bar)', key: 'Ctrl+Shift+M', scope: 'app' },
  { id: 'enable', label: 'Type the enable password', key: 'Ctrl+Shift+E', scope: 'terminal' },
  { id: 'break', label: 'Send a serial break', key: 'Ctrl+Shift+B', scope: 'terminal' },
  { id: 'log', label: 'Start or stop the session log', key: 'Ctrl+Shift+L', scope: 'terminal' },
  { id: 'find', label: 'Find in the scrollback', key: 'Ctrl+Shift+H', scope: 'terminal' },
  { id: 'snippets', label: 'Run a snippet', key: 'Ctrl+Shift+S', scope: 'terminal' }
]

export const SHORTCUTS = ALL_SHORTCUTS.filter((action) => AI_INTEGRATIONS_ENABLED || (action.id !== 'ai' && action.id !== 'askAi'))

const NAMED: Record<string, string> = { ' ': 'Space', escape: 'Esc', arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right' }

/** The combo a key press makes, like "Ctrl+Shift+E", or undefined for a lone modifier. */
export function comboOf(e: { key: string; code?: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey?: boolean }): string | undefined {
  const k = e.key
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(k)) return
  let name: string
  // With Shift held, e.key is the shifted character ("!" for 1); use the physical key instead.
  if (e.code && /^Key[A-Z]$/.test(e.code)) name = e.code.slice(3)
  else if (e.code && /^Digit\d$/.test(e.code)) name = e.code.slice(5)
  else if (/^F\d{1,2}$/.test(k)) name = k
  else name = NAMED[k.toLowerCase()] ?? (k.length === 1 ? k.toUpperCase() : k)
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win', name].filter(Boolean).join('+')
}

/** The combo for an action, taking the user's changes into account. Empty means turned off. */
export function keyFor(id: string, custom: Record<string, string> | undefined): string {
  return custom?.[id] ?? SHORTCUTS.find((s) => s.id === id)?.key ?? ''
}

/** Which action a key press triggers in a scope, if any. */
export function actionFor(
  e: Parameters<typeof comboOf>[0],
  custom: Record<string, string> | undefined,
  scope: ShortcutAction['scope']
): string | undefined {
  const c = comboOf(e)
  if (!c) return
  return SHORTCUTS.find((s) => s.scope === scope && keyFor(s.id, custom).toLowerCase() === c.toLowerCase())?.id
}

/** Actions that share a combo with another one. */
export function conflicts(custom: Record<string, string> | undefined): Set<string> {
  const seen = new Map<string, string>()
  const out = new Set<string>()
  for (const s of SHORTCUTS) {
    const k = keyFor(s.id, custom).toLowerCase()
    if (!k) continue
    const other = seen.get(k)
    if (other) {
      out.add(other)
      out.add(s.id)
    } else seen.set(k, s.id)
  }
  return out
}

/** True while Settings is recording a new shortcut, so the old one doesn't fire. */
export const keyCapture = { active: false }

/** "Ctrl+Shift+`" → an Electron accelerator ("Control+Shift+`"). */
export function toAccelerator(combo: string): string {
  return combo
    .replace(/\+\+$/, '+Plus')
    .split('+')
    .map((p, i, all) => (i < all.length - 1 ? ({ Ctrl: 'Control', Win: 'Super' } as Record<string, string>)[p] ?? p : p === 'Esc' ? 'Escape' : p))
    .join('+')
}

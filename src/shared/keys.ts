/** Keyboard shortcuts the user can change in Settings › Keyboard shortcuts. */

export interface ShortcutAction {
  id: string
  label: string
  def: string
  group: 'App' | 'Tabs' | 'Terminal'
}

export const ACTIONS: ShortcutAction[] = [
  { id: 'palette', label: 'Quick connect', def: 'Ctrl+K', group: 'App' },
  { id: 'settings', label: 'Open settings', def: 'Ctrl+,', group: 'App' },
  { id: 'ai', label: 'Show or hide the AI panel', def: 'Ctrl+Shift+A', group: 'App' },
  { id: 'sftp', label: 'Show or hide the file browser', def: 'Ctrl+Shift+F', group: 'App' },
  { id: 'broadcast', label: 'Send to many', def: 'Ctrl+Shift+M', group: 'App' },
  { id: 'buttonBar', label: 'Show or hide the button bar', def: 'Ctrl+Shift+U', group: 'App' },
  { id: 'newShell', label: 'New local shell tab', def: 'Ctrl+Shift+T', group: 'Tabs' },
  { id: 'closeTab', label: 'Close tab', def: 'Ctrl+Shift+W', group: 'Tabs' },
  { id: 'split', label: 'Split right', def: 'Ctrl+Shift+D', group: 'Tabs' },
  { id: 'nextTab', label: 'Next tab', def: 'Ctrl+Tab', group: 'Tabs' },
  { id: 'prevTab', label: 'Previous tab', def: 'Ctrl+Shift+Tab', group: 'Tabs' },
  { id: 'detachTab', label: 'Move tab to a new window', def: '', group: 'Tabs' },
  { id: 'sendEnable', label: 'Type the enable password', def: 'Ctrl+Shift+E', group: 'Terminal' },
  { id: 'sendBreak', label: 'Send a serial break', def: 'Ctrl+Shift+B', group: 'Terminal' }
]

const NAMES: Record<string, string> = { ' ': 'Space', Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' }

/** "Ctrl+Shift+K" for a key event, or undefined for a lone modifier. */
export function comboOf(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>): string | undefined {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return undefined
  // Use the physical key for letters and digits, so Shift+1 stays "1" and layouts agree.
  let key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : NAMES[e.key] ?? e.key
  if (key.length === 1) key = key.toUpperCase()
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win', key].filter(Boolean).join('+')
}

/** The combo bound to an action, after the user's changes. '' means none. */
export function bindingOf(shortcuts: Record<string, string> | undefined, id: string): string {
  const own = shortcuts?.[id]
  return own !== undefined ? own : ACTIONS.find((a) => a.id === id)?.def ?? ''
}

/** Which action a key press triggers, if any. */
export function actionFor(shortcuts: Record<string, string> | undefined, e: Parameters<typeof comboOf>[0]): string | undefined {
  const c = comboOf(e)
  if (!c) return undefined
  return ACTIONS.find((a) => bindingOf(shortcuts, a.id) === c)?.id
}

/** Combos used by more than one action. */
export function conflicts(shortcuts: Record<string, string> | undefined): Map<string, string[]> {
  const by = new Map<string, string[]>()
  for (const a of ACTIONS) {
    const c = bindingOf(shortcuts, a.id)
    if (c) by.set(c, [...(by.get(c) ?? []), a.id])
  }
  return new Map([...by].filter(([, ids]) => ids.length > 1))
}

/** Combos the terminal must keep: the shell needs these. */
export const RESERVED = new Set(['Ctrl+C', 'Ctrl+D', 'Ctrl+Z', 'Ctrl+A', 'Ctrl+E', 'Ctrl+R', 'Ctrl+L', 'Ctrl+U', 'Ctrl+W', 'Tab', 'Enter', 'Backspace', 'Esc'])

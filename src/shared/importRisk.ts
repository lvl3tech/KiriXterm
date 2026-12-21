import type { Host } from './types'

/**
 * Things in an imported host that do more than "connect to a server", so the import preview can show
 * them before anything is saved: a local program to run, text sent after login, or a proxy that
 * every byte goes through. A shared file (Tabby, .kirixshell) can carry any of these.
 */
export function importRisks(h: Omit<Host, 'id'>): string[] {
  const out: string[] = []
  if (h.protocol === 'local' || h.shell) out.push(`Runs a program on this PC: ${[h.shell, ...(h.shellArgs ?? [])].filter(Boolean).join(' ') || '(unnamed)'}`)
  if (h.loginScript?.trim()) out.push('Sends a login script (text typed for you after connecting)')
  if (h.options?.proxy) out.push(`Connects through a proxy: ${h.options.proxy.replace(/\/\/[^@/]*@/, '//')}`)
  if (h.jumpHost) out.push(`Connects through a jump host: ${h.jumpHost}`)
  return out
}

/** Fields a shared KiriXshell file may set on a host. Ids and saved-secret flags from another PC are dropped. */
export const KIRI_IMPORT_HOST_FIELDS = [
  'name', 'group', 'protocol', 'host', 'port', 'username', 'auth', 'hostKeyFingerprint', 'keyPath', 'favorite',
  'shell', 'shellArgs', 'jumpHost', 'loginScript', 'notes', 'serial', 'options', 'color', 'tags'
] as const

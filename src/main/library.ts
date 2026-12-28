import { randomUUID } from 'node:crypto'
import { TERMINAL_OPTION_KEYS } from '@shared/types'
import type { Credential, Folder, FolderStats, Host, HostOptions, Settings, TrashEntry, TrashKind } from '@shared/types'

/**
 * Pure functions over the saved library (hosts, folders, credentials, trash).
 * They never touch disk or Electron, so they can be unit tested; store.ts persists the result.
 */

export const TRASH_DAYS = 30

export interface TrashRecord extends TrashEntry {
  payload: {
    hosts?: Host[]
    folders?: Folder[]
    credential?: Credential
    /** Encrypted secrets that went with the deleted items, so a restore brings them back. */
    vault?: Record<string, string>
    credVault?: Record<string, string>
    /** "Move contents up" folder deletes: what moved, so Undo can put it back. */
    movedHosts?: string[]
    movedFolders?: string[]
    /** Credential deletes: hosts that used it. */
    usedBy?: string[]
    /** Credential deletes: hosts that used it as their enable password. */
    enableFor?: string[]
  }
}

export interface Library {
  hosts: Host[]
  folders: Folder[]
  credentials: Credential[]
  /** host id -> encrypted password */
  vault: Record<string, string>
  /** credential id -> encrypted password or passphrase */
  credVault: Record<string, string>
  trash: TrashRecord[]
}

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0

/** Splits "Team 2 / Antioch HS 93 / IDFS", "Team 2\\Antioch" or "a/b" into clean segments. */
export function splitPath(path: string): string[] {
  return path
    .split(/\s*[\\/]\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Finds or creates each folder along the path and returns the last one's id. */
export function ensureFolderPath(lib: Library, path: string | string[], parentId?: string): string | undefined {
  let parent = parentId
  for (const name of Array.isArray(path) ? path : splitPath(path)) {
    let f = lib.folders.find((x) => x.parentId === parent && same(x.name, name))
    if (!f) {
      f = { id: randomUUID(), name, parentId: parent }
      lib.folders.push(f)
    }
    parent = f.id
  }
  return parent
}

/** Turns old flat "A / B / C" group strings into nested folders. Returns true if anything changed. */
export function migrate(lib: Library): boolean {
  let changed = false
  for (const h of lib.hosts) {
    if (h.group === undefined) continue
    if (!h.folderId && h.group.trim()) h.folderId = ensureFolderPath(lib, h.group)
    delete h.group
    changed = true
  }
  // Drop folder links that point nowhere (for example after a hand-edited file).
  const ids = new Set(lib.folders.map((f) => f.id))
  for (const f of lib.folders)
    if (f.parentId && !ids.has(f.parentId)) {
      delete f.parentId
      changed = true
    }
  for (const h of lib.hosts)
    if (h.folderId && !ids.has(h.folderId)) {
      delete h.folderId
      changed = true
    }
  return changed
}

/** The ids of a folder and every folder inside it. */
export function folderTree(lib: Pick<Library, 'folders'>, folderId: string): Set<string> {
  const out = new Set([folderId])
  let grew = true
  while (grew) {
    grew = false
    for (const f of lib.folders)
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id)
        grew = true
      }
  }
  return out
}

export function folderStats(lib: Library, folderId: string): FolderStats {
  const tree = folderTree(lib, folderId)
  return { folders: tree.size - 1, hosts: lib.hosts.filter((h) => h.folderId && tree.has(h.folderId)).length }
}

/** "Team 2 › Antioch HS 93 › IDFS" as a list of folders, outermost first. */
export function folderPath(lib: Pick<Library, 'folders'>, folderId: string | undefined): Folder[] {
  const out: Folder[] = []
  const seen = new Set<string>()
  let id = folderId
  while (id && !seen.has(id)) {
    seen.add(id)
    const f = lib.folders.find((x) => x.id === id)
    if (!f) break
    out.unshift(f)
    id = f.parentId
  }
  return out
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function addTrash(lib: Library, kind: TrashKind, name: string, payload: TrashRecord['payload'], detail?: string): TrashRecord {
  const rec: TrashRecord = { id: randomUUID(), kind, name, detail, deletedAt: Date.now(), payload }
  lib.trash.unshift(rec)
  return rec
}

function take<T>(rec: Record<string, T>, ids: Iterable<string>): Record<string, T> {
  const out: Record<string, T> = {}
  for (const id of ids)
    if (id in rec) {
      out[id] = rec[id]
      delete rec[id]
    }
  return out
}

export function removeHost(lib: Library, id: string): TrashRecord | undefined {
  const h = lib.hosts.find((x) => x.id === id)
  if (!h) return
  lib.hosts = lib.hosts.filter((x) => x.id !== id)
  return addTrash(lib, 'host', h.name, { hosts: [h], vault: take(lib.vault, [id]) })
}

/**
 * Deletes a folder. "moveUp" keeps its hosts and subfolders by moving them to the parent;
 * "all" deletes everything inside too. Either way it can be restored from the trash.
 */
export function removeFolder(lib: Library, id: string, mode: 'moveUp' | 'all'): TrashRecord | undefined {
  const f = lib.folders.find((x) => x.id === id)
  if (!f) return
  if (mode === 'moveUp') {
    const movedHosts: string[] = []
    const movedFolders: string[] = []
    for (const h of lib.hosts)
      if (h.folderId === id) {
        h.folderId = f.parentId
        movedHosts.push(h.id)
      }
    for (const c of lib.folders)
      if (c.parentId === id) {
        c.parentId = f.parentId
        movedFolders.push(c.id)
      }
    lib.folders = lib.folders.filter((x) => x.id !== id)
    return addTrash(lib, 'folder', f.name, { folders: [f], movedHosts, movedFolders }, 'Contents were moved up a level')
  }
  const tree = folderTree(lib, id)
  const folders = lib.folders.filter((x) => tree.has(x.id))
  const hosts = lib.hosts.filter((h) => h.folderId && tree.has(h.folderId))
  lib.folders = lib.folders.filter((x) => !tree.has(x.id))
  lib.hosts = lib.hosts.filter((h) => !(h.folderId && tree.has(h.folderId)))
  const detail = [plural(hosts.length, 'host'), folders.length > 1 ? plural(folders.length - 1, 'folder') : '']
    .filter(Boolean)
    .join(', ')
  return addTrash(lib, 'folder', f.name, { folders, hosts, vault: take(lib.vault, hosts.map((h) => h.id)) }, detail)
}

export function credentialUsage(lib: Library, id: string): number {
  return (
    lib.hosts.filter((h) => h.credentialId === id || h.enableCredentialId === id).length +
    lib.folders.filter((f) => f.defaults?.credentialId === id || f.defaults?.enableCredentialId === id).length
  )
}

export function removeCredential(lib: Library, id: string): TrashRecord | undefined {
  const c = lib.credentials.find((x) => x.id === id)
  if (!c) return
  const usedBy = lib.hosts.filter((h) => h.credentialId === id).map((h) => h.id)
  const enableFor = lib.hosts.filter((h) => h.enableCredentialId === id).map((h) => h.id)
  for (const h of lib.hosts) {
    if (h.credentialId === id) delete h.credentialId
    if (h.enableCredentialId === id) delete h.enableCredentialId
  }
  for (const f of lib.folders) {
    if (f.defaults?.credentialId === id) delete f.defaults.credentialId
    if (f.defaults?.enableCredentialId === id) delete f.defaults.enableCredentialId
  }
  lib.credentials = lib.credentials.filter((x) => x.id !== id)
  const n = new Set([...usedBy, ...enableFor]).size
  return addTrash(lib, 'credential', c.name, { credential: c, credVault: take(lib.credVault, [id]), usedBy, enableFor }, n ? `Used by ${plural(n, 'host')}` : undefined)
}

/** Puts a trash entry back. Anything whose folder no longer exists goes to the top level. */
export function restore(lib: Library, trashId: string): boolean {
  const rec = lib.trash.find((t) => t.id === trashId)
  if (!rec) return false
  const p = rec.payload
  const hasId = <T extends { id: string }>(list: T[], id: string) => list.some((x) => x.id === id)

  for (const f of p.folders ?? []) if (!hasId(lib.folders, f.id)) lib.folders.push({ ...f })
  const folderIds = new Set(lib.folders.map((f) => f.id))
  for (const f of lib.folders) if (f.parentId && !folderIds.has(f.parentId)) delete f.parentId

  for (const h of p.hosts ?? [])
    if (!hasId(lib.hosts, h.id)) lib.hosts.push({ ...h, folderId: h.folderId && folderIds.has(h.folderId) ? h.folderId : undefined })

  const folderId = p.folders?.[0]?.id
  const oldParent = p.folders?.[0]?.parentId
  for (const id of p.movedHosts ?? []) {
    const h = lib.hosts.find((x) => x.id === id)
    if (h && h.folderId === oldParent) h.folderId = folderId
  }
  for (const id of p.movedFolders ?? []) {
    const f = lib.folders.find((x) => x.id === id)
    if (f && f.parentId === oldParent) f.parentId = folderId
  }

  if (p.credential && !hasId(lib.credentials, p.credential.id)) {
    lib.credentials.push(p.credential)
    for (const id of p.usedBy ?? []) {
      const h = lib.hosts.find((x) => x.id === id)
      if (h && !h.credentialId) h.credentialId = p.credential.id
    }
    for (const id of p.enableFor ?? []) {
      const h = lib.hosts.find((x) => x.id === id)
      if (h && !h.enableCredentialId) h.enableCredentialId = p.credential.id
    }
  }

  Object.assign(lib.vault, p.vault)
  Object.assign(lib.credVault, p.credVault)
  lib.trash = lib.trash.filter((t) => t.id !== trashId)
  return true
}

export function purge(lib: Library, trashId?: string) {
  lib.trash = trashId ? lib.trash.filter((t) => t.id !== trashId) : []
}

/** Removes trash entries older than TRASH_DAYS. Returns true if any were removed. */
export function purgeExpired(lib: Library, now = Date.now()): boolean {
  const cutoff = now - TRASH_DAYS * 24 * 3600 * 1000
  const before = lib.trash.length
  lib.trash = lib.trash.filter((t) => t.deletedAt >= cutoff)
  return lib.trash.length !== before
}

/** The username and secret source a host should connect with: its own, its credential, or a folder default. */
export function resolveLogin(lib: Library, host: Host): { username?: string; credential?: Credential } {
  let credentialId = host.credentialId
  let username = host.username
  for (const f of folderPath(lib, host.folderId).reverse()) {
    credentialId ??= f.defaults?.credentialId
    username ??= f.defaults?.username
  }
  const credential = credentialId ? lib.credentials.find((c) => c.id === credentialId) : undefined
  // A credential carries its own login name; it wins over the host's when it has one.
  return { username: credential?.username || username, credential }
}

/** Renumbers `order` for a list of siblings, placing `id` before `beforeId` (or last). */
function reorder<T extends { id: string; order?: number }>(siblings: T[], id: string, beforeId?: string) {
  const sorted = [...siblings].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  const moving = sorted.find((x) => x.id === id)
  if (!moving) return
  const rest = sorted.filter((x) => x.id !== id)
  const at = beforeId ? rest.findIndex((x) => x.id === beforeId) : -1
  rest.splice(at < 0 ? rest.length : at, 0, moving)
  rest.forEach((x, i) => (x.order = i))
}

/** Moves a host into a folder (undefined = top level), optionally before another host. */
export function moveHost(lib: Library, id: string, folderId: string | undefined, beforeId?: string): boolean {
  const h = lib.hosts.find((x) => x.id === id)
  if (!h || (folderId && !lib.folders.some((f) => f.id === folderId))) return false
  h.folderId = folderId
  reorder(lib.hosts.filter((x) => x.folderId === folderId), id, beforeId)
  return true
}

/** Moves a folder under another (undefined = top level). Refuses to move a folder into itself. */
export function moveFolder(lib: Library, id: string, parentId: string | undefined, beforeId?: string): boolean {
  const f = lib.folders.find((x) => x.id === id)
  if (!f) return false
  if (parentId && (folderTree(lib, id).has(parentId) || !lib.folders.some((x) => x.id === parentId))) return false
  f.parentId = parentId
  reorder(lib.folders.filter((x) => x.parentId === parentId), id, beforeId)
  return true
}

const OPTION_KEYS: (keyof HostOptions)[] = [
  'pasteLineDelayMs',
  'pasteCharDelayMs',
  'keepaliveSec',
  'connectTimeoutSec',
  'terminalType',
  'encoding',
  'backspace',
  'legacySsh',
  'autoLogin',
  'fontFamily',
  'fontSize',
  'lineHeight',
  'cursorStyle',
  'termScheme',
  'terminalOpacity',
  'cursorBlink',
  'colorBackground',
  'colorForeground',
  'colorCursor',
  'colorSelection',
  'scrollback',
  'logAuto',
  'logDir',
  'highlightSets',
  'proxy',
  'autoReconnect'
]

/** Look options that stay unset until a host or folder chooses them: the global value is applied live in the renderer. */
const HOST_ONLY_LOOK = new Set<keyof HostOptions>(['termScheme', 'terminalOpacity', 'cursorBlink', 'colorBackground', 'colorForeground', 'colorCursor', 'colorSelection'])

/** Only the terminal look a host or its folders set themselves, so Settings changes still reach an open session live. */
export function explicitLook(lib: Pick<Library, 'folders'>, host: Host): Partial<HostOptions> {
  const merged: Record<string, unknown> = {}
  for (const f of folderPath(lib, host.folderId)) Object.assign(merged, defined(f.defaults?.options))
  Object.assign(merged, defined(host.options))
  const out: Record<string, unknown> = {}
  for (const k of TERMINAL_OPTION_KEYS) if (merged[k] !== undefined) out[k] = merged[k]
  return out as Partial<HostOptions>
}

/**
 * A host's settings after inheritance: the host's own value, else the nearest folder's
 * (innermost first), else the global setting.
 */
export function effectiveOptions(lib: Pick<Library, 'folders'>, host: Host, settings: Settings): Required<HostOptions> {
  const out = {} as Record<keyof HostOptions, unknown>
  // termScheme is left unset until a host or folder chooses one: the global choice differs for light and dark windows.
  for (const k of OPTION_KEYS) if (!HOST_ONLY_LOOK.has(k)) out[k] = settings[k as keyof Settings]
  for (const f of folderPath(lib, host.folderId)) Object.assign(out, defined(f.defaults?.options))
  Object.assign(out, defined(host.options))
  return out as Required<HostOptions>
}

function defined(o: HostOptions | undefined): Partial<HostOptions> {
  const r: Record<string, unknown> = {}
  if (o) for (const k of OPTION_KEYS) if (o[k] !== undefined && o[k] !== '') r[k] = o[k]
  return r
}

/** The credential "Send enable password" uses: the host's own, else the nearest folder's. */
export function resolveEnable(lib: Pick<Library, 'folders' | 'credentials'>, host: Host): Credential | undefined {
  let id = host.enableCredentialId
  for (const f of folderPath(lib, host.folderId).reverse()) id ??= f.defaults?.enableCredentialId
  return id ? lib.credentials.find((c) => c.id === id) : undefined
}

/** Jump hosts for a host: its own list, else the nearest folder's. Never itself, never twice. */
export function resolveJumps(lib: Pick<Library, 'folders' | 'hosts'>, host: Host): Host[] {
  let ids = host.jumpHostIds?.length ? host.jumpHostIds : undefined
  for (const f of folderPath(lib, host.folderId).reverse()) if (!ids && f.defaults?.jumpHostIds?.length) ids = f.defaults.jumpHostIds
  const seen = new Set([host.id])
  const out: Host[] = []
  for (const id of ids ?? []) {
    const h = lib.hosts.find((x) => x.id === id)
    if (!h || seen.has(id) || h.protocol !== 'ssh' || !h.host) continue
    seen.add(id)
    out.push(h)
  }
  return out
}

/** The login script that runs for a host: its own, else the nearest folder's. */
export function resolveLoginScript(lib: Pick<Library, 'folders'>, host: Host): string | undefined {
  if (host.loginScript?.trim()) return host.loginScript
  for (const f of folderPath(lib, host.folderId).reverse()) if (f.defaults?.loginScript?.trim()) return f.defaults.loginScript
  return undefined
}

/** Imported ProxyJump text: "user@host:port,host2" → hops without saved logins. */
type JumpText = { username?: string; host: string; port: number }
export function parseProxyJump(text: string | undefined): JumpText[] {
  if (!text?.trim() || /^none$/i.test(text.trim())) return []
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(?:([^@]+)@)?(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(s)
      const hop: JumpText | undefined = m ? { username: m[1], host: m[2].replace(/^\[|\]$/g, ''), port: Number(m[3] ?? 22) } : undefined
      return hop
    })
    .filter((x): x is JumpText => !!x)
}

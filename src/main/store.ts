import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { listBackups, readBackup } from './backup'
import { DEFAULT_SETTINGS, type Credential, type Folder, type Host, type Settings, type TrashEntry } from '@shared/types'
import { addArubaSnippets, ARUBA_SNIPPET_LIBRARY_VERSION } from '@shared/arubaSnippets'
import * as lib from './library'
import { applyBulk, bulkImpact, descendantFolders, type BulkRequest } from '@shared/bulk'
import { storeFileIn } from './dataDir'
import type { KiriFolder } from './exporters'

interface StoreFile extends lib.Library {
  version: 2
  arubaSnippetLibraryVersion: number
  settings: Settings
}

const dir = () => {
  const d = app.getPath('userData')
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}
const file = () => storeFileIn(dir())

let cache: StoreFile | undefined

function empty(): StoreFile {
  return {
    version: 2,
    arubaSnippetLibraryVersion: ARUBA_SNIPPET_LIBRARY_VERSION,
    hosts: [],
    folders: [],
    credentials: [],
    settings: { ...DEFAULT_SETTINGS },
    vault: {},
    credVault: {},
    trash: []
  }
}

/** Set when the data file was damaged at startup; the app tells the person once. */
let loadProblem: string | undefined

/**
 * Reads the data file. A missing file is a fresh start. A file that cannot be parsed is moved aside
 * (never overwritten) and the newest valid backup is used instead, so a bad file can never be
 * replaced by an empty library on the next save. Other read errors (locked, no permission) throw.
 */
export function readDataFile(path = file(), backupDir = join(dirname(path), 'backups')): Partial<StoreFile> | undefined {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw new Error(`Could not read ${path}: ${(e as Error).message}. Nothing was changed.`)
  }
  try {
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {
    /* fall through to recovery */
  }
  const aside = `${path}.corrupt-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`
  renameSync(path, aside)
  let from: string | undefined
  let recovered: Partial<StoreFile> | undefined
  if (existsSync(backupDir)) {
    for (const b of listBackups(dirname(backupDir))) {
      try {
        readBackup(b.file)
        recovered = JSON.parse(readFileSync(b.file, 'utf8'))
        from = b.name
        break
      } catch {
        /* try the next one */
      }
    }
  }
  loadProblem =
    `The data file could not be read, so it was kept as ${basename(aside)} and not overwritten. ` +
    (from ? `Your hosts were restored from the backup ${from}.` : 'No usable backup was found, so KiriXshell started empty.')
  return recovered
}

/** The one-time message about a damaged data file, if there was one. */
export const takeLoadProblem = () => {
  const p = loadProblem
  loadProblem = undefined
  return p
}

function load(): StoreFile {
  if (cache) return cache
  const raw = readDataFile()
  const needsArubaSnippets = !!raw && (raw.arubaSnippetLibraryVersion ?? 0) < ARUBA_SNIPPET_LIBRARY_VERSION
  const settings = { ...DEFAULT_SETTINGS, ...raw?.settings }
  if (needsArubaSnippets && Array.isArray(raw?.settings?.snippets)) settings.snippets = addArubaSnippets(raw.settings.snippets)
  cache = { ...empty(), ...raw, version: 2, settings }
  // KiriXshell's AI providers, keys and agent settings are gone with the AI features: drop them.
  for (const k of ['aiProviders', 'aiKeys']) delete (cache as unknown as Record<string, unknown>)[k]
  for (const k of ['updateChannel', 'mcpServer', 'aiContextLines', 'agentTabs', 'customAgents', 'aiWidth']) delete (settings as unknown as Record<string, unknown>)[k]
  cache.trash = cache.trash.filter((t) => (t.kind as string) !== 'aiProvider')
  if (needsArubaSnippets) cache.arubaSnippetLibraryVersion = ARUBA_SNIPPET_LIBRARY_VERSION
  // Old versions stored flat "A / B / C" group names; convert them to nested folders once.
  const migrated = lib.migrate(cache)
  const purged = lib.purgeExpired(cache)
  if (raw && (raw.version !== 2 || migrated || purged || needsArubaSnippets || 'aiProviders' in raw)) {
    if (raw.version !== 2 && existsSync(file())) writeFileSync(file() + '.v1.bak', readFileSync(file()))
    persist()
  }
  return cache
}

function persist() {
  // Write to a temp file then rename, so a crash never leaves a half-written store.
  const tmp = file() + '.tmp'
  writeFileSync(tmp, JSON.stringify(load(), null, 2), 'utf8')
  renameSync(tmp, file())
}

/** Runs a change and saves it. */
function change<T>(fn: (s: StoreFile) => T): T {
  const r = fn(load())
  persist()
  return r
}

const entry = (r?: lib.TrashRecord): TrashEntry | undefined =>
  r && { id: r.id, kind: r.kind, name: r.name, detail: r.detail, deletedAt: r.deletedAt }

export const store = {
  // Hosts
  listHosts: (): Host[] => load().hosts,
  getHost: (id: string): Host | undefined => load().hosts.find((h) => h.id === id),
  saveHost: (host: Host, password?: string): Host =>
    change((s) => {
      const h: Host = { ...host, id: host.id || randomUUID() }
      if (h.group !== undefined) {
        if (h.group.trim()) h.folderId = lib.ensureFolderPath(s, h.group)
        delete h.group
      }
      if (password !== undefined) {
        if (password === '') delete s.vault[h.id]
        else s.vault[h.id] = encrypt(password)
      }
      h.hasSavedPassword = !!s.vault[h.id]
      const i = s.hosts.findIndex((x) => x.id === h.id)
      if (i >= 0) s.hosts[i] = h
      else s.hosts.push(h)
      return h
    }),
  /**
   * Adds imported hosts, skipping ones already saved. A KiriXshell file can also bring shared
   * credentials (matched by name, created if missing) and passwords, given by position in hosts.
   */
  addMany: (
    hosts: Omit<Host, 'id'>[],
    extras?: {
      hostPasswords?: Record<number, string>
      credentials?: Omit<Credential, 'id'>[]
      credSecrets?: Record<string, string>
      folders?: KiriFolder[]
    }
  ): number =>
    change((s) => {
      const seen = new Set(s.hosts.map(key))
      const tryEncrypt = (v: string) => {
        try {
          return encrypt(v)
        } catch {
          return undefined // no OS encryption: import the host, skip the password
        }
      }
      const credByName = (name: string) => {
        const found = s.credentials.find((c) => c.name.localeCompare(name, undefined, { sensitivity: 'accent' }) === 0)
        if (found) return found.id
        const from = extras?.credentials?.find((c) => c.name === name)
        const cred: Credential = {
          id: randomUUID(),
          name,
          username: from?.username,
          kind: from?.kind === 'key' ? 'key' : 'password',
          keyPath: from?.keyPath
        }
        const secret = extras?.credSecrets?.[name]
        const enc = secret ? tryEncrypt(secret) : undefined
        if (enc) s.credVault[cred.id] = enc
        cred.hasSecret = !!enc
        s.credentials.push(cred)
        return cred.id
      }
      // Folder settings from a KiriXshell file fill in what the matching folder here doesn't set yet.
      for (const f of extras?.folders ?? []) {
        const id = lib.ensureFolderPath(s, f.path)
        const folder = id && s.folders.find((x) => x.id === id)
        if (!folder) continue
        folder.color ??= f.color
        const d = (folder.defaults ??= {})
        d.username ??= f.username
        if (f.credential) d.credentialId ??= credByName(f.credential)
        if (f.enableCredential) d.enableCredentialId ??= credByName(f.enableCredential)
        if (f.options && !d.options) d.options = f.options
      }
      let added = 0
      hosts.forEach(({ group, credentialName, enableCredentialName, ...h }, i) => {
        if (seen.has(key(h))) return
        const host: Host = {
          ...h,
          id: randomUUID(),
          folderId: group ? lib.ensureFolderPath(s, group) : h.folderId,
          credentialId: credentialName ? credByName(credentialName) : h.credentialId,
          enableCredentialId: enableCredentialName ? credByName(enableCredentialName) : h.enableCredentialId,
          hasSavedPassword: false
        }
        const pw = extras?.hostPasswords?.[i]
        const enc = pw ? tryEncrypt(pw) : undefined
        if (enc) {
          s.vault[host.id] = enc
          host.hasSavedPassword = true
        }
        s.hosts.push(host)
        seen.add(key(h))
        added++
      })
      return added
    }),
  /** Everything an export needs; secrets are read one at a time through the getters below. */
  exportView: () => {
    const s = load()
    return { hosts: s.hosts, folders: s.folders, credentials: s.credentials }
  },
  getCredentialSecret: (id: string): string | undefined => {
    const v = load().credVault[id]
    return v ? decrypt(v) : undefined
  },
  removeHost: (id: string) => change((s) => entry(lib.removeHost(s, id))),
  moveHost: (id: string, folderId?: string, beforeId?: string) => change((s) => lib.moveHost(s, id, folderId, beforeId)),
  touchHost: (id: string) =>
    change((s) => {
      const h = s.hosts.find((x) => x.id === id)
      if (h) h.lastUsed = Date.now()
    }),
  getPassword: (id: string): string | undefined => {
    const v = load().vault[id]
    return v ? decrypt(v) : undefined
  },
  /** Where a host's login comes from: its own fields, a shared credential, or a folder default. */
  resolveLogin(host: Host): { username?: string; password?: string; keyPath?: string; credential?: Credential } {
    const s = load()
    const { username, credential } = lib.resolveLogin(s, host)
    if (credential) {
      const secret = s.credVault[credential.id] ? decrypt(s.credVault[credential.id]) : undefined
      return credential.kind === 'key'
        ? { username, credential, keyPath: credential.keyPath, password: secret }
        : { username, credential, password: secret }
    }
    return { username, password: store.getPassword(host.id), keyPath: host.keyPath }
  },

  jumpsFor: (host: Host) => lib.resolveJumps(load(), host),
  loginScriptFor: (host: Host) => lib.resolveLoginScript(load(), host),
  effectiveOptions: (host: Host) => lib.effectiveOptions(load(), host, load().settings),
  explicitLook: (host: Host) => lib.explicitLook(load(), host),
  /** The password of the host's enable credential, if it has one. */
  enableSecret(host: Host): { name?: string; secret?: string } {
    const s = load()
    const c = lib.resolveEnable(s, host)
    if (!c) return {}
    return { name: c.name, secret: s.credVault[c.id] ? decrypt(s.credVault[c.id]) : undefined }
  },

  // Folders
  listFolders: (): Folder[] => load().folders,
  saveFolder: (f: Folder): Folder =>
    change((s) => {
      const folder = { ...f, id: f.id || randomUUID(), name: f.name.trim() || 'New folder' }
      if (folder.parentId && lib.folderTree(s, folder.id).has(folder.parentId)) delete folder.parentId
      const i = s.folders.findIndex((x) => x.id === folder.id)
      if (i >= 0) s.folders[i] = folder
      else s.folders.push(folder)
      return folder
    }),
  folderStats: (id: string) => lib.folderStats(load(), id),
  removeFolder: (id: string, mode: 'moveUp' | 'all') => change((s) => entry(lib.removeFolder(s, id, mode))),
  applyBulk: (req: BulkRequest) => change((s) => applyBulk(s, req)),
  bulkImpact: (req: BulkRequest) => bulkImpact(load(), req),
  /** Deletes the picked folders (with what is inside) and hosts in one go. Each lands in Recently deleted. */
  removeBulk: (hostIds: string[], folderIds: string[]): TrashEntry[] =>
    change((s) => {
      const out: TrashEntry[] = []
      const inside = descendantFolders(s.folders, folderIds)
      // A folder below another picked folder goes with it.
      for (const id of folderIds.filter((x) => !inside.has(x))) {
        const e = entry(lib.removeFolder(s, id, 'all'))
        if (e) out.push(e)
      }
      for (const id of hostIds) {
        const e = entry(lib.removeHost(s, id))
        if (e) out.push(e)
      }
      return out
    }),
  moveFolder: (id: string, parentId?: string, beforeId?: string) => change((s) => lib.moveFolder(s, id, parentId, beforeId)),

  // Credentials
  listCredentials: (): Credential[] => load().credentials,
  saveCredential: (c: Credential, secret?: string): Credential =>
    change((s) => {
      const cred = { ...c, id: c.id || randomUUID() }
      if (secret !== undefined) {
        if (secret === '') delete s.credVault[cred.id]
        else s.credVault[cred.id] = encrypt(secret)
      }
      cred.hasSecret = !!s.credVault[cred.id]
      const i = s.credentials.findIndex((x) => x.id === cred.id)
      if (i >= 0) s.credentials[i] = cred
      else s.credentials.push(cred)
      return cred
    }),
  credentialUsage: (id: string) => lib.credentialUsage(load(), id),
  removeCredential: (id: string) => change((s) => entry(lib.removeCredential(s, id))),

  // Recently deleted
  listTrash: (): TrashEntry[] => load().trash.map((r) => entry(r)!),
  restore: (id: string) => change((s) => lib.restore(s, id)),
  purge: (id?: string) => change((s) => lib.purge(s, id)),

  // Settings
  getSettings: (): Settings => load().settings,
  /** The data file (hosts, folders, settings; secrets inside are DPAPI-encrypted). */
  filePath: () => file(),
  dataDir: () => dir(),
  /** Drops the in-memory copy so the next read loads the file again (after a restore). */
  reload: () => {
    cache = undefined
    load()
  },
  setSettings: (patch: Partial<Settings>): Settings =>
    change((s) => {
      s.settings = { ...s.settings, ...patch }
      return s.settings
    })
}

/** Duplicate check on import: same protocol, address, port and user. */
function key(h: Omit<Host, 'id'>) {
  return [h.protocol, h.host?.toLowerCase(), h.port ?? '', h.username ?? '', h.shell ?? ''].join('|')
}

function encrypt(plain: string): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption is not available, so the secret was not saved.')
  return safeStorage.encryptString(plain).toString('base64')
}
function decrypt(b64: string): string | undefined {
  try {
    return safeStorage.decryptString(Buffer.from(b64, 'base64'))
  } catch {
    return undefined
  }
}

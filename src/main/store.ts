import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, type Credential, type Folder, type Host, type Settings, type TrashEntry } from '@shared/types'
import type { AiProvider } from '@shared/ai'
import * as lib from './library'

interface StoreFile extends lib.Library {
  version: 2
  settings: Settings
}

const dir = () => {
  const d = app.getPath('userData')
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}
const file = () => join(dir(), 'kirixterm.json')

let cache: StoreFile | undefined

function empty(): StoreFile {
  return {
    version: 2,
    hosts: [],
    folders: [],
    credentials: [],
    settings: { ...DEFAULT_SETTINGS },
    vault: {},
    credVault: {},
    aiProviders: [],
    aiKeys: {},
    trash: []
  }
}

function load(): StoreFile {
  if (cache) return cache
  let raw: Partial<StoreFile> | undefined
  try {
    raw = JSON.parse(readFileSync(file(), 'utf8'))
  } catch {
    raw = undefined
  }
  cache = { ...empty(), ...raw, version: 2, settings: { ...DEFAULT_SETTINGS, ...raw?.settings } }
  // Old versions stored flat "A / B / C" group names; convert them to nested folders once.
  const migrated = lib.migrate(cache)
  const purged = lib.purgeExpired(cache)
  if (raw && (raw.version !== 2 || migrated || purged)) {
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
  addMany: (hosts: Omit<Host, 'id'>[]): number =>
    change((s) => {
      const seen = new Set(s.hosts.map(key))
      let added = 0
      for (const { group, ...h } of hosts) {
        if (seen.has(key(h))) continue
        s.hosts.push({ ...h, id: randomUUID(), folderId: group ? lib.ensureFolderPath(s, group) : h.folderId })
        seen.add(key(h))
        added++
      }
      return added
    }),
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

  effectiveOptions: (host: Host) => lib.effectiveOptions(load(), host, load().settings),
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

  // AI providers
  listAiProviders: (): AiProvider[] => load().aiProviders,
  saveAiProvider: (p: AiProvider, apiKey?: string): AiProvider =>
    change((s) => {
      const prov = { ...p, id: p.id || randomUUID() }
      if (apiKey !== undefined) {
        if (apiKey === '') delete s.aiKeys[prov.id]
        else s.aiKeys[prov.id] = encrypt(apiKey)
      }
      prov.hasKey = !!s.aiKeys[prov.id]
      const i = s.aiProviders.findIndex((x) => x.id === prov.id)
      if (i >= 0) s.aiProviders[i] = prov
      else s.aiProviders.push(prov)
      return prov
    }),
  removeAiProvider: (id: string) => change((s) => entry(lib.removeAiProvider(s, id))),
  getAiKey: (id: string): string | undefined => {
    const v = load().aiKeys[id]
    return v ? decrypt(v) : undefined
  },

  // Settings
  getSettings: (): Settings => load().settings,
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

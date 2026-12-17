import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, type Host, type Settings } from '@shared/types'
import type { AiProvider } from '@shared/ai'

interface StoreFile {
  version: 1
  hosts: Host[]
  settings: Settings
  /** host id -> base64 of a DPAPI-encrypted password */
  vault: Record<string, string>
  aiProviders: AiProvider[]
  /** provider id -> base64 of a DPAPI-encrypted API key */
  aiKeys: Record<string, string>
}

const dir = () => {
  const d = app.getPath('userData')
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}
const file = () => join(dir(), 'kirixterm.json')

let cache: StoreFile | undefined

function load(): StoreFile {
  if (cache) return cache
  try {
    const parsed = JSON.parse(readFileSync(file(), 'utf8')) as Partial<StoreFile>
    cache = {
      version: 1,
      hosts: parsed.hosts ?? [],
      settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
      vault: parsed.vault ?? {},
      aiProviders: parsed.aiProviders ?? [],
      aiKeys: parsed.aiKeys ?? {}
    }
  } catch {
    cache = { version: 1, hosts: [], settings: { ...DEFAULT_SETTINGS }, vault: {}, aiProviders: [], aiKeys: {} }
  }
  return cache
}

function persist() {
  // Write to a temp file then rename, so a crash never leaves a half-written store.
  const tmp = file() + '.tmp'
  writeFileSync(tmp, JSON.stringify(load(), null, 2), 'utf8')
  renameSync(tmp, file())
}

export const store = {
  listHosts(): Host[] {
    return load().hosts
  },
  getHost(id: string): Host | undefined {
    return load().hosts.find((h) => h.id === id)
  },
  saveHost(host: Host, password?: string): Host {
    const s = load()
    const h = { ...host, id: host.id || randomUUID() }
    if (password !== undefined) {
      if (password === '') {
        delete s.vault[h.id]
        h.hasSavedPassword = false
      } else {
        s.vault[h.id] = encrypt(password)
        h.hasSavedPassword = true
      }
    }
    const i = s.hosts.findIndex((x) => x.id === h.id)
    if (i >= 0) s.hosts[i] = h
    else s.hosts.push(h)
    persist()
    return h
  },
  addMany(hosts: Omit<Host, 'id'>[]): number {
    const s = load()
    const seen = new Set(s.hosts.map(key))
    let added = 0
    for (const h of hosts) {
      if (seen.has(key(h))) continue
      s.hosts.push({ ...h, id: randomUUID() })
      seen.add(key(h))
      added++
    }
    persist()
    return added
  },
  removeHost(id: string) {
    const s = load()
    s.hosts = s.hosts.filter((h) => h.id !== id)
    delete s.vault[id]
    persist()
  },
  getPassword(id: string): string | undefined {
    const v = load().vault[id]
    return v ? decrypt(v) : undefined
  },
  listAiProviders(): AiProvider[] {
    return load().aiProviders
  },
  saveAiProvider(p: AiProvider, apiKey?: string): AiProvider {
    const s = load()
    const prov = { ...p, id: p.id || randomUUID() }
    if (apiKey !== undefined) {
      if (apiKey === '') delete s.aiKeys[prov.id]
      else s.aiKeys[prov.id] = encrypt(apiKey)
    }
    prov.hasKey = !!s.aiKeys[prov.id]
    const i = s.aiProviders.findIndex((x) => x.id === prov.id)
    if (i >= 0) s.aiProviders[i] = prov
    else s.aiProviders.push(prov)
    persist()
    return prov
  },
  removeAiProvider(id: string) {
    const s = load()
    s.aiProviders = s.aiProviders.filter((p) => p.id !== id)
    delete s.aiKeys[id]
    persist()
  },
  getAiKey(id: string): string | undefined {
    const v = load().aiKeys[id]
    return v ? decrypt(v) : undefined
  },
  getSettings(): Settings {
    return load().settings
  },
  setSettings(patch: Partial<Settings>): Settings {
    const s = load()
    s.settings = { ...s.settings, ...patch }
    persist()
    return s.settings
  }
}

/** Duplicate check on import: same protocol, address, port and user. */
function key(h: Omit<Host, 'id'>) {
  return [h.protocol, h.host?.toLowerCase(), h.port ?? '', h.username ?? '', h.shell ?? ''].join('|')
}

function encrypt(plain: string): string {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption is not available, so the password was not saved.')
  return safeStorage.encryptString(plain).toString('base64')
}
function decrypt(b64: string): string | undefined {
  try {
    return safeStorage.decryptString(Buffer.from(b64, 'base64'))
  } catch {
    return undefined
  }
}

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import type { Credential, ExportFormat, ExportScope, Folder, Host, ImportResult } from '@shared/types'
import { KIRI_IMPORT_HOST_FIELDS } from '@shared/importRisk'
import { folderPath, folderTree } from './library'

/**
 * Exports hosts (one, a folder with everything under it, or the whole tree) to a file other
 * apps or another KiriXshell can read. Pure apart from crypto, so it is unit tested.
 */

interface Lib {
  hosts: Host[]
  folders: Folder[]
  credentials: Credential[]
}

export interface Picked {
  hosts: { host: Host; path: string[] }[]
  /** The library and how many leading folders the paths drop, so folder settings can be exported too. */
  lib: Pick<Lib, 'folders'>
  base?: number
  /** "All hosts", a folder's name or a host's name. */
  label: string
}

export function pickScope(lib: Lib, scope: ExportScope): Picked {
  const pathOf = (h: Host, base: number) => folderPath(lib, h.folderId).slice(base).map((f) => f.name)
  if (scope.kind === 'host') {
    const h = lib.hosts.find((x) => x.id === scope.id)
    return { hosts: h ? [{ host: h, path: [] }] : [], label: h?.name ?? 'Host', lib, base: 1e9 }
  }
  if (scope.kind === 'folder') {
    const f = lib.folders.find((x) => x.id === scope.id)
    if (!f) return { hosts: [], label: 'Folder', lib }
    const inside = folderTree(lib, f.id)
    // Keep the exported folder itself as the top level, so the file re-imports as that folder.
    const base = folderPath(lib, f.id).length - 1
    return { hosts: lib.hosts.filter((h) => h.folderId && inside.has(h.folderId)).map((h) => ({ host: h, path: pathOf(h, base) })), label: f.name, lib, base }
  }
  return { hosts: lib.hosts.map((h) => ({ host: h, path: pathOf(h, 0) })), label: 'All hosts', lib, base: 0 }
}

// ---------- KiriXshell's own file ----------

export const KIRI_KIND = 'kirixshell-export'
/** Files KiriXterm wrote carry the old kind and still import. */
const KIRI_KINDS = [KIRI_KIND, 'kirixterm-export']

interface KiriHost extends Omit<Host, 'id' | 'folderId' | 'credentialId' | 'enableCredentialId' | 'hasSavedPassword' | 'lastUsed' | 'order'> {
  /** Folder path, "A / B". */
  group?: string
  /** Name of the shared credential the host uses. */
  credential?: string
  /** Name of the credential that answers the enable prompt. */
  enableCredential?: string
}
/** Folder settings worth carrying (color, default login, per-folder connection options), by path. */
export interface KiriFolder {
  path: string
  color?: string
  username?: string
  credential?: string
  enableCredential?: string
  options?: NonNullable<Folder['defaults']>['options']
}
interface KiriCredential {
  name: string
  username?: string
  kind: Credential['kind']
  keyPath?: string
}
interface Secrets {
  /** Index in hosts -> password. */
  hosts: Record<number, string>
  /** Credential name -> password or key passphrase. */
  credentials: Record<string, string>
}
export interface KiriFile {
  kind: typeof KIRI_KIND
  version: 1
  exportedAt: string
  hosts: KiriHost[]
  folders?: KiriFolder[]
  credentials: KiriCredential[]
  /** Passwords, AES-256-GCM with a key from the export passphrase (scrypt). Absent unless asked for. */
  secrets?: { kdf: 'scrypt'; salt: string; iv: string; tag: string; data: string }
}

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const keyFrom = (passphrase: string, salt: Buffer) => scryptSync(passphrase.normalize('NFC'), salt, 32, SCRYPT)

export function toKiri(
  picked: Picked,
  credentials: Credential[],
  secrets?: { passphrase: string; hostPassword: (id: string) => string | undefined; credSecret: (id: string) => string | undefined }
): string {
  const folderIds = new Set<string>()
  const base = picked.base ?? 0
  for (const { host } of picked.hosts) for (const f of folderPath(picked.lib, host.folderId).slice(base)) folderIds.add(f.id)
  const folders = picked.lib.folders.filter((f) => folderIds.has(f.id))
  const credIds = new Set<string>()
  for (const { host } of picked.hosts) [host.credentialId, host.enableCredentialId].forEach((id) => id && credIds.add(id))
  for (const f of folders) [f.defaults?.credentialId, f.defaults?.enableCredentialId].forEach((id) => id && credIds.add(id))
  const usedCreds = credentials.filter((c) => credIds.has(c.id))
  const credName = (id?: string) => (id ? usedCreds.find((c) => c.id === id)?.name : undefined)
  const hosts: KiriHost[] = picked.hosts.map(({ host, path }) => {
    const { id: _i, folderId: _f, credentialId, enableCredentialId, hasSavedPassword: _p, lastUsed: _l, order: _o, group: _g, ...rest } = host
    return { ...rest, group: path.length ? path.join(' / ') : undefined, credential: credName(credentialId), enableCredential: credName(enableCredentialId) }
  })
  const kiriFolders: KiriFolder[] = folders
    .map((f) => ({
      path: folderPath(picked.lib, f.id).slice(base).map((x) => x.name).join(' / '),
      color: f.color,
      username: f.defaults?.username,
      credential: credName(f.defaults?.credentialId),
      enableCredential: credName(f.defaults?.enableCredentialId),
      options: f.defaults?.options
    }))
    .filter((f) => f.color || f.username || f.credential || f.enableCredential || (f.options && Object.keys(f.options).length))
  const file: KiriFile = {
    kind: KIRI_KIND,
    version: 1,
    exportedAt: new Date().toISOString(),
    hosts,
    folders: kiriFolders,
    credentials: usedCreds.map((c) => ({ name: c.name, username: c.username, kind: c.kind, keyPath: c.keyPath }))
  }
  if (secrets) {
    const s: Secrets = { hosts: {}, credentials: {} }
    picked.hosts.forEach(({ host }, i) => {
      const pw = host.hasSavedPassword ? secrets.hostPassword(host.id) : undefined
      if (pw) s.hosts[i] = pw
    })
    for (const c of usedCreds) {
      const v = c.hasSecret ? secrets.credSecret(c.id) : undefined
      if (v) s.credentials[c.name] = v
    }
    const salt = randomBytes(16)
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', keyFrom(secrets.passphrase, salt), iv)
    const data = Buffer.concat([cipher.update(JSON.stringify(s), 'utf8'), cipher.final()])
    file.secrets = { kdf: 'scrypt', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }
  }
  return JSON.stringify(file, null, 2)
}

export function isKiriFile(text: string) {
  return /"kind"\s*:\s*"kirix(?:shell|term)-export"/.test(text.slice(0, 200))
}

/** What a KiriXshell file adds besides hosts: shared credentials and, if unlocked, passwords. */
export interface KiriExtras {
  credentials: KiriCredential[]
  folders: KiriFolder[]
  /** Index in result.hosts -> password. */
  hostPasswords: Record<number, string>
  credSecrets: Record<string, string>
}

export function parseKiri(text: string, passphrase?: string): { result: ImportResult; extras: KiriExtras } {
  let file: KiriFile
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error('This is not a KiriXshell export file.')
  }
  if (!KIRI_KINDS.includes(file?.kind) || !Array.isArray(file.hosts)) throw new Error('This is not a KiriXshell export file.')
  const result: ImportResult = { source: 'kirixterm', hosts: [], skipped: [], hasSecrets: !!file.secrets }
  const extras: KiriExtras = {
    credentials: Array.isArray(file.credentials) ? file.credentials : [],
    folders: Array.isArray(file.folders) ? file.folders.filter((f) => f && typeof f.path === 'string') : [],
    hostPasswords: {},
    credSecrets: {}
  }
  const index = new Map<number, number>()
  file.hosts.forEach((h, i) => {
    if (!h || typeof h.name !== 'string' || typeof h.protocol !== 'string') {
      result.skipped.push({ name: String(h?.name ?? `#${i + 1}`), reason: 'Damaged entry' })
      return
    }
    index.set(i, result.hosts.length)
    // Only known fields come across, so a shared file cannot set ids, saved-password flags or anything new.
    const { credential, enableCredential } = h as unknown as { credential?: string; enableCredential?: string }
    const rest: Record<string, unknown> = {}
    for (const k of KIRI_IMPORT_HOST_FIELDS) if ((h as unknown as Record<string, unknown>)[k] !== undefined) rest[k] = (h as unknown as Record<string, unknown>)[k]
    result.hosts.push({ ...(rest as unknown as Omit<Host, 'id'>), credentialName: credential, enableCredentialName: enableCredential, source: 'kirixterm' })
  })
  if (file.secrets && passphrase) {
    let s: Secrets
    try {
      const x = file.secrets
      const d = createDecipheriv('aes-256-gcm', keyFrom(passphrase, Buffer.from(x.salt, 'base64')), Buffer.from(x.iv, 'base64'))
      d.setAuthTag(Buffer.from(x.tag, 'base64'))
      s = JSON.parse(Buffer.concat([d.update(Buffer.from(x.data, 'base64')), d.final()]).toString('utf8'))
    } catch {
      throw new Error("That passphrase doesn't open this file.")
    }
    for (const [i, pw] of Object.entries(s.hosts ?? {})) {
      const j = index.get(Number(i))
      if (j !== undefined && typeof pw === 'string') extras.hostPasswords[j] = pw
    }
    extras.credSecrets = s.credentials ?? {}
    result.unlocked = true
  }
  return { result, extras }
}

// ---------- Other apps ----------

/** MobaXterm .mxtsessions: [Bookmarks] sections with SubRep=folder\path, one line per session. */
export function toMobaXterm(picked: Picked): { text: string; skipped: string[] } {
  const types: Partial<Record<Host['protocol'], string>> = { ssh: '0', telnet: '1', sftp: '7' }
  const groups = new Map<string, Picked['hosts']>()
  const skipped: string[] = []
  for (const x of picked.hosts) {
    if (!types[x.host.protocol] || !x.host.host) {
      skipped.push(x.host.name)
      continue
    }
    const k = x.path.map((p) => p.replace(/[\\\r\n]/g, ' ')).join('\\')
    groups.set(k, [...(groups.get(k) ?? []), x])
  }
  const keys = [...groups.keys()].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
  if (!keys.includes('')) keys.unshift('')
  const lines: string[] = []
  keys.forEach((k, n) => {
    lines.push(n === 0 ? '[Bookmarks]' : `[Bookmarks_${n}]`, `SubRep=${k}`, 'ImgNum=42')
    const used = new Set<string>()
    for (const { host: h } of groups.get(k) ?? []) {
      let name = h.name.replace(/[=\r\n%#[\]]/g, ' ').trim() || h.host!
      for (let i = 2; used.has(name.toLowerCase()); i++) name = `${h.name} (${i})`
      used.add(name.toLowerCase())
      const t = types[h.protocol]!
      const port = h.port ?? (h.protocol === 'telnet' ? 23 : 22)
      const key = h.keyPath ?? ''
      const fields =
        t === '1'
          ? `${h.host}%${port}%${h.username ?? ''}%%%2%%%%%0%0%%1080%%`
          : `${h.host}%${port}%${h.username ?? ''}%%-1%-1%%%%%0%0%0%${key}%%-1%0%0%0%%1080%%0%0%1`
      lines.push(`${name}=#109#${t}%${fields}#MobaFont%10%0%0%-1%15%236,236,236%30,30,30%180,180,192%0%-1%0%%xterm%-1%-1%_Std_Colors_0_%80%24%0%1%-1%<none>%%0%0%-1#0# #-1`)
    }
    lines.push('')
  })
  return { text: lines.join('\r\n'), skipped }
}

/** OpenSSH client config. Only SSH/SFTP hosts; folders become comments. */
export function toOpenSsh(picked: Picked): { text: string; skipped: string[] } {
  const out: string[] = ['# Exported from KiriXshell ' + new Date().toISOString().slice(0, 10), '']
  const skipped: string[] = []
  const used = new Set<string>()
  let lastFolder: string | undefined
  for (const { host: h, path } of picked.hosts) {
    if ((h.protocol !== 'ssh' && h.protocol !== 'sftp') || !h.host) {
      skipped.push(h.name)
      continue
    }
    const folder = path.join(' / ')
    if (folder && folder !== lastFolder) out.push(`# ${folder}`)
    lastFolder = folder
    let alias = h.name.trim().replace(/[\s*?!#"'\\]+/g, '-').replace(/^-+|-+$/g, '') || h.host
    for (let i = 2; used.has(alias.toLowerCase()); i++) alias = `${alias.replace(/-\d+$/, '')}-${i}`
    used.add(alias.toLowerCase())
    out.push(`Host ${alias}`, `    HostName ${h.host}`)
    if (h.port && h.port !== 22) out.push(`    Port ${h.port}`)
    if (h.username) out.push(`    User ${h.username}`)
    if (h.keyPath) out.push(`    IdentityFile "${h.keyPath.replace(/"/g, '')}"`)
    out.push('')
  }
  return { text: out.join('\n'), skipped }
}

/** A spreadsheet-friendly list. Cells that start like a formula are made into text. */
export function toCsv(picked: Picked, credentials: Credential[]): string {
  const cell = (v: unknown) => {
    let s = v === undefined || v === null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = [['Name', 'Folder', 'Protocol', 'Host', 'Port', 'Username', 'Key file', 'Shared credential']]
  for (const { host: h, path } of picked.hosts) {
    const cred = h.credentialId ? credentials.find((c) => c.id === h.credentialId)?.name : ''
    rows.push([h.name, path.join(' / '), h.protocol, h.host ?? '', h.port ? String(h.port) : '', h.username ?? '', h.keyPath ?? '', cred ?? ''])
  }
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export const EXT: Record<ExportFormat, { ext: string; name: string }> = {
  kirixterm: { ext: 'kirixshell', name: 'KiriXshell export' },
  mobaxterm: { ext: 'mxtsessions', name: 'MobaXterm sessions' },
  openssh: { ext: 'config', name: 'OpenSSH config' },
  csv: { ext: 'csv', name: 'CSV spreadsheet' }
}

import type { Folder, Host, HostOptions } from './types'

/**
 * Changing the same settings on many hosts and folders at once.
 * A value sets the field; null clears it so the host or folder inherits again.
 */
export interface BulkPatch {
  username?: string | null
  credentialId?: string | null
  enableCredentialId?: string | null
  jumpHostIds?: string[] | null
  loginScript?: string | null
  options?: { [K in keyof HostOptions]?: HostOptions[K] | null }
  /** Hosts and folders. */
  color?: string | null
  /** Hosts only. */
  addTags?: string[]
  removeTags?: string[]
  favorite?: boolean
  /** Move the selected hosts and folders here (null for the top level). */
  moveTo?: string | null
}

export interface BulkRequest {
  hostIds: string[]
  folderIds: string[]
  patch: BulkPatch
  /**
   * What a selected folder does with the patch. "defaults": set it as the folder's default, so hosts below
   * that have no value of their own follow it. "everything": also remove the values the folders and hosts
   * below have of their own, so all of them follow it.
   */
  folderMode: 'defaults' | 'everything'
}

export interface BulkImpact {
  /** Hosts whose own settings change (selected ones, and with "everything" all below selected folders). */
  hosts: number
  /** Folders whose defaults change. */
  folders: number
  /** Hosts and folders below a selected folder that have their own value for a changed field, and lose it. */
  overridden: number
}

type Settable = {
  username?: string
  credentialId?: string
  enableCredentialId?: string
  jumpHostIds?: string[]
  loginScript?: string
  options?: HostOptions
}

const SIMPLE = ['username', 'credentialId', 'enableCredentialId', 'jumpHostIds', 'loginScript'] as const

/** Fields the patch touches, as names ("username", "options.fontSize"). */
export function touched(patch: BulkPatch): string[] {
  const out: string[] = SIMPLE.filter((k) => patch[k] !== undefined)
  for (const k of Object.keys(patch.options ?? {})) if ((patch.options as Record<string, unknown>)[k] !== undefined) out.push('options.' + k)
  return out
}

/** Sets or clears the patched fields on a host or a folder's defaults. Returns true if anything changed. */
function apply(target: Settable, patch: BulkPatch, clearOnly: boolean): boolean {
  let changed = false
  const t = target as Record<string, unknown>
  for (const k of SIMPLE) {
    const v = patch[k]
    if (v === undefined) continue
    const next = clearOnly || v === null || (Array.isArray(v) && !v.length) || v === '' ? undefined : v
    if (JSON.stringify(t[k]) !== JSON.stringify(next)) changed = true
    if (next === undefined) delete t[k]
    else t[k] = next
  }
  if (patch.options) {
    const o = { ...(target.options ?? {}) } as Record<string, unknown>
    for (const [k, v] of Object.entries(patch.options)) {
      if (v === undefined) continue
      const next = clearOnly || v === null || v === '' ? undefined : v
      if (JSON.stringify(o[k]) !== JSON.stringify(next)) changed = true
      if (next === undefined) delete o[k]
      else o[k] = next
    }
    if (Object.keys(o).length) target.options = o as HostOptions
    else delete target.options
  }
  return changed
}

const has = (t: Settable | undefined, patch: BulkPatch): boolean => {
  if (!t) return false
  const r = t as Record<string, unknown>
  return touched(patch).some((f) => (f.startsWith('options.') ? t.options?.[f.slice(8) as keyof HostOptions] !== undefined : r[f] !== undefined))
}

/** Folder ids below `ids` (not including them). */
export function descendantFolders(folders: Pick<Folder, 'id' | 'parentId'>[], ids: string[]): Set<string> {
  const out = new Set<string>()
  const walk = (id: string) => {
    for (const f of folders) if (f.parentId === id && !out.has(f.id)) (out.add(f.id), walk(f.id))
  }
  ids.forEach(walk)
  return out
}

/** Applies the request in place. Returns what changed. */
export function applyBulk(lib: { hosts: Host[]; folders: Folder[] }, req: BulkRequest): BulkImpact {
  const { patch } = req
  const impact: BulkImpact = { hosts: 0, folders: 0, overridden: 0 }
  const selFolders = req.folderIds.filter((id) => lib.folders.some((f) => f.id === id))
  const below = descendantFolders(lib.folders, selFolders)
  const hostIds = new Set(req.hostIds)
  const everything = req.folderMode === 'everything'
  if (everything) for (const h of lib.hosts) if (h.folderId && (below.has(h.folderId) || selFolders.includes(h.folderId))) hostIds.add(h.id)

  const hostOnly = (h: Host) => {
    if (patch.color !== undefined) patch.color === null ? delete h.color : (h.color = patch.color)
    if (patch.addTags?.length) h.tags = [...new Set([...(h.tags ?? []), ...patch.addTags])]
    if (patch.removeTags?.length && h.tags) h.tags = h.tags.filter((t) => !patch.removeTags!.includes(t))
    if (h.tags && !h.tags.length) delete h.tags
    if (patch.favorite !== undefined) h.favorite = patch.favorite || undefined
  }
  const direct = new Set(req.hostIds)
  for (const h of lib.hosts) {
    if (!hostIds.has(h.id)) continue
    // A host picked directly takes the values; one only reached through a folder just drops its own, to follow the folder.
    const viaFolderOnly = !direct.has(h.id)
    if (viaFolderOnly && has(h, patch)) impact.overridden++
    if (apply(h as Settable, patch, viaFolderOnly)) impact.hosts++
    hostOnly(h)
  }
  for (const f of lib.folders) {
    const picked = selFolders.includes(f.id)
    const under = below.has(f.id)
    if (!picked && !(under && everything)) continue
    if (picked) {
      f.defaults ??= {}
      if (apply(f.defaults as Settable, patch, false)) impact.folders++
      if (patch.color !== undefined) patch.color === null ? delete f.color : (f.color = patch.color)
    } else if (f.defaults) {
      if (has(f.defaults as Settable, patch)) impact.overridden++
      if (apply(f.defaults as Settable, patch, true)) impact.folders++
    }
    if (f.defaults && !Object.keys(f.defaults).length) delete f.defaults
  }
  if (patch.moveTo !== undefined) {
    const to = patch.moveTo ?? undefined
    const blocked = new Set<string>()
    if (to) for (const id of [to, ...[...lib.folders].filter((f) => descendantsOf(lib.folders, f.id).has(to)).map((f) => f.id)]) blocked.add(id)
    for (const h of lib.hosts) if (direct.has(h.id)) h.folderId = to
    for (const f of lib.folders) if (selFolders.includes(f.id) && !blocked.has(f.id)) f.parentId = to
  }
  return impact
}

const descendantsOf = (folders: Pick<Folder, 'id' | 'parentId'>[], id: string) => descendantFolders(folders, [id])

/** What a request would change, without changing anything (for the "N hosts, M overridden" line). */
export function bulkImpact(lib: { hosts: Host[]; folders: Folder[] }, req: BulkRequest): BulkImpact {
  return applyBulk({ hosts: structuredClone(lib.hosts), folders: structuredClone(lib.folders) }, req)
}

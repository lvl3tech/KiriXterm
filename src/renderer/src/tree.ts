import type { Folder, Host, Settings } from '@shared/types'

export const ROOT = '' // key for the top level

export interface Tree {
  folders: Map<string, Folder[]>
  hosts: Map<string, Host[]>
  byId: Map<string, Folder>
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

export function buildTree(folders: Folder[], hosts: Host[], sort: Settings['hostSort']): Tree {
  const fm = new Map<string, Folder[]>()
  const hm = new Map<string, Host[]>()
  for (const f of folders) fm.set(f.parentId ?? ROOT, [...(fm.get(f.parentId ?? ROOT) ?? []), f])
  for (const h of hosts) hm.set(h.folderId ?? ROOT, [...(hm.get(h.folderId ?? ROOT) ?? []), h])
  const manual = (a: { order?: number; name: string }, b: { order?: number; name: string }) => (a.order ?? 1e9) - (b.order ?? 1e9) || byName(a, b)
  for (const list of fm.values()) list.sort(sort === 'manual' ? manual : byName)
  for (const list of hm.values())
    list.sort(sort === 'manual' ? manual : sort === 'recent' ? (a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0) || byName(a, b) : byName)
  return { folders: fm, hosts: hm, byId: new Map(folders.map((f) => [f.id, f])) }
}

/** Folders from the top level down to (and including) folderId. */
export function pathTo(byId: Map<string, Folder>, folderId?: string): Folder[] {
  const out: Folder[] = []
  const seen = new Set<string>()
  let id = folderId
  while (id && !seen.has(id)) {
    seen.add(id)
    const f = byId.get(id)
    if (!f) break
    out.unshift(f)
    id = f.parentId
  }
  return out
}

export const pathText = (byId: Map<string, Folder>, folderId?: string, sep = ' › ') => pathTo(byId, folderId).map((f) => f.name).join(sep)

/** Number of hosts in a folder and all its subfolders. */
export function countHosts(t: Tree, folderId: string, memo = new Map<string, number>()): number {
  if (memo.has(folderId)) return memo.get(folderId)!
  let n = t.hosts.get(folderId)?.length ?? 0
  for (const c of t.folders.get(folderId) ?? []) n += countHosts(t, c.id, memo)
  memo.set(folderId, n)
  return n
}

/** "Folder" options for a <select>, indented by depth. */
export function folderOptions(t: Tree): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = []
  const walk = (parent: string, depth: number) => {
    for (const f of t.folders.get(parent) ?? []) {
      out.push({ id: f.id, label: '\u00a0\u00a0\u00a0'.repeat(depth) + f.name })
      walk(f.id, depth + 1)
    }
  }
  walk(ROOT, 0)
  return out
}

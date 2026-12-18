import { describe, expect, it } from 'vitest'
import { applyBulk, bulkImpact, descendantFolders } from '../src/shared/bulk'
import type { Folder, Host } from '../src/shared/types'

const host = (id: string, folderId?: string, extra: Partial<Host> = {}): Host => ({ id, name: id, protocol: 'ssh', host: id, folderId, ...extra })
const world = () => ({
  folders: [
    { id: 'A', name: 'A' },
    { id: 'B', name: 'B', parentId: 'A', defaults: { options: { keepaliveSec: 5 }, username: 'old' } },
    { id: 'C', name: 'C', parentId: 'B' },
    { id: 'Z', name: 'Z' }
  ] as Folder[],
  hosts: [host('h1', 'A'), host('h2', 'B', { username: 'bob', options: { keepaliveSec: 9, fontSize: 12 } }), host('h3', 'C'), host('h4', 'Z'), host('h5')]
})

describe('bulk edit', () => {
  it('sets a selected folder’s default only, leaving what the hosts below have of their own', () => {
    const w = world()
    const r = applyBulk(w, { hostIds: [], folderIds: ['A'], folderMode: 'defaults', patch: { options: { legacySsh: true } } })
    expect(w.folders[0].defaults?.options).toEqual({ legacySsh: true })
    expect(w.hosts[1].options).toEqual({ keepaliveSec: 9, fontSize: 12 })
    expect(r).toMatchObject({ folders: 1, hosts: 0, overridden: 0 })
  })
  it('“everything” also removes the changed fields from folders and hosts below so they all follow the folder', () => {
    const w = world()
    const patch = { options: { keepaliveSec: 30 }, username: 'admin' }
    expect(bulkImpact(w, { hostIds: [], folderIds: ['A'], folderMode: 'everything', patch }).overridden).toBe(2)
    applyBulk(w, { hostIds: [], folderIds: ['A'], folderMode: 'everything', patch })
    expect(w.folders[0].defaults).toEqual({ options: { keepaliveSec: 30 }, username: 'admin' })
    expect(w.folders[1].defaults).toBeUndefined() // B's own defaults were all cleared
    expect(w.hosts[1]).toMatchObject({ options: { fontSize: 12 } })
    expect(w.hosts[1].username).toBeUndefined()
    expect(w.hosts[3].options).toBeUndefined() // outside the folder: untouched
  })
  it('sets the values on hosts picked directly, and null clears them', () => {
    const w = world()
    applyBulk(w, { hostIds: ['h4', 'h5'], folderIds: [], folderMode: 'defaults', patch: { username: 'ops', options: { encoding: 'latin1' as never, keepaliveSec: 15 } } })
    expect(w.hosts[3]).toMatchObject({ username: 'ops', options: { keepaliveSec: 15 } })
    applyBulk(w, { hostIds: ['h4'], folderIds: [], folderMode: 'defaults', patch: { username: null, options: { keepaliveSec: null } } })
    expect(w.hosts[3].username).toBeUndefined()
    expect(w.hosts[3].options).toEqual({ encoding: 'latin1' })
  })
  it('tags, favorite and color, and moves without making a folder its own parent', () => {
    const w = world()
    applyBulk(w, { hostIds: ['h1', 'h5'], folderIds: [], folderMode: 'defaults', patch: { addTags: ['core', 'lab'], favorite: true, color: '#ff0000' } })
    applyBulk(w, { hostIds: ['h1'], folderIds: [], folderMode: 'defaults', patch: { removeTags: ['lab'] } })
    expect(w.hosts[0]).toMatchObject({ tags: ['core'], favorite: true, color: '#ff0000' })
    applyBulk(w, { hostIds: ['h5'], folderIds: ['A', 'Z'], folderMode: 'defaults', patch: { moveTo: 'C' } })
    expect(w.hosts[4].folderId).toBe('C')
    expect(w.folders.find((f) => f.id === 'A')!.parentId).toBeUndefined() // A can't go into its own child
    expect(w.folders.find((f) => f.id === 'Z')!.parentId).toBe('C')
  })
  it('finds every folder below', () => {
    expect([...descendantFolders(world().folders, ['A'])].sort()).toEqual(['B', 'C'])
  })
})

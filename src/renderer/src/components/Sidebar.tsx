import {
  ChevronDown,
  ChevronRight,
  CheckSquare,
  ChevronsDownUp,
  SlidersHorizontal,
  FolderInput,
  X,
  Copy,
  Download,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  History,
  Monitor,
  Pencil,
  Play,
  Plus,
  Search,
  Server,
  Share,
  Star,
  Trash2, StickyNote } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { ExportScope, Folder, Host, Settings, ShellProfile } from '@shared/types'
import { buildTree, countHosts, pathTo, ROOT, type Tree } from '../tree'
import { ContextMenu, type MenuItem } from './ui'

interface Props {
  hosts: Host[]
  folders: Folder[]
  shells: ShellProfile[]
  settings: Settings
  /** host id -> live state, from the open tabs */
  live: Record<string, 'connected' | 'connecting'>
  /** The host in the focused tab; its folder path is highlighted. */
  activeHostId?: string
  /** Bumped to expand and scroll to a folder or host (from the breadcrumb). */
  reveal?: { id: string; n: number }
  onConnect: (h: Host) => void
  onOpenShell: (s: ShellProfile) => void
  onEditHost: (h?: Host, folderId?: string) => void
  onDuplicateHost: (h: Host) => void
  onDeleteHost: (h: Host) => void
  onToggleFavorite: (h: Host) => void
  onEditFolder: (f?: Folder, parentId?: string) => void
  onDeleteFolder: (f: Folder) => void
  onMoveHost: (id: string, folderId?: string, beforeId?: string) => void
  onMoveFolder: (id: string, parentId?: string, beforeId?: string) => void
  onImport: () => void
  onExport: (scope: ExportScope) => void
  /** Open the multi-edit dialog for these hosts and folders (move: with the "Move to folder" box ticked). */
  onBulkEdit: (hostIds: string[], folderIds: string[], move?: boolean) => void
  onBulkConnect: (hosts: Host[]) => void
  onBulkDelete: (hostIds: string[], folderIds: string[]) => void
}

const PALETTE = ['#ff8fa3', '#ffc46b', '#7ee2a8', '#6fc3ff', '#b9a6ff', '#ff9f6b', '#5fe0d0', '#f39ce6']
export function hostColor(h: Host) {
  if (h.color) return h.color
  let n = 0
  for (const c of h.folderId ?? h.name) n = (n * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[n % PALETTE.length]
}
export function initials(name: string) {
  const parts = name.split(/[-_.\s]+/).filter(Boolean)
  const a = parts[0]?.[0] ?? '?'
  const b = parts.length > 1 ? (parts[parts.length - 1].match(/\d+/)?.[0]?.slice(-1) ?? parts[1][0]) : (parts[0]?.[1] ?? '')
  return (a + b).toUpperCase()
}

type Drag = { type: 'host' | 'folder'; id: string }
const DND = 'application/x-kiri-item'

function useStoredSet(key: string) {
  const [set, setSet] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[])
    } catch {
      return new Set()
    }
  })
  useEffect(() => localStorage.setItem(key, JSON.stringify([...set])), [key, set])
  return [set, setSet] as const
}

export function Sidebar(p: Props) {
  const { hosts, folders, settings, live, activeHostId } = p
  const [q, setQ] = useState('')
  const [open, setOpen] = useStoredSet('tree.open')
  const [closedSections, setClosedSections] = useStoredSet('tree.sections')
  const [menu, setMenu] = useState<{ x: number; y: number; items: (MenuItem | null)[] }>()
  const [dropTarget, setDropTarget] = useState<string>()
  const [flash, setFlash] = useState<string>()
  const scroller = useRef<HTMLDivElement>(null)
  // Multi-select: Ctrl/Cmd-click toggles, Shift-click selects a range, or turn on the checkboxes.
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [selectMode, setSelectMode] = useState(false)
  const anchor = useRef<string>(undefined)

  const tree = useMemo(() => buildTree(folders, hosts, settings.hostSort), [folders, hosts, settings.hostSort])
  const counts = useMemo(() => {
    const memo = new Map<string, number>()
    for (const f of folders) countHosts(tree, f.id, memo)
    return memo
  }, [tree, folders])

  const activeHost = hosts.find((h) => h.id === activeHostId)
  const activePath = useMemo(() => new Set(pathTo(tree.byId, activeHost?.folderId).map((f) => f.id)), [tree, activeHost])

  // Open the folders leading to the host you're working in.
  useEffect(() => {
    if (activePath.size) setOpen((o) => (([...activePath].every((id) => o.has(id))) ? o : new Set([...o, ...activePath])))
  }, [activePath, setOpen])

  // Breadcrumb clicks: expand to the item, scroll it into view and flash it.
  useEffect(() => {
    if (!p.reveal) return
    const { id } = p.reveal
    const host = hosts.find((h) => h.id === id)
    const chain = pathTo(tree.byId, host ? host.folderId : id).map((f) => f.id)
    setQ('')
    setOpen((o) => new Set([...o, ...chain]))
    setFlash(id)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => scroller.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
    )
    const t = setTimeout(() => setFlash(undefined), 1600)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.reveal?.n])

  // Filtering: which hosts match, and which folders must be shown (and opened) to reach them.
  const filter = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return undefined
    const hostIds = new Set<string>()
    const folderIds = new Set<string>()
    const matchedFolders = folders.filter((f) => f.name.toLowerCase().includes(needle))
    // A matching folder shows everything inside it.
    const inMatched = new Set<string>()
    const addTree = (id: string) => {
      inMatched.add(id)
      for (const c of tree.folders.get(id) ?? []) addTree(c.id)
    }
    matchedFolders.forEach((f) => addTree(f.id))
    for (const h of hosts) {
      const hit =
        (h.folderId && inMatched.has(h.folderId)) ||
        [h.name, h.host, h.username, h.notes, ...(h.tags ?? [])].some((v) => v?.toLowerCase().includes(needle))
      if (!hit) continue
      hostIds.add(h.id)
      pathTo(tree.byId, h.folderId).forEach((f) => folderIds.add(f.id))
    }
    for (const id of inMatched) pathTo(tree.byId, id).forEach((f) => folderIds.add(f.id))
    return { hostIds, folderIds }
  }, [q, hosts, folders, tree])

  const isOpen = (id: string) => (filter ? filter.folderIds.has(id) : open.has(id))
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  /** Ids in the order they are drawn in the Hosts tree, for Shift-click ranges. */
  const visibleOrder = (): string[] => {
    const out: string[] = []
    const walk = (parent: string) => {
      for (const f of tree.folders.get(parent) ?? []) {
        if (filter && !filter.folderIds.has(f.id)) continue
        out.push(f.id)
        if (isOpen(f.id)) walk(f.id)
      }
      for (const h of tree.hosts.get(parent) ?? []) if (!filter || filter.hostIds.has(h.id)) out.push(h.id)
    }
    walk(ROOT)
    return out
  }
  const pick = (id: string, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): boolean => {
    const multi = e.ctrlKey || e.metaKey
    if (!multi && !e.shiftKey && !selectMode) return false
    if (e.shiftKey && anchor.current) {
      const order = visibleOrder()
      const a = order.indexOf(anchor.current)
      const b = order.indexOf(id)
      if (a >= 0 && b >= 0) {
        const [from, to] = a < b ? [a, b] : [b, a]
        setSel((s) => new Set([...s, ...order.slice(from, to + 1)]))
        return true
      }
    }
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
    anchor.current = id
    return true
  }
  const selHosts = hosts.filter((h) => sel.has(h.id))
  const selFolders = folders.filter((f) => sel.has(f.id))
  const clearSel = () => (setSel(new Set()), setSelectMode(false))
  const hostIdsIn = (folderId: string): string[] => {
    const out: string[] = []
    const walk = (id: string) => {
      for (const h of tree.hosts.get(id) ?? []) out.push(h.id)
      for (const c of tree.folders.get(id) ?? []) walk(c.id)
    }
    walk(folderId)
    return out
  }
  // Drop selections that no longer exist (deleted, merged).
  useEffect(() => {
    setSel((s) => {
      const alive = new Set([...hosts.map((h) => h.id), ...folders.map((f) => f.id)])
      const n = new Set([...s].filter((id) => alive.has(id)))
      return n.size === s.size ? s : n
    })
  }, [hosts, folders])
  const selectionMenu = (): (MenuItem | null)[] => [
    { label: `Edit settings for ${sel.size} selected…`, icon: <SlidersHorizontal size={14} />, run: () => p.onBulkEdit(selHosts.map((h) => h.id), selFolders.map((f) => f.id)) },
    { label: 'Move to folder…', icon: <FolderInput size={14} />, run: () => p.onBulkEdit(selHosts.map((h) => h.id), selFolders.map((f) => f.id), true) },
    { label: `Connect ${selHosts.length} host${selHosts.length === 1 ? '' : 's'}`, icon: <Play size={14} />, disabled: selHosts.length === 0, run: () => p.onBulkConnect(selHosts) },
    null,
    { label: `Delete ${sel.size} selected…`, icon: <Trash2 size={14} />, danger: true, run: () => p.onBulkDelete(selHosts.map((h) => h.id), selFolders.map((f) => f.id)) },
    { label: 'Clear selection', icon: <X size={14} />, run: clearSel }
  ]

  // Drag and drop
  const onDragStart = (e: DragEvent, d: Drag) => {
    e.dataTransfer.setData(DND, JSON.stringify(d))
    e.dataTransfer.effectAllowed = 'move'
  }
  const readDrag = (e: DragEvent): Drag | undefined => {
    try {
      return JSON.parse(e.dataTransfer.getData(DND))
    } catch {
      return undefined
    }
  }
  const dropProps = (key: string, onDrop: (d: Drag) => void) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DND)) return
      e.preventDefault()
      e.stopPropagation()
      setDropTarget(key)
    },
    onDragLeave: () => setDropTarget((t) => (t === key ? undefined : t)),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setDropTarget(undefined)
      const d = readDrag(e)
      if (d) onDrop(d)
    }
  })
  const dropInto = (folderId: string | undefined) => (d: Drag) => {
    if (d.type === 'host') p.onMoveHost(d.id, folderId)
    else if (d.id !== folderId) p.onMoveFolder(d.id, folderId)
    if (folderId) setOpen((o) => new Set(o).add(folderId))
  }

  const folderMenu = (f: Folder): (MenuItem | null)[] => [
    { label: 'New host here', icon: <Plus size={14} />, run: () => p.onEditHost(undefined, f.id) },
    { label: 'New folder inside', icon: <FolderPlus size={14} />, run: () => p.onEditFolder(undefined, f.id) },
    null,
    { label: 'Rename, color and defaults…', icon: <Pencil size={14} />, run: () => p.onEditFolder(f) },
    { label: 'Edit settings for everything inside…', icon: <SlidersHorizontal size={14} />, run: () => p.onBulkEdit([], [f.id]) },
    { label: 'Select the hosts inside', icon: <CheckSquare size={14} />, run: () => setSel(new Set([...sel, ...hostIdsIn(f.id)])) },
    { label: 'Export folder…', icon: <Share size={14} />, run: () => p.onExport({ kind: 'folder', id: f.id }) },
    null,
    { label: 'Delete folder…', icon: <Trash2 size={14} />, danger: true, run: () => p.onDeleteFolder(f) }
  ]
  const hostMenu = (h: Host): (MenuItem | null)[] => [
    { label: 'Connect', icon: <Play size={14} />, run: () => p.onConnect(h) },
    { label: 'Edit…', icon: <Pencil size={14} />, run: () => p.onEditHost(h) },
    { label: 'Duplicate', icon: <Copy size={14} />, run: () => p.onDuplicateHost(h) },
    { label: h.favorite ? 'Remove from favorites' : 'Add to favorites', icon: <Star size={14} />, run: () => p.onToggleFavorite(h) },
    { label: 'Export…', icon: <Share size={14} />, run: () => p.onExport({ kind: 'host', id: h.id }) },
    null,
    { label: 'Delete…', icon: <Trash2 size={14} />, danger: true, run: () => p.onDeleteHost(h) }
  ]

  const compact = settings.density === 'compact'

  const hostRow = (h: Host, key = h.id) => {
    const c = hostColor(h)
    const state = live[h.id]
    const sub =
      h.protocol === 'local'
        ? h.shell
        : h.protocol === 'serial'
          ? `${h.host || 'No COM port'} · ${h.serial?.baudRate ?? 9600}`
          : `${h.username ? h.username + '@' : ''}${h.host}${h.port && h.port !== (h.protocol === 'telnet' ? 23 : 22) ? ':' + h.port : ''}`
    return (
      <div
        key={key}
        data-id={h.id}
        className={
          'card' +
          (compact ? ' compact' : '') +
          (state ? ' live' : '') +
          (h.id === activeHostId ? ' current' : '') +
          (flash === h.id ? ' flash' : '') +
          (sel.has(h.id) ? ' selected' : '') +
          (dropTarget === 'h:' + key ? ' drop-before' : '')
        }
        draggable
        onDragStart={(e) => onDragStart(e, { type: 'host', id: h.id })}
        {...dropProps('h:' + key, (d) => (d.type === 'host' ? p.onMoveHost(d.id, h.folderId, h.id) : p.onMoveFolder(d.id, h.folderId)))}
        onClick={(e) => pick(h.id, e)}
        onDoubleClick={(e) => !(e.ctrlKey || e.metaKey || e.shiftKey || selectMode) && p.onConnect(h)}
        onContextMenu={(e) => {
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY, items: sel.has(h.id) && sel.size > 1 ? selectionMenu() : hostMenu(h) })
        }}
        title={`${h.name}\n${sub}${h.notes ? '\n\n' + h.notes.slice(0, 400) : ''}\n\nDouble-click to connect`}
      >
        {(selectMode || sel.size > 0) && (
          <input type="checkbox" className="sel-box" aria-label={`Select ${h.name}`} checked={sel.has(h.id)} onClick={(e) => e.stopPropagation()} onChange={() => pick(h.id, { ctrlKey: true, metaKey: false, shiftKey: false })} />
        )}
        {compact ? (
          <span className="dot" style={{ background: c }} />
        ) : (
          <div className="avatar" style={{ color: c, background: `color-mix(in srgb, ${c} 18%, transparent)` }}>
            <Server size={15} />
          </div>
        )}
        <div className="card-text">
          <span className="row-name" title={h.name}>
            {h.name}
            {h.favorite && <Star size={10} className="fav" />}
            {h.notes && <StickyNote size={10} className="card-note" />}
          </span>
          {!compact && <span className="row-sub">{sub}</span>}
        </div>
        <span className="card-state">
          {state ? (
            <>
              <i className={'pulse ' + state} />
              {state === 'connected' ? 'live' : '…'}
            </>
          ) : (
            !compact && h.protocol !== 'ssh' && <span className="proto">{h.protocol.toUpperCase()}</span>
          )}
        </span>
        <span className="row-actions">
          <button title="Edit" onClick={() => p.onEditHost(h)}>
            <Pencil size={13} />
          </button>
          <button title="Delete" onClick={() => p.onDeleteHost(h)}>
            <Trash2 size={13} />
          </button>
        </span>
      </div>
    )
  }

  const renderFolder = (f: Folder): ReactNode => {
    const childFolders = (tree.folders.get(f.id) ?? []).filter((c) => !filter || filter.folderIds.has(c.id))
    const childHosts = (tree.hosts.get(f.id) ?? []).filter((h) => !filter || filter.hostIds.has(h.id))
    const opened = isOpen(f.id)
    const onPath = activePath.has(f.id)
    return (
      <div key={f.id} className="tree-node">
        <div
          data-id={f.id}
          className={
            'folder-row' + (onPath ? ' on-path' : '') + (sel.has(f.id) ? ' selected' : '') + (flash === f.id ? ' flash' : '') + (dropTarget === 'f:' + f.id ? ' drop-into' : '')
          }
          draggable
          onDragStart={(e) => onDragStart(e, { type: 'folder', id: f.id })}
          {...dropProps('f:' + f.id, dropInto(f.id))}
          onClick={(e) => !pick(f.id, e) && toggle(f.id)}
          onContextMenu={(e) => {
            e.preventDefault()
            setMenu({ x: e.clientX, y: e.clientY, items: sel.has(f.id) && sel.size > 1 ? selectionMenu() : folderMenu(f) })
          }}
          title={pathTo(tree.byId, f.id)
            .map((x) => x.name)
            .join(' › ')}
        >
          {(selectMode || sel.size > 0) && (
            <input type="checkbox" className="sel-box" aria-label={`Select ${f.name}`} checked={sel.has(f.id)} onClick={(e) => e.stopPropagation()} onChange={() => pick(f.id, { ctrlKey: true, metaKey: false, shiftKey: false })} />
          )}
          <span className="chev">{opened ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
          {opened ? (
            <FolderOpen size={14} className="folder-icon" style={f.color ? { color: f.color } : undefined} />
          ) : (
            <FolderIcon size={14} className="folder-icon" style={f.color ? { color: f.color } : undefined} />
          )}
          <span className="folder-name">{f.name}</span>
          <span className="count">{counts.get(f.id) ?? 0}</span>
          <span className="folder-actions">
            <button title="New host here" onClick={(e) => (e.stopPropagation(), p.onEditHost(undefined, f.id))}>
              <Plus size={13} />
            </button>
            <button title="Delete folder" onClick={(e) => (e.stopPropagation(), p.onDeleteFolder(f))}>
              <Trash2 size={13} />
            </button>
          </span>
        </div>
        {opened && (childFolders.length > 0 || childHosts.length > 0) && (
          <div className={'tree-children' + (onPath ? ' on-path' : '')}>
            {childFolders.map(renderFolder)}
            {childHosts.map((h) => hostRow(h))}
          </div>
        )}
      </div>
    )
  }

  const topFolders = (tree.folders.get(ROOT) ?? []).filter((f) => !filter || filter.folderIds.has(f.id))
  const topHosts = (tree.hosts.get(ROOT) ?? []).filter((h) => !filter || filter.hostIds.has(h.id))
  const favorites = hosts.filter((h) => h.favorite)
  const recent = [...hosts]
    .filter((h) => h.lastUsed)
    .sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0))
    .slice(0, 5)

  const section = (key: string, title: ReactNode, body: ReactNode, extra?: ReactNode) => (
    <div>
      <div className="section-title clickable" onClick={() => setClosedSections((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })}>
        {closedSections.has(key) ? <ChevronRight size={12} /> : <ChevronDown size={12} />} {title}
        {extra}
      </div>
      {!closedSections.has(key) && body}
    </div>
  )

  return (
    <aside className="sidebar">
      <div className="sidebar-heading"><h2>Sessions</h2><button className="icon-btn" title="Add saved session" onClick={() => p.onEditHost()}><Plus size={16} /></button></div>
      <div className="search">
        <Search size={14} />
        <input aria-label="Filter sessions" placeholder="Filter sessions…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (q ? setQ('') : clearSel())} />
      </div>

      <div className="sidebar-scroll" ref={scroller}>
        {!filter && (
          <>
            {section(
              'local',
              'Local',
              <div className="shell-chips">
                {p.shells.map((s) => (
                  <button key={s.id} className="chip" onClick={() => p.onOpenShell(s)} title={`Open ${s.name}`}>
                    <Monitor size={13} /> {s.name}
                  </button>
                ))}
              </div>
            )}
            {favorites.length > 0 &&
              section(
                'fav',
                <>
                  <Star size={11} /> Favorites
                </>,
                favorites.map((h) => hostRow(h, 'fav-' + h.id))
              )}
            {recent.length > 0 &&
              section(
                'recent',
                <>
                  <History size={11} /> Recent
                </>,
                recent.map((h) => hostRow(h, 'recent-' + h.id))
              )}
          </>
        )}

        <div
          className={'section-title hosts-title' + (dropTarget === 'root' ? ' drop-into' : '')}
          {...dropProps('root', dropInto(undefined))}
          title="Drop here to move to the top level"
        >
          Hosts
          <span className="count">{filter ? filter.hostIds.size : hosts.length}</span>
          <span className="title-actions">
            <button className={selectMode || sel.size ? 'on' : ''} title="Select several hosts and folders (or Ctrl-click, Shift-click)" onClick={() => (selectMode || sel.size ? clearSel() : setSelectMode(true))}>
              <CheckSquare size={13} />
            </button>
            <button title="New folder" onClick={() => p.onEditFolder(undefined, undefined)}>
              <FolderPlus size={13} />
            </button>
            <button title="Export hosts (all, or right-click a folder or host)" onClick={() => p.onExport({ kind: 'all' })}>
              <Share size={13} />
            </button>
            <button title="Collapse all folders" onClick={() => setOpen(new Set(activePath))}>
              <ChevronsDownUp size={13} />
            </button>
          </span>
        </div>
        <div className="tree">
          {topFolders.map(renderFolder)}
          {topHosts.map((h) => hostRow(h))}
        </div>

        {filter && filter.hostIds.size === 0 && <div className="empty">Nothing matches "{q}".</div>}
        {hosts.length === 0 && folders.length === 0 && (
          <div className="empty">
            <p>No saved hosts yet.</p>
            <button className="btn primary" onClick={p.onImport}>
              Import from another app
            </button>
          </div>
        )}
      </div>

      {sel.size > 0 && (
        <div className="select-bar">
          <span className="grow">
            {[selHosts.length && `${selHosts.length} host${selHosts.length === 1 ? '' : 's'}`, selFolders.length && `${selFolders.length} folder${selFolders.length === 1 ? '' : 's'}`].filter(Boolean).join(', ')} selected
          </span>
          <button className="btn small primary" title="Change the same settings on all of them" onClick={() => p.onBulkEdit(selHosts.map((h) => h.id), selFolders.map((f) => f.id))}>
            <SlidersHorizontal size={12} /> Edit
          </button>
          <button className="btn small" title="Move to a folder" onClick={() => p.onBulkEdit(selHosts.map((h) => h.id), selFolders.map((f) => f.id), true)}>
            <FolderInput size={12} /> Move
          </button>
          <button className="btn small" disabled={!selHosts.length} title="Open a tab for each selected host" onClick={() => p.onBulkConnect(selHosts)}>
            <Play size={12} /> Connect
          </button>
          <button className="btn small" title="Delete the selected hosts and folders" onClick={() => p.onBulkDelete(selHosts.map((h) => h.id), selFolders.map((f) => f.id))}>
            <Trash2 size={12} />
          </button>
          <button className="btn small" title="Clear the selection (Esc)" onClick={clearSel}>
            <X size={12} />
          </button>
        </div>
      )}
      <div className="sidebar-footer">
        <button className="btn import-sessions" onClick={p.onImport}>
          <Download size={14} /> Import sessions
        </button>
      </div>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(undefined)} />}
    </aside>
  )
}

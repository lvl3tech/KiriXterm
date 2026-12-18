import { LayoutGrid, Monitor, Server, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Folder, Host, ShellProfile, Workspace } from '@shared/types'
import { pathText } from '../tree'

export type PaletteAction = { key: string; label: string; run: () => void }

type Item = { key: string; label: string; sub?: string; icon: 'host' | 'shell' | 'workspace' | 'action'; run: () => void }

export function CommandPalette({ hosts, folders, shells, workspaces = [], actions = [], onConnect, onOpenShell, onOpenWorkspace, onClose }: {
  hosts: Host[]
  workspaces?: Workspace[]
  actions?: PaletteAction[]
  onOpenWorkspace?: (w: Workspace) => void
  folders: Folder[]
  shells: ShellProfile[]
  onConnect: (h: Host) => void
  onOpenShell: (s: ShellProfile) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])
  const items = useMemo<Item[]>(() => {
    const all: Item[] = [
      ...workspaces.map((w) => ({ key: 'ws-' + w.id, label: w.name, sub: `Workspace · ${w.tabs.length} tab${w.tabs.length === 1 ? '' : 's'}`, icon: 'workspace' as const, run: () => onOpenWorkspace?.(w) })),
      ...hosts.map((h) => {
        const path = pathText(byId, h.folderId)
        return { key: h.id, label: h.name, sub: `${path ? path + ' · ' : ''}${h.username ? h.username + '@' : ''}${h.host ?? ''}`, icon: 'host' as const, run: () => onConnect(h) }
      }),
      ...actions.map((action) => ({ ...action, icon: 'action' as const, sub: 'Action' })),
      ...shells.map((s) => ({ key: 'sh-' + s.id, label: s.name, sub: 'Local shell', icon: 'shell' as const, run: () => onOpenShell(s) }))
    ]
    const n = q.toLowerCase()
    return n ? all.filter((i) => (i.label + ' ' + (i.sub ?? '')).toLowerCase().includes(n)) : all
  }, [q, hosts, shells, workspaces, actions, onConnect, onOpenShell, onOpenWorkspace, byId])

  return (
    <div className="modal-backdrop top" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          placeholder="Find a session or action…"
          aria-label="Find a session or action"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setSel(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setSel((s) => Math.min(s + 1, items.length - 1))
            else if (e.key === 'ArrowUp') setSel((s) => Math.max(s - 1, 0))
            else if (e.key === 'Enter' && items[sel]) {
              items[sel].run()
              onClose()
            } else if (e.key === 'Escape') onClose()
          }}
        />
        <div className="palette-list">
          {items.slice(0, 50).map((it, i) => (
            <button
              key={it.key}
              className={'row' + (i === sel ? ' sel' : '')}
              onMouseEnter={() => setSel(i)}
              onClick={() => {
                it.run()
                onClose()
              }}
            >
              {it.icon === 'host' ? <Server size={15} className="row-icon" /> : it.icon === 'workspace' ? <LayoutGrid size={15} className="row-icon" /> : it.icon === 'action' ? <Zap size={15} className="row-icon" /> : <Monitor size={15} className="row-icon" />}
              <span className="row-name">{it.label}</span>
              <span className="row-sub">{it.sub}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

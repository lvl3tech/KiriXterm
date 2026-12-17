import { ChevronDown, ChevronRight, Download, Monitor, Pencil, Plus, Search, Server, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Host, ShellProfile } from '@shared/types'

interface Props {
  hosts: Host[]
  shells: ShellProfile[]
  onConnect: (h: Host) => void
  onOpenShell: (s: ShellProfile) => void
  onEdit: (h?: Host) => void
  onDelete: (h: Host) => void
  onImport: () => void
}

export function Sidebar({ hosts, shells, onConnect, onOpenShell, onEdit, onDelete, onImport }: Props) {
  const [q, setQ] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const match = (h: Host) =>
      !needle || [h.name, h.host, h.username, h.group, ...(h.tags ?? [])].some((v) => v?.toLowerCase().includes(needle))
    const map = new Map<string, Host[]>()
    for (const h of hosts.filter(match).sort((a, b) => a.name.localeCompare(b.name))) {
      const g = h.group || 'Hosts'
      map.set(g, [...(map.get(g) ?? []), h])
    }
    return [...map.entries()].sort(([a], [b]) => (a === 'Hosts' ? -1 : b === 'Hosts' ? 1 : a.localeCompare(b)))
  }, [hosts, q])

  return (
    <aside className="sidebar">
      <div className="search">
        <Search size={14} />
        <input placeholder="Search hosts" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="sidebar-scroll">
        <div className="section-title">Local</div>
        {shells.map((s) => (
          <button key={s.id} className="row" onClick={() => onOpenShell(s)}>
            <Monitor size={15} className="row-icon" />
            <span className="row-name">{s.name}</span>
          </button>
        ))}

        {groups.map(([group, list]) => (
          <div key={group}>
            <button className="section-title clickable" onClick={() => setCollapsed((c) => ({ ...c, [group]: !c[group] }))}>
              {collapsed[group] ? <ChevronRight size={12} /> : <ChevronDown size={12} />} {group}
              <span className="count">{list.length}</span>
            </button>
            {!collapsed[group] &&
              list.map((h) => (
                <div key={h.id} className="row host-row" onDoubleClick={() => onConnect(h)} title="Double-click to connect">
                  <span className="dot" style={{ background: h.color || 'var(--accent)' }} />
                  <Server size={15} className="row-icon" />
                  <span className="row-text">
                    <span className="row-name">{h.name}</span>
                    <span className="row-sub">
                      {h.protocol === 'local' ? h.shell : `${h.username ? h.username + '@' : ''}${h.host}${h.port && h.port !== 22 ? ':' + h.port : ''}`}
                    </span>
                  </span>
                  <span className="row-actions">
                    <button title="Edit" onClick={() => onEdit(h)}>
                      <Pencil size={13} />
                    </button>
                    <button title="Delete" onClick={() => onDelete(h)}>
                      <Trash2 size={13} />
                    </button>
                  </span>
                </div>
              ))}
          </div>
        ))}

        {hosts.length === 0 && (
          <div className="empty">
            <p>No saved hosts yet.</p>
            <button className="btn primary" onClick={onImport}>
              Import from another app
            </button>
          </div>
        )}
      </div>

      <div className="sidebar-footer">
        <button className="btn ghost" onClick={() => onEdit()}>
          <Plus size={14} /> New host
        </button>
        <button className="btn ghost" onClick={onImport}>
          <Download size={14} /> Import
        </button>
      </div>
    </aside>
  )
}

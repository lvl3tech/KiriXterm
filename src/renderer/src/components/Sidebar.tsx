import { ChevronDown, ChevronRight, Download, Monitor, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Host, ShellProfile } from '@shared/types'

interface Props {
  hosts: Host[]
  shells: ShellProfile[]
  /** host id -> live state, from the open tabs */
  live: Record<string, 'connected' | 'connecting'>
  onConnect: (h: Host) => void
  onOpenShell: (s: ShellProfile) => void
  onEdit: (h?: Host) => void
  onDelete: (h: Host) => void
  onImport: () => void
}

const PALETTE = ['#ff8fa3', '#ffc46b', '#7ee2a8', '#6fc3ff', '#b9a6ff', '#ff9f6b', '#5fe0d0', '#f39ce6']
export function hostColor(h: Host) {
  if (h.color) return h.color
  let n = 0
  for (const c of h.group ?? h.name) n = (n * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[n % PALETTE.length]
}
export function initials(name: string) {
  const parts = name.split(/[-_.\s]+/).filter(Boolean)
  const a = parts[0]?.[0] ?? '?'
  const b = parts.length > 1 ? (parts[parts.length - 1].match(/\d+/)?.[0]?.slice(-1) ?? parts[1][0]) : (parts[0]?.[1] ?? '')
  return (a + b).toUpperCase()
}

export function Sidebar({ hosts, shells, live, onConnect, onOpenShell, onEdit, onDelete, onImport }: Props) {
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
        <input placeholder="Filter hosts" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="sidebar-scroll">
        <div className="section-title">Local</div>
        <div className="shell-chips">
          {shells.map((s) => (
            <button key={s.id} className="chip" onClick={() => onOpenShell(s)} title={`Open ${s.name}`}>
              <Monitor size={13} /> {s.name}
            </button>
          ))}
        </div>

        {groups.map(([group, list]) => (
          <div key={group}>
            <button className="section-title clickable" onClick={() => setCollapsed((c) => ({ ...c, [group]: !c[group] }))}>
              {collapsed[group] ? <ChevronRight size={12} /> : <ChevronDown size={12} />} {group}
              <span className="count">{list.length}</span>
            </button>
            {!collapsed[group] &&
              list.map((h) => {
                const c = hostColor(h)
                const state = live[h.id]
                return (
                  <div key={h.id} className={'card' + (state ? ' live' : '')} onDoubleClick={() => onConnect(h)} title="Double-click to connect">
                    <div className="avatar" style={{ color: c, background: `color-mix(in srgb, ${c} 18%, transparent)` }}>
                      {initials(h.name)}
                    </div>
                    <div className="card-text">
                      <span className="row-name">{h.name}</span>
                      <span className="row-sub">
                        {h.protocol === 'local' ? h.shell : `${h.username ? h.username + '@' : ''}${h.host}${h.port && h.port !== 22 ? ':' + h.port : ''}`}
                      </span>
                    </div>
                    <span className="card-state">
                      {state ? (
                        <>
                          <i className={'pulse ' + state} />
                          {state === 'connected' ? 'live' : '…'}
                        </>
                      ) : (
                        <span className="proto">{h.protocol.toUpperCase()}</span>
                      )}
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
                )
              })}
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

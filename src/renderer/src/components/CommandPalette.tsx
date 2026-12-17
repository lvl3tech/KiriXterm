import { Monitor, Server } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Host, ShellProfile } from '@shared/types'

type Item = { key: string; label: string; sub?: string; icon: 'host' | 'shell'; run: () => void }

export function CommandPalette({ hosts, shells, onConnect, onOpenShell, onClose }: {
  hosts: Host[]
  shells: ShellProfile[]
  onConnect: (h: Host) => void
  onOpenShell: (s: ShellProfile) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const items = useMemo<Item[]>(() => {
    const all: Item[] = [
      ...hosts.map((h) => ({ key: h.id, label: h.name, sub: `${h.username ? h.username + '@' : ''}${h.host ?? ''}`, icon: 'host' as const, run: () => onConnect(h) })),
      ...shells.map((s) => ({ key: 'sh-' + s.id, label: s.name, sub: 'Local shell', icon: 'shell' as const, run: () => onOpenShell(s) }))
    ]
    const n = q.toLowerCase()
    return n ? all.filter((i) => (i.label + ' ' + (i.sub ?? '')).toLowerCase().includes(n)) : all
  }, [q, hosts, shells, onConnect, onOpenShell])

  return (
    <div className="modal-backdrop top" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          placeholder="Connect to…"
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
              {it.icon === 'host' ? <Server size={15} className="row-icon" /> : <Monitor size={15} className="row-icon" />}
              <span className="row-name">{it.label}</span>
              <span className="row-sub">{it.sub}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

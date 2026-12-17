import { Bot, Command, PanelLeft, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_SETTINGS, type Host, type SessionStatus, type Settings, type ShellProfile } from '@shared/types'
import { AiPanel } from './components/AiPanel'
import { CommandPalette } from './components/CommandPalette'
import { HostEditor } from './components/HostEditor'
import { ImportDialog } from './components/ImportDialog'
import { Sidebar } from './components/Sidebar'
import { TerminalView, type TabSpec } from './components/TerminalView'

const h = window.kiri
let tabSeq = 0

function useDark(theme: Settings['theme']) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const [sys, setSys] = useState(mq.matches)
  useEffect(() => {
    const f = (e: MediaQueryListEvent) => setSys(e.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [mq])
  return theme === 'system' ? sys : theme === 'dark'
}

export function App() {
  const [hosts, setHosts] = useState<Host[]>([])
  const [shells, setShells] = useState<ShellProfile[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [tabs, setTabs] = useState<TabSpec[]>([])
  const [active, setActive] = useState<string>()
  const [status, setStatus] = useState<Record<string, SessionStatus>>({})
  const [editing, setEditing] = useState<Host | null>()
  const [importing, setImporting] = useState(false)
  const [palette, setPalette] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const [ai, setAi] = useState(() => localStorage.getItem('ai.open') === '1')
  const [toast, setToast] = useState<string>()
  const dark = useDark(settings.theme)

  const reload = () => h.hosts.list().then(setHosts)
  useEffect(() => {
    reload()
    h.shells.list().then(setShells)
    h.settings.get().then(setSettings)
  }, [])
  useEffect(() => localStorage.setItem('ai.open', ai ? '1' : '0'), [ai])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])

  const openTab = useCallback((t: Omit<TabSpec, 'id'>) => {
    const id = `tab-${++tabSeq}`
    setTabs((ts) => [...ts, { ...t, id }])
    setActive(id)
  }, [])
  const connect = useCallback((host: Host) => openTab({ title: host.name, kind: 'host', target: host.id }), [openTab])
  const openShell = useCallback((s: ShellProfile) => openTab({ title: s.name, kind: 'local', target: s.id }), [openTab])

  const closeTab = (id: string) => {
    setTabs((ts) => {
      const i = ts.findIndex((t) => t.id === id)
      const next = ts.filter((t) => t.id !== id)
      if (active === id) setActive(next[Math.max(0, i - 1)]?.id)
      return next
    })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (e.ctrlKey && !e.shiftKey && k === 'k') {
        e.preventDefault()
        setPalette(true)
      } else if (e.ctrlKey && e.shiftKey && k === 't') {
        e.preventDefault()
        if (shells[0]) openShell(shells[0])
      } else if (e.ctrlKey && e.shiftKey && k === 'w') {
        e.preventDefault()
        if (active) closeTab(active)
      } else if (e.ctrlKey && e.shiftKey && k === 'a') {
        e.preventDefault()
        setAi((v) => !v)
      } else if (e.ctrlKey && e.key === 'Tab' && tabs.length) {
        e.preventDefault()
        const i = tabs.findIndex((t) => t.id === active)
        setActive(tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, active, shells])

  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(undefined), 3000)
  }

  return (
    <div className={'app' + (sidebar ? '' : ' no-sidebar') + (ai ? ' with-ai' : '')}>
      <header className="titlebar">
        <div className="traffic">
          <button className="tl close" title="Close" onClick={h.window.close} />
          <button className="tl min" title="Minimize" onClick={h.window.minimize} />
          <button className="tl max" title="Zoom" onClick={h.window.maximize} />
        </div>
        <button className="icon-btn nodrag" title="Toggle sidebar" onClick={() => setSidebar((s) => !s)}>
          <PanelLeft size={15} />
        </button>
        <div className="tabs nodrag">
          {tabs.map((t) => (
            <div key={t.id} className={'tab' + (t.id === active ? ' active' : '')} onMouseDown={() => setActive(t.id)}>
              <span className={'status ' + (status[t.id] ?? 'connecting')} />
              <span className="tab-title">{t.title}</span>
              <button
                className="tab-close"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => closeTab(t.id)}
                title="Close tab (Ctrl+Shift+W)"
              >
                <X size={12} />
              </button>
            </div>
          ))}
          <button className="icon-btn" title="New local shell (Ctrl+Shift+T)" onClick={() => shells[0] && openShell(shells[0])}>
            <Plus size={15} />
          </button>
        </div>
        <span className="drag-fill" />
        <button className="icon-btn nodrag" title="Quick connect (Ctrl+K)" onClick={() => setPalette(true)}>
          <Command size={15} />
        </button>
        <button className={'icon-btn nodrag' + (ai ? ' on' : '')} title="AI assistant (Ctrl+Shift+A)" onClick={() => setAi((v) => !v)}>
          <Bot size={16} />
        </button>
      </header>

      {sidebar && (
        <Sidebar
          hosts={hosts}
          shells={shells}
          onConnect={connect}
          onOpenShell={openShell}
          onEdit={(x) => setEditing(x ?? null)}
          onDelete={async (x) => {
            if (confirm(`Delete "${x.name}"?`)) {
              await h.hosts.remove(x.id)
              reload()
            }
          }}
          onImport={() => setImporting(true)}
        />
      )}

      <main className="content">
        {tabs.length === 0 && (
          <div className="welcome">
            <h1>KiriXterm</h1>
            <p>Double-click a host to connect, or press <kbd>Ctrl</kbd> <kbd>K</kbd> to search.</p>
            <div className="welcome-actions">
              <button className="btn primary" onClick={() => shells[0] && openShell(shells[0])}>
                Open {shells[0]?.name ?? 'terminal'}
              </button>
              <button className="btn" onClick={() => setEditing(null)}>
                New host
              </button>
              <button className="btn" onClick={() => setImporting(true)}>
                Import sessions
              </button>
            </div>
          </div>
        )}
        {tabs.map((t) => (
          <TerminalView
            key={t.id}
            tab={t}
            active={t.id === active}
            dark={dark}
            settings={settings}
            onStatus={(id, s) => setStatus((m) => ({ ...m, [id]: s }))}
          />
        ))}
      </main>

      {ai && <AiPanel activeTabId={active} dark={dark} settings={settings} onClose={() => setAi(false)} />}

      {editing !== undefined && (
        <HostEditor
          host={editing ?? undefined}
          onClose={() => setEditing(undefined)}
          onSave={async (host, pw) => {
            await h.hosts.save(host, pw)
            setEditing(undefined)
            reload()
          }}
        />
      )}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={(n) => {
            setImporting(false)
            reload()
            flash(`Imported ${n} host${n === 1 ? '' : 's'}`)
          }}
        />
      )}
      {palette && <CommandPalette hosts={hosts} shells={shells} onConnect={connect} onOpenShell={openShell} onClose={() => setPalette(false)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

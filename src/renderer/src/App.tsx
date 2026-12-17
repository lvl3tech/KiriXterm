import { Bot, Columns2, FolderTree, PanelLeft, Plus, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { DEFAULT_SETTINGS, type Host, type SessionStatus, type Settings, type ShellProfile } from '@shared/types'
import { AiPanel } from './components/AiPanel'
import { CommandPalette } from './components/CommandPalette'
import { HostEditor } from './components/HostEditor'
import { ImportDialog } from './components/ImportDialog'
import { Logo } from './components/Logo'
import { SftpPanel } from './components/SftpPanel'
import { Sidebar } from './components/Sidebar'
import { TerminalView, type TabSpec } from './components/TerminalView'
import { terminals } from './terminals'

const k = window.kiri
let tabSeq = 0

function useDark(theme: Settings['theme']) {
  const mq = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), [])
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
  const [split, setSplit] = useState<string>()
  const [focused, setFocused] = useState<string>()
  const [status, setStatus] = useState<Record<string, SessionStatus>>({})
  const [sizes, setSizes] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<Host | null>()
  const [importing, setImporting] = useState(false)
  const [palette, setPalette] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const [ai, setAi] = useState(() => localStorage.getItem('ai.open') === '1')
  const [sftp, setSftp] = useState(false)
  const [toast, setToast] = useState<string>()
  const dark = useDark(settings.theme)

  const reload = () => k.hosts.list().then(setHosts)
  useEffect(() => {
    reload()
    k.shells.list().then(setShells)
    k.settings.get().then(setSettings)
  }, [])
  useEffect(() => localStorage.setItem('ai.open', ai ? '1' : '0'), [ai])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    k.window.setTheme(dark)
  }, [dark])

  const focusedTab = tabs.find((t) => t.id === (focused ?? active)) ?? tabs.find((t) => t.id === active)
  const focusedHost = focusedTab?.kind === 'host' ? hosts.find((h) => h.id === focusedTab.target) : undefined

  const openTab = useCallback((t: Omit<TabSpec, 'id'>) => {
    const id = `tab-${++tabSeq}`
    setTabs((ts) => [...ts, { ...t, id }])
    setActive(id)
    setFocused(id)
    return id
  }, [])
  const connect = useCallback((host: Host) => openTab({ title: host.name, kind: 'host', target: host.id }), [openTab])
  const openShell = useCallback((s: ShellProfile) => openTab({ title: s.name, kind: 'local', target: s.id }), [openTab])

  const selectTab = (id: string) => {
    if (id === split) {
      setFocused(id)
      return
    }
    setActive(id)
    setFocused(id)
  }

  const closeTab = (id: string) => {
    setTabs((ts) => {
      const i = ts.findIndex((t) => t.id === id)
      const next = ts.filter((t) => t.id !== id)
      if (id === split) {
        setSplit(undefined)
        setFocused(active)
      } else if (id === active) {
        const fallback = next.filter((t) => t.id !== split)[Math.max(0, i - 1)]?.id ?? split
        setActive(fallback)
        if (fallback === split) setSplit(undefined)
        setFocused(fallback)
      }
      return next
    })
  }

  /** Opens a second pane: a fresh connection to the same host, or the same kind of shell. */
  const splitRight = () => {
    if (split) {
      setSplit(undefined)
      setFocused(active)
      return
    }
    const base = tabs.find((t) => t.id === active)
    if (!base) return
    const id = `tab-${++tabSeq}`
    setTabs((ts) => [...ts, { ...base, id }])
    setSplit(id)
    setFocused(id)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      if (e.ctrlKey && !e.shiftKey && key === 'k') {
        e.preventDefault()
        setPalette(true)
      } else if (e.ctrlKey && e.shiftKey && key === 't') {
        e.preventDefault()
        if (shells[0]) openShell(shells[0])
      } else if (e.ctrlKey && e.shiftKey && key === 'w') {
        e.preventDefault()
        const id = focused ?? active
        if (id) closeTab(id)
      } else if (e.ctrlKey && e.shiftKey && key === 'd') {
        e.preventDefault()
        splitRight()
      } else if (e.ctrlKey && e.shiftKey && key === 'a') {
        e.preventDefault()
        setAi((v) => !v)
      } else if (e.ctrlKey && e.shiftKey && key === 'f') {
        e.preventDefault()
        setSftp((v) => !v)
      } else if (e.ctrlKey && e.key === 'Tab' && tabs.length) {
        e.preventDefault()
        const i = tabs.findIndex((t) => t.id === (focused ?? active))
        selectTab(tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, active, split, focused, shells])

  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(undefined), 3000)
  }

  // Which hosts have a live tab, for the sidebar status pills.
  const live = useMemo(() => {
    const m: Record<string, 'connected' | 'connecting'> = {}
    for (const t of tabs) {
      if (t.kind !== 'host') continue
      const s = status[t.id] ?? 'connecting'
      if (s === 'connected') m[t.target] = 'connected'
      else if (s === 'connecting' && !m[t.target]) m[t.target] = 'connecting'
    }
    return m
  }, [tabs, status])
  const connectedCount = Object.values(status).filter((s) => s === 'connected').length
  const panes = [active, split].filter(Boolean) as string[]
  const sftpSession = focusedTab?.kind === 'host' ? terminals.get(focusedTab.id)?.sessionId : undefined

  return (
    <div className={'app' + (sidebar ? '' : ' no-sidebar') + (ai ? ' with-ai' : '')}>
      <header className="titlebar">
        <div className="brand">
          <Logo />
          <span>KiriXterm</span>
        </div>
        <button className="icon-btn nodrag" title="Toggle sidebar" onClick={() => setSidebar((s) => !s)}>
          <PanelLeft size={15} />
        </button>
        <span className="drag-fill" />
        <button className="cmdbar nodrag" onClick={() => setPalette(true)}>
          <Search size={13} />
          <span>Connect to a host or open a shell…</span>
          <kbd>Ctrl K</kbd>
        </button>
        <span className="drag-fill" />
        <button className={'icon-btn nodrag' + (ai ? ' on' : '')} title="AI assistant (Ctrl+Shift+A)" onClick={() => setAi((v) => !v)}>
          <Bot size={16} />
        </button>
        <span className="caption-space" />
      </header>

      {sidebar && (
        <Sidebar
          hosts={hosts}
          shells={shells}
          live={live}
          onConnect={connect}
          onOpenShell={openShell}
          onEdit={(x) => setEditing(x ?? null)}
          onDelete={async (x) => {
            if (confirm(`Delete "${x.name}"?`)) {
              await k.hosts.remove(x.id)
              reload()
            }
          }}
          onImport={() => setImporting(true)}
        />
      )}

      <main className="content">
        <div className="tabstrip">
          {tabs.map((t) => (
            <div
              key={t.id}
              className={'tab' + (panes.includes(t.id) ? ' visible' : '') + (t.id === focusedTab?.id ? ' active' : '')}
              onMouseDown={() => selectTab(t.id)}
            >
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

        <div className={'workspace' + (split ? ' split' : '')}>
          {tabs.length === 0 && (
            <div className="welcome">
              <Logo size={44} />
              <h1>KiriXterm</h1>
              <p>
                Double-click a host to connect, or press <kbd>Ctrl</kbd> <kbd>K</kbd>.
              </p>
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
          {tabs.map((t) => {
            const slot = split ? panes.indexOf(t.id) + 1 || undefined : undefined
            return (
              <TerminalView
                key={t.id}
                tab={t}
                active={panes.includes(t.id)}
                focused={!split || t.id === focusedTab?.id}
                slot={slot}
                dark={dark}
                settings={settings}
                onStatus={(id, s) => setStatus((m) => ({ ...m, [id]: s }))}
                onFocus={setFocused}
                onSize={(id, c, r) => setSizes((m) => (m[id] === `${c}×${r}` ? m : { ...m, [id]: `${c}×${r}` }))}
                header={
                  split ? (
                    <div className="pane-head">
                      <span className={'status ' + (status[t.id] ?? 'connecting')} />
                      {t.title}
                      <button className="tab-close" title="Close pane" onClick={() => closeTab(t.id)}>
                        <X size={12} />
                      </button>
                    </div>
                  ) : undefined
                }
              />
            )
          })}
        </div>

        {sftp && <SftpPanel sessionId={sftpSession} title={focusedTab?.title ?? ''} onClose={() => setSftp(false)} />}

        <footer className="statusbar">
          <span>
            <i className="pulse connected" /> {connectedCount} connected
          </span>
          {focusedTab && (
            <>
              <span>
                {focusedHost
                  ? `${focusedHost.protocol.toUpperCase()} · ${focusedHost.username ? focusedHost.username + '@' : ''}${focusedHost.host}:${focusedHost.port ?? 22}`
                  : focusedTab.title}
              </span>
              {sizes[focusedTab.id] && <span>{sizes[focusedTab.id]}</span>}
              <span>UTF-8</span>
            </>
          )}
          <span className="spacer" />
          <button className={split ? 'on' : ''} disabled={!active} onClick={splitRight} title="Split right (Ctrl+Shift+D)">
            <Columns2 size={13} /> Split
          </button>
          <button className={sftp ? 'on' : ''} onClick={() => setSftp((v) => !v)} title="File browser (Ctrl+Shift+F)">
            <FolderTree size={13} /> SFTP
          </button>
          <button className={ai ? 'on' : ''} onClick={() => setAi((v) => !v)} title="AI assistant (Ctrl+Shift+A)">
            <Bot size={13} /> AI
          </button>
        </footer>
      </main>

      {ai && <AiPanel activeTabId={focusedTab?.id} dark={dark} settings={settings} onClose={() => setAi(false)} />}

      {editing !== undefined && (
        <HostEditor
          host={editing ?? undefined}
          onClose={() => setEditing(undefined)}
          onSave={async (host, pw) => {
            await k.hosts.save(host, pw)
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

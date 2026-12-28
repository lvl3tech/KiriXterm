import { HelpCircle, AppWindow, CodeXml, FolderOpen, Layers3, Link2, Network, PanelsTopLeft, ShieldCheck, SquareTerminal, ChevronDown, ChevronRight, Columns2, FileText, Megaphone, FolderTree, KeyRound, Moon, PanelLeft, Palette, Pencil, Plus, RotateCw, LayoutGrid, StickyNote, Search, Settings as SettingsIcon, Sun, X, Zap } from 'lucide-react'
import { Fragment, type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_SERIAL, DEFAULT_SETTINGS, type Credential, type Folder, type Host, type HostOptions, type ExportScope, type SessionStatus, type Workspace, type Settings, type ShellProfile, type TrashEntry } from '@shared/types'
import { CommandPalette } from './components/CommandPalette'
import { ExportDialog } from './components/ExportDialog'
import { BulkEditDialog } from './components/BulkEditDialog'
import { ReportDialog } from './components/ReportDialog'
import type { ReportKind } from '@shared/report'
import { COLORS as TAB_COLORS, FolderEditor, HostEditor } from './components/HostEditor'
import { HostNotes } from './components/HostNotes'
import { setPackSchemes } from './theme'
import { LockScreen, UpdateNotice } from './components/Guard'
import { ImportDialog } from './components/ImportDialog'
import { Logo } from './components/Logo'
import { SettingsPage, type SettingsSection } from './components/SettingsPage'
import { TunnelDialog } from './components/TunnelDialog'
import { SftpPanel } from './components/SftpPanel'
import { Sidebar } from './components/Sidebar'
import { TerminalView, type TabSpec } from './components/TerminalView'
import { SchemePicker, type SchemeScope } from './components/SchemePicker'
import { ConfirmDialog, ContextMenu, errText, Resizer, type ConfirmOptions, type ConfirmResult, type MenuRow } from './components/ui'
import { handedOff, sendToTab, terminals } from './terminals'
import { ButtonBar, CommandBar, SnippetPicker, VarDialog, type PendingSend, type SendTarget } from './components/Send'
import { askedVars, buttonsFor, fillSnippet, toKeystrokes, type Snippet, type SnippetContext } from '@shared/snippets'
import { actionFor, keyCapture } from '@shared/shortcuts'
import { pathTo } from './tree'

const k = window.kiri
const TAB_DND = 'application/x-kiri-tab'
let tabSeq = 0

export function useDark(theme: Settings['theme']) {
  const mq = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), [])
  const [sys, setSys] = useState(mq.matches)
  useEffect(() => {
    const f = (e: MediaQueryListEvent) => setSys(e.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [mq])
  return theme === 'system' ? sys : theme === 'dark'
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function App() {
  const [hosts, setHosts] = useState<Host[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [credentials, setCredentials] = useState<Credential[]>([])
  const [shells, setShells] = useState<ShellProfile[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  const [tabs, setTabs] = useState<TabSpec[]>([])
  const [active, setActive] = useState<string>()
  const [split, setSplit] = useState<string>()
  const [focused, setFocused] = useState<string>()
  const [status, setStatus] = useState<Record<string, SessionStatus>>({})
  const [sizes, setSizes] = useState<Record<string, string>>({})
  const [logs, setLogs] = useState<Record<string, string | undefined>>({})
  const [commandBar, setCommandBar] = useState(false)
  const [snipFor, setSnipFor] = useState<string>()
  const [pending, setPending] = useState<PendingSend>()
  const [snipScripts, setSnipScripts] = useState(false)
  const [focusSnippet, setFocusSnippet] = useState<string>()
  const [editing, setEditing] = useState<{ host?: Host; folderId?: string }>()
  const [editingFolder, setEditingFolder] = useState<{ folder?: Folder; parentId?: string }>()
  const [importing, setImporting] = useState(false)
  const [palette, setPalette] = useState(false)
  const [report, setReport] = useState<ReportKind>()
  const [sidebar, setSidebar] = useState(true)
  // Remote files stay out of the way until asked for (rail button, status bar, Ctrl+Shift+F or the palette).
  const [sftp, setSftp] = useState(false)
  const [tunnelOpen, setTunnelOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState<SettingsSection>()
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('appearance')
  const [trashVersion, setTrashVersion] = useState(0)
  const [toast, setToast] = useState<{ msg: string; undo?: string; n: number }>()
  const [confirmState, setConfirmState] = useState<{ opts: ConfirmOptions; resolve: (r: ConfirmResult) => void }>()
  /** Color scheme picker: the tab it is open for, what it previews, and per-tab choices that are not saved. */
  const [pickFor, setPickFor] = useState<string>()
  const [preview, setPreview] = useState<{ tab: string; id?: string }>()
  const [sessionSchemes, setSessionSchemes] = useState<Record<string, string>>({})
  const [lookRev, setLookRev] = useState(0)
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; items: MenuRow[] }>()
  const [reveal, setReveal] = useState<{ id: string; n: number }>()
  const [exportScope, setExportScope] = useState<ExportScope>()
  const [renaming, setRenaming] = useState<string>()
  const [notesOpen, setNotesOpen] = useState(false)
  const tabstrip = useRef<HTMLDivElement>(null)
  const dark = useDark(settings.theme)

  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])

  const reloadLibrary = useCallback(async () => {
    const [h, f] = await Promise.all([k.hosts.list(), k.folders.list()])
    setHosts(h)
    setFolders(f)
  }, [])
  const reloadCredentials = useCallback(() => k.credentials.list().then(setCredentials), [])
  const reloadAll = useCallback(() => {
    reloadLibrary()
    reloadCredentials()
    setTrashVersion((v) => v + 1)
  }, [reloadLibrary, reloadCredentials])

  useEffect(() => {
    reloadAll()
    k.shells.list().then(setShells)
    // Extension packs' color schemes must be known before the first terminal draws.
    k.extensions.list().then((r) => setPackSchemes(r.packs.flatMap((p) => p.schemes)), () => undefined).then(() =>
      k.settings.get().then((s) => {
        setSettings(s)
        setLoaded(true)
      })
    )
  }, [reloadAll])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    k.window.setTheme(dark)
  }, [dark])
  useEffect(() => {
    const st = document.documentElement.style
    st.setProperty('--accent', settings.accent)
    st.setProperty('--sidebar-w', `${settings.sidebarWidth}px`)
    st.setProperty('--ui-size', `${settings.uiFontSize}px`)
  }, [settings.accent, settings.sidebarWidth, settings.uiFontSize])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }))
    // The main process can refuse a change (the app lock without Windows Hello); show why and undo it.
    k.settings.set(patch).catch(async (e) => {
      setToast({ msg: errText(e), n: Date.now() })
      setSettings(await k.settings.get())
    })
  }, [])

  /** Live resizing: change the layout while dragging, save once on release. */
  const dragBase = useRef<Partial<Settings>>({})
  const resizeProps = <K extends 'sidebarWidth' | 'sftpHeight' | 'splitRatio'>(
    key: K,
    toValue: (start: number, delta: number) => number,
    def: number
  ) => ({
    onDrag: (delta: number) => {
      if (dragBase.current[key] === undefined) dragBase.current[key] = settings[key]
      const v = toValue(dragBase.current[key] as number, delta)
      setSettings((s) => ({ ...s, [key]: v }))
    },
    onEnd: () => {
      delete dragBase.current[key]
      setSettings((s) => {
        k.settings.set({ [key]: s[key] })
        return s
      })
    },
    onReset: () => updateSettings({ [key]: def } as Partial<Settings>)
  })
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  const workspaceRef = useRef<HTMLDivElement>(null)

  const ask = (opts: ConfirmOptions) => new Promise<ConfirmResult>((resolve) => setConfirmState({ opts, resolve }))
  const flash = (msg: string, undo?: string) => setToast({ msg, undo, n: Date.now() })
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(undefined), toast.undo ? 10000 : 3000)
    return () => clearTimeout(t)
  }, [toast])

  const focusedTab = tabs.find((t) => t.id === (focused ?? active)) ?? tabs.find((t) => t.id === active)
  const focusedHost = focusedTab?.kind === 'host' ? hosts.find((h) => h.id === focusedTab.target) : undefined

  const defaultShell = shells.find((s) => s.id === settings.defaultShell) ?? shells[0]

  // Sending text and snippets to one or many tabs.
  const hostOfTab = (id: string) => {
    const t = tabs.find((x) => x.id === id)
    return t?.kind === 'host' ? hosts.find((h) => h.id === t.target) : undefined
  }
  const ctxFor = (id: string): SnippetContext => {
    const h = hostOfTab(id)
    if (!h) return { host: tabs.find((x) => x.id === id)?.title }
    return { host: h.name, address: h.host, user: h.username, protocol: h.protocol, folder: pathTo(byId, h.folderId).map((f) => f.name).join('/') }
  }
  const deliver = (p: PendingSend, answers: Record<string, string> = {}) => {
    for (const id of p.tabIds)
      sendToTab(id, toKeystrokes(fillSnippet(p.text, ctxFor(id), answers), p.enter), p.lineDelayMs).catch(() => flash(`Couldn’t send to ${tabs.find((t) => t.id === id)?.title ?? 'a tab'}: not connected.`))
    if (p.tabIds.length === 1) terminals.get(p.tabIds[0])?.term.focus()
  }
  const startSend = (p: PendingSend) => (askedVars(p.text).length || p.confirm ? setPending(p) : deliver(p))
  const runSnippet = (s: Snippet, tabId: string) => startSend({ title: s.name, text: s.text, enter: !!s.enter, tabIds: [tabId], confirm: !!s.confirm, lineDelayMs: s.lineDelayMs, description: s.description })
  const editSnippets = (id?: string) => {
    setFocusSnippet(id)
    openSettings('snippets')
  }
  const sendTargets: SendTarget[] = tabs
    .filter((t) => t.kind === 'host' || t.kind === 'local')
    .map((t) => {
      const h = hostOfTab(t.id)
      const path = h ? pathTo(byId, h.folderId) : []
      return { id: t.id, title: t.title, host: !!h, folders: path.map((f) => f.id), folderName: path.map((f) => f.name).join(' / ') || undefined }
    })

  const openTab = useCallback((t: Omit<TabSpec, 'id'>) => {
    const id = `tab-${++tabSeq}`
    setTabs((ts) => [...ts, { ...t, id }])
    setActive(id)
    setFocused(id)
    return id
  }, [])
  const connect = useCallback(
    (host: Host) => {
      openTab({ title: host.name, kind: 'host', target: host.id })
      // lastUsed is set by the main process; refresh so Recent updates.
      setTimeout(reloadLibrary, 500)
    },
    [openTab, reloadLibrary]
  )
  const openShell = useCallback((s: ShellProfile) => (s.url ? k.app.openExternal(s.url) : openTab({ title: s.name, kind: 'local', target: s.id })), [openTab])

  // The tray menu's recent hosts, and messages from the main process (e.g. the hotkey is taken).
  const hostsRef = useRef(hosts)
  hostsRef.current = hosts
  const connectRef = useRef(connect)
  connectRef.current = connect
  useEffect(() => {
    const offs = [
      k.app.onConnectHost((id) => {
        const h = hostsRef.current.find((x) => x.id === id)
        if (h) connectRef.current(h)
      }),
      k.app.onNotice((m) => setToast({ msg: m, n: Date.now() })),
      k.app.onReport(setReport)
    ]
    return () => offs.forEach((f) => f())
  }, [])

  // Reopen last session's tabs (hosts and local shells) if the user asked for it.
  const restored = useRef(false)
  useEffect(() => {
    if (!loaded || restored.current || !hosts.length && !shells.length) return
    restored.current = true
    if (!settings.restoreTabs) return
    try {
      const saved = JSON.parse(localStorage.getItem('tabs.last') ?? '[]') as Omit<TabSpec, 'id'>[]
      for (const t of saved) {
        if (t.kind === 'host' && hosts.some((h) => h.id === t.target)) openTab(t)
        else if (t.kind === 'local' && shells.some((s) => s.id === t.target)) openTab(t)
      }
    } catch {
      /* ignore a damaged list */
    }
  }, [loaded, hosts, shells, settings.restoreTabs, openTab])
  useEffect(() => {
    if (restored.current) localStorage.setItem('tabs.last', JSON.stringify(tabs.map(({ id: _id, handoff: _h, ...t }) => t)))
  }, [tabs])

  const selectTab = (id: string) => {
    if (id === split) {
      setFocused(id)
      return
    }
    setActive(id)
    setFocused(id)
    requestAnimationFrame(() => tabstrip.current?.querySelector(`[data-tab="${id}"]`)?.scrollIntoView({ inline: 'nearest', block: 'nearest' }))
  }

  /** What a tab shows: the user's name for it, else the host or shell name. */
  const tabLabel = (t: TabSpec) => t.name ?? t.title
  const tabColor = (t: TabSpec) => t.color ?? (t.kind === 'host' ? hosts.find((h) => h.id === t.target)?.color : undefined)
  const patchTab = (id: string, patch: Partial<TabSpec>) => setTabs((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  // Workspaces: saved sets of host and shell tabs, with their names, colors and split.
  const saveWorkspace = async () => {
    const list = tabs.filter((t) => t.kind === 'host' || t.kind === 'local')
    if (!list.length) return flash('Open some host or shell tabs first.')
    const r = await ask({
      title: 'Save these tabs as a workspace',
      body: `${plural(list.length, 'tab')}: ${list.map(tabLabel).join(', ')}. Using a name you already have replaces that workspace.`,
      input: { label: 'Name', placeholder: 'For example: Core switches' },
      confirmLabel: 'Save workspace'
    })
    if (!r.ok || !r.text) return
    const name = r.text
    const at = split ? list.findIndex((t) => t.id === split) : -1
    const same = settings.workspaces.find((w) => w.name.toLowerCase() === name.toLowerCase())
    const ws: Workspace = {
      id: same?.id ?? crypto.randomUUID(),
      name,
      tabs: list.map((t) => ({ kind: t.kind as 'host' | 'local', target: t.target, title: t.title, name: t.name, color: t.color })),
      splitIndex: at >= 0 ? at : undefined
    }
    updateSettings({ workspaces: same ? settings.workspaces.map((w) => (w.id === same.id ? ws : w)) : [...settings.workspaces, ws] })
    flash(same ? `Updated workspace ${name}` : `Saved workspace ${name}`)
  }
  const openWorkspace = (ws: Workspace) => {
    let skipped = 0
    let splitId: string | undefined
    let first: string | undefined
    ws.tabs.forEach((t, i) => {
      const there = t.kind === 'host' ? hosts.some((h) => h.id === t.target) : shells.some((x) => x.id === t.target)
      if (!there) return skipped++
      const id = openTab({ ...t })
      if (i === ws.splitIndex) splitId = id
      else first ??= id
    })
    if (splitId && first) {
      setActive(first)
      setSplit(splitId)
      setFocused(first)
    } else if (first) selectTab(first)
    if (skipped) flash(`${plural(skipped, 'tab')} skipped: the host or shell no longer exists.`)
    setTimeout(reloadLibrary, 500)
  }
  const workspaceMenu = (x: number, y: number) =>
    setTabMenu({
      x,
      y,
      items: [
        ...settings.workspaces.map((w) => ({ label: `${w.name}  (${w.tabs.length})`, icon: <LayoutGrid size={14} />, run: () => openWorkspace(w) })),
        ...(settings.workspaces.length ? [null] : []),
        { label: 'Save open tabs as a workspace…', icon: <Plus size={14} />, disabled: !tabs.some((t) => t.kind === 'host' || t.kind === 'local'), run: saveWorkspace },
        { label: 'Manage workspaces…', disabled: !settings.workspaces.length, run: () => openSettings('hosts') }
      ]
    })

  const removeTab = (id: string) => {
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
  const closeTab = async (id: string) => {
    const t = tabs.find((x) => x.id === id)
    if (settings.confirmCloseConnected && t?.kind === 'host' && status[id] === 'connected') {
      const r = await ask({ title: `Disconnect from ${t.title}?`, body: 'The SSH session in this tab will be closed.', confirmLabel: 'Disconnect' })
      if (!r.ok) return
    }
    removeTab(id)
  }

  /** Moves a live tab into a window of its own. The connection stays up; nothing is retyped. */
  const detachTab = async (id: string, at?: { x: number; y: number }) => {
    const t = tabs.find((x) => x.id === id)
    const entry = terminals.get(id)
    if (!t || !entry?.sessionId) {
      flash('This tab is still connecting. Try again in a moment.')
      return
    }
    handedOff.add(id)
    try {
      await k.window.detach({ sessionId: entry.sessionId, title: t.title, kind: t.kind, target: t.target, snapshot: entry.serialize?.() ?? '' }, at)
      removeTab(id)
    } catch (e) {
      handedOff.delete(id)
      flash(errText(e))
    }
  }
  // A tab sent back from its own window.
  useEffect(
    () =>
      k.window.onAdopt((token, info) => {
        const id = openTab({ ...info, handoff: token })
        requestAnimationFrame(() => tabstrip.current?.querySelector(`[data-tab="${id}"]`)?.scrollIntoView({ inline: 'nearest' }))
      }),
    [openTab]
  )
  const moveTab = (id: string, beforeId: string) =>
    setTabs((ts) => {
      const moving = ts.find((t) => t.id === id)
      if (!moving || id === beforeId) return ts
      const rest = ts.filter((t) => t.id !== id)
      const i = rest.findIndex((t) => t.id === beforeId)
      rest.splice(i < 0 ? rest.length : i, 0, moving)
      return rest
    })
  const isDown = (id: string) => status[id] === 'closed' || status[id] === 'error'
  const downHosts = () => tabs.filter((t) => t.kind === 'host' && isDown(t.id))
  const reconnectAll = () => downHosts().forEach((t) => terminals.get(t.id)?.reconnect?.())
  const tabMenuFor = (t: TabSpec, x: number, y: number) =>
    setTabMenu({
      x,
      y,
      items: [
        { label: 'Rename tab…', icon: <Pencil size={14} />, run: () => setRenaming(t.id) },
        { swatches: TAB_COLORS, label: 'Tab color', current: t.color, pick: (color) => patchTab(t.id, { color }) },
        { label: 'Color scheme…', icon: <Palette size={14} />, run: () => setPickFor(t.id) },
        null,
        { label: 'Move to new window', icon: <AppWindow size={14} />, run: () => detachTab(t.id) },
        { label: 'Reconnect', icon: <RotateCw size={14} />, disabled: t.kind !== 'host' || !isDown(t.id), run: () => terminals.get(t.id)?.reconnect?.() },
        { label: `Reconnect all disconnected (${downHosts().length})`, disabled: downHosts().length === 0, run: reconnectAll },
        null,
        { label: 'Close tab', icon: <X size={14} />, run: () => closeTab(t.id) },
        {
          label: 'Close other tabs',
          disabled: tabs.length < 2,
          run: async () => {
            const others = tabs.filter((o) => o.id !== t.id)
            const live = others.filter((o) => status[o.id] === 'connected').length
            if (settings.confirmCloseConnected && live) {
              const r = await ask({ title: `Close ${others.length} other tabs?`, body: `${live} of them still connected will be disconnected.`, confirmLabel: 'Close tabs' })
              if (!r.ok) return
            }
            others.forEach((o) => removeTab(o.id))
          }
        }
      ]
    })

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

  // Deleting, always with a confirmation, an Undo toast and a 30-day Recently deleted bin.
  const afterDelete = (entry: TrashEntry | undefined, what: string) => {
    reloadAll()
    if (entry) flash(`Deleted ${what}`, entry.id)
  }
  // Several hosts and folders at once (the sidebar's multi-select).
  const [bulk, setBulk] = useState<{ hostIds: string[]; folderIds: string[]; move?: boolean }>()
  const bulkConnect = async (list: Host[]) => {
    if (list.length > 8) {
      const r = await ask({ title: `Open ${list.length} tabs?`, body: <p>One tab is opened for each selected host.</p>, confirmLabel: `Connect ${list.length}` })
      if (!r.ok) return
    }
    for (const h of list) connect(h)
  }
  const bulkDelete = async (hostIds: string[], folderIds: string[]) => {
    const inFolders = new Set<string>()
    const below = (id: string) => {
      for (const h of hosts) if (h.folderId === id) inFolders.add(h.id)
      for (const f of folders) if (f.parentId === id) below(f.id)
    }
    folderIds.forEach(below)
    hostIds.forEach((id) => inFolders.add(id))
    const r = await ask({
      title: `Delete ${[hostIds.length && plural(hostIds.length, 'host'), folderIds.length && plural(folderIds.length, 'folder')].filter(Boolean).join(' and ')}?`,
      body: (
        <>
          <p>
            {inFolders.size} host{inFolders.size === 1 ? '' : 's'} in total{folderIds.length ? ', including everything inside the selected folders' : ''}.
          </p>
          <p className="hint">You can undo this, or restore them from Settings › Recently deleted for 30 days.</p>
        </>
      ),
      confirmLabel: 'Delete',
      danger: true
    })
    if (!r.ok) return
    const entries = await k.bulk.remove(hostIds, folderIds)
    reloadAll()
    if (entries.length) flash(`Deleted ${entries.length} item${entries.length === 1 ? '' : 's'}`, entries.map((e) => e.id).join(','))
  }
  const deleteHost = async (h: Host) => {
    const open = tabs.filter((t) => t.kind === 'host' && t.target === h.id).length
    const r = await ask({
      title: `Delete “${h.name}”?`,
      body: (
        <>
          {h.host && (
            <p>
              {h.username ? h.username + '@' : ''}
              {h.host}
              {pathTo(byId, h.folderId).length ? ` in ${pathTo(byId, h.folderId).map((f) => f.name).join(' › ')}` : ''}
            </p>
          )}
          {open > 0 && <p>Its open {open === 1 ? 'tab stays' : 'tabs stay'} connected until you close {open === 1 ? 'it' : 'them'}.</p>}
          <p className="hint">You can undo this, or restore it from Settings › Recently deleted for 30 days.</p>
        </>
      ),
      confirmLabel: 'Delete host',
      danger: true
    })
    if (r.ok) afterDelete(await k.hosts.remove(h.id), `“${h.name}”`)
  }
  const deleteFolder = async (f: Folder) => {
    const stats = await k.folders.stats(f.id)
    const empty = stats.hosts === 0 && stats.folders === 0
    const parent = f.parentId ? byId.get(f.parentId)?.name : undefined
    const inside = [stats.hosts && plural(stats.hosts, 'host'), stats.folders && plural(stats.folders, 'folder')].filter(Boolean).join(' and ')
    const r = await ask({
      title: `Delete folder “${f.name}”?`,
      body: empty ? <p>The folder is empty.</p> : <p>It contains {inside}.</p>,
      choices: empty
        ? undefined
        : [
            { value: 'moveUp', label: `Keep what's inside and move it to ${parent ? `“${parent}”` : 'the top level'}`, hint: 'Only the folder itself is deleted.' },
            { value: 'all', label: `Delete the folder and all ${inside}`, hint: 'Saved passwords for these hosts are deleted too.', danger: true }
          ],
      confirmLabel: 'Delete folder',
      danger: empty
    })
    if (!r.ok) return
    const entry = await k.folders.remove(f.id, (r.choice as 'moveUp' | 'all') ?? 'moveUp')
    afterDelete(entry, r.choice === 'all' ? `“${f.name}” and ${inside}` : `folder “${f.name}”`)
  }
  const deleteCredential = async (c: Credential) => {
    const n = await k.credentials.usage(c.id)
    const r = await ask({
      title: `Delete credential “${c.name}”?`,
      body: n ? <p>{plural(n, 'host or folder')} {n === 1 ? 'uses' : 'use'} it. They will ask for a password when connecting until you pick another login.</p> : <p>No hosts use it.</p>,
      confirmLabel: 'Delete credential',
      danger: true
    })
    if (r.ok) afterDelete(await k.credentials.remove(c.id), `credential “${c.name}”`)
  }
  const undo = async (trashId: string) => {
    setToast(undefined)
    // Several ids at once (deleting a selection) come joined by commas.
    for (const id of trashId.split(',')) await k.trash.restore(id)
    reloadAll()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmState || keyCapture.active) return
      if (e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        openSettings('help')
        return
      }
      const act = actionFor(e, settings.shortcuts, 'app')
      const step = (d: number) => {
        const i = tabs.findIndex((t) => t.id === (focused ?? active))
        if (tabs.length) selectTab(tabs[(i + d + tabs.length) % tabs.length].id)
      }
      const run: Record<string, () => void> = {
        palette: () => setPalette(true),
        settings: () => setSettingsOpen((v) => (v ? undefined : settingsSection)),
        newShell: () => defaultShell && openShell(defaultShell),
        closeTab: () => {
          const id = focused ?? active
          if (id) closeTab(id)
        },
        nextTab: () => step(1),
        prevTab: () => step(-1),
        split: () => splitRight(),
        sftp: () => setSftp((v) => !v),
        lockNow: () => k.lock.now(),
        commandBar: () => setCommandBar((v) => !v)
      }
      if (act && run[act]) {
        e.preventDefault()
        e.stopPropagation()
        run[act]()
      } else if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key) && tabs.length) {
        // Ctrl+1..8 go to that tab, Ctrl+9 to the last one.
        e.preventDefault()
        const n = Number(e.key)
        const t = n === 9 ? tabs[tabs.length - 1] : tabs[n - 1]
        if (t) selectTab(t.id)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, active, split, focused, shells, defaultShell, confirmState, settingsSection, status, settings.confirmCloseConnected, settings.shortcuts])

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
  const exportHistory = async () => {
    if (!focusedTab) return
    const terminal = terminals.get(focusedTab.id)?.term
    if (!terminal) return
    const buffer = terminal.buffer.active
    const text = Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index)?.translateToString(true) ?? '').join('\n')
    try {
      await k.app.saveTranscript(tabLabel(focusedTab), text)
    } catch (e) {
      flash(errText(e))
    }
  }
  const sftpIdleReason = !focusedTab
    ? 'Open an SSH connection, then come back here to browse its files.'
    : focusedHost?.protocol === 'ssh'
      ? status[focusedTab.id] === 'connected'
        ? undefined
        : 'This SSH tab is not connected yet. Finish connecting in the terminal (for example, answer the host key question) and the files appear.'
      : `Remote files work over SSH. This tab is ${focusedHost ? focusedHost.protocol.toUpperCase() : 'a local shell'}.`
  const sftpSession = focusedHost?.protocol === 'ssh' && focusedTab && status[focusedTab.id] === 'connected' ? terminals.get(focusedTab.id)?.sessionId : undefined
  const crumbs = focusedHost ? pathTo(byId, focusedHost.folderId) : []

  const tabTooltip = (t: TabSpec) => {
    if (t.kind !== 'host') return t.title
    const h = hosts.find((x) => x.id === t.target)
    if (!h) return t.title
    const path = pathTo(byId, h.folderId).map((f) => f.name)
    return [[...path, h.name].join(' › '), `${h.username ? h.username + '@' : ''}${h.host}:${h.port ?? 22}`].join('\n')
  }

  const openSettings = (section: SettingsSection) => {
    setSettingsSection(section)
    setSettingsOpen(section)
  }

  return (
    <div
      className={'app' + (sidebar ? '' : ' no-sidebar') + (settings.showStatusBar ? '' : ' no-statusbar')}
      style={{ fontSize: settings.uiFontSize }}
    >
      <header className="titlebar">
        <div className="brand">
          <Logo size={34} />
          <span>Kiri<span className="brand-accent">X</span>shell</span>
        </div>
        <span className="workspace-name"><PanelsTopLeft size={15} /> Personal workspace</span>
        <span className="drag-fill" />
        <button className="cmdbar nodrag" onClick={() => setPalette(true)}>
          <Search size={15} />
          <span>Find a session or action…</span>
          <kbd>Ctrl K</kbd>
        </button>
        <button
          className="icon-btn nodrag theme-toggle"
          title={`Switch to ${dark ? 'light' : 'dark'} mode`}
          onClick={() => updateSettings({ theme: dark ? 'light' : 'dark' })}
        >
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button className={'icon-btn nodrag' + (settingsOpen ? ' on' : '')} title="Settings (Ctrl+,)" onClick={() => (settingsOpen ? setSettingsOpen(undefined) : openSettings(settingsSection))}>
          <SettingsIcon size={17} />
        </button>
        <button className="icon-btn nodrag" title="How to (F1)" onClick={() => openSettings('help')}>
          <HelpCircle size={17} />
        </button>
        <button className="btn primary header-new" onClick={() => setEditing({})}><Plus size={16} /> New connection</button>
        <span className="caption-space" />
      </header>
      <nav className="tool-rail" aria-label="Workspace tools">
        <button className={sidebar ? 'on' : ''} title="Sessions" aria-pressed={sidebar} onClick={() => setSidebar((s) => !s)}>
          <SquareTerminal size={19} />
        </button>
        <button className={sftp ? 'on' : ''} title="Remote files" aria-pressed={sftp} onClick={() => setSftp((s) => !s)}>
          <FolderOpen size={19} />
        </button>
        <button title="Command snippets" onClick={() => focusedTab ? setSnipFor(focusedTab.id) : editSnippets()}>
          <CodeXml size={19} />
        </button>
        <button className={tunnelOpen ? 'on' : ''} title="SSH tunnels" onClick={() => setTunnelOpen(true)}>
          <Network size={19} />
        </button>
      </nav>

      {sidebar && (
        <Sidebar
          hosts={hosts}
          folders={folders}
          shells={shells}
          settings={settings}
          live={live}
          activeHostId={focusedHost?.id}
          reveal={reveal}
          onConnect={connect}
          onOpenShell={openShell}
          onEditHost={(host, folderId) => setEditing({ host, folderId })}
          onDuplicateHost={async (h) => {
            const { id: _id, hasSavedPassword: _p, lastUsed: _l, ...rest } = h
            await k.hosts.save({ ...rest, id: '', name: h.name + ' copy' })
            reloadLibrary()
          }}
          onDeleteHost={deleteHost}
          onToggleFavorite={async (h) => {
            await k.hosts.save({ ...h, favorite: !h.favorite })
            reloadLibrary()
          }}
          onEditFolder={(folder, parentId) => setEditingFolder({ folder, parentId })}
          onDeleteFolder={deleteFolder}
          onMoveHost={async (id, folderId, beforeId) => {
            await k.hosts.move(id, folderId, beforeId)
            reloadLibrary()
          }}
          onMoveFolder={async (id, parentId, beforeId) => {
            if (!(await k.folders.move(id, parentId, beforeId))) flash("A folder can't be moved inside itself.")
            reloadLibrary()
          }}
          onImport={() => setImporting(true)}
          onExport={setExportScope}
          onBulkEdit={(hostIds, folderIds, move) => setBulk({ hostIds, folderIds, move })}
          onBulkConnect={bulkConnect}
          onBulkDelete={bulkDelete}
        />
      )}

      {sidebar && (
        <Resizer
          axis="x"
          className="edge"
          style={{ left: settings.sidebarWidth + 55 }}
          title="Drag to resize the sidebar, double-click to reset"
          {...resizeProps('sidebarWidth', (v, d) => clamp(v + d, 200, Math.min(640, window.innerWidth * 0.5)), 231)}
        />
      )}
      <main className="content">
        <section className="workspace-heading">
          <div>
            <div className="workspace-heading-label"><Layers3 size={13} /> WORKSPACE</div>
            <h1>Terminal Workspace</h1>
            <p>Manage your sessions, terminals, and remote files.</p>
          </div>
          <span className="workspace-badge"><i /> Desktop workspace</span>
        </section>
        <section className="terminal-card" aria-label="Terminal workspace">
        <div className="tabbar">
          <div
            className="tabstrip"
            ref={tabstrip}
            onWheel={(e) => {
              if (tabstrip.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) tabstrip.current.scrollLeft += e.deltaY
            }}
          >
            {tabs.map((t) => (
              <div
                key={t.id}
                data-tab={t.id}
                className={'tab' + (panes.includes(t.id) ? ' visible' : '') + (t.id === focusedTab?.id ? ' active' : '') + (tabColor(t) ? ' colored' : '')}
                style={tabColor(t) ? ({ '--tab-color': tabColor(t) } as CSSProperties) : undefined}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault()
                    closeTab(t.id)
                  } else if (e.button === 0) selectTab(t.id)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  tabMenuFor(t, e.clientX, e.clientY)
                }}
                // Drag to reorder; drop outside the window to give the tab its own window.
                draggable={renaming !== t.id}
                onDragStart={(e) => {
                  e.dataTransfer.setData(TAB_DND, t.id)
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(TAB_DND)) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                }}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData(TAB_DND)
                  if (!id) return
                  e.preventDefault()
                  moveTab(id, t.id)
                }}
                onDragEnd={(e) => {
                  const outside = e.clientX < 0 || e.clientY < 0 || e.clientX > window.innerWidth || e.clientY > window.innerHeight
                  if (e.dataTransfer.dropEffect === 'none' && outside) detachTab(t.id, { x: e.screenX, y: e.screenY })
                }}
                title={tabTooltip(t)}
              >
                <span className={'status ' + (status[t.id] ?? 'connecting')} />
                {renaming === t.id ? (
                  <input
                    className="tab-rename"
                    autoFocus
                    defaultValue={tabLabel(t)}
                    onMouseDown={(e) => e.stopPropagation()}
                    onFocus={(e) => e.currentTarget.select()}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter') e.currentTarget.blur()
                      if (e.key === 'Escape') setRenaming(undefined)
                    }}
                    onBlur={(e) => {
                      if (renaming !== t.id) return
                      const v = e.currentTarget.value.trim()
                      patchTab(t.id, { name: v && v !== t.title ? v : undefined })
                      setRenaming(undefined)
                    }}
                  />
                ) : (
                  <span className="tab-title" onDoubleClick={() => setRenaming(t.id)}>
                    {tabLabel(t)}
                  </span>
                )}
                <button className="tab-close" onMouseDown={(e) => e.stopPropagation()} onClick={() => closeTab(t.id)} title="Close tab (Ctrl+Shift+W)">
                  <X size={12} />
                </button>
              </div>
            ))}
            <button className="icon-btn" title={`New ${defaultShell?.name ?? 'local shell'} (Ctrl+Shift+T)`} onClick={() => defaultShell && openShell(defaultShell)}>
              <Plus size={15} />
            </button>
          </div>
          {tabs.length > 1 && (
            <button
              className="icon-btn tab-overflow"
              title={`All tabs (${tabs.length})`}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                setTabMenu({
                  x: r.right - 280,
                  y: r.bottom + 4,
                  items: [
                    ...tabs.map((t, i) => ({
                      label: `${i < 9 ? `${i + 1}  ` : ''}${tabLabel(t)}${status[t.id] === 'connected' ? '' : status[t.id] ? ` (${status[t.id]})` : ''}`,
                      icon: <span className={'status ' + (status[t.id] ?? 'connecting')} />,
                      run: () => selectTab(t.id)
                    })),
                    ...(downHosts().length ? [null, { label: `Reconnect all disconnected (${downHosts().length})`, icon: <RotateCw size={14} />, run: reconnectAll }] : [])
                  ]
                })
              }}
            >
              <ChevronDown size={15} />
              <span className="tab-count">{tabs.length}</span>
            </button>
          )}
          <div className="terminal-tools">
            <button className="icon-btn" title="Find in terminal" disabled={!focusedTab} onClick={() => focusedTab && terminals.get(focusedTab.id)?.openFind?.()}><Search size={16} /></button>
            <button className={'icon-btn' + (split ? ' on' : '')} title="Split terminal" disabled={!active} onClick={splitRight}><Columns2 size={16} /></button>
            <button className="icon-btn" title="Export terminal history" disabled={!focusedTab} onClick={exportHistory}><FileText size={16} /></button>
            <button className={'icon-btn' + (commandBar ? ' on' : '')} title="Send to many" onClick={() => setCommandBar((v) => !v)}><Megaphone size={16} /></button>
          </div>
        </div>
        <div className="terminal-meta">
          <Link2 size={14} />
          <span>{focusedHost?.host ? `${focusedHost.username ? focusedHost.username + '@' : ''}${focusedHost.host}${focusedHost.port ? ' · ' + focusedHost.port : ''}` : focusedTab ? tabLabel(focusedTab) : 'No active terminal'}</span>
          {focusedTab && <span className="terminal-state"><i className={'status ' + (status[focusedTab.id] ?? 'connecting')} />{status[focusedTab.id] ?? 'connecting'}</span>}
        </div>

        <div
          ref={workspaceRef}
          className={'workspace' + (split ? ' split' : '')}
          style={split ? { gridTemplateColumns: `minmax(0, ${settings.splitRatio}fr) minmax(0, ${1 - settings.splitRatio}fr)` } : undefined}
        >
          {split && (
            <Resizer
              axis="x"
              style={{ left: `${settings.splitRatio * 100}%` }}
              title="Drag to resize the panes, double-click to make them equal"
              {...resizeProps('splitRatio', (v, d) => clamp(v + d / (workspaceRef.current?.clientWidth || 1), 0.15, 0.85), 0.5)}
            />
          )}
          {tabs.length === 0 && (
            <div className="welcome">
              <Logo size={44} />
              <h2>No terminal open</h2>
              <p>
                Double-click a host to connect, or press <kbd>Ctrl</kbd> <kbd>K</kbd>.
              </p>
              <div className="welcome-actions">
                <button className="btn primary" onClick={() => defaultShell && openShell(defaultShell)}>
                  Open {defaultShell?.name ?? 'terminal'}
                </button>
                <button className="btn" onClick={() => setEditing({})}>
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
                onLog={(id, p) => setLogs((m) => (m[id] === p ? m : { ...m, [id]: p }))}
                onSnippets={(id, scripts) => (setSnipScripts(!!scripts), setSnipFor(id))}
                schemePreview={preview?.tab === t.id ? preview.id : sessionSchemes[t.id]}
                lookRev={lookRev}
                onPickScheme={setPickFor}
                footer={(() => {
                  const h = hostOfTab(t.id)
                  if (!h || !settings.showButtonBar) return undefined
                  const buttons = buttonsFor(settings.snippets, pathTo(byId, h.folderId).map((f) => f.id))
                  return buttons.length ? (
                    <ButtonBar buttons={buttons} onRun={(b) => runSnippet(b, t.id)} onAdd={() => editSnippets('new:' + Date.now())} onEdit={(b) => editSnippets(b.id)} />
                  ) : undefined
                })()}
                onSize={(id, c, r) => setSizes((m) => (m[id] === `${c}×${r}` ? m : { ...m, [id]: `${c}×${r}` }))}
                header={
                  split ? (
                    <div className="pane-head">
                      <span className={'status ' + (status[t.id] ?? 'connecting')} />
                      {tabLabel(t)}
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
        <div className="terminal-footer">
          <span><ShieldCheck size={13} /> {focusedHost?.protocol.toUpperCase() ?? (focusedTab ? 'Local shell' : 'Terminal')}</span>
          <span>{focusedTab && sizes[focusedTab.id]} <button onClick={() => focusedTab ? setSnipFor(focusedTab.id) : editSnippets()}><CodeXml size={13} /> Snippets</button></span>
        </div>
        </section>

        {sftp && (
          <SftpPanel
            key={sftpSession ?? 'inactive'}
            sessionId={sftpSession}
            idleReason={sftpIdleReason}
            title={focusedTab?.title ?? ''}
            height={settings.sftpHeight}
            resizer={
              <Resizer
                axis="y"
                title="Drag to resize the file browser, double-click to reset"
                {...resizeProps('sftpHeight', (v, d) => clamp(v - d, 120, window.innerHeight * 0.7), 240)}
              />
            }
            requestFolderName={async () => {
              const result = await ask({ title: 'New remote folder', input: { label: 'Folder name' }, confirmLabel: 'Create folder' })
              return result.ok ? result.text : undefined
            }}
            onClose={() => setSftp(false)}
          />
        )}

        {commandBar && (
          <CommandBar
            targets={sendTargets}
            status={status}
            focusedId={focusedTab?.id}
            snippets={settings.snippets}
            onSend={(text, enter, tabIds, title) => startSend({ title, text, enter, tabIds })}
            confirmMirror={(n) =>
              ask({
                title: `Mirror your typing to ${n} tabs?`,
                body: 'Every key you type in one of the checked tabs, Enter included, goes to all of them at once. A typo runs everywhere. The command bar turns red while this is on.',
                confirmLabel: 'Turn on live mirror',
                danger: true
              }).then((r) => r.ok)
            }
            onClose={() => setCommandBar(false)}
          />
        )}
        {notesOpen && !settingsOpen && focusedHost && <HostNotes key={focusedHost.id} host={focusedHost} onClose={() => setNotesOpen(false)} onSaved={reloadLibrary} />}
      </main>
        {settings.showStatusBar && (
          <footer className="statusbar workspace-status">
            <span>
              <i className="pulse connected" /> {connectedCount} connected
            </span>
            {focusedHost ? (
              <span className="crumbs" title="Where this host lives. Click a folder to show it in the sidebar.">
                {crumbs.map((f) => (
                  <Fragment key={f.id}>
                    <button className="crumb" onClick={() => (setSidebar(true), setReveal({ id: f.id, n: Date.now() }))}>
                      {f.name}
                    </button>
                    <ChevronRight size={11} className="crumb-sep" />
                  </Fragment>
                ))}
                <button className="crumb current" onClick={() => (setSidebar(true), setReveal({ id: focusedHost.id, n: Date.now() }))}>
                  {focusedHost.name}
                </button>
              </span>
            ) : (
              focusedTab && <span>{tabLabel(focusedTab)}</span>
            )}
            {focusedHost && (
              <span className="addr">
                {focusedHost.protocol === 'serial'
                  ? `Serial · ${focusedHost.host} · ${serialSummary(focusedHost)}`
                  : `${focusedHost.protocol.toUpperCase()} · ${focusedHost.username ? focusedHost.username + '@' : ''}${focusedHost.host}:${focusedHost.port ?? (focusedHost.protocol === 'telnet' ? 23 : 22)}`}
              </span>
            )}
            {focusedHost && focusedTab && ['ssh', 'telnet', 'serial'].includes(focusedHost.protocol) && status[focusedTab.id] === 'connected' && (
              <button onClick={() => terminals.get(focusedTab.id)?.sendEnable?.()} title="Type the enable password (Ctrl+Shift+E)">
                <KeyRound size={13} /> Enable
              </button>
            )}
            {focusedHost?.protocol === 'serial' && focusedTab && status[focusedTab.id] === 'connected' && (
              <button onClick={() => terminals.get(focusedTab.id)?.sendBreak?.()} title="Send a break, for ROMMON or the boot menu (Ctrl+Shift+B)">
                <Zap size={13} /> Break
              </button>
            )}
            {focusedTab && status[focusedTab.id] === 'connected' && (
              <button
                className={'status-log' + (logs[focusedTab.id] ? ' on' : '')}
                onClick={() => terminals.get(focusedTab.id)?.toggleLog?.()}
                onContextMenu={(e) => {
                  e.preventDefault()
                  void window.kiri.session.showLog(logs[focusedTab.id])
                }}
                title={
                  logs[focusedTab.id]
                    ? `Logging to ${logs[focusedTab.id]}. Click to stop, right-click to show the file (Ctrl+Shift+L)`
                    : 'Start logging this session to a file. Right-click to open the log folder (Ctrl+Shift+L)'
                }
              >
                {logs[focusedTab.id] ? 'Logging' : <><FileText size={13} /> Log</>}
              </button>
            )}
            {focusedTab && (
              <button onClick={() => terminals.get(focusedTab.id)?.openFind?.()} title="Find in the scrollback (Ctrl+Shift+H)">
                <Search size={13} /> Find
              </button>
            )}
            {focusedTab && sizes[focusedTab.id] && <span>{sizes[focusedTab.id]}</span>}
            <span className="spacer" />
            {focusedHost && (
              <button className={notesOpen ? 'on' : focusedHost.notes ? 'has' : ''} onClick={() => setNotesOpen((v) => !v)} title={focusedHost.notes ? 'Notes for this host' : 'Add notes for this host'}>
                <StickyNote size={13} /> Notes
              </button>
            )}
            <button
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                workspaceMenu(r.left, r.top)
              }}
              title="Workspaces: open a saved set of tabs, or save the open ones"
            >
              <LayoutGrid size={13} /> Workspaces
            </button>
            <button className={commandBar ? 'on' : ''} onClick={() => setCommandBar((v) => !v)} title="Send commands to several tabs at once (Ctrl+Shift+M)">
              <Megaphone size={13} /> Send to many
            </button>
            <button className={split ? 'on' : ''} disabled={!active} onClick={splitRight} title="Split right (Ctrl+Shift+D)">
              <Columns2 size={13} /> Split
            </button>
            <button className={sftp ? 'on' : ''} onClick={() => setSftp((v) => !v)} title="File browser (Ctrl+Shift+F)">
              <FolderTree size={13} /> SFTP
            </button>
          </footer>
        )}

      {tunnelOpen && <TunnelDialog key={sftpSession} sessionId={sftpSession} title={focusedTab?.title} onClose={() => setTunnelOpen(false)} />}

      {settingsOpen && (
        <SettingsPage
          settings={settings}
          shells={shells}
          credentials={credentials}
          section={settingsSection}
          onSection={setSettingsSection}
          onChange={updateSettings}
          folders={folders}
          focusSnippet={focusSnippet}
          onCredentialsChanged={reloadCredentials}
          onDeleteCredential={deleteCredential}
          trashVersion={trashVersion}
          onRestored={reloadAll}
          onReport={setReport}
          onClose={() => {
            setSettingsOpen(undefined)
            setFocusSnippet(undefined)
          }}
        />
      )}

      {editing && (
        <HostEditor
          host={editing.host}
          folderId={editing.folderId}
          folders={folders}
          credentials={credentials}
          hosts={hosts}
          onClose={() => setEditing(undefined)}
          onSave={async (host, pw) => {
            try {
              await k.hosts.save(host, pw)
              setEditing(undefined)
              reloadLibrary()
            } catch (e) {
              flash(errText(e))
            }
          }}
        />
      )}
      {editingFolder && (
        <FolderEditor
          folder={editingFolder.folder}
          parentId={editingFolder.parentId}
          folders={folders}
          credentials={credentials}
          hosts={hosts}
          onClose={() => setEditingFolder(undefined)}
          onSave={async (f) => {
            const saved = await k.folders.save(f)
            setEditingFolder(undefined)
            await reloadLibrary()
            setReveal({ id: saved.id, n: Date.now() })
          }}
        />
      )}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={(n) => {
            setImporting(false)
            reloadLibrary()
            flash(`Imported ${plural(n, 'host')}`)
          }}
        />
      )}
      {snipFor && (
        <SnippetPicker
          scripts={snipScripts}
          snippets={settings.snippets}
          onRun={(sn) => runSnippet(sn, snipFor)}
          onEdit={() => editSnippets()}
          onClose={() => {
            terminals.get(snipFor)?.term.focus()
            setSnipFor(undefined)
          }}
        />
      )}
      {pending && (
        <VarDialog
          pending={pending}
          fill={(text, answers) => fillSnippet(text, ctxFor(pending.tabIds[0]), answers)}
          onSend={(answers) => {
            deliver(pending, answers)
            setPending(undefined)
          }}
          onCancel={() => {
            if (pending.tabIds.length === 1) terminals.get(pending.tabIds[0])?.term.focus()
            setPending(undefined)
          }}
        />
      )}
      {palette && <CommandPalette hosts={hosts} folders={folders} shells={shells} workspaces={settings.workspaces} actions={[
        { key: 'action-new', label: 'New connection', run: () => setEditing({}) },
        { key: 'action-import', label: 'Import sessions', run: () => setImporting(true) },
        { key: 'action-tunnels', label: 'SSH tunnels', run: () => setTunnelOpen(true) },
        { key: 'action-files', label: 'Toggle remote files', run: () => setSftp((v) => !v) },
        { key: 'action-help', label: 'How to use KiriXshell', run: () => openSettings('help') },
        { key: 'action-settings', label: 'Settings', run: () => openSettings(settingsSection) }
      ]} onOpenWorkspace={openWorkspace} onConnect={connect} onOpenShell={openShell} onClose={() => setPalette(false)} />}
      {confirmState && (
        <ConfirmDialog
          opts={confirmState.opts}
          onDone={(r) => {
            confirmState.resolve(r)
            setConfirmState(undefined)
          }}
        />
      )}
      {report && <ReportDialog kind={report} onClose={() => setReport(undefined)} />}
      {bulk && (
        <BulkEditDialog
          hostIds={bulk.hostIds}
          folderIds={bulk.folderIds}
          focusMove={bulk.move}
          hosts={hosts}
          folders={folders}
          credentials={credentials}
          onClose={() => setBulk(undefined)}
          onDone={(msg) => {
            setBulk(undefined)
            reloadLibrary()
            flash(msg)
          }}
        />
      )}
      {exportScope && <ExportDialog scope={exportScope} onClose={() => setExportScope(undefined)} />}
      {pickFor && (() => {
        const h = hostOfTab(pickFor)
        const folder = h?.folderId ? byId.get(h.folderId) : undefined
        const applyScheme = async (scope: SchemeScope, id: string | undefined) => {
          const tabId = pickFor
          setPickFor(undefined)
          setPreview(undefined)
          const clean = (o: HostOptions): HostOptions | undefined => {
            if (!id) delete o.termScheme
            else o.termScheme = id
            return Object.keys(o).length ? o : undefined
          }
          try {
            if (scope === 'session') {
              if (id) setSessionSchemes((m) => ({ ...m, [tabId]: id }))
              return
            }
            setSessionSchemes(({ [tabId]: _drop, ...rest }) => rest)
            if (scope === 'host' && h) await k.hosts.save({ ...h, options: clean({ ...h.options }) })
            else if (scope === 'folder' && folder) await k.folders.save({ ...folder, defaults: { ...folder.defaults, options: clean({ ...folder.defaults?.options }) } })
            else if (id) updateSettings(dark ? { termScheme: id } : { termSchemeLight: id })
            await reloadLibrary()
            setLookRev((n) => n + 1)
          } catch (e) {
            setToast({ msg: errText(e), n: Date.now() })
          }
        }
        return (
          <SchemePicker
            current={sessionSchemes[pickFor] ?? h?.options?.termScheme}
            hostName={h?.name}
            folderName={folder?.name}
            custom={settings.customSchemes}
            onPreview={(id) => setPreview(id ? { tab: pickFor, id } : undefined)}
            onApply={applyScheme}
            onClose={() => setPickFor(undefined)}
          />
        )
      })()}
      {tabMenu && <ContextMenu {...tabMenu} onClose={() => setTabMenu(undefined)} />}
      <UpdateNotice />
      <LockScreen />
      {toast && (
        <div className="toast" key={toast.n}>
          <span>{toast.msg}</span>
          {toast.undo && (
            <>
              <button className="btn small primary" onClick={() => undo(toast.undo!)}>
                Undo
              </button>
              <button className="btn small ghost" onClick={() => openSettings('trash')}>
                Recently deleted
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** "9600 8N1", the way console settings are usually written. */
function serialSummary(h: Host) {
  const s = { ...DEFAULT_SERIAL, ...h.serial }
  return `${s.baudRate} ${s.dataBits}${s.parity[0].toUpperCase()}${s.stopBits}`
}

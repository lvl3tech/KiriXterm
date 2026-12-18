import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { AI_INTEGRATIONS_ENABLED } from '@shared/features'
import { AI_PRESETS, type AiProvider, type ChatMessage } from '@shared/ai'
import { agentStatus, ensureNpmOnPath, findAgent, shellFor } from './agents'
import type { Credential, ExportFormat, ExportScope, Folder, Handoff, Host, ImportSource, LocalTunnel, SaveOffer, Settings } from '@shared/types'
import { readFileSync, writeFileSync } from 'node:fs'
import { EXT as EXPORT_EXT, parseKiri, pickScope, toCsv, toKiri, toMobaXterm, toOpenSsh, type KiriExtras } from './exporters'
import { randomUUID } from 'node:crypto'
import { cancelChat, startChat } from './ai'
import { detectLocal, envKeys, listModels } from './aiModels'
import { detectSources, runImport } from './importers'
import { listSerialPorts, openLocal, openSerial, openSsh, openTelnet, sendPaced, sessionOps, sftpOps, tunnelsFor, type Hop, type SshLogin } from './sessions'
import { runLoginScript } from './loginScript'
import { parseProxy } from './proxy'
import { forgetHostKey, listKnownHosts } from './knownHosts'
import { parseProxyJump } from './library'
import { basename as baseName } from 'node:path'
import { detectShells } from './shells'
import { store } from './store'
import { folderPath } from './library'
import { expandPath, logFilePath } from './sessionLog'
import { homedir, release as osRelease } from 'node:os'
import { desktop } from './desktop'
import { lock } from './lock'
import { autoBackup, backupNow, listBackups, readBackup, restoreBackup } from './backup'
import { McpServer } from './mcp'
import { agentLaunch } from './agentLaunch'
import { checkForUpdate, type UpdateInfo } from './updates'

let win: BrowserWindow | undefined
let lastUpdate: UpdateInfo | undefined

/** Agents (Claude Code, Codex…) reach KiriXterm through this local MCP server when it is turned on. */
const mcp = new McpServer({
  version: app.getVersion(),
  tabs: () =>
    sessionOps.list().map((x) => {
      const h = x.hostId ? store.getHost(x.hostId) : undefined
      return {
        session_id: x.id,
        name: h?.name ?? 'Local shell',
        protocol: h?.protocol ?? 'local',
        address: h?.host ? `${h.username ? h.username + '@' : ''}${h.host}${h.port ? ':' + h.port : ''}` : undefined,
        status: x.status
      }
    }),
  hosts: (filter) => {
    const folders = new Map(store.listFolders().map((f) => [f.id, f]))
    const path = (id?: string): string => {
      const f = id ? folders.get(id) : undefined
      return f ? [path(f.parentId), f.name].filter(Boolean).join(' / ') : ''
    }
    const n = filter?.toLowerCase()
    return store
      .listHosts()
      .filter((h) => h.protocol !== 'local')
      .map((h) => ({ name: h.name, folder: path(h.folderId), protocol: h.protocol, address: `${h.host ?? ''}${h.port ? ':' + h.port : ''}` }))
      .filter((h) => !n || `${h.name} ${h.folder} ${h.address}`.toLowerCase().includes(n))
  },
  output: (id) => (sessionOps.exists(id) ? sessionOps.tail(id) : undefined),
  suggest: ({ sessionId, command, reason, agent }) => {
    const wc = sessionOps.ownerOf(sessionId)
    if (!wc || wc.isDestroyed()) return false
    const h = sessionOps.hostOf(sessionId)
    wc.send('mcp:suggest', { id: randomUUID(), sessionId, command, reason, agent, host: h ? store.getHost(h)?.name : undefined })
    return true
  }
})

async function applyMcp(on: boolean) {
  on = AI_INTEGRATIONS_ENABLED && on
  if (on && !mcp.running) await mcp.start().catch(() => undefined)
  if (!on && mcp.running) mcp.stop()
}

async function runUpdateCheck(force = false): Promise<UpdateInfo | undefined> {
  const channel = store.getSettings().updateChannel
  if (channel === 'off' && !force) return lastUpdate
  const u = await checkForUpdate(app.getVersion(), channel === 'beta' ? 'beta' : 'stable')
  lastUpdate = u
  if (u.latest) win?.webContents.send('app:update', u)
  return u
}

/** Passwords typed at login, held in memory only until the user answers "Save password?". */
const pendingSaves = new Map<string, { password: string; saveTo: NonNullable<SshLogin['saveTo']>; timer: NodeJS.Timeout }>()
function dropPending(sessionId: string) {
  const p = pendingSaves.get(sessionId)
  if (p) clearTimeout(p.timer)
  pendingSaves.delete(sessionId)
}

const overlay = (dark: boolean) => ({
  color: '#00000000',
  symbolColor: dark ? '#d8d8e0' : '#3a3a40',
  height: 65
})

/** Passwords from an unlocked KiriXterm file, held until the user confirms the import. */
let pendingImport: { extras: KiriExtras; timer: NodeJS.Timeout } | undefined
function clearPendingImport() {
  if (pendingImport) clearTimeout(pendingImport.timer)
  pendingImport = undefined
}

/** Tabs on their way to another window, by token. Each is taken once. */
const handoffs = new Map<string, Handoff>()

function createWindow(detached?: { token: string; at?: { x: number; y: number } }) {
  const settings = store.getSettings()
  const isWin = process.platform === 'win32'
  const w = new BrowserWindow({
    width: detached ? 960 : 1280,
    height: detached ? 600 : 900,
    // A tab dragged out opens where it was dropped.
    ...(detached?.at ? { x: Math.round(detached.at.x - 120), y: Math.round(detached.at.y - 20) } : {}),
    minWidth: detached ? 420 : 760,
    minHeight: detached ? 260 : 480,
    show: false,
    // Native Windows caption buttons (with Snap Layouts) drawn over our own title bar.
    titleBarStyle: 'hidden',
    titleBarOverlay: overlay(nativeTheme.shouldUseDarkColors),
    icon: join(__dirname, '../renderer/icon.png'),
    // Windows 11 Mica / Acrylic gives the translucent, Mac-like sidebar.
    backgroundMaterial: isWin && settings.vibrancy !== 'none' ? settings.vibrancy : undefined,
    backgroundColor: isWin && settings.vibrancy !== 'none' ? '#00000000' : nativeTheme.shouldUseDarkColors ? '#131316' : '#f4f4f7',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  w.once('ready-to-show', () => w.show())
  // Open links in the user's browser, never inside the app.
  w.webContents.on('will-navigate', (event) => event.preventDefault())
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  const hash = detached ? 'detached=' + detached.token : ''
  if (process.env.ELECTRON_RENDERER_URL) w.loadURL(process.env.ELECTRON_RENDERER_URL + (hash ? '#' + hash : ''))
  else w.loadFile(join(__dirname, '../renderer/index.html'), { hash })

  if (detached) {
    const wcId = w.webContents.id
    // Closing a tab's own window ends its session, like closing the tab; ask first if it is live.
    w.on('close', (ev) => {
      const live = sessionOps.ownedBy(wcId).some((s) => s.status === 'connected')
      if (!live || !store.getSettings().confirmCloseConnected) return
      const choice = dialog.showMessageBoxSync(w, {
        type: 'question',
        buttons: ['Close', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        message: 'Close this window?',
        detail: 'The session in it is still connected and will be disconnected.'
      })
      if (choice === 1) ev.preventDefault()
    })
    w.on('closed', () => sessionOps.closeOwnedBy(wcId))
  } else {
    win = w
    // Close to tray: the window hides and its sessions stay up. Quit from the tray menu.
    w.on('close', (ev) => {
      if (!desktop.quitting && store.getSettings().closeToTray) {
        ev.preventDefault()
        w.hide()
      }
    })
    // The main window owns the app: closing it closes every tab window too.
    w.on('closed', () => {
      win = undefined
      for (const other of BrowserWindow.getAllWindows()) other.destroy()
    })
  }
  return w
}

/** Where a host's (or a local tab's) logs go: its own folder, else Settings, else Documents\\KiriXterm\\Logs. */
function logDirFor(host?: Host): string {
  const settings = store.getSettings()
  const dir = (host && store.effectiveOptions(host).logDir) || settings.logDir
  return dir ? expandPath(dir, process.env, homedir()) : join(app.getPath('documents'), 'KiriXshell', 'Logs')
}

/** Starts logging a session to a new file named from the Settings pattern. */
function startLog(sessionId: string, host?: Host, title?: string): string {
  const settings = store.getSettings()
  const path = logFilePath(logDirFor(host), settings.logFileName, {
    host: host?.name ?? title ?? 'session',
    address: host?.host,
    folder: host ? folderPath({ folders: store.listFolders() }, host.folderId).map((f) => f.name).join('/') : 'Local',
    protocol: host?.protocol ?? 'local'
  })
  const what = host ? `${host.name} (${host.protocol === 'serial' ? host.host : `${host.protocol} ${host.host}:${host.port ?? ''}`})` : (title ?? 'Local shell')
  return sessionOps.startLog(sessionId, path, { timestamps: settings.logTimestamps, raw: settings.logRaw }, `KiriXshell log: ${what}`)
}

/** Opens a host session and starts its log if the host (or Settings) says so. */
async function withAutoLog(host: Host, open: Promise<string> | string): Promise<string> {
  const id = await open
  if (store.effectiveOptions(host).logAuto) {
    try {
      startLog(id, host)
    } catch (e) {
      console.error('Could not start log', e)
    }
  }
  return id
}

function registerIpc() {
  ipcMain.handle('hosts:list', () => store.listHosts())
  ipcMain.handle('hosts:save', (_e, h: Host, pw?: string) => store.saveHost(h, pw))
  ipcMain.handle('hosts:remove', (_e, id: string) => store.removeHost(id))
  ipcMain.handle('hosts:move', (_e, id: string, folderId?: string, beforeId?: string) => store.moveHost(id, folderId, beforeId))
  ipcMain.handle('hosts:effective', (_e, id: string) => {
    const h = store.getHost(id)
    if (!h) throw new Error('Host not found')
    return store.effectiveOptions(h)
  })
  ipcMain.handle('serial:ports', () => listSerialPorts())

  ipcMain.handle('folders:list', () => store.listFolders())
  ipcMain.handle('folders:save', (_e, f: Folder) => store.saveFolder(f))
  ipcMain.handle('folders:stats', (_e, id: string) => store.folderStats(id))
  ipcMain.handle('folders:remove', (_e, id: string, mode: 'moveUp' | 'all') => store.removeFolder(id, mode === 'all' ? 'all' : 'moveUp'))
  ipcMain.handle('folders:move', (_e, id: string, parentId?: string, beforeId?: string) => store.moveFolder(id, parentId, beforeId))

  ipcMain.handle('credentials:list', () => store.listCredentials())
  ipcMain.handle('credentials:save', (_e, c: Credential, secret?: string) => store.saveCredential(c, secret))
  ipcMain.handle('credentials:usage', (_e, id: string) => store.credentialUsage(id))
  ipcMain.handle('credentials:remove', (_e, id: string) => store.removeCredential(id))

  ipcMain.handle('trash:list', () => store.listTrash())
  ipcMain.handle('trash:restore', (_e, id: string) => store.restore(id))
  ipcMain.handle('trash:purge', (_e, id?: string) => store.purge(id))

  ipcMain.handle('import:detect', () => detectSources())
  ipcMain.handle('import:run', (_e, src: ImportSource, file?: string, passphrase?: string) => {
    clearPendingImport()
    if (src !== 'kirixterm') return runImport(src, file)
    if (!file) throw new Error('Pick a .kirixterm file.')
    const { result, extras } = parseKiri(readFileSync(file, 'utf8'), passphrase || undefined)
    // Unlocked passwords stay in memory only until the user imports or 10 minutes pass.
    pendingImport = { extras, timer: setTimeout(clearPendingImport, 10 * 60 * 1000) }
    return result
  })
  ipcMain.handle('import:commit', (_e, hosts: Omit<Host, 'id'>[], indexes?: number[]) => {
    const x = pendingImport?.extras
    clearPendingImport()
    if (!x || !indexes || indexes.length !== hosts.length) return store.addMany(hosts)
    const hostPasswords: Record<number, string> = {}
    indexes.forEach((orig, i) => {
      const pw = x.hostPasswords[orig]
      if (pw) hostPasswords[i] = pw
    })
    return store.addMany(hosts, { hostPasswords, credentials: x.credentials, credSecrets: x.credSecrets, folders: x.folders })
  })

  // Export one host, a folder with everything in it, or the whole tree.
  const scopeOk = (scope: ExportScope): ExportScope => {
    if (scope?.kind === 'host' || scope?.kind === 'folder') return { kind: scope.kind, id: String(scope.id) }
    return { kind: 'all' }
  }
  ipcMain.handle('export:preview', (_e, scope: ExportScope) => {
    const view = store.exportView()
    const picked = pickScope(view, scopeOk(scope))
    const withPasswords = picked.hosts.filter(
      ({ host }) => host.hasSavedPassword || view.credentials.find((c) => c.id === host.credentialId)?.hasSecret
    ).length
    return { label: picked.label, hosts: picked.hosts.length, withPasswords }
  })
  ipcMain.handle('export:run', async (e, scope: ExportScope, format: ExportFormat, passphrase?: string) => {
    if (!(format in EXPORT_EXT)) throw new Error('Unknown format')
    if (passphrase !== undefined && passphrase.length < 8) throw new Error('Use a passphrase of at least 8 characters.')
    const view = store.exportView()
    const picked = pickScope(view, scopeOk(scope))
    if (!picked.hosts.length) throw new Error('There are no hosts to export here.')
    const { ext, name } = EXPORT_EXT[format]
    const safe = picked.label.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'hosts'
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender) ?? win!, {
      title: 'Export hosts',
      defaultPath: join(app.getPath('documents'), format === 'openssh' ? `${safe}.ssh-config` : `${safe}.${ext}`),
      filters: [{ name, extensions: [format === 'openssh' ? 'ssh-config' : ext] }, { name: 'All files', extensions: ['*'] }]
    })
    if (r.canceled || !r.filePath) return undefined
    let text: string
    let skipped: string[] = []
    if (format === 'kirixterm')
      text = toKiri(
        picked,
        view.credentials,
        passphrase ? { passphrase, hostPassword: (id) => store.getPassword(id), credSecret: (id) => store.getCredentialSecret(id) } : undefined
      )
    else if (format === 'mobaxterm') ({ text, skipped } = toMobaXterm(picked))
    else if (format === 'openssh') ({ text, skipped } = toOpenSsh(picked))
    else text = toCsv(picked, view.credentials)
    writeFileSync(r.filePath, text, 'utf8')
    return { path: r.filePath, count: picked.hosts.length - skipped.length, skipped }
  })
  ipcMain.on('export:reveal', (_e, path: string) => {
    if (typeof path === 'string' && existsSync(path)) shell.showItemInFolder(path)
  })
  ipcMain.handle('import:pickFile', async () => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      filters: [
        { name: 'Session files', extensions: ['kirixterm', 'json', 'reg', 'ini', 'mxtsessions', 'ssh-config', 'yaml', 'yml', 'conf', 'config', 'xml'] },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    return r.canceled ? undefined : r.filePaths[0]
  })

  ipcMain.handle('session:open', async (e, hostId: string, cols: number, rows: number) => {
    lock.guard()
    const host = store.getHost(hostId)
    if (!host) throw new Error('Host not found')
    if (host.protocol === 'local')
      return openLocal(e.sender, { id: host.id, name: host.name, command: host.shell!, args: host.shellArgs ?? [] }, cols, rows)
    const settings = store.getSettings()
    const eff = store.effectiveOptions(host)
    if (host.protocol === 'telnet' || host.protocol === 'serial') {
      const login = store.resolveLogin(host)
      store.touchHost(host.id)
    desktop.refreshTray()
      const opts = {
        terminalType: eff.terminalType,
        encoding: eff.encoding,
        backspace: eff.backspace,
        timeoutSec: eff.connectTimeoutSec,
        autoLogin: eff.autoLogin ? { username: login.username || undefined, password: login.password } : undefined
      }
      const sid = await withAutoLog(host, host.protocol === 'telnet' ? openTelnet(e.sender, host, opts, cols, rows) : openSerial(e.sender, host, opts))
      startLoginScript(sid, host)
      return sid
    }
    if (host.protocol !== 'ssh') throw new Error(`${host.protocol.toUpperCase()} connections are not supported yet`)
    const login = store.resolveLogin(host)
    const saveTo: SshLogin['saveTo'] = login.credential
      ? { kind: 'credential', id: login.credential.id, name: login.credential.name }
      : { kind: 'host', id: host.id, name: host.name }
    store.touchHost(host.id)
    desktop.refreshTray()
    const wc = e.sender
    // Jump hosts: saved hosts (the host's own list or its folder's), else imported ProxyJump text.
    const saved = store.jumpsFor(host)
    const jumps: Hop[] = saved.length
      ? saved.map((j) => {
          const jl = store.resolveLogin(j)
          return {
            name: j.name,
            host: j.host!,
            port: j.port ?? 22,
            auth: j.auth,
            hostKeyFingerprint: j.hostKeyFingerprint,
            legacySsh: store.effectiveOptions(j).legacySsh,
            login: {
              username: jl.username || settings.defaultUsername || undefined,
              password: jl.password,
              keyPath: jl.keyPath,
              saveTo: jl.credential ? { kind: 'credential', id: jl.credential.id, name: jl.credential.name } : undefined
            }
          }
        })
      : parseProxyJump(host.jumpHost).map((j) => ({ name: j.host, host: j.host, port: j.port, login: { username: j.username || login.username } }))
    const proxy = parseProxy(eff.proxy)
    const sid = await withAutoLog(host, openSsh(
      wc,
      host,
      { username: login.username || settings.defaultUsername || undefined, password: login.password, keyPath: login.keyPath, saveTo },
      {
        keepaliveSec: eff.keepaliveSec,
        timeoutSec: eff.connectTimeoutSec,
        terminalType: eff.terminalType,
        encoding: eff.encoding,
        backspace: eff.backspace,
        legacySsh: eff.legacySsh,
        onTypedPassword: (sid, password, replaced) => {
          // A saved password that stopped working is always worth offering to update.
          if (!replaced && (!settings.offerSavePassword || host.neverSavePassword)) return
          dropPending(sid)
          pendingSaves.set(sid, { password, saveTo, timer: setTimeout(() => pendingSaves.delete(sid), 10 * 60 * 1000) })
          const offer: SaveOffer = { kind: saveTo.kind, name: saveTo.name, replaced }
          const to = sessionOps.ownerOf(sid) ?? wc
          if (!to.isDestroyed()) to.send('session:offerSave', sid, offer)
        },
        jumps,
        proxy
      },
      cols,
      rows
    ))
    startLoginScript(sid, host)
    return sid
  })
  ipcMain.handle('session:answerSave', (_e, sid: string, choice: 'save' | 'later' | 'never'): string | undefined => {
    const p = pendingSaves.get(sid)
    dropPending(sid)
    if (!p) return
    try {
      if (choice === 'save') {
        if (p.saveTo.kind === 'host') {
          const h = store.getHost(p.saveTo.id)
          if (h) store.saveHost({ ...h, neverSavePassword: false }, p.password)
        } else {
          const c = store.listCredentials().find((x) => x.id === p.saveTo.id)
          if (c) store.saveCredential(c, p.password)
        }
      } else if (choice === 'never' && p.saveTo.kind === 'host') {
        const h = store.getHost(p.saveTo.id)
        if (h) store.saveHost({ ...h, neverSavePassword: true })
      }
    } catch (e) {
      return (e as Error).message
    }
  })
  ipcMain.handle('session:openLocal', (e, profileId: string, cols: number, rows: number) => {
    const p = detectShells().find((s) => s.id === profileId) ?? detectShells()[0]
    return openLocal(e.sender, p, cols, rows)
  })
  ipcMain.on('session:write', (_e, id: string, d: string) => sessionOps.write(id, d))
  ipcMain.on('session:resize', (_e, id: string, c: number, r: number) => sessionOps.resize(id, c, r))
  ipcMain.on('session:close', (_e, id: string) => {
    dropPending(id)
    sessionOps.close(id)
  })
  ipcMain.on('session:answer', (_e, id: string, t: string) => sessionOps.answer(id, t))
  ipcMain.handle('session:sendEnable', (e, id: string): string | undefined => {
    if (lock.locked) return 'KiriXshell is locked.'
    if (sessionOps.ownerOf(id) !== e.sender) return 'That tab is not in this window.'
    return typeEnable(id)
  })
  ipcMain.handle('session:setLogging', (e, id: string, on: boolean, title?: string) => {
    if (sessionOps.ownerOf(id) !== e.sender) throw new Error('That tab is not in this window.')
    if (!on) return sessionOps.stopLog(id)
    const hostId = sessionOps.hostOf(id)
    return startLog(id, hostId ? store.getHost(hostId) : undefined, typeof title === 'string' ? title.slice(0, 80) : undefined)
  })
  ipcMain.handle('session:logState', (_e, id: string) => sessionOps.logPath(id))
  ipcMain.on('session:showLog', (_e, path?: string) => {
    // Only reveal log files; the window can't use this to open anything else.
    if (typeof path === 'string' && /\.log$/i.test(path) && existsSync(path)) shell.showItemInFolder(path)
    else {
      const dir = logDirFor()
      try {
        mkdirSync(dir, { recursive: true })
        void shell.openPath(dir)
      } catch {
        /* nothing to show */
      }
    }
  })
  ipcMain.handle('session:sendText', async (e, id: string, text: string) => {
    if (sessionOps.ownerOf(id) !== e.sender) throw new Error('That tab is not in this window.')
    if (typeof text !== 'string') return
    const hostId = sessionOps.hostOf(id)
    const host = hostId ? store.getHost(hostId) : undefined
    const pace = host ? store.effectiveOptions(host) : store.getSettings()
    const lineMs = Math.min(5000, Math.max(0, Number(pace.pasteLineDelayMs) || 0))
    const charMs = Math.min(1000, Math.max(0, Number(pace.pasteCharDelayMs) || 0))
    if (!lineMs && !charMs) sessionOps.write(id, text)
    else await sendPaced(id, text, lineMs, charMs)
  })
  ipcMain.handle('session:sendBreak', (e, id: string) => {
    if (sessionOps.ownerOf(id) !== e.sender) throw new Error('That tab is not in this window.')
    return sessionOps.sendBreak(id)
  })
  ipcMain.handle('knownHosts:list', () => listKnownHosts())
  ipcMain.handle('knownHosts:remove', (_e, hostPort: string) => forgetHostKey(String(hostPort)))
}

/** Types a host's enable password into its session. The window never sees it. */
function typeEnable(id: string): string | undefined {
  const hostId = sessionOps.hostOf(id)
  const host = hostId ? store.getHost(hostId) : undefined
  if (!host) return 'Enable passwords work on saved hosts only.'
  const { name, secret } = store.enableSecret(host)
  if (!name) return 'This host has no enable password. Edit the host (or its folder) and pick one under "Enable password".'
  if (!secret) return `The credential “${name}” has no saved password.`
  // The secret goes straight to the device; the window never sees it.
  sessionOps.write(id, secret + '\r')
}

/** Runs the host's (or its folder's) login script once the session is connected. */
function startLoginScript(id: string, host: Host) {
  const script = store.loginScriptFor(host)
  if (!script) return
  const off = sessionOps.watch(id, {
    status: (st) => {
      if (st !== 'connected') {
        if (st === 'closed' || st === 'error') off()
        return
      }
      off()
      runLoginScript(script, {
        write: (t) => sessionOps.write(id, t),
        onData: (cb) => sessionOps.watch(id, { data: cb }),
        sendEnable: () => typeEnable(id),
        note: (t) => sessionOps.note(id, t),
        isOpen: () => sessionOps.exists(id)
      })
    }
  })
}

function registerAiIpc() {
  ipcMain.handle('ai:providers', () => store.listAiProviders())
  ipcMain.handle('ai:saveProvider', (_e, p: AiProvider, key?: string) => store.saveAiProvider(p, key))
  ipcMain.handle('ai:removeProvider', (_e, id: string) => store.removeAiProvider(id))
  ipcMain.handle('ai:models', (_e, p: AiProvider, key?: string) =>
    listModels(p, key || (p.id ? store.getAiKey(p.id) : undefined))
  )
  ipcMain.handle('ai:detectLocal', () => detectLocal())
  ipcMain.handle('ai:envKeys', () => envKeys())
  ipcMain.handle('ai:importEnvKey', async (_e, env: string) => {
    const preset = AI_PRESETS.find((p) => p.envVar === env)
    const key = preset?.envVar && process.env[preset.envVar]?.trim()
    if (!preset || !key) return undefined
    const { keyUrl: _k, envVar: _v, local: _l, blurb: _b, ...base } = preset
    return store.saveAiProvider({ ...base, id: '' }, key)
  })

  // MCP
  ipcMain.handle('mcp:status', () => ({ running: mcp.running, url: mcp.url }))
  ipcMain.handle('mcp:setupCommand', (_e, client: 'claude' | 'codex') => {
    lock.guard()
    if (!mcp.running) throw new Error('Turn on the MCP server first.')
    return client === 'codex'
      ? `codex -c mcp_servers.kirixterm.url=${mcp.url} -c mcp_servers.kirixterm.http_headers.Authorization="Bearer ${mcp.bearer}"`
      : `claude mcp add --transport http kirixterm ${mcp.url} --header "Authorization: Bearer ${mcp.bearer}"`
  })

  ipcMain.handle('ai:chat', (e, providerId: string, messages: ChatMessage[]) => {
    lock.guard()
    const p = store.listAiProviders().find((x) => x.id === providerId)
    if (!p) throw new Error('Pick an AI provider first.')
    return startChat(e.sender, p, store.getAiKey(p.id), messages)
  })
  ipcMain.on('ai:cancel', (_e, id: string) => cancelChat(id))
  ipcMain.handle('ai:openAgent', (e, agentId: string, cols: number, rows: number) => {
    const agent = findAgent(agentId)
    if (!agent) throw new Error('Unknown agent')
    // npm installs CLIs as .cmd shims on Windows, so start them through cmd.exe.
    const run = agentLaunch(agent.id, agent.command, { mcp, dataDir: store.dataDir() })
    return openLocal(e.sender, shellFor(agent.id, agent.name, run.command, true), cols, rows, run.env)
  })
  ipcMain.handle('ai:agentStatus', (_e, agentId: string) => agentStatus(agentId))
  ipcMain.handle('ai:installAgent', (e, agentId: string, cols: number, rows: number) => {
    const agent = findAgent(agentId)
    if (!agent?.pkg) throw new Error('This agent has no installer.')
    // Only our own catalogue's package names reach the command line.
    if (!/^@?[a-z0-9][\w.-]*(\/[\w.-]+)?$/i.test(agent.pkg)) throw new Error('Bad package name')
    return openLocal(e.sender, shellFor('install-' + agent.id, 'Install ' + agent.name, `npm install -g ${agent.pkg}`, false), cols, rows)
  })
}

function registerIpcRest() {
  if (AI_INTEGRATIONS_ENABLED) registerAiIpc()
  ipcMain.handle('tunnels:list', (e, id: string) => {
    lock.guard()
    return tunnelsFor(e.sender, id).list()
  })
  ipcMain.handle('tunnels:open', (e, id: string, spec: LocalTunnel) => {
    lock.guard()
    return tunnelsFor(e.sender, id).open(spec)
  })
  ipcMain.handle('tunnels:close', (e, id: string, port: number) => {
    lock.guard()
    tunnelsFor(e.sender, id).close(port)
  })

  ipcMain.handle('sftp:list', (_e, id: string, dir: string) => sftpOps.list(id, dir))
  ipcMain.handle('sftp:mkdir', (_e, id: string, path: string) => sftpOps.mkdir(id, path))
  ipcMain.handle('sftp:download', async (e, id: string, remotePath: string) => {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender) ?? win!, { defaultPath: baseName(remotePath) })
    if (r.canceled || !r.filePath) return false
    await sftpOps.download(id, remotePath, r.filePath)
    return true
  })
  ipcMain.handle('sftp:upload', async (e, id: string, remoteDir: string, paths?: string[]) => {
    let files = paths
    if (!files?.length) {
      const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender) ?? win!, { properties: ['openFile', 'multiSelections'] })
      if (r.canceled) return 0
      files = r.filePaths
    }
    await sftpOps.upload(id, files, remoteDir)
    return files.length
  })

  ipcMain.handle('shells:list', () => detectShells())
  ipcMain.handle('settings:get', () => store.getSettings())
  ipcMain.handle('settings:set', async (e, s: Partial<Settings>) => {
    lock.guard()
    if (s.idleLockMinutes || s.lockWithWindows) {
      const hello = await lock.available()
      if (!hello.ok) throw new Error(`The app lock needs Windows Hello. ${hello.reason ?? ''}`.trim())
    }
    const next = store.setSettings(s)
    lock.apply()
    await applyMcp(next.mcpServer)
    const problem = desktop.apply(next)
    if (problem) e.sender.send('app:notice', problem)
    return next
  })

  ipcMain.on('app:openExternal', (_e, url: string) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url)
  })
  ipcMain.handle('app:saveTranscript', async (event, title: string, text: string) => {
    lock.guard()
    const parent = BrowserWindow.fromWebContents(event.sender)
    if (!parent || typeof title !== 'string' || typeof text !== 'string' || Buffer.byteLength(text) > 16 * 1024 * 1024) {
      throw new Error('Could not export this terminal history.')
    }
    const name = title.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'terminal'
    const result = await dialog.showSaveDialog(parent, { defaultPath: name + '.log' })
    if (!result.canceled && result.filePath) writeFileSync(result.filePath, text, 'utf8')
  })
  ipcMain.handle('app:version', () => app.getVersion())

  // App lock
  ipcMain.handle('lock:state', () => lock.locked)
  ipcMain.handle('lock:now', () => lock.lockNow())
  ipcMain.handle('lock:unlock', () => lock.unlock())
  ipcMain.handle('lock:available', () => lock.available())

  // Backups
  ipcMain.handle('backup:list', () => listBackups(store.dataDir()))
  ipcMain.handle('backup:now', () => backupNow(store.filePath(), store.dataDir()))
  ipcMain.handle('backup:saveAs', async (e) => {
    const w = BrowserWindow.fromWebContents(e.sender) ?? undefined
    const r = await dialog.showSaveDialog(w!, {
      title: 'Save a backup of KiriXshell',
      defaultPath: `kirixterm-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'KiriXshell backup', extensions: ['json'] }]
    })
    return r.canceled || !r.filePath ? undefined : backupNow(store.filePath(), store.dataDir(), r.filePath)
  })
  ipcMain.handle('backup:pick', async (e) => {
    const w = BrowserWindow.fromWebContents(e.sender) ?? undefined
    const r = await dialog.showOpenDialog(w!, { title: 'Restore KiriXshell from a backup', defaultPath: store.dataDir(), filters: [{ name: 'KiriXshell backup', extensions: ['json'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return undefined
    return { file: r.filePaths[0], ...readBackup(r.filePaths[0]) }
  })
  ipcMain.handle('backup:inspect', (_e, file: string) => readBackup(String(file)))
  ipcMain.handle('backup:restore', (_e, file: string) => {
    lock.guard()
    const safety = restoreBackup(String(file), store.filePath(), store.dataDir())
    store.reload()
    desktop.apply(store.getSettings())
    lock.apply()
    return safety
  })
  ipcMain.handle('backup:reveal', (_e, file?: string) => (file ? shell.showItemInFolder(String(file)) : shell.openPath(store.dataDir())))

  // Updates
  ipcMain.handle('updates:check', () => runUpdateCheck(true))
  ipcMain.handle('updates:last', () => lastUpdate)

  ipcMain.handle('app:systemInfo', () => ({
    version: app.getVersion(),
    os: osRelease(),
    arch: process.arch,
    electron: process.versions.electron,
    chrome: process.versions.chrome
  }))

  const from = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender)
  ipcMain.on('window:minimize', (e) => from(e)?.minimize())
  ipcMain.on('window:maximize', (e) => {
    const w = from(e)
    if (w?.isMaximized()) w.unmaximize()
    else w?.maximize()
  })
  ipcMain.on('window:close', (e) => from(e)?.close())
  ipcMain.on('window:theme', (e, dark: boolean) => {
    if (process.platform !== 'darwin') from(e)?.setTitleBarOverlay(overlay(dark))
  })

  // Moving tabs between windows. The session stays open; only the window it talks to changes.
  const checkHandoff = (h: Handoff) => {
    if (!sessionOps.exists(h.sessionId)) throw new Error('That session has already ended.')
    if (!['host', 'local', 'agent', 'install'].includes(h.kind)) throw new Error('Bad tab kind')
    return { sessionId: h.sessionId, title: String(h.title).slice(0, 200), kind: h.kind, target: String(h.target), snapshot: String(h.snapshot ?? '') }
  }
  ipcMain.handle('window:detach', (e, h: Handoff, at?: { x: number; y: number }) => {
    const clean = checkHandoff(h)
    if (sessionOps.ownerOf(clean.sessionId) !== e.sender) throw new Error('That tab is not in this window.')
    sessionOps.release(clean.sessionId)
    const token = randomUUID()
    handoffs.set(token, clean)
    const okAt = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? at : undefined
    createWindow({ token, at: okAt })
  })
  ipcMain.handle('window:reattach', (e, h: Handoff) => {
    const clean = checkHandoff(h)
    if (sessionOps.ownerOf(clean.sessionId) !== e.sender) throw new Error('That tab is not in this window.')
    if (!win) throw new Error('The main window is closed.')
    sessionOps.release(clean.sessionId)
    const token = randomUUID()
    handoffs.set(token, clean)
    const { snapshot: _s, sessionId: _id, ...info } = clean
    win.webContents.send('window:adopt', token, info)
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  ipcMain.handle('window:handoffInfo', (_e, token: string) => {
    const h = handoffs.get(token)
    if (!h) return undefined
    const { snapshot: _s, sessionId: _id, ...info } = h
    return info
  })
  ipcMain.handle('session:adopt', (e, token: string) => {
    const h = handoffs.get(token)
    handoffs.delete(token)
    if (!h) throw new Error('This tab was already opened somewhere else.')
    const r = sessionOps.adopt(h.sessionId, e.sender)
    if (!r) throw new Error('That session has already ended.')
    return { sessionId: h.sessionId, snapshot: h.snapshot, ...r }
  })
}

// One copy of the app: starting it again brings the running window forward (it may be in the tray).
if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => desktop.show())

app.whenReady().then(() => {
  ensureNpmOnPath()
  registerIpc()
  registerIpcRest()
  desktop.init({
    win: () => win,
    settings: () => store.getSettings(),
    hosts: () => store.listHosts(),
    connect: (hostId) => win?.webContents.send('app:connect', hostId),
    report: (kind) => win?.webContents.send('app:report', kind)
  })
  createWindow()
  lock.init(() => store.getSettings())
  void applyMcp(store.getSettings().mcpServer)
  // Daily backup check, and a daily look for a new release.
  const backupTick = () => {
    const s = store.getSettings()
    if (s.autoBackup)
      try {
        autoBackup(store.filePath(), store.dataDir(), s.backupKeep)
      } catch {
        /* a failed backup must never stop the app */
      }
  }
  backupTick()
  setInterval(backupTick, 6 * 60 * 60 * 1000)
  setTimeout(() => void runUpdateCheck(), 15_000)
  setInterval(() => void runUpdateCheck(), 24 * 60 * 60 * 1000)
  const problem = desktop.apply(store.getSettings())
  if (problem) win?.webContents.once('did-finish-load', () => win?.webContents.send('app:notice', problem))
  app.on('activate', () => (BrowserWindow.getAllWindows().length === 0 ? createWindow() : desktop.show()))
})
app.on('window-all-closed', () => {
  sessionOps.closeAll()
  if (process.platform !== 'darwin') app.quit()
})

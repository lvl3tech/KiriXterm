import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { join } from 'node:path'
import { CLI_AGENTS, type AiProvider, type ChatMessage } from '@shared/ai'
import type { Host, ImportSource, Settings } from '@shared/types'
import { cancelChat, startChat } from './ai'
import { detectSources, runImport } from './importers'
import { openLocal, openSsh, sessionOps, sftpOps } from './sessions'
import { basename as baseName } from 'node:path'
import { detectShells } from './shells'
import { store } from './store'

let win: BrowserWindow | undefined

const overlay = (dark: boolean) => ({
  color: '#00000000',
  symbolColor: dark ? '#d8d8e0' : '#3a3a40',
  height: 48
})

function createWindow() {
  const settings = store.getSettings()
  const isWin = process.platform === 'win32'
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 760,
    minHeight: 480,
    show: false,
    // Native Windows caption buttons (with Snap Layouts) drawn over our own title bar.
    titleBarStyle: 'hidden',
    titleBarOverlay: overlay(nativeTheme.shouldUseDarkColors),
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
  win.once('ready-to-show', () => win?.show())
  // Open links in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

function registerIpc() {
  ipcMain.handle('hosts:list', () => store.listHosts())
  ipcMain.handle('hosts:save', (_e, h: Host, pw?: string) => store.saveHost(h, pw))
  ipcMain.handle('hosts:remove', (_e, id: string) => store.removeHost(id))

  ipcMain.handle('import:detect', () => detectSources())
  ipcMain.handle('import:run', (_e, src: ImportSource, file?: string) => runImport(src, file))
  ipcMain.handle('import:commit', (_e, hosts: Omit<Host, 'id'>[]) => store.addMany(hosts))
  ipcMain.handle('import:pickFile', async () => {
    const r = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      filters: [
        { name: 'Session files', extensions: ['reg', 'ini', 'mxtsessions', 'yaml', 'yml', 'conf', 'config', 'xml'] },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    return r.canceled ? undefined : r.filePaths[0]
  })

  ipcMain.handle('session:open', (e, hostId: string, cols: number, rows: number) => {
    const host = store.getHost(hostId)
    if (!host) throw new Error('Host not found')
    if (host.protocol === 'local')
      return openLocal(e.sender, { id: host.id, name: host.name, command: host.shell!, args: host.shellArgs ?? [] }, cols, rows)
    if (host.protocol !== 'ssh') throw new Error(`${host.protocol} connections are not supported yet`)
    return openSsh(e.sender, host, store.getPassword(host.id), cols, rows)
  })
  ipcMain.handle('session:openLocal', (e, profileId: string, cols: number, rows: number) => {
    const p = detectShells().find((s) => s.id === profileId) ?? detectShells()[0]
    return openLocal(e.sender, p, cols, rows)
  })
  ipcMain.on('session:write', (_e, id: string, d: string) => sessionOps.write(id, d))
  ipcMain.on('session:resize', (_e, id: string, c: number, r: number) => sessionOps.resize(id, c, r))
  ipcMain.on('session:close', (_e, id: string) => sessionOps.close(id))
  ipcMain.on('session:answer', (_e, id: string, t: string) => sessionOps.answer(id, t))

  ipcMain.handle('sftp:list', (_e, id: string, dir: string) => sftpOps.list(id, dir))
  ipcMain.handle('sftp:mkdir', (_e, id: string, path: string) => sftpOps.mkdir(id, path))
  ipcMain.handle('sftp:download', async (_e, id: string, remotePath: string) => {
    const r = await dialog.showSaveDialog(win!, { defaultPath: baseName(remotePath) })
    if (r.canceled || !r.filePath) return false
    await sftpOps.download(id, remotePath, r.filePath)
    return true
  })
  ipcMain.handle('sftp:upload', async (_e, id: string, remoteDir: string, paths?: string[]) => {
    let files = paths
    if (!files?.length) {
      const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] })
      if (r.canceled) return 0
      files = r.filePaths
    }
    await sftpOps.upload(id, files, remoteDir)
    return files.length
  })

  ipcMain.handle('shells:list', () => detectShells())
  ipcMain.handle('settings:get', () => store.getSettings())
  ipcMain.handle('settings:set', (_e, s: Partial<Settings>) => store.setSettings(s))

  ipcMain.handle('ai:providers', () => store.listAiProviders())
  ipcMain.handle('ai:saveProvider', (_e, p: AiProvider, key?: string) => store.saveAiProvider(p, key))
  ipcMain.handle('ai:removeProvider', (_e, id: string) => store.removeAiProvider(id))
  ipcMain.handle('ai:chat', (e, providerId: string, messages: ChatMessage[]) => {
    const p = store.listAiProviders().find((x) => x.id === providerId)
    if (!p) throw new Error('Pick an AI provider first.')
    return startChat(e.sender, p, store.getAiKey(p.id), messages)
  })
  ipcMain.on('ai:cancel', (_e, id: string) => cancelChat(id))
  ipcMain.handle('ai:openAgent', (e, agentId: string, cols: number, rows: number) => {
    const agent = CLI_AGENTS.find((a) => a.id === agentId)
    if (!agent) throw new Error('Unknown agent')
    // npm installs CLIs as .cmd shims on Windows, so start them through cmd.exe.
    const profile =
      process.platform === 'win32'
        ? { id: agent.id, name: agent.name, command: 'cmd.exe', args: ['/k', agent.command] }
        : { id: agent.id, name: agent.name, command: process.env.SHELL || '/bin/bash', args: ['-lc', agent.command] }
    return openLocal(e.sender, profile, cols, rows)
  })

  ipcMain.on('window:minimize', () => win?.minimize())
  ipcMain.on('window:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()))
  ipcMain.on('window:close', () => win?.close())
  ipcMain.on('window:theme', (_e, dark: boolean) => {
    if (process.platform !== 'darwin') win?.setTitleBarOverlay(overlay(dark))
  })
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})
app.on('window-all-closed', () => {
  sessionOps.closeAll()
  if (process.platform !== 'darwin') app.quit()
})

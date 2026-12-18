import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { KiriApi } from '@shared/types'

function on<A extends unknown[]>(channel: string, cb: (...args: A) => void) {
  const fn = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...(args as A))
  ipcRenderer.on(channel, fn)
  return () => ipcRenderer.removeListener(channel, fn)
}

const api: KiriApi = {
  hosts: {
    list: () => ipcRenderer.invoke('hosts:list'),
    save: (h, pw) => ipcRenderer.invoke('hosts:save', h, pw),
    remove: (id) => ipcRenderer.invoke('hosts:remove', id),
    move: (id, folderId, beforeId) => ipcRenderer.invoke('hosts:move', id, folderId, beforeId),
    effective: (id) => ipcRenderer.invoke('hosts:effective', id)
  },
  serial: { ports: () => ipcRenderer.invoke('serial:ports') },
  knownHosts: {
    list: () => ipcRenderer.invoke('knownHosts:list'),
    remove: (hostPort) => ipcRenderer.invoke('knownHosts:remove', hostPort)
  },
  folders: {
    list: () => ipcRenderer.invoke('folders:list'),
    save: (f) => ipcRenderer.invoke('folders:save', f),
    stats: (id) => ipcRenderer.invoke('folders:stats', id),
    remove: (id, mode) => ipcRenderer.invoke('folders:remove', id, mode),
    move: (id, parentId, beforeId) => ipcRenderer.invoke('folders:move', id, parentId, beforeId)
  },
  credentials: {
    list: () => ipcRenderer.invoke('credentials:list'),
    save: (c, secret) => ipcRenderer.invoke('credentials:save', c, secret),
    usage: (id) => ipcRenderer.invoke('credentials:usage', id),
    remove: (id) => ipcRenderer.invoke('credentials:remove', id)
  },
  trash: {
    list: () => ipcRenderer.invoke('trash:list'),
    restore: (id) => ipcRenderer.invoke('trash:restore', id),
    purge: (id) => ipcRenderer.invoke('trash:purge', id)
  },
  import: {
    detect: () => ipcRenderer.invoke('import:detect'),
    run: (src, file, passphrase) => ipcRenderer.invoke('import:run', src, file, passphrase),
    pickFile: () => ipcRenderer.invoke('import:pickFile'),
    commit: (hosts, indexes) => ipcRenderer.invoke('import:commit', hosts, indexes)
  },
  export: {
    preview: (scope) => ipcRenderer.invoke('export:preview', scope),
    run: (scope, format, passphrase) => ipcRenderer.invoke('export:run', scope, format, passphrase),
    reveal: (path) => ipcRenderer.send('export:reveal', path)
  },
  session: {
    open: (id, c, r) => ipcRenderer.invoke('session:open', id, c, r),
    openLocal: (id, c, r) => ipcRenderer.invoke('session:openLocal', id, c, r),
    write: (id, d) => ipcRenderer.send('session:write', id, d),
    resize: (id, c, r) => ipcRenderer.send('session:resize', id, c, r),
    close: (id) => ipcRenderer.send('session:close', id),
    onData: (cb) => on('session:data', cb),
    onStatus: (cb) => on('session:status', cb),
    onPrompt: (cb) => on('session:prompt', cb),
    answerPrompt: (id, t) => ipcRenderer.send('session:answer', id, t),
    onOfferSave: (cb) => on('session:offerSave', cb),
    answerSave: (id, choice) => ipcRenderer.invoke('session:answerSave', id, choice),
    adopt: (token) => ipcRenderer.invoke('session:adopt', token),
    sendEnable: (id) => ipcRenderer.invoke('session:sendEnable', id),
    sendBreak: (id) => ipcRenderer.invoke('session:sendBreak', id),
    setLogging: (id, on, title) => ipcRenderer.invoke('session:setLogging', id, on, title),
    logState: (id) => ipcRenderer.invoke('session:logState', id),
    onLog: (cb) => on('session:log', cb),
    showLog: (path) => ipcRenderer.send('session:showLog', path),
    sendText: (id, text) => ipcRenderer.invoke('session:sendText', id, text)
  },
  tunnels: {
    list: (id) => ipcRenderer.invoke('tunnels:list', id),
    open: (id, spec) => ipcRenderer.invoke('tunnels:open', id, spec),
    close: (id, port) => ipcRenderer.invoke('tunnels:close', id, port)
  },
  sftp: {
    list: (id, dir) => ipcRenderer.invoke('sftp:list', id, dir),
    mkdir: (id, path) => ipcRenderer.invoke('sftp:mkdir', id, path),
    download: (id, path) => ipcRenderer.invoke('sftp:download', id, path),
    upload: (id, dir, paths) => ipcRenderer.invoke('sftp:upload', id, dir, paths),
    pathForFile: (f) => webUtils.getPathForFile(f)
  },
  shells: { list: () => ipcRenderer.invoke('shells:list') },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (s) => ipcRenderer.invoke('settings:set', s)
  },
  ai: {
    providers: () => ipcRenderer.invoke('ai:providers'),
    saveProvider: (p, k) => ipcRenderer.invoke('ai:saveProvider', p, k),
    removeProvider: (id) => ipcRenderer.invoke('ai:removeProvider', id),
    models: (p, key) => ipcRenderer.invoke('ai:models', p, key),
    detectLocal: () => ipcRenderer.invoke('ai:detectLocal'),
    envKeys: () => ipcRenderer.invoke('ai:envKeys'),
    importEnvKey: (env) => ipcRenderer.invoke('ai:importEnvKey', env),
    chat: (pid, msgs) => ipcRenderer.invoke('ai:chat', pid, msgs),
    cancel: (id) => ipcRenderer.send('ai:cancel', id),
    onChunk: (cb) => on('ai:chunk', cb),
    onThinking: (cb) => on('ai:thinking', cb),
    onDone: (cb) => on('ai:done', cb),
    onError: (cb) => on('ai:error', cb),
    openAgent: (id, c, r) => ipcRenderer.invoke('ai:openAgent', id, c, r),
    agentStatus: (id) => ipcRenderer.invoke('ai:agentStatus', id),
    installAgent: (id, c, r) => ipcRenderer.invoke('ai:installAgent', id, c, r)
  },
  app: {
    saveTranscript: (title, text) => ipcRenderer.invoke('app:saveTranscript', title, text),
    openExternal: (url) => ipcRenderer.send('app:openExternal', url),
    version: () => ipcRenderer.invoke('app:version'),
    systemInfo: () => ipcRenderer.invoke('app:systemInfo'),
    onReport: (cb) => on('app:report', cb),
    onConnectHost: (cb) => on('app:connect', cb),
    onNotice: (cb) => on('app:notice', cb)
  },
  lock: {
    state: () => ipcRenderer.invoke('lock:state'),
    now: () => ipcRenderer.invoke('lock:now'),
    unlock: () => ipcRenderer.invoke('lock:unlock'),
    available: () => ipcRenderer.invoke('lock:available'),
    onChanged: (cb) => on('lock:changed', cb)
  },
  backup: {
    list: () => ipcRenderer.invoke('backup:list'),
    now: () => ipcRenderer.invoke('backup:now'),
    saveAs: () => ipcRenderer.invoke('backup:saveAs'),
    pick: () => ipcRenderer.invoke('backup:pick'),
    inspect: (f) => ipcRenderer.invoke('backup:inspect', f),
    restore: (f) => ipcRenderer.invoke('backup:restore', f),
    reveal: (f) => ipcRenderer.invoke('backup:reveal', f)
  },
  updates: {
    check: () => ipcRenderer.invoke('updates:check'),
    last: () => ipcRenderer.invoke('updates:last'),
    onAvailable: (cb) => on('app:update', cb)
  },
  mcp: {
    status: () => ipcRenderer.invoke('mcp:status'),
    setupCommand: (c) => ipcRenderer.invoke('mcp:setupCommand', c),
    onSuggest: (cb) => on('mcp:suggest', cb)
  },
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    setTheme: (dark) => ipcRenderer.send('window:theme', dark),
    platform: process.platform,
    detach: (h, at) => ipcRenderer.invoke('window:detach', h, at),
    reattach: (h) => ipcRenderer.invoke('window:reattach', h),
    handoffInfo: (token) => ipcRenderer.invoke('window:handoffInfo', token),
    onAdopt: (cb) => on('window:adopt', cb)
  }
}

contextBridge.exposeInMainWorld('kiri', api)

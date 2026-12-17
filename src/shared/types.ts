import type { AgentStatus, AiProvider, ChatMessage } from './ai'

export interface ModelCheck {
  ok: boolean
  models: string[]
  error?: string
}

/** Offered after a login that used a typed password. */
export interface SaveOffer {
  kind: 'host' | 'credential'
  name: string
  /** The saved password had stopped working and this would replace it. */
  replaced: boolean
}

export type Protocol = 'ssh' | 'telnet' | 'local' | 'serial' | 'rdp' | 'sftp'

export type AuthMethod = 'password' | 'key' | 'agent' | 'interactive'

/** A saved connection, as shown in the sidebar. */
export interface Host {
  id: string
  name: string
  /** Folder the host lives in (see Folder). Undefined means the top level. */
  folderId?: string
  /**
   * Folder path from an importer, like "Team 2 / Antioch HS 93 / IDFS".
   * Turned into real folders when hosts are saved; not kept on stored hosts.
   */
  group?: string
  protocol: Protocol
  host?: string
  port?: number
  username?: string
  auth?: AuthMethod
  /** Path to a private key file on disk. */
  keyPath?: string
  /** Set when a password is kept in the encrypted vault. Never holds the password itself. */
  hasSavedPassword?: boolean
  /** A shared credential (login and password or key) used instead of the host's own. */
  credentialId?: string
  /** The user chose "Never for this host" when offered to save a password. */
  neverSavePassword?: boolean
  favorite?: boolean
  /** Epoch ms of the last connect, for "recent" sorting. */
  lastUsed?: number
  /** Position for manual sorting inside its folder. */
  order?: number
  /** For local shells: the executable (pwsh.exe, cmd.exe, wsl.exe, ...). */
  shell?: string
  shellArgs?: string[]
  jumpHost?: string
  color?: string
  tags?: string[]
  /** Which app this was imported from, if any. */
  source?: ImportSource
  /** Import only: the shared credential named in a KiriXterm export. Not kept on stored hosts. */
  credentialName?: string
}

/** A folder in the host tree. Folders nest through parentId. */
export interface Folder {
  id: string
  name: string
  parentId?: string
  color?: string
  order?: number
  /** Defaults that new hosts in this folder (and hosts with no value of their own) use. */
  defaults?: { username?: string; credentialId?: string }
}

/** A reusable login: a username plus a saved password, or a key file. */
export interface Credential {
  id: string
  name: string
  username?: string
  kind: 'password' | 'key'
  keyPath?: string
  /** A password or key passphrase is kept in the encrypted vault. */
  hasSecret?: boolean
}

export type TrashKind = 'host' | 'folder' | 'credential' | 'aiProvider'

/** An entry in Recently deleted. Kept 30 days, then removed for good. */
export interface TrashEntry {
  id: string
  kind: TrashKind
  name: string
  /** For example "12 hosts, 2 folders". */
  detail?: string
  deletedAt: number
}

/** What deleting a folder would remove, for the confirmation dialog. */
export interface FolderStats {
  hosts: number
  folders: number
}

export type ImportSource = 'putty' | 'mobaxterm' | 'tabby' | 'openssh' | 'winscp' | 'securecrt' | 'termius' | 'kirixterm'

/** What to export: one host, a folder with everything under it, or every host. */
export type ExportScope = { kind: 'all' } | { kind: 'folder'; id: string } | { kind: 'host'; id: string }
export type ExportFormat = 'kirixterm' | 'mobaxterm' | 'openssh' | 'csv'

/** What an importer returns: hosts without ids, plus anything it could not convert. */
export interface ImportResult {
  source: ImportSource
  hosts: Omit<Host, 'id'>[]
  skipped: { name: string; reason: string }[]
  /** KiriXterm files: the file holds passwords behind a passphrase. */
  hasSecrets?: boolean
  /** KiriXterm files: the passphrase was given and the passwords will be imported. */
  unlocked?: boolean
}

export interface ShellProfile {
  id: string
  name: string
  command: string
  args: string[]
}

export interface RemoteEntry {
  name: string
  isDir: boolean
  size: number
  mtime: number
}

export type SessionStatus = 'connecting' | 'connected' | 'closed' | 'error'

export interface Settings {
  // Appearance
  theme: 'system' | 'light' | 'dark'
  accent: string
  /** UI text size in px (terminal text has its own size). */
  uiFontSize: number
  density: 'comfortable' | 'compact'
  sidebarWidth: number
  aiWidth: number
  sftpHeight: number
  /** Left pane's share of a split view, 0.15 to 0.85. */
  splitRatio: number
  showStatusBar: boolean
  restoreTabs: boolean
  vibrancy: 'none' | 'acrylic' | 'mica'
  // Hosts
  hostSort: 'name' | 'recent' | 'manual'
  // Terminal
  fontFamily: string
  fontSize: number
  lineHeight: number
  cursorStyle: 'block' | 'bar' | 'underline'
  cursorBlink: boolean
  scrollback: number
  copyOnSelect: boolean
  rightClickPaste: boolean
  multilinePasteWarning: boolean
  bell: 'none' | 'flash' | 'sound'
  defaultShell: string
  confirmCloseConnected: boolean
  // Connections
  keepaliveSec: number
  connectTimeoutSec: number
  defaultUsername: string
  offerSavePassword: boolean
  // AI
  aiContextLines: number
  /** Agent tabs shown in the AI panel, in order. */
  agentTabs: string[]
  /** Agents the user added by command. */
  customAgents: { id: string; name: string; command: string }[]
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  accent: '#7c5cff',
  uiFontSize: 13,
  density: 'comfortable',
  sidebarWidth: 272,
  aiWidth: 360,
  sftpHeight: 240,
  splitRatio: 0.5,
  showStatusBar: true,
  restoreTabs: false,
  vibrancy: 'none',
  hostSort: 'name',
  fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
  fontSize: 14,
  lineHeight: 1.15,
  cursorStyle: 'bar',
  cursorBlink: true,
  scrollback: 10000,
  copyOnSelect: false,
  rightClickPaste: true,
  multilinePasteWarning: true,
  bell: 'flash',
  defaultShell: '',
  confirmCloseConnected: true,
  keepaliveSec: 15,
  connectTimeoutSec: 20,
  defaultUsername: '',
  offerSavePassword: true,
  aiContextLines: 60,
  agentTabs: ['claude', 'codex'],
  customAgents: []
}

/** The API the preload script exposes on window.kiri. */
export interface KiriApi {
  hosts: {
    list(): Promise<Host[]>
    save(host: Host, password?: string): Promise<Host>
    remove(id: string): Promise<TrashEntry | undefined>
    move(id: string, folderId?: string, beforeId?: string): Promise<boolean>
  }
  folders: {
    list(): Promise<Folder[]>
    save(f: Folder): Promise<Folder>
    stats(id: string): Promise<FolderStats>
    remove(id: string, mode: 'moveUp' | 'all'): Promise<TrashEntry | undefined>
    move(id: string, parentId?: string, beforeId?: string): Promise<boolean>
  }
  credentials: {
    list(): Promise<Credential[]>
    save(c: Credential, secret?: string): Promise<Credential>
    usage(id: string): Promise<number>
    remove(id: string): Promise<TrashEntry | undefined>
  }
  trash: {
    list(): Promise<TrashEntry[]>
    restore(id: string): Promise<boolean>
    /** Deletes one entry for good, or empties the bin when no id is given. */
    purge(id?: string): Promise<void>
  }
  import: {
    detect(): Promise<{ source: ImportSource; label: string; available: boolean; path?: string }[]>
    run(source: ImportSource, filePath?: string, passphrase?: string): Promise<ImportResult>
    pickFile(): Promise<string | undefined>
    /** indexes: positions in the last run's hosts, so saved passwords in a KiriXterm file follow their host. */
    commit(hosts: Omit<Host, 'id'>[], indexes?: number[]): Promise<number>
  }
  export: {
    /** How many hosts a scope holds and how many have a saved password (theirs or their credential's). */
    preview(scope: ExportScope): Promise<{ label: string; hosts: number; withPasswords: number }>
    /** Asks where to save, writes the file and returns its path (undefined if cancelled). */
    run(scope: ExportScope, format: ExportFormat, passphrase?: string): Promise<{ path: string; count: number; skipped: string[] } | undefined>
    reveal(path: string): void
  }
  session: {
    open(hostId: string, cols: number, rows: number): Promise<string>
    openLocal(profileId: string, cols: number, rows: number): Promise<string>
    write(sessionId: string, data: string): void
    resize(sessionId: string, cols: number, rows: number): void
    close(sessionId: string): void
    onData(cb: (sessionId: string, data: string) => void): () => void
    onStatus(cb: (sessionId: string, status: SessionStatus, message?: string) => void): () => void
    onPrompt(cb: (sessionId: string, prompt: string, echo: boolean) => void): () => void
    answerPrompt(sessionId: string, answer: string): void
    onOfferSave(cb: (sessionId: string, offer: SaveOffer) => void): () => void
    /** Resolves to an error message if saving failed. */
    answerSave(sessionId: string, choice: 'save' | 'later' | 'never'): Promise<string | undefined>
    /** Take over a session handed to this window. */
    adopt(token: string): Promise<Adopted>
  }
  sftp: {
    list(sessionId: string, dir: string): Promise<{ path: string; entries: RemoteEntry[] }>
    mkdir(sessionId: string, path: string): Promise<void>
    /** Asks where to save, then downloads. Resolves false if the user cancelled. */
    download(sessionId: string, remotePath: string): Promise<boolean>
    /** Uploads the given local files, or asks the user to pick some. Resolves to the number uploaded. */
    upload(sessionId: string, remoteDir: string, localPaths?: string[]): Promise<number>
    /** Local path of a file dropped onto the window. */
    pathForFile(file: File): string
  }
  shells: { list(): Promise<ShellProfile[]> }
  ai: {
    providers(): Promise<AiProvider[]>
    saveProvider(p: AiProvider, apiKey?: string): Promise<AiProvider>
    removeProvider(id: string): Promise<TrashEntry | undefined>
    /** Tests a key and URL by listing models. With an id and no key, uses the saved key. */
    models(p: AiProvider, apiKey?: string): Promise<ModelCheck>
    detectLocal(): Promise<{ preset: string; baseUrl: string; models: string[] }[]>
    envKeys(): Promise<{ env: string; preset: string }[]>
    /** Adds the preset's provider using the key from an environment variable. */
    importEnvKey(env: string): Promise<AiProvider | undefined>
    chat(providerId: string, messages: ChatMessage[]): Promise<string>
    cancel(requestId: string): void
    onChunk(cb: (requestId: string, text: string) => void): () => void
    onDone(cb: (requestId: string) => void): () => void
    onError(cb: (requestId: string, message: string, link?: { label: string; url: string }) => void): () => void
    /** Starts a CLI agent (claude, codex, a custom one...) in a terminal session; returns a session id. */
    openAgent(agentId: string, cols: number, rows: number): Promise<string>
    agentStatus(agentId: string): Promise<AgentStatus>
    /** Runs the agent's npm install in a terminal session the user watches; returns a session id. */
    installAgent(agentId: string, cols: number, rows: number): Promise<string>
  }
  settings: { get(): Promise<Settings>; set(s: Partial<Settings>): Promise<Settings> }
  app: { openExternal(url: string): void; version(): Promise<string> }
  window: {
    minimize(): void
    maximize(): void
    close(): void
    setTheme(dark: boolean): void
    platform: string
    /** Move a live tab into a new window of its own. */
    detach(h: Handoff, at?: { x: number; y: number }): Promise<void>
    /** From a tab's own window: give the tab back to the main window. */
    reattach(h: Handoff): Promise<void>
    /** The tab a new window was opened for, by its handoff token. */
    handoffInfo(token: string): Promise<Omit<Handoff, 'snapshot' | 'sessionId'> | undefined>
    /** Main window: a tab is coming back. */
    onAdopt(cb: (token: string, info: Omit<Handoff, 'snapshot' | 'sessionId'>) => void): () => void
  }
}

export type TabKind = 'host' | 'local' | 'agent' | 'install'

/** A live tab on its way between windows. */
export interface Handoff {
  sessionId: string
  title: string
  kind: TabKind
  target: string
  /** The screen and scrollback, so the new window shows what the old one did. */
  snapshot: string
}

export interface Adopted {
  sessionId: string
  snapshot: string
  /** Output that arrived while the tab was between windows. */
  held: string
  status: SessionStatus
  message?: string
}

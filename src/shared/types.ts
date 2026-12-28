import type { ReportKind, SystemInfo } from './report'
import type { Snippet } from './snippets'
import { ARUBA_SNIPPETS } from './arubaSnippets'
import type { HighlightRule } from './highlight'
import type { BulkImpact, BulkRequest } from './bulk'
import type { TermScheme } from './termSchemes'

/** Offered after a login that used a typed password. */
export interface SaveOffer {
  kind: 'host' | 'credential'
  name: string
  /** The saved password had stopped working and this would replace it. */
  replaced: boolean
}

export type Protocol = 'ssh' | 'telnet' | 'local' | 'serial' | 'rdp' | 'sftp'

export interface LocalTunnel {
  localPort: number
  targetHost: string
  targetPort: number
}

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
  /** Optional SHA256 fingerprint supplied by the server administrator. */
  hostKeyFingerprint?: string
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
  /** Imported ProxyJump text (user@host:port, comma separated). Used when jumpHostIds is empty. */
  jumpHost?: string
  /** Saved SSH hosts to go through first, in order. Empty means the folder's, if any. */
  jumpHostIds?: string[]
  /** Steps run after connecting (expect / send / wait / enable). Empty means the folder's. */
  loginScript?: string
  /** Free-text notes (rack location, circuit IDs, quirks). Shown on the card and in the tab. */
  notes?: string
  /** Serial console settings (protocol 'serial'). The COM port is kept in `host`. */
  serial?: SerialOptions
  /** A shared credential whose password "Send enable password" types (for Cisco/Aruba enable mode). */
  enableCredentialId?: string
  /** This host's own values for settings that otherwise come from its folders or Settings. */
  options?: HostOptions
  color?: string
  tags?: string[]
  /** Which app this was imported from, if any. */
  source?: ImportSource
  /** Import only: the shared credential named in a KiriXshell export. Not kept on stored hosts. */
  credentialName?: string
  /** Import only: the enable-password credential named in a KiriXshell export. */
  enableCredentialName?: string
}

/** A folder in the host tree. Folders nest through parentId. */
export interface Folder {
  id: string
  name: string
  parentId?: string
  color?: string
  order?: number
  /** Defaults that new hosts in this folder (and hosts with no value of their own) use. */
  defaults?: {
    username?: string
    credentialId?: string
    enableCredentialId?: string
    options?: HostOptions
    /** Jump hosts for hosts in this folder that set none of their own. */
    jumpHostIds?: string[]
    loginScript?: string
  }
}

export type Parity = 'none' | 'even' | 'odd' | 'mark' | 'space'

export interface SerialOptions {
  baudRate: number
  dataBits: 5 | 6 | 7 | 8
  parity: Parity
  stopBits: 1 | 1.5 | 2
  flowControl: 'none' | 'rtscts' | 'xonxoff'
}

export const DEFAULT_SERIAL: SerialOptions = { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, flowControl: 'none' }

/** Character sets for what a device sends and receives. */
export const ENCODINGS = [
  { id: 'utf-8', label: 'UTF-8' },
  { id: 'latin1', label: 'Latin-1 (ISO-8859-1)' },
  { id: 'windows-1252', label: 'Windows-1252' }
] as const
export type Encoding = (typeof ENCODINGS)[number]['id']

/**
 * Settings a host or folder can set for itself. Anything left out is taken from the folder above,
 * then from Settings. Terminal look settings apply to the host's tabs only.
 */
export interface HostOptions {
  keepaliveSec?: number
  connectTimeoutSec?: number
  /** TERM sent to SSH and Telnet servers, e.g. xterm-256color or vt100. */
  terminalType?: string
  encoding?: Encoding
  /** What the Backspace key sends: DEL (^?) or ^H. */
  backspace?: 'del' | 'ctrl-h'
  /** Also offer old SSH algorithms (diffie-hellman-group1-sha1, ssh-rsa, CBC ciphers) for older devices. */
  legacySsh?: boolean
  /** Telnet and serial: answer Username/Password prompts with the saved login. */
  autoLogin?: boolean
  fontFamily?: string
  fontSize?: number
  lineHeight?: number
  cursorStyle?: 'block' | 'bar' | 'underline'
  /** Color scheme id for this host or folder, in both light and dark windows. Empty means the Settings choice. */
  termScheme?: string
  /** 0 to 1: how solid this host's terminal background is. */
  terminalOpacity?: number
  cursorBlink?: boolean
  /** Hex color overrides on top of the scheme. Empty or unset means the scheme's own color. */
  colorBackground?: string
  colorForeground?: string
  colorCursor?: string
  colorSelection?: string
  scrollback?: number
  /** Start a session log as soon as the host connects. */
  logAuto?: boolean
  /** Folder for this host's logs. */
  logDir?: string
  /** Keyword highlighting rule sets for this host, by id (see HIGHLIGHT_SETS). An empty list turns them off. */
  highlightSets?: string[]
  /** Pause after each line of a multi-line paste or snippet, for devices that drop input. */
  pasteLineDelayMs?: number
  /** Pause after each character, for very slow consoles. */
  pasteCharDelayMs?: number
  /** SSH through a proxy: socks5://[user@]host:port or http://[user@]host:port. */
  proxy?: string
  /** Reconnect by itself when the connection drops (not after you log out). */
  autoReconnect?: boolean
}

/** Keys of HostOptions that change how the terminal looks, applied in the renderer. */
export const TERMINAL_OPTION_KEYS = ['fontFamily', 'fontSize', 'lineHeight', 'cursorStyle', 'termScheme', 'terminalOpacity', 'cursorBlink', 'colorBackground', 'colorForeground', 'colorCursor', 'colorSelection', 'scrollback', 'highlightSets', 'pasteLineDelayMs', 'pasteCharDelayMs'] as const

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

export type TrashKind = 'host' | 'folder' | 'credential'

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

export type ImportSource = 'putty' | 'mobaxterm' | 'tabby' | 'openssh' | 'winscp' | 'securecrt' | 'superputty' | 'termius' | 'kirixterm' | 'kirixshell'

/** What to export: one host, a folder with everything under it, or every host. */
export type ExportScope = { kind: 'all' } | { kind: 'folder'; id: string } | { kind: 'host'; id: string }
export type ExportFormat = 'kirixterm' | 'mobaxterm' | 'openssh' | 'csv'

/** What an importer returns: hosts without ids, plus anything it could not convert. */
export interface ImportResult {
  source: ImportSource
  hosts: Omit<Host, 'id'>[]
  skipped: { name: string; reason: string }[]
  /** KiriXshell files: the file holds passwords behind a passphrase. */
  hasSecrets?: boolean
  /** KiriXshell files: the passphrase was given and the passwords will be imported. */
  unlocked?: boolean
}

export interface ShellProfile {
  id: string
  name: string
  command: string
  args: string[]
  /** Folder to start in. */
  cwd?: string
  /** Extra environment variables. */
  env?: Record<string, string>
  /** Where it came from: found on this PC, added in Settings, or from an extension pack. */
  origin?: 'detected' | 'custom' | 'extension'
  /** Opens this address in the browser instead of starting a shell (Azure Cloud Shell). */
  url?: string
}

export interface RemoteEntry {
  name: string
  isDir: boolean
  size: number
  mtime: number
}

export type SessionStatus = 'connecting' | 'connected' | 'closed' | 'error'

/** One tab in a workspace: what it opens, plus the user's own tab name and color. */
export interface WorkspaceTab {
  kind: 'host' | 'local'
  /** Host id or shell profile id. */
  target: string
  title: string
  name?: string
  color?: string
}

export interface Workspace {
  id: string
  name: string
  tabs: WorkspaceTab[]
  /** Index of the tab shown in the right pane, if the workspace was split. */
  splitIndex?: number
}

export interface BackupInfo {
  file: string
  name: string
  at: number
  bytes: number
  auto: boolean
}

export interface UpdateInfo {
  checked: number
  current: string
  latest?: { version: string; url: string; prerelease: boolean; notes: string }
  /** The installer for `latest` is downloaded and checked; it installs on quit or on "Restart to update". */
  ready?: boolean
  /** The installer for `latest` is being downloaded now. */
  downloading?: boolean
  error?: string
}

export interface Settings {
  // Appearance
  theme: 'system' | 'light' | 'dark'
  accent: string
  /** UI text size in px (terminal text has its own size). */
  uiFontSize: number
  density: 'comfortable' | 'compact'
  sidebarWidth: number
  sftpHeight: number
  /** Left pane's share of a split view, 0.15 to 0.85. */
  splitRatio: number
  showStatusBar: boolean
  restoreTabs: boolean
  vibrancy: 'none' | 'acrylic' | 'mica'
  // Window
  /** Keep an icon in the notification area (tray). */
  trayIcon: boolean
  /** Closing the main window hides it to the tray instead of quitting. */
  closeToTray: boolean
  /** The show/hide hotkey drops the window down from the top of the screen. */
  dropDown: boolean
  /** Drop-down height, as a percentage of the screen. */
  dropDownHeight: number
  /** Saved sets of tabs to open together. */
  workspaces: Workspace[]
  // Privacy and data
  /** Lock KiriXshell (Windows Hello to unlock) after this many idle minutes. 0 turns it off. */
  idleLockMinutes: number
  /** Lock KiriXshell when Windows locks (Win+L). */
  lockWithWindows: boolean
  /** Copy the data file to the backups folder once a day. */
  autoBackup: boolean
  /** How many automatic backups to keep. */
  backupKeep: number
  /** Which releases to tell you about. */
  /** Daily check for new versions; a new one is downloaded in the background and installs on "Restart to update" or when the app is closed. */
  updateCheck: 'stable' | 'beta' | 'off'
  // Hosts
  hostSort: 'name' | 'recent' | 'manual'
  // Terminal
  fontFamily: string
  fontSize: number
  lineHeight: number
  cursorStyle: 'block' | 'bar' | 'underline'
  cursorBlink: boolean
  scrollback: number
  /** Draw the terminal on the GPU (WebGL). Auto uses it when this PC supports it and falls back to normal drawing if not. */
  gpuRendering: 'auto' | 'on' | 'off'
  /** Color scheme id (see termSchemes) for a dark window, and for a light one. */
  termScheme: string
  termSchemeLight: string
  /** Schemes imported from Windows Terminal. */
  customSchemes: TermScheme[]
  /** 0 to 1: how solid the terminal's background is. */
  terminalOpacity: number
  /** Hex color overrides on top of the color scheme (empty = the scheme's own color). */
  colorBackground: string
  colorForeground: string
  colorCursor: string
  colorSelection: string
  /** Space around the text, in px. */
  terminalPadding: number
  fontWeight: number
  letterSpacing: number
  /** WCAG contrast ratio to enforce between text and background (1 turns it off). */
  minimumContrast: number
  boldIsBright: boolean
  scrollSensitivity: number
  smoothScroll: boolean
  /** Characters that end a word on double-click. */
  wordSeparator: string
  /** Shell profiles added in Settings, next to the ones found on this PC. */
  customProfiles: ShellProfile[]
  copyOnSelect: boolean
  rightClickPaste: boolean
  multilinePasteWarning: boolean
  /** Answer the first-time host key question (y/n) with one keypress, no Enter. */
  singleKeyYesNo: boolean
  bell: 'none' | 'flash' | 'sound'
  defaultShell: string
  confirmCloseConnected: boolean
  // Connections
  keepaliveSec: number
  connectTimeoutSec: number
  defaultUsername: string
  offerSavePassword: boolean
  terminalType: string
  encoding: Encoding
  backspace: 'del' | 'ctrl-h'
  legacySsh: boolean
  autoLogin: boolean
  // Logging
  logAuto: boolean
  /** Empty means Documents\\KiriXshell\\Logs. */
  logDir: string
  /** File name with {host}, {address}, {folder}, {date}, {time}, {protocol}. Slashes make subfolders. */
  logFileName: string
  logTimestamps: boolean
  /** Keep escape codes (colors, cursor moves) instead of plain text. */
  logRaw: boolean
  // Highlighting
  highlight: boolean
  highlightSets: string[]
  customHighlights: HighlightRule[]
  // Sending
  pasteLineDelayMs: number
  pasteCharDelayMs: number
  snippets: Snippet[]
  showButtonBar: boolean
  /** Changed keyboard shortcuts by action id; an empty string turns one off. */
  shortcuts: Record<string, string>
  proxy: string
  autoReconnect: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  accent: '#6246d8',
  uiFontSize: 13,
  density: 'comfortable',
  sidebarWidth: 231,
  sftpHeight: 240,
  splitRatio: 0.5,
  showStatusBar: true,
  restoreTabs: false,
  trayIcon: false,
  closeToTray: false,
  dropDown: false,
  dropDownHeight: 50,
  workspaces: [],
  idleLockMinutes: 0,
  lockWithWindows: false,
  autoBackup: true,
  backupKeep: 10,
  updateCheck: 'stable',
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
  singleKeyYesNo: true,
  bell: 'flash',
  defaultShell: '',
  confirmCloseConnected: true,
  keepaliveSec: 15,
  connectTimeoutSec: 20,
  defaultUsername: '',
  offerSavePassword: true,
  terminalType: 'xterm-256color',
  encoding: 'utf-8',
  backspace: 'del',
  legacySsh: false,
  autoLogin: true,
  logAuto: false,
  logDir: '',
  logFileName: '{folder}/{host}_{date}_{time}.log',
  logTimestamps: true,
  logRaw: false,
  highlight: true,
  highlightSets: ['aruba', 'cisco', 'common'],
  customHighlights: [],
  pasteLineDelayMs: 0,
  pasteCharDelayMs: 0,
  snippets: [
    { id: 'sn-aruba-nopage', name: 'No paging (Aruba)', text: 'no page', button: true, enter: true },
    { id: 'sn-cisco-nopage', name: 'No paging (Cisco)', text: 'terminal length 0', button: true, enter: true },
    { id: 'sn-int-brief', name: 'Interfaces', text: 'show interface brief', button: true, enter: true },
    { id: 'sn-vlan-port', name: 'VLAN on a port', text: 'show vlan port {{port:1/1/1}} detail', button: false, enter: true },
    ...ARUBA_SNIPPETS
  ],
  showButtonBar: true,
  shortcuts: {},
  proxy: '',
  autoReconnect: true,
  gpuRendering: 'auto',
  termScheme: 'graphite',
  termSchemeLight: 'graphite',
  customSchemes: [],
  terminalOpacity: 1,
  colorBackground: '',
  colorForeground: '',
  colorCursor: '',
  colorSelection: '',
  terminalPadding: 8,
  fontWeight: 400,
  letterSpacing: 0,
  minimumContrast: 1,
  boldIsBright: false,
  scrollSensitivity: 1,
  smoothScroll: false,
  wordSeparator: ' ()[]{}\'"',
  customProfiles: []
}

/** The API the preload script exposes on window.kiri. */
export interface KiriApi {
  hosts: {
    list(): Promise<Host[]>
    save(host: Host, password?: string): Promise<Host>
    remove(id: string): Promise<TrashEntry | undefined>
    move(id: string, folderId?: string, beforeId?: string): Promise<boolean>
    /** The host's options after folder defaults and Settings are applied. */
    effective(id: string): Promise<Required<HostOptions>>
    /** Only the terminal look this host or its folders set themselves (not Settings values). */
    look(id: string): Promise<Partial<HostOptions>>
  }
  knownHosts: {
    list(): Promise<{ hostPort: string; fingerprint: string; added?: string }[]>
    remove(hostPort: string): Promise<boolean>
  }
  serial: {
    /** COM ports on this PC. */
    ports(): Promise<{ path: string; label: string }[]>
  }
  folders: {
    list(): Promise<Folder[]>
    save(f: Folder): Promise<Folder>
    stats(id: string): Promise<FolderStats>
    remove(id: string, mode: 'moveUp' | 'all'): Promise<TrashEntry | undefined>
    move(id: string, parentId?: string, beforeId?: string): Promise<boolean>
  }
  bulk: {
    apply(req: BulkRequest): Promise<BulkImpact>
    /** What the request would change, without changing it. */
    impact(req: BulkRequest): Promise<BulkImpact>
    remove(hostIds: string[], folderIds: string[]): Promise<TrashEntry[]>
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
    /** indexes: positions in the last run's hosts, so saved passwords in a KiriXshell file follow their host. */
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
    /** Types the host's enable password (from its enable credential) followed by Enter. Resolves to an error message, if any. */
    sendEnable(sessionId: string): Promise<string | undefined>
    /** Serial only: send a break signal (for ROMMON or boot menus). */
    sendBreak(sessionId: string): Promise<void>
    /** Starts or stops the session log. Resolves to the log file's path while logging. */
    setLogging(sessionId: string, on: boolean, title?: string): Promise<string | undefined>
    logState(sessionId: string): Promise<string | undefined>
    onLog(cb: (sessionId: string, path: string | undefined) => void): () => void
    /** Opens Explorer at the log file (or the logs folder). */
    showLog(path?: string): void
    /** Types text into a session, paced by the host's paste delays. */
    sendText(sessionId: string, text: string): Promise<void>
  }
  tunnels: {
    list(sessionId: string): Promise<LocalTunnel[]>
    open(sessionId: string, spec: LocalTunnel): Promise<LocalTunnel>
    close(sessionId: string, localPort: number): Promise<void>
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
  extensions: {
    list(): Promise<{ dir: string; packs: { file: string; name: string; schemes: TermScheme[]; profiles: ShellProfile[]; error?: string }[] }>
    /** Opens the extensions folder in Explorer. */
    open(): Promise<string>
  }
  settings: { get(): Promise<Settings>; set(s: Partial<Settings>): Promise<Settings> }
  app: {
    saveTranscript(title: string, text: string): Promise<void>
    openExternal(url: string): void
    version(): Promise<string>
    /** App, Windows and Electron versions for a bug report. Nothing about the user or their hosts. */
    systemInfo(): Promise<SystemInfo>
    /** The tray's Report a bug or Request a feature item was picked. */
    onReport(cb: (kind: ReportKind) => void): () => void
    /** A host picked in the tray menu. */
    onConnectHost(cb: (hostId: string) => void): () => void
    /** A message for the user from the main process (e.g. the hotkey is taken). */
    onNotice(cb: (message: string) => void): () => void
  }
  lock: {
    state(): Promise<boolean>
    now(): Promise<void>
    unlock(): Promise<{ ok: boolean; reason?: string }>
    available(): Promise<{ ok: boolean; reason?: string }>
    onChanged(cb: (locked: boolean) => void): () => void
  }
  backup: {
    list(): Promise<BackupInfo[]>
    now(): Promise<string>
    saveAs(): Promise<string | undefined>
    pick(): Promise<{ file: string; hosts: number; folders: number } | undefined>
    inspect(file: string): Promise<{ hosts: number; folders: number }>
    /** Returns the safety copy of the data that was replaced. */
    restore(file: string): Promise<string>
    reveal(file?: string): Promise<void>
  }
  updates: {
    check(): Promise<UpdateInfo | undefined>
    last(): Promise<UpdateInfo | undefined>
    onAvailable(cb: (u: UpdateInfo) => void): () => void
    /** Whether this build can download and install updates itself (a packaged Windows install). */
    canInstall(): Promise<boolean>
    /** Closes the app and runs the downloaded installer. Only does something when `ready`. */
    install(): Promise<void>
  }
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

export type TabKind = 'host' | 'local'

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

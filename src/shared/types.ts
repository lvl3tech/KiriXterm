import type { AiProvider, ChatMessage } from './ai'

export type Protocol = 'ssh' | 'telnet' | 'local' | 'serial' | 'rdp' | 'sftp'

export type AuthMethod = 'password' | 'key' | 'agent' | 'interactive'

/** A saved connection, as shown in the sidebar. */
export interface Host {
  id: string
  name: string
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
  /** For local shells: the executable (pwsh.exe, cmd.exe, wsl.exe, ...). */
  shell?: string
  shellArgs?: string[]
  jumpHost?: string
  color?: string
  tags?: string[]
  /** Which app this was imported from, if any. */
  source?: ImportSource
}

export type ImportSource = 'putty' | 'mobaxterm' | 'tabby' | 'openssh' | 'winscp' | 'securecrt' | 'termius'

/** What an importer returns: hosts without ids, plus anything it could not convert. */
export interface ImportResult {
  source: ImportSource
  hosts: Omit<Host, 'id'>[]
  skipped: { name: string; reason: string }[]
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
  theme: 'system' | 'light' | 'dark'
  fontFamily: string
  fontSize: number
  cursorStyle: 'block' | 'bar' | 'underline'
  vibrancy: 'none' | 'acrylic' | 'none'
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
  fontSize: 14,
  cursorStyle: 'bar',
  vibrancy: 'none'
}

/** The API the preload script exposes on window.kiri. */
export interface KiriApi {
  hosts: {
    list(): Promise<Host[]>
    save(host: Host, password?: string): Promise<Host>
    remove(id: string): Promise<void>
  }
  import: {
    detect(): Promise<{ source: ImportSource; label: string; available: boolean; path?: string }[]>
    run(source: ImportSource, filePath?: string): Promise<ImportResult>
    pickFile(): Promise<string | undefined>
    commit(hosts: Omit<Host, 'id'>[]): Promise<number>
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
    removeProvider(id: string): Promise<void>
    chat(providerId: string, messages: ChatMessage[]): Promise<string>
    cancel(requestId: string): void
    onChunk(cb: (requestId: string, text: string) => void): () => void
    onDone(cb: (requestId: string) => void): () => void
    onError(cb: (requestId: string, message: string) => void): () => void
    /** Starts a CLI agent (claude, codex) in a terminal session; returns a session id. */
    openAgent(agentId: string, cols: number, rows: number): Promise<string>
  }
  settings: { get(): Promise<Settings>; set(s: Partial<Settings>): Promise<Settings> }
  window: { minimize(): void; maximize(): void; close(): void; setTheme(dark: boolean): void; platform: string }
}

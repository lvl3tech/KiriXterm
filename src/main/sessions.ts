import type { WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, posix } from 'node:path'
import { Client, type ClientChannel, type ConnectConfig, type SFTPWrapper } from 'ssh2'
import { createConnection } from 'node:net'
import { DEFAULT_SERIAL, type Encoding, type Host, type RemoteEntry, type SessionStatus, type ShellProfile } from '@shared/types'
import { makeAutoLogin } from './autologin'
import { makeCodec } from './codec'
import { SessionLog, type LogOptions } from './sessionLog'
import { checkHostKey, fingerprint, trustHostKey } from './knownHosts'
import { TelnetProtocol } from './telnet'

interface Session {
  write(data: string): void
  resize(cols: number, rows: number): void
  close(): void
  /** Pending answers for keyboard-interactive / password prompts. */
  answer?: (text: string) => void
  /** SSH sessions only: opens (once) and returns an SFTP channel on the same connection. */
  sftp?: () => Promise<SFTPWrapper>
  /** Serial sessions only: sends a break signal. */
  sendBreak?: () => Promise<void>
  /** The saved host this session was opened for. */
  hostId?: string
}

const sessions = new Map<string, Session>()

/**
 * Which window a session talks to. A tab moved to another window keeps its session:
 * while it is between windows (owner unset) output is held here, then handed over.
 */
interface Owner {
  wc?: WebContents
  /** Kept apart from wc: a closed window's WebContents can no longer be asked for its id. */
  wcId?: number
  held: string[]
  status: SessionStatus
  message?: string
}
const owners = new Map<string, Owner>()
const logs = new Map<string, SessionLog>()

function stopLog(id: string, reason?: string) {
  const log = logs.get(id)
  if (!log) return
  logs.delete(id)
  log.close(reason)
  const wc = owners.get(id)?.wc
  if (wc && !wc.isDestroyed()) wc.send('session:log', id, undefined)
}

function emitter(wc: WebContents, id: string) {
  const o: Owner = { wc, wcId: wc.id, held: [], status: 'connecting' }
  owners.set(id, o)
  const send = (channel: string, ...args: unknown[]) => {
    if (o.wc && !o.wc.isDestroyed()) o.wc.send(channel, id, ...args)
  }
  return {
    data: (d: string) => {
      logs.get(id)?.write(d)
      if (o.wc) send('session:data', d)
      else o.held.push(d)
    },
    status: (s: SessionStatus, m?: string) => {
      o.status = s
      o.message = m
      send('session:status', s, m)
      if (s === 'closed') stopLog(id, m ? `closed: ${m}` : 'closed')
    },
    prompt: (p: string, echo: boolean) => (o.wc ? send('session:prompt', p, echo) : o.held.push('\r\n' + p))
  }
}

export async function openLocal(wc: WebContents, profile: ShellProfile, cols: number, rows: number) {
  // node-pty is a native module; load it lazily so a missing build only breaks local shells.
  const pty = await import('node-pty')
  const id = randomUUID()
  const emit = emitter(wc, id)
  const proc = pty.spawn(profile.command, profile.args, {
    name: 'xterm-256color',
    cols,
    rows,
    cwd: homedir(),
    env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' } as Record<string, string>,
    useConpty: true
  })
  proc.onData(emit.data)
  proc.onExit(({ exitCode }) => {
    emit.status('closed', `Process exited with code ${exitCode}`)
    sessions.delete(id)
    owners.delete(id)
  })
  sessions.set(id, {
    write: (d) => proc.write(d),
    resize: (c, r) => proc.resize(Math.max(c, 1), Math.max(r, 1)),
    close: () => proc.kill()
  })
  setTimeout(() => emit.status('connected'))
  return id
}

export interface SshLogin {
  username?: string
  /** Saved password (or key passphrase), if any. */
  password?: string
  keyPath?: string
  /** Where a password typed during login can be saved: on the host or on its shared credential. */
  saveTo?: { kind: 'host' | 'credential'; id: string; name: string }
}

export interface SshOptions {
  keepaliveSec: number
  timeoutSec: number
  terminalType?: string
  encoding?: Encoding
  backspace?: 'del' | 'ctrl-h'
  /** Also offer old algorithms that older network devices need. */
  legacySsh?: boolean
  /** Called after a successful login that used a password the user typed. */
  onTypedPassword?: (sessionId: string, password: string, replacedSaved: boolean) => void
}

export function openSsh(wc: WebContents, host: Host, login: SshLogin, opts: SshOptions, cols: number, rows: number) {
  const password = login.password
  const id = randomUUID()
  const emit = emitter(wc, id)
  const codec = makeCodec(opts.encoding, opts.backspace)
  const conn = new Client()
  let stream: ClientChannel | undefined
  const pendingAnswers: ((s: string) => void)[] = []
  let sftpPromise: Promise<SFTPWrapper> | undefined

  const ask = (prompt: string, echo: boolean) =>
    new Promise<string>((resolve) => {
      pendingAnswers.push(resolve)
      emit.prompt(prompt, echo)
    })

  const session: Session = {
    hostId: host.id,
    write: (d) => stream?.write(codec.encode(d)),
    resize: (c, r) => stream?.setWindow(r, c, 0, 0),
    close: () => conn.end(),
    answer: (t) => pendingAnswers.shift()?.(t),
    sftp: () =>
      (sftpPromise ??= new Promise<SFTPWrapper>((resolve, reject) =>
        conn.sftp((err, sftp) => {
          if (err) {
            sftpPromise = undefined
            reject(err)
          } else resolve(sftp)
        })
      ))
  }
  sessions.set(id, session)

  const cfg: ConnectConfig = {
    host: host.host,
    port: host.port ?? 22,
    username: login.username,
    readyTimeout: Math.max(5, opts.timeoutSec) * 1000,
    keepaliveInterval: opts.keepaliveSec > 0 ? opts.keepaliveSec * 1000 : 0
  }
  if (opts.legacySsh) cfg.algorithms = legacyAlgorithms()
  const keyPath = login.keyPath && (host.auth === 'key' || login.saveTo?.kind === 'credential') ? login.keyPath : undefined
  if (keyPath) {
    try {
      cfg.privateKey = readFileSync(keyPath.replace(/^~/, homedir()).replace(/%USERPROFILE%/i, homedir()))
      if (password) cfg.passphrase = password
    } catch (e) {
      emit.status('error', `Could not read key file ${keyPath}: ${(e as Error).message}`)
    }
  }
  if (host.auth === 'agent' || !host.auth) {
    cfg.agent = process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : process.env.SSH_AUTH_SOCK
  }
  // Verify the server's host key (trust on first use, warn loudly if it changed).
  const hostPort = `${host.host}:${cfg.port}`
  cfg.hostVerifier = ((key: Buffer, verify: (ok: boolean) => void) => {
    const state = checkHostKey(hostPort, key)
    if (state === 'match') return verify(true)
    const fp = fingerprint(key)
    const msg =
      state === 'new'
        ? `The authenticity of host '${hostPort}' can't be established.\r\nKey fingerprint is ${fp}.\r\nTrust this host? (yes/no): `
        : `WARNING: THE HOST KEY FOR '${hostPort}' HAS CHANGED.\r\nNew fingerprint is ${fp}. This could be an attack.\r\nType 'yes' to trust the new key anyway: `
    ask(msg, true).then((a) => {
      const ok = a.trim().toLowerCase() === 'yes'
      if (ok) trustHostKey(hostPort, key)
      verify(ok)
    })
  }) as unknown as ConnectConfig['hostVerifier']

  // Try methods in order: key file, agent, password (saved or asked), keyboard-interactive.
  const user = login.username ?? ''
  const order: string[] = []
  if (cfg.privateKey) order.push('publickey')
  if (cfg.agent) order.push('agent')
  // A saved password goes first; if the server rejects it, ask once before trying keyboard-interactive.
  if (password && !cfg.privateKey) order.push('password-saved')
  order.push('password', 'keyboard-interactive')
  let typedPassword: string | undefined
  let triedSaved = false
  const allowed = (methods: string[] | null | undefined, m: string) => !methods || methods.includes(m)

  cfg.authHandler = ((methods: string[] | null, _partial: boolean, next: (a: unknown) => void) => {
    while (order.length) {
      const m = order.shift()!
      if (m === 'publickey' && allowed(methods, 'publickey'))
        return next({ type: 'publickey', username: user, key: cfg.privateKey })
      if (m === 'agent' && allowed(methods, 'publickey')) return next({ type: 'agent', username: user, agent: cfg.agent })
      if (m === 'password-saved' && allowed(methods, 'password')) {
        triedSaved = true
        return next({ type: 'password', username: user, password })
      }
      if (m === 'password' && allowed(methods, 'password')) {
        const prompt = triedSaved ? 'The saved password was not accepted.\r\n' : ''
        ask(`${prompt}${user}@${host.host}'s password: `, false).then((pw) => {
          typedPassword = pw
          next({ type: 'password', username: user, password: pw })
        })
        return
      }
      if (m === 'keyboard-interactive' && allowed(methods, 'keyboard-interactive'))
        return next({
          type: 'keyboard-interactive',
          username: user,
          prompt: async (
            _name: string,
            _instr: string,
            _lang: string,
            prompts: { prompt: string; echo?: boolean }[],
            finish: (answers: string[]) => void
          ) => {
            const answers: string[] = []
            for (const p of prompts) answers.push(await ask(p.prompt, p.echo ?? false))
            finish(answers)
          }
        })
    }
    return next(false)
  }) as unknown as ConnectConfig['authHandler']

  conn.on('ready', () => {
    if (typedPassword) opts.onTypedPassword?.(id, typedPassword, triedSaved)
    typedPassword = undefined
    conn.shell({ term: opts.terminalType || 'xterm-256color', cols, rows }, (err, s) => {
      if (err) return emit.status('error', err.message)
      stream = s
      emit.status('connected')
      s.on('data', (d: Buffer) => emit.data(codec.decode(d)))
      s.stderr.on('data', (d: Buffer) => emit.data(codec.decode(d)))
      s.on('close', () => conn.end())
    })
  })
  conn.on('error', (e) => emit.status('error', explainSshError(e.message, !!opts.legacySsh)))
  conn.on('close', () => {
    emit.status('closed')
    sessions.delete(id)
    owners.delete(id)
  })

  emit.status('connecting', `Connecting to ${host.username ? host.username + '@' : ''}${host.host}:${cfg.port}`)
  conn.connect(cfg)
  return id
}

/**
 * Old algorithms that many switches, routers and firewalls still need (older IOS, ASA, ProCurve).
 * They go after the modern ones, so a device that supports both still gets the modern ones.
 */
function legacyAlgorithms(): ConnectConfig['algorithms'] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const c = require('ssh2/lib/protocol/constants') as Record<string, string[]>
  const only = (names: string[], supported: string[]) => names.filter((n) => supported.includes(n))
  return {
    kex: { append: only(['diffie-hellman-group14-sha1', 'diffie-hellman-group-exchange-sha1', 'diffie-hellman-group1-sha1'], c.SUPPORTED_KEX) },
    serverHostKey: { append: only(['ssh-rsa', 'ssh-dss'], c.SUPPORTED_SERVER_HOST_KEY) },
    cipher: { append: only(['aes128-cbc', 'aes192-cbc', 'aes256-cbc', '3des-cbc'], c.SUPPORTED_CIPHER) },
    hmac: { append: only(['hmac-sha1', 'hmac-md5', 'hmac-sha1-96'], c.SUPPORTED_MAC) }
  } as ConnectConfig['algorithms']
}

/** Points at the legacy setting when a device and Kiri share no algorithm. */
export function explainSshError(message: string, legacyOn: boolean): string {
  if (!legacyOn && /no matching|handshake failed|unsupported/i.test(message))
    return `${message}. This device may need older encryption: edit the host (or its folder) and turn on "Allow older SSH algorithms".`
  return message
}

export interface PlainLogin {
  username?: string
  password?: string
}

export interface StreamOptions {
  terminalType?: string
  encoding?: Encoding
  backspace?: 'del' | 'ctrl-h'
  timeoutSec?: number
  /** Answer Username/Password prompts with this login. */
  autoLogin?: PlainLogin
}

/** Telnet: plain TCP with option negotiation. Nothing is encrypted, so it's for lab and legacy gear. */
export function openTelnet(wc: WebContents, host: Host, opts: StreamOptions, cols: number, rows: number) {
  const id = randomUUID()
  const emit = emitter(wc, id)
  const codec = makeCodec(opts.encoding, opts.backspace)
  const port = host.port || 23
  const sock = createConnection({ host: host.host!, port })
  sock.setTimeout(Math.max(5, opts.timeoutSec ?? 20) * 1000)
  const telnet = new TelnetProtocol((b) => sock.write(b), opts.terminalType || 'xterm-256color')
  telnet.resize(cols, rows)
  const write = (d: string) => sock.writable && sock.write(telnet.encode(codec.encode(d)))
  const auto = opts.autoLogin ? makeAutoLogin(opts.autoLogin, write) : undefined
  let connected = false

  sessions.set(id, {
    hostId: host.id,
    write,
    resize: (c, r) => telnet.resize(c, r),
    close: () => sock.destroy()
  })
  sock.on('connect', () => {
    connected = true
    sock.setTimeout(0)
    emit.status('connected')
    telnet.start()
  })
  sock.on('data', (chunk: Buffer) => {
    const text = codec.decode(telnet.receive(chunk))
    if (text) {
      emit.data(text)
      auto?.see(text)
    }
  })
  sock.on('timeout', () => {
    if (!connected) sock.destroy(new Error(`No answer from ${host.host}:${port}`))
  })
  sock.on('error', (e) => emit.status('error', e.message))
  sock.on('close', () => {
    emit.status('closed', connected ? 'Connection closed' : undefined)
    sessions.delete(id)
    owners.delete(id)
  })
  emit.status('connecting', `Connecting to ${host.host}:${port} (Telnet)`)
  return id
}

/** COM ports on this PC, for the host editor's picker. */
export async function listSerialPorts(): Promise<{ path: string; label: string }[]> {
  const { SerialPort } = await import('serialport')
  const ports = await SerialPort.list()
  return ports.map((p) => ({
    path: p.path,
    label: [p.path, p.friendlyName?.replace(/\s*\(COM\d+\)$/, '') || p.manufacturer].filter(Boolean).join(' · ')
  }))
}

/** A serial console on a COM port (USB console cable, console server port, ...). */
export async function openSerial(wc: WebContents, host: Host, opts: StreamOptions) {
  // serialport is a native module with prebuilt binaries; load it lazily like node-pty.
  const { SerialPort } = await import('serialport')
  const id = randomUUID()
  const emit = emitter(wc, id)
  const codec = makeCodec(opts.encoding, opts.backspace)
  const so = { ...DEFAULT_SERIAL, ...host.serial }
  const path = (host.host ?? '').trim()
  if (!path) throw new Error('Pick a COM port for this host first.')
  const port = new SerialPort({
    path,
    baudRate: so.baudRate,
    dataBits: so.dataBits,
    parity: so.parity,
    stopBits: so.stopBits,
    rtscts: so.flowControl === 'rtscts',
    xon: so.flowControl === 'xonxoff',
    xoff: so.flowControl === 'xonxoff',
    autoOpen: false
  })
  const write = (d: string) => port.isOpen && port.write(codec.encode(d))
  const auto = opts.autoLogin ? makeAutoLogin(opts.autoLogin, write) : undefined
  let opened = false

  sessions.set(id, {
    hostId: host.id,
    write,
    resize: () => {},
    close: () => (port.isOpen ? port.close() : finish()),
    sendBreak: () =>
      new Promise<void>((resolve, reject) =>
        port.set({ brk: true }, (e) => {
          if (e) return reject(e)
          setTimeout(() => port.set({ brk: false }, () => resolve()), 300)
        })
      )
  })
  const finish = (message?: string) => {
    if (!sessions.has(id)) return
    emit.status('closed', message)
    sessions.delete(id)
    owners.delete(id)
  }
  port.on('data', (chunk: Buffer) => {
    const text = codec.decode(chunk)
    emit.data(text)
    auto?.see(text)
  })
  port.on('close', (err: Error & { disconnected?: boolean }) =>
    finish(err?.disconnected ? `${path} was unplugged` : opened ? `${path} closed` : undefined)
  )
  port.on('error', (e) => emit.status('error', e.message))

  emit.status('connecting', `Opening ${path} at ${so.baudRate} baud`)
  port.open((err) => {
    if (err) {
      emit.status('error', serialHint(path, err.message))
      sessions.delete(id)
      owners.delete(id)
      return
    }
    opened = true
    emit.status('connected')
    // Wake the console so its prompt shows.
    setTimeout(() => write('\r'), 150)
  })
  return id
}

function serialHint(path: string, message: string) {
  if (/access denied|busy|in use/i.test(message)) return `${path} is in use by another program (close PuTTY, MobaXterm or SecureCRT if they have it open).`
  if (/file not found|cannot find|no such file/i.test(message)) return `${path} isn't connected. Plug in the console cable, or pick another port in the host's settings.`
  return `Could not open ${path}: ${message}`
}

/** Paced sends in progress, one queue per session so two sends never interleave. */
const sendQueues = new Map<string, Promise<void>>()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Types text into a session, pausing after each line and/or character. For console servers and older
 * switches that drop characters when a whole config block is pasted at once.
 */
export function sendPaced(id: string, text: string, lineMs: number, charMs: number): Promise<void> {
  const run = async () => {
    const lines = text.match(/[^\r]*\r|[^\r]+$/g) ?? []
    for (let i = 0; i < lines.length; i++) {
      if (!sessions.has(id)) return
      if (charMs > 0)
        for (const ch of lines[i]) {
          if (!sessions.has(id)) return
          sessions.get(id)!.write(ch)
          await sleep(charMs)
        }
      else sessions.get(id)!.write(lines[i])
      if (lineMs > 0 && i < lines.length - 1) await sleep(lineMs)
    }
  }
  const prev = sendQueues.get(id) ?? Promise.resolve()
  const next = prev.then(run, run)
  sendQueues.set(id, next)
  void next.finally(() => sendQueues.get(id) === next && sendQueues.delete(id))
  return next
}

export const sessionOps = {
  write: (id: string, d: string) => sessions.get(id)?.write(d),
  resize: (id: string, c: number, r: number) => sessions.get(id)?.resize(c, r),
  close: (id: string) => sessions.get(id)?.close(),
  answer: (id: string, t: string) => sessions.get(id)?.answer?.(t),
  hostOf: (id: string) => sessions.get(id)?.hostId,
  /** Starts a log for a live session (stopping any log it already has). */
  startLog: (id: string, path: string, opts: LogOptions, header: string) => {
    if (!sessions.has(id)) throw new Error('That session has already ended.')
    stopLog(id)
    const log = new SessionLog(path, opts, header)
    logs.set(id, log)
    const wc = owners.get(id)?.wc
    if (wc && !wc.isDestroyed()) wc.send('session:log', id, path)
    return path
  },
  stopLog: (id: string) => stopLog(id),
  logPath: (id: string) => logs.get(id)?.path,
  sendBreak: async (id: string) => {
    const s = sessions.get(id)
    if (!s?.sendBreak) throw new Error('Break is only available on serial connections.')
    await s.sendBreak()
  },
  closeAll: () => {
    sessions.forEach((s) => s.close())
    for (const id of [...logs.keys()]) stopLog(id, 'KiriXterm closed')
  },
  exists: (id: string) => sessions.has(id),
  /** The window a session currently reports to. */
  ownerOf: (id: string) => owners.get(id)?.wc,
  /** Stop sending to the current window; output is held until adopt(). */
  release: (id: string) => {
    const o = owners.get(id)
    if (o) {
      o.wc = undefined
      o.wcId = undefined
    }
  },
  /** Bind a session to a new window and return what it missed. */
  adopt: (id: string, wc: WebContents) => {
    const o = owners.get(id)
    if (!o || !sessions.has(id)) return undefined
    o.wc = wc
    o.wcId = wc.id
    const held = o.held.join('')
    o.held = []
    return { status: o.status, message: o.message, held }
  },
  /** Sessions owned by a window, e.g. to close them with it. */
  ownedBy: (wcId: number) => [...owners].filter(([, o]) => o.wcId === wcId).map(([id, o]) => ({ id, status: o.status })),
  closeOwnedBy: (wcId: number) => {
    for (const [id, o] of owners) if (o.wcId === wcId) sessions.get(id)?.close()
  }
}


async function sftpOf(id: string) {
  const s = sessions.get(id)
  if (!s?.sftp) throw new Error('File browsing is only available for SSH sessions.')
  return s.sftp()
}
const p = <T>(fn: (cb: (err: Error | null | undefined, v: T) => void) => void) =>
  new Promise<T>((res, rej) => fn((e, v) => (e ? rej(e) : res(v))))

export const sftpOps = {
  async list(id: string, dir: string): Promise<{ path: string; entries: RemoteEntry[] }> {
    const sftp = await sftpOf(id)
    const path = await p<string>((cb) => sftp.realpath(dir || '.', cb))
    const list = await p<{ filename: string; attrs: { size: number; mtime: number; isDirectory(): boolean } }[]>((cb) =>
      sftp.readdir(path, cb as never)
    )
    const entries = list
      .filter((e) => e.filename !== '.' && e.filename !== '..')
      .map((e) => ({ name: e.filename, isDir: e.attrs.isDirectory(), size: e.attrs.size, mtime: e.attrs.mtime }))
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1))
    return { path, entries }
  },
  async download(id: string, remotePath: string, localPath: string) {
    const sftp = await sftpOf(id)
    await p<void>((cb) => sftp.fastGet(remotePath, localPath, (e) => cb(e, undefined)))
  },
  async upload(id: string, localPaths: string[], remoteDir: string) {
    const sftp = await sftpOf(id)
    for (const lp of localPaths) {
      await p<void>((cb) => sftp.fastPut(lp, posix.join(remoteDir, basename(lp)), (e) => cb(e, undefined)))
    }
  },
  async mkdir(id: string, remotePath: string) {
    const sftp = await sftpOf(id)
    await p<void>((cb) => sftp.mkdir(remotePath, (e) => cb(e, undefined)))
  }
}

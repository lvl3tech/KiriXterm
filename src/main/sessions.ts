import type { WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, posix } from 'node:path'
import { isPpk3, ppk3ToPpk2 } from './ppk'
import { Client, type ClientChannel, type ConnectConfig, type SFTPWrapper } from 'ssh2'
import { createConnection } from 'node:net'
import type { Duplex } from 'node:stream'
import { proxyConnect, type ProxySpec } from './proxy'
import { DEFAULT_SERIAL, type Encoding, type Host, type RemoteEntry, type SessionStatus, type ShellProfile } from '@shared/types'
import { makeAutoLogin } from './autologin'
import { makeCodec } from './codec'
import { SessionLog, type LogOptions } from './sessionLog'
import { isFullYes, isYes } from '@shared/prompts'
import { checkHostKey, fingerprint, trustHostKey } from './knownHosts'
import { TelnetProtocol } from './telnet'
import { localTunnels } from './tunnels'

interface Session {
  write(data: string): void
  resize(cols: number, rows: number): void
  close(): void
  /** Pending answers for keyboard-interactive / password prompts. */
  answer?: (text: string) => void
  /** SSH sessions only: opens (once) and returns an SFTP channel on the same connection. */
  sftp?: () => Promise<SFTPWrapper>
  tunnels?: ReturnType<typeof localTunnels>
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
  /** Main-process listeners (login scripts). */
  watchers: Set<{ data?: (d: string) => void; status?: (s: SessionStatus) => void }>
  /** Shows a dimmed note in the terminal. */
  say?: (text: string) => void
  /** The last output, for AI agents reading the terminal (MCP). */
  tail: string
}
const TAIL_MAX = 64 * 1024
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
  const o: Owner = { wc, wcId: wc.id, held: [], status: 'connecting', watchers: new Set(), tail: '' }
  owners.set(id, o)
  const send = (channel: string, ...args: unknown[]) => {
    if (o.wc && !o.wc.isDestroyed()) o.wc.send(channel, id, ...args)
  }
  const fns = {
    data: (d: string) => {
      logs.get(id)?.write(d)
      if (o.wc) send('session:data', d)
      else o.held.push(d)
      o.tail = (o.tail + d).slice(-TAIL_MAX)
      for (const w of o.watchers) w.data?.(d)
    },
    status: (s: SessionStatus, m?: string) => {
      o.status = s
      o.message = m
      send('session:status', s, m)
      if (s === 'closed' || s === 'error') stopLog(id, m ? `${s}: ${m}` : s)
      for (const w of [...o.watchers]) w.status?.(s)
    },
    prompt: (p: string, echo: boolean) => (o.wc ? send('session:prompt', p, echo) : o.held.push('\r\n' + p))
  }
  o.say = (t: string) => fns.data(`\r\n\x1b[90m[${t}]\x1b[0m\r\n`)
  return fns
}

export async function openLocal(wc: WebContents, profile: ShellProfile, cols: number, rows: number, extraEnv?: Record<string, string>) {
  // node-pty is a native module; load it lazily so a missing build only breaks local shells.
  const pty = await import('node-pty')
  const id = randomUUID()
  const emit = emitter(wc, id)
  const proc = pty.spawn(profile.command, profile.args, {
    name: 'xterm-256color',
    cols,
    rows,
    cwd: profile.cwd && existsSync(profile.cwd) ? profile.cwd : homedir(),
    env: { ...process.env, ...profile.env, ...extraEnv, TERM: 'xterm-256color', COLORTERM: 'truecolor' } as Record<string, string>,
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
  /** SSH hosts to go through first, in order (ProxyJump). */
  jumps?: Hop[]
  /** SOCKS5 or HTTP proxy for the first connection. */
  proxy?: ProxySpec
}

/** One SSH hop on the way to the target. */
export interface Hop {
  name: string
  host: string
  port: number
  auth?: Host['auth']
  login: SshLogin
  legacySsh?: boolean
  hostKeyFingerprint?: string
}

export function openSsh(wc: WebContents, host: Host, login: SshLogin, opts: SshOptions, cols: number, rows: number) {
  const id = randomUUID()
  const emit = emitter(wc, id)
  const codec = makeCodec(opts.encoding, opts.backspace)
  const conn = new Client()
  const tunnels = localTunnels(conn)
  /** Jump host connections, closed with the session. */
  const hops: Client[] = []
  let stream: ClientChannel | undefined
  const pendingAnswers: ((s: string) => void)[] = []
  let sftpPromise: Promise<SFTPWrapper> | undefined
  let closed = false

  const ask = (prompt: string, echo: boolean) =>
    new Promise<string>((resolve) => {
      pendingAnswers.push(resolve)
      emit.prompt(prompt, echo)
    })
  let shellEnded = false
  let userClosed = false
  const finish = (status: 'closed' | 'error', message?: string) => {
    if (closed) return
    closed = true
    tunnels.closeAll()
    emit.status(status, message)
    for (const c of hops) c.end()
    sessions.delete(id)
    owners.delete(id)
  }

  const session: Session = {
    hostId: host.id,
    write: (d) => stream?.write(codec.encode(d)),
    resize: (c, r) => stream?.setWindow(r, c, 0, 0),
    close: () => {
      userClosed = true
      tunnels.closeAll()
      conn.end()
      for (const c of hops) c.end()
      // A session still connecting through hops may have no conn events to report the close.
      setTimeout(() => finish('closed'), 2000)
    },
    answer: (t) => pendingAnswers.shift()?.(t),
    tunnels,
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

  const target: Hop = { name: host.name, host: host.host!, port: host.port ?? 22, auth: host.auth, login, legacySsh: opts.legacySsh, hostKeyFingerprint: host.hostKeyFingerprint }
  const route = [...(opts.jumps ?? []), target]
  const final = sshConfig(target, opts, ask, emit, true)
  if (!final) return id

  conn.on('ready', () => {
    const typed = final.typed()
    if (typed.password) opts.onTypedPassword?.(id, typed.password, typed.triedSaved)
    conn.shell({ term: opts.terminalType || 'xterm-256color', cols, rows }, (err, s) => {
      if (err) {
        conn.end()
        return finish('error', err.message)
      }
      stream = s
      emit.status('connected')
      s.on('data', (d: Buffer) => emit.data(codec.decode(d)))
      s.stderr.on('data', (d: Buffer) => emit.data(codec.decode(d)))
      s.on('close', () => {
        shellEnded = true
        conn.end()
      })
    })
  })
  conn.on('error', (e) => finish('error', explainSshError(e.message, !!opts.legacySsh)))
  // The link closing under a live shell (a reload, a cable pulled) is a drop, not a logout.
  conn.on('close', () => (stream && !shellEnded && !userClosed ? finish('error', 'Connection lost') : finish('closed')))

  // Each hop's connection carries the next one: proxy → jump 1 → jump 2 → … → target.
  ;(async () => {
    let sock: Duplex | undefined
    try {
      if (opts.proxy) {
        emit.status('connecting', `Connecting through proxy ${opts.proxy.host}:${opts.proxy.port}`)
        sock = await proxyConnect(opts.proxy, route[0].host, route[0].port, (q) => ask(q, false), Math.max(5, opts.timeoutSec) * 1000)
      }
      for (let i = 0; i < route.length - 1; i++) {
        const hop = route[i]
        const next = route[i + 1]
        if (closed) return
        emit.status('connecting', `Connecting to jump host ${hop.name} (${hop.host}:${hop.port})`)
        const c = new Client()
        hops.push(c)
        const cfg = sshConfig(hop, { ...opts, legacySsh: hop.legacySsh }, ask, emit, false)
        if (!cfg) return finish('error', `Jump host ${hop.name}: could not read its key file.`)
        await new Promise<void>((resolve, reject) => {
          c.once('ready', () => resolve())
          c.once('error', (e) => reject(new Error(`Jump host ${hop.name}: ${explainSshError(e.message, !!hop.legacySsh)}`)))
          cfg.arm(c)
          c.connect({ ...cfg.cfg, sock })
        })
        sock = await new Promise<Duplex>((resolve, reject) =>
          c.forwardOut('127.0.0.1', 0, next.host, next.port, (err, ch) =>
            err ? reject(new Error(`Jump host ${hop.name} could not reach ${next.host}:${next.port}: ${err.message}`)) : resolve(ch)
          )
        )
      }
      if (closed) return
      emit.status('connecting', `Connecting to ${login.username ? login.username + '@' : ''}${target.host}:${target.port}${route.length > 1 ? ` through ${route.length - 1} jump host${route.length > 2 ? 's' : ''}` : ''}`)
      final.arm(conn)
      conn.connect({ ...final.cfg, sock })
    } catch (e) {
      finish('error', (e as Error).message)
    }
  })()
  return id
}

/** A yes/no answer typed at a prompt: y or yes, any case. Anything else, including a bare Enter, is no. */
export { isYes }

/** How long a login may take once the server has answered: time to type a password or fetch an MFA code. */
export const AUTH_TIMEOUT_MS = 5 * 60 * 1000

/**
 * Connection settings for one SSH hop: key file, agent, saved or asked password,
 * keyboard-interactive, and the host key check (trust on first use).
 */
function sshConfig(
  hop: Hop,
  opts: SshOptions,
  ask: (prompt: string, echo: boolean) => Promise<string>,
  emit: ReturnType<typeof emitter>,
  isTarget: boolean
) {
  const { login } = hop
  const password = login.password
  const label = isTarget ? '' : `[${hop.name}] `
  const cfg: ConnectConfig = {
    host: hop.host,
    port: hop.port,
    username: login.username,
    // ssh2's readyTimeout runs until login finishes, so it also covers the host-key, password, MFA and
    // passphrase prompts. Keep it long for the person typing; the connect timeout is applied separately
    // (see arm below) and only to reaching the server's host key.
    readyTimeout: AUTH_TIMEOUT_MS,
    keepaliveInterval: opts.keepaliveSec > 0 ? opts.keepaliveSec * 1000 : 0
  }
  if (hop.legacySsh) cfg.algorithms = legacyAlgorithms()
  let disarm: (() => void) | undefined
  const keyPath = login.keyPath && (hop.auth === 'key' || login.saveTo?.kind === 'credential') ? login.keyPath : undefined
  if (keyPath) {
    try {
      const keyFile = readFileSync(keyPath.replace(/^~/, homedir()).replace(/%USERPROFILE%/i, homedir()))
      const keyText = keyFile.toString('latin1')
      // PuTTY version 3 keys are opened here (ssh2 cannot), using the saved password as the passphrase.
      cfg.privateKey = isPpk3(keyText) ? Buffer.from(ppk3ToPpk2(keyText, password || undefined)) : keyFile
      if (password) cfg.passphrase = password
    } catch (e) {
      emit.status('error', `Could not read key file ${keyPath}: ${(e as Error).message}`)
      return undefined
    }
  }
  if (hop.auth === 'agent' || !hop.auth) {
    cfg.agent = process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : process.env.SSH_AUTH_SOCK
  }
  // Verify the server's host key (trust on first use, warn loudly if it changed).
  const hostPort = `${hop.host}:${hop.port}`
  cfg.hostVerifier = ((key: Buffer, verify: (ok: boolean) => void) => {
    disarm?.() // the server answered; from here the person's typing speed is not the network's fault
    const fp = fingerprint(key)
    if (hop.hostKeyFingerprint) {
      const ok = fp === hop.hostKeyFingerprint
      if (!ok) emit.data(`\r\n${label}Host key fingerprint does not match the pinned key for ${hostPort}.\r\n`)
      return verify(ok)
    }
    const state = checkHostKey(hostPort, key)
    if (state === 'match') return verify(true)
    const msg =
      state === 'new'
        ? `${label}The authenticity of host '${hostPort}' can't be established.\r\nKey fingerprint is ${fp}.\r\nTrust this host? (y/n): `
        : `${label}WARNING: THE HOST KEY FOR '${hostPort}' HAS CHANGED.\r\nNew fingerprint is ${fp}. This could be an attack.\r\nType yes to trust the new key anyway, or no to cancel (yes/no): `
    ask(msg, true).then((a) => {
      const ok = state === 'new' ? isYes(a) : isFullYes(a)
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
        const prompt = triedSaved ? `${label}The saved password was not accepted.\r\n` : label
        ask(`${prompt}${user}@${hop.host}'s password: `, false).then((pw) => {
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
            for (const p of prompts) answers.push(await ask(label + p.prompt, p.echo ?? false))
            finish(answers)
          }
        })
    }
    return next(false)
  }) as unknown as ConnectConfig['authHandler']

  /** Starts the connect timeout on a client: it fails if the server never gets as far as its host key. */
  const arm = (client: Client) => {
    const t = setTimeout(
      () => client.emit('error', new Error('Timed out while waiting for the server to answer (connection timeout).')),
      Math.max(5, opts.timeoutSec) * 1000
    )
    disarm = () => clearTimeout(t)
    client.once('error', disarm)
    client.once('close', disarm)
  }
  return { cfg, arm, typed: () => ({ password: typedPassword, triedSaved }) }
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
    for (const id of [...logs.keys()]) stopLog(id, 'KiriXshell closed')
  },
  exists: (id: string) => sessions.has(id),
  /** Open sessions, for the MCP server. */
  list: () => [...sessions.entries()].map(([id, s]) => ({ id, hostId: s.hostId, status: owners.get(id)?.status ?? 'connecting' })),
  /** Recent output of a session (raw, with escape codes). */
  tail: (id: string) => owners.get(id)?.tail ?? '',
  note: (id: string, text: string) => owners.get(id)?.say?.(text),
  /** Listen to a session's output and status from the main process. */
  watch: (id: string, w: { data?: (d: string) => void; status?: (s: SessionStatus) => void }) => {
    const o = owners.get(id)
    o?.watchers.add(w)
    return () => o?.watchers.delete(w)
  },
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


export function tunnelsFor(wc: WebContents, id: string) {
  const owner = owners.get(id)
  const tunnels = sessions.get(id)?.tunnels
  if (owner?.wc !== wc || owner.status !== 'connected' || !tunnels) {
    throw new Error('Focus a connected SSH terminal in this window first.')
  }
  return tunnels
}

async function sftpOf(id: string) {
  const s = sessions.get(id)
  if (!s?.sftp) throw new Error('File browsing is only available for SSH sessions.')
  return s.sftp()
}
const p = <T>(fn: (cb: (err: Error | null | undefined, v: T) => void) => void) =>
  new Promise<T>((res, rej) => fn((e, v) => (e ? rej(e) : res(v))))

type SftpLike = Pick<SFTPWrapper, 'realpath' | 'readdir' | 'stat' | 'fastPut' | 'fastGet' | 'mkdir'>

/** Lists a folder. A symbolic link is shown as a folder when what it points to is a folder. */
export async function listRemote(sftp: SftpLike, dir: string): Promise<{ path: string; entries: RemoteEntry[] }> {
  const path = await p<string>((cb) => sftp.realpath(dir || '.', cb))
  const list = await p<{ filename: string; longname?: string; attrs: { size: number; mtime: number; isDirectory(): boolean; isSymbolicLink?(): boolean } }[]>((cb) =>
    sftp.readdir(path, cb as never)
  )
  const entries = await Promise.all(
    list
      .filter((e) => e.filename !== '.' && e.filename !== '..')
      .map(async (e) => {
        let isDir = e.attrs.isDirectory()
        const isLink = !!e.attrs.isSymbolicLink?.() || /^l/.test(e.longname ?? '')
        if (isLink) {
          // stat follows the link; a broken link stays a file.
          isDir = await p<{ isDirectory(): boolean }>((cb) => sftp.stat(posix.join(path, e.filename), cb as never)).then(
            (st) => st.isDirectory(),
            () => false
          )
        }
        return { name: e.filename, isDir, size: e.attrs.size, mtime: e.attrs.mtime }
      })
  )
  entries.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1))
  return { path, entries }
}

export type ConflictChoice = 'replace' | 'skip' | 'cancel'

/**
 * Uploads files, asking first when a file with the same name is already on the server. Folders are
 * not supported yet and are reported instead of failing half way. Returns how many files were sent.
 */
export async function uploadFiles(
  sftp: SftpLike,
  localPaths: string[],
  remoteDir: string,
  onConflict: (names: string[]) => Promise<ConflictChoice>,
  isLocalDir: (path: string) => boolean = (x) => statSync(x).isDirectory()
): Promise<number> {
  const folders = localPaths.filter(isLocalDir)
  let files = localPaths.filter((f) => !folders.includes(f))
  const exists = async (f: string) =>
    p<unknown>((cb) => sftp.stat(posix.join(remoteDir, basename(f)), cb as never)).then(
      () => true,
      () => false
    )
  const taken: string[] = []
  for (const f of files) if (await exists(f)) taken.push(f)
  if (taken.length) {
    const choice = await onConflict(taken.map((f) => basename(f)))
    if (choice === 'cancel') return 0
    if (choice === 'skip') files = files.filter((f) => !taken.includes(f))
  }
  for (const f of files) await p<void>((cb) => sftp.fastPut(f, posix.join(remoteDir, basename(f)), (e) => cb(e, undefined)))
  if (folders.length)
    throw new Error(`Uploaded ${files.length} file(s). Folders can't be uploaded yet: ${folders.map((f) => basename(f)).join(', ')}.`)
  return files.length
}

export const sftpOps = {
  async list(id: string, dir: string): Promise<{ path: string; entries: RemoteEntry[] }> {
    return listRemote(await sftpOf(id), dir)
  },
  async download(id: string, remotePath: string, localPath: string) {
    const sftp = await sftpOf(id)
    await p<void>((cb) => sftp.fastGet(remotePath, localPath, (e) => cb(e, undefined)))
  },
  async upload(id: string, localPaths: string[], remoteDir: string, onConflict: (names: string[]) => Promise<ConflictChoice>) {
    return uploadFiles(await sftpOf(id), localPaths, remoteDir, onConflict)
  },
  async mkdir(id: string, remotePath: string) {
    const sftp = await sftpOf(id)
    await p<void>((cb) => sftp.mkdir(remotePath, (e) => cb(e, undefined)))
  }
}

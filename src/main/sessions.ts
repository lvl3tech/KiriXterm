import type { WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, posix } from 'node:path'
import { Client, type ClientChannel, type ConnectConfig, type SFTPWrapper } from 'ssh2'
import type { Host, RemoteEntry, SessionStatus, ShellProfile } from '@shared/types'
import { checkHostKey, fingerprint, trustHostKey } from './knownHosts'

interface Session {
  write(data: string): void
  resize(cols: number, rows: number): void
  close(): void
  /** Pending answers for keyboard-interactive / password prompts. */
  answer?: (text: string) => void
  /** SSH sessions only: opens (once) and returns an SFTP channel on the same connection. */
  sftp?: () => Promise<SFTPWrapper>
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

function emitter(wc: WebContents, id: string) {
  const o: Owner = { wc, wcId: wc.id, held: [], status: 'connecting' }
  owners.set(id, o)
  const send = (channel: string, ...args: unknown[]) => {
    if (o.wc && !o.wc.isDestroyed()) o.wc.send(channel, id, ...args)
  }
  return {
    data: (d: string) => (o.wc ? send('session:data', d) : o.held.push(d)),
    status: (s: SessionStatus, m?: string) => {
      o.status = s
      o.message = m
      send('session:status', s, m)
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
  /** Called after a successful login that used a password the user typed. */
  onTypedPassword?: (sessionId: string, password: string, replacedSaved: boolean) => void
}

export function openSsh(wc: WebContents, host: Host, login: SshLogin, opts: SshOptions, cols: number, rows: number) {
  const password = login.password
  const id = randomUUID()
  const emit = emitter(wc, id)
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
    write: (d) => stream?.write(d),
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
    conn.shell({ term: 'xterm-256color', cols, rows }, (err, s) => {
      if (err) return emit.status('error', err.message)
      stream = s
      emit.status('connected')
      s.on('data', (d: Buffer) => emit.data(d.toString('utf8')))
      s.stderr.on('data', (d: Buffer) => emit.data(d.toString('utf8')))
      s.on('close', () => conn.end())
    })
  })
  conn.on('error', (e) => emit.status('error', e.message))
  conn.on('close', () => {
    emit.status('closed')
    sessions.delete(id)
    owners.delete(id)
  })

  emit.status('connecting', `Connecting to ${host.username ? host.username + '@' : ''}${host.host}:${cfg.port}`)
  conn.connect(cfg)
  return id
}

export const sessionOps = {
  write: (id: string, d: string) => sessions.get(id)?.write(d),
  resize: (id: string, c: number, r: number) => sessions.get(id)?.resize(c, r),
  close: (id: string) => sessions.get(id)?.close(),
  answer: (id: string, t: string) => sessions.get(id)?.answer?.(t),
  closeAll: () => sessions.forEach((s) => s.close()),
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

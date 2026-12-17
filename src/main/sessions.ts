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

function emitter(wc: WebContents, id: string) {
  return {
    data: (d: string) => !wc.isDestroyed() && wc.send('session:data', id, d),
    status: (s: SessionStatus, m?: string) => !wc.isDestroyed() && wc.send('session:status', id, s, m),
    prompt: (p: string, echo: boolean) => !wc.isDestroyed() && wc.send('session:prompt', id, p, echo)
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
  })
  sessions.set(id, {
    write: (d) => proc.write(d),
    resize: (c, r) => proc.resize(Math.max(c, 1), Math.max(r, 1)),
    close: () => proc.kill()
  })
  setTimeout(() => emit.status('connected'))
  return id
}

export function openSsh(wc: WebContents, host: Host, password: string | undefined, cols: number, rows: number) {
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
    username: host.username,
    readyTimeout: 20000,
    keepaliveInterval: 15000,
  }
  if (host.auth === 'key' && host.keyPath) {
    try {
      cfg.privateKey = readFileSync(host.keyPath.replace(/^~/, homedir()))
    } catch (e) {
      emit.status('error', `Could not read key file ${host.keyPath}: ${(e as Error).message}`)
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
  const user = host.username ?? ''
  const order: string[] = []
  if (cfg.privateKey) order.push('publickey')
  if (cfg.agent) order.push('agent')
  order.push('password', 'keyboard-interactive')
  const allowed = (methods: string[] | null | undefined, m: string) => !methods || methods.includes(m)

  cfg.authHandler = ((methods: string[] | null, _partial: boolean, next: (a: unknown) => void) => {
    while (order.length) {
      const m = order.shift()!
      if (m === 'publickey' && allowed(methods, 'publickey'))
        return next({ type: 'publickey', username: user, key: cfg.privateKey })
      if (m === 'agent' && allowed(methods, 'publickey')) return next({ type: 'agent', username: user, agent: cfg.agent })
      if (m === 'password' && allowed(methods, 'password')) {
        if (password) return next({ type: 'password', username: user, password })
        ask(`${user}@${host.host}'s password: `, false).then((pw) => next({ type: 'password', username: user, password: pw }))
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
  closeAll: () => sessions.forEach((s) => s.close())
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

import { connect, type Socket } from 'node:net'

/**
 * Connects through a SOCKS5 or HTTP CONNECT proxy and returns the tunnelled socket.
 * Proxy URLs carry at most a username; a password is asked for when the proxy wants one,
 * so it is never stored in plain text.
 */

export interface ProxySpec {
  kind: 'socks5' | 'http'
  host: string
  port: number
  username?: string
}

export function parseProxy(url: string | undefined): ProxySpec | undefined {
  if (!url?.trim()) return undefined
  const m = /^(socks5h?|socks|http):\/\/(?:([^@:/\s]+)@)?(\[[^\]]+\]|[^:/@\s]+):(\d{1,5})\/?$/i.exec(url.trim())
  if (!m) throw new Error(`Proxy “${url}” is not valid. Use socks5://host:1080 or http://host:8080 (a username may go before @, never a password).`)
  const port = Number(m[4])
  if (!port || port > 65535) throw new Error(`Proxy port ${m[4]} is not valid.`)
  return { kind: m[1].toLowerCase().startsWith('socks') ? 'socks5' : 'http', username: m[2], host: m[3].replace(/^\[|\]$/g, ''), port }
}

/** Reads exact byte counts or up to a delimiter from a socket, then hands the rest back. */
function reader(sock: Socket) {
  let buf = Buffer.alloc(0)
  let wake: (() => void) | undefined
  let failed: Error | undefined
  const onData = (d: Buffer) => {
    buf = Buffer.concat([buf, d])
    wake?.()
  }
  const onEnd = (e?: Error) => {
    failed = e ?? new Error('The proxy closed the connection.')
    wake?.()
  }
  const onError = (e: Error) => onEnd(e)
  const onClose = () => onEnd()
  sock.on('data', onData)
  sock.on('error', onError)
  sock.on('close', onClose)
  const more = () =>
    new Promise<void>((resolve, reject) => {
      if (failed) return reject(failed)
      wake = () => {
        wake = undefined
        if (failed) reject(failed)
        else resolve()
      }
    })
  return {
    async bytes(n: number) {
      while (buf.length < n) await more()
      const out = buf.subarray(0, n)
      buf = buf.subarray(n)
      return out
    },
    async until(delim: string, max = 16384) {
      for (;;) {
        const i = buf.indexOf(delim)
        if (i >= 0) {
          const out = buf.subarray(0, i + delim.length)
          buf = buf.subarray(i + delim.length)
          return out.toString('latin1')
        }
        if (buf.length > max) throw new Error('The proxy sent an answer that is too long.')
        await more()
      }
    },
    /** Stop reading; anything already received belongs to the tunnelled connection. */
    release() {
      sock.off('data', onData)
      sock.off('error', onError)
      sock.off('close', onClose)
      sock.pause()
      if (buf.length) sock.unshift(buf)
    }
  }
}

function open(p: ProxySpec, timeoutMs: number) {
  return new Promise<Socket>((resolve, reject) => {
    const s = connect({ host: p.host, port: p.port })
    const t = setTimeout(() => {
      s.destroy()
      reject(new Error(`The proxy ${p.host}:${p.port} did not answer.`))
    }, timeoutMs)
    s.once('connect', () => {
      clearTimeout(t)
      resolve(s)
    })
    s.once('error', (e) => {
      clearTimeout(t)
      reject(new Error(`Could not reach the proxy ${p.host}:${p.port}: ${e.message}`))
    })
  })
}

const SOCKS_ERRORS: Record<number, string> = {
  1: 'general failure',
  2: 'not allowed by its rules',
  3: 'network unreachable',
  4: 'host unreachable',
  5: 'connection refused',
  6: 'TTL expired',
  7: 'command not supported',
  8: 'address type not supported'
}

export async function proxyConnect(
  p: ProxySpec,
  host: string,
  port: number,
  askPassword: (prompt: string) => Promise<string>,
  timeoutMs = 20000
): Promise<Socket> {
  const sock = await open(p, timeoutMs)
  const r = reader(sock)
  try {
    if (p.kind === 'socks5') {
      sock.write(Buffer.from(p.username ? [5, 2, 0, 2] : [5, 1, 0]))
      const [ver, method] = await r.bytes(2)
      if (ver !== 5) throw new Error('This is not a SOCKS5 proxy.')
      if (method === 0xff) throw new Error('The SOCKS proxy refused every login method we offered.')
      if (method === 2) {
        if (!p.username) throw new Error('The SOCKS proxy wants a login. Add the username to the proxy address, like socks5://name@host:1080.')
        const pw = Buffer.from(await askPassword(`Password for ${p.username} on proxy ${p.host}: `), 'utf8')
        const u = Buffer.from(p.username, 'utf8')
        sock.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([pw.length]), pw]))
        const [, status] = await r.bytes(2)
        if (status !== 0) throw new Error('The SOCKS proxy did not accept the username or password.')
      }
      const name = Buffer.from(host, 'utf8')
      sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, name.length]), name, Buffer.from([port >> 8, port & 255])]))
      const [, rep, , atyp] = await r.bytes(4)
      if (rep !== 0) throw new Error(`The SOCKS proxy could not reach ${host}:${port} (${SOCKS_ERRORS[rep] ?? 'error ' + rep}).`)
      const addrLen = atyp === 1 ? 4 : atyp === 4 ? 16 : (await r.bytes(1))[0]
      await r.bytes(addrLen + 2)
    } else {
      let auth = ''
      for (let attempt = 0; ; attempt++) {
        sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}\r\n`)
        const head = await r.until('\r\n\r\n')
        const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1])
        if (status === 200) break
        if (status === 407 && p.username && attempt === 0) {
          // Keep-alive proxies let us answer the challenge on the same connection.
          const pw = await askPassword(`Password for ${p.username} on proxy ${p.host}: `)
          auth = `Proxy-Authorization: Basic ${Buffer.from(`${p.username}:${pw}`).toString('base64')}\r\n`
          const len = Number(/content-length:\s*(\d+)/i.exec(head)?.[1] ?? 0)
          if (len) await r.bytes(len)
          if (/connection:\s*close/i.test(head)) throw new Error('The HTTP proxy wants a login but closed the connection. Try again.')
          continue
        }
        if (status === 407) throw new Error(p.username ? 'The HTTP proxy did not accept the username or password.' : 'The HTTP proxy wants a login. Add the username to the proxy address, like http://name@host:8080.')
        throw new Error(`The HTTP proxy refused to connect to ${host}:${port} (${head.split('\r\n')[0]}).`)
      }
    }
    r.release()
    return sock
  } catch (e) {
    sock.destroy()
    throw e
  }
}

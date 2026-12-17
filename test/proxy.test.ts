import { createServer, connect, type Server, type Socket } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseProxy, proxyConnect } from '../src/main/proxy'

// A banner server (like sshd: it speaks first), a SOCKS5 proxy and an HTTP CONNECT proxy, all local.
let banner: Server, socks: Server, http: Server
const port = (s: Server) => (s.address() as { port: number }).port
const listen = (s: Server) => new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()))
const pipe = (a: Socket, host: string, p: number, first?: Buffer) => {
  const b = connect(p, host, () => {
    if (first) a.write(first)
    a.pipe(b).pipe(a)
  })
  b.on('error', () => a.destroy())
}

beforeAll(async () => {
  banner = createServer((s) => {
    s.write('SSH-2.0-Test\r\n')
    s.on('data', (d) => s.write('echo:' + d.toString()))
  })
  socks = createServer((s) => {
    let stage = 0
    let buf = Buffer.alloc(0)
    s.on('data', function onData(d) {
      buf = Buffer.concat([buf, d as Buffer])
      if (stage === 0 && buf.length >= 2 + buf[1]) {
        const wantsAuth = [...buf.subarray(2, 2 + buf[1])].includes(2)
        buf = buf.subarray(2 + buf[1])
        s.write(Buffer.from([5, wantsAuth ? 2 : 0]))
        stage = wantsAuth ? 1 : 2
      }
      if (stage === 1 && buf.length >= 2 && buf.length >= 3 + buf[1] && buf.length >= 3 + buf[1] + buf[2 + buf[1]]) {
        const u = buf.subarray(2, 2 + buf[1]).toString()
        const pw = buf.subarray(3 + buf[1], 3 + buf[1] + buf[2 + buf[1]]).toString()
        buf = buf.subarray(3 + buf[1] + buf[2 + buf[1]])
        const ok = u === 'ct' && pw === 'pw-1'
        s.write(Buffer.from([1, ok ? 0 : 1]))
        if (!ok) return s.end()
        stage = 2
      }
      if (stage === 2 && buf.length >= 5 && buf.length >= 7 + buf[4]) {
        const host = buf.subarray(5, 5 + buf[4]).toString()
        const p = buf.readUInt16BE(5 + buf[4])
        s.off('data', onData)
        s.pause()
        pipe(s, host === 'banner.test' ? '127.0.0.1' : host, p, Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]))
        s.resume()
      }
    })
  })
  http = createServer((s) => {
    let buf = ''
    s.on('data', function onData(d) {
      buf += d.toString('latin1')
      const end = buf.indexOf('\r\n\r\n')
      if (end < 0) return
      const head = buf.slice(0, end)
      buf = buf.slice(end + 4)
      if (!/Proxy-Authorization: Basic Y3Q6cHctMQ==/.test(head)) {
        s.write('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 5\r\n\r\nlogin')
        return
      }
      const [, h, p] = /^CONNECT ([^:]+):(\d+)/.exec(head)!
      s.off('data', onData)
      pipe(s, h === 'banner.test' ? '127.0.0.1' : h, Number(p), Buffer.from('HTTP/1.1 200 Connection established\r\n\r\n'))
    })
  })
  await Promise.all([listen(banner), listen(socks), listen(http)])
})
afterAll(() => [banner, socks, http].forEach((s) => s.close()))

const firstLine = (s: Socket) => new Promise<string>((r) => s.once('data', (d) => r(d.toString())))

describe('proxy', () => {
  it('parses proxy addresses and refuses passwords in them', () => {
    expect(parseProxy('socks5://ct@10.0.0.5:1080')).toEqual({ kind: 'socks5', username: 'ct', host: '10.0.0.5', port: 1080 })
    expect(parseProxy('http://proxy.lan:8080')).toEqual({ kind: 'http', username: undefined, host: 'proxy.lan', port: 8080 })
    expect(parseProxy('')).toBeUndefined()
    expect(() => parseProxy('socks5://ct:secret@host:1080')).toThrow(/never a password/)
  })

  it('tunnels through SOCKS5 with a login and keeps the first bytes the server sends', async () => {
    const asked: string[] = []
    const s = await proxyConnect({ kind: 'socks5', host: '127.0.0.1', port: port(socks), username: 'ct' }, 'banner.test', port(banner), async (q) => {
      asked.push(q)
      return 'pw-1'
    })
    s.resume()
    expect(await firstLine(s)).toBe('SSH-2.0-Test\r\n')
    s.write('hi')
    expect(await firstLine(s)).toBe('echo:hi')
    expect(asked).toHaveLength(1)
    s.destroy()
  })

  it('reports a wrong SOCKS password', async () => {
    await expect(
      proxyConnect({ kind: 'socks5', host: '127.0.0.1', port: port(socks), username: 'ct' }, 'banner.test', port(banner), async () => 'nope')
    ).rejects.toThrow(/did not accept/)
  })

  it('tunnels through an HTTP proxy that asks for a login', async () => {
    const s = await proxyConnect({ kind: 'http', host: '127.0.0.1', port: port(http), username: 'ct' }, 'banner.test', port(banner), async () => 'pw-1')
    s.resume()
    expect(await firstLine(s)).toBe('SSH-2.0-Test\r\n')
    s.destroy()
  })
})

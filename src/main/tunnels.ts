import { createServer, type Server, type Socket } from 'node:net'
import type { Client } from 'ssh2'
import type { LocalTunnel } from '@shared/types'

interface TunnelListener {
  spec: LocalTunnel
  server: Server
  sockets: Set<Socket>
}

export function localTunnels(client: Client) {
  const active = new Map<number, TunnelListener>()
  const validPort = (port: number) => Number.isInteger(port) && port >= 1 && port <= 65535

  function remove(localPort: number) {
    const entry = active.get(localPort)
    if (!entry) return
    active.delete(localPort)
    for (const socket of entry.sockets) socket.destroy()
    entry.server.close()
  }

  return {
    list: () => [...active.values()].filter(({ server }) => server.listening).map(({ spec }) => spec),
    async open({ localPort, targetHost, targetPort }: LocalTunnel) {
      if (!validPort(localPort) || localPort < 1024 || !validPort(targetPort) ||
          typeof targetHost !== 'string' || !/^[a-zA-Z0-9._:%-]{1,253}$/.test(targetHost)) {
        throw new Error('Enter a local port from 1024–65535 and a valid remote destination.')
      }
      if (active.has(localPort)) throw new Error('This session already uses that local port.')
      if (active.size >= 8) throw new Error('This session has reached its eight-tunnel limit.')

      const sockets = new Set<Socket>()
      const server = createServer((socket) => {
        sockets.add(socket)
        socket.on('error', () => socket.destroy())
        socket.once('close', () => sockets.delete(socket))
        try {
          client.forwardOut(socket.remoteAddress ?? '127.0.0.1', socket.remotePort ?? 0, targetHost, targetPort, (error, channel) => {
            if (error || socket.destroyed) {
              channel?.destroy()
              socket.destroy()
              return
            }
            channel.on('error', () => socket.destroy())
            channel.once('close', () => socket.destroy())
            socket.once('close', () => channel.destroy())
            socket.pipe(channel).pipe(socket)
          })
        } catch {
          // The SSH transport can close before the session receives its close event.
          socket.destroy()
        }
      })
      server.maxConnections = 24
      const spec = { localPort, targetHost, targetPort }
      active.set(localPort, { spec, server, sockets })
      try {
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject)
          server.once('close', () => reject(new Error('The SSH session closed.')))
          server.listen(localPort, '127.0.0.1', resolve)
        })
      } catch (error) {
        if (active.get(localPort)?.server === server) remove(localPort)
        throw error
      }
      return spec
    },
    close: remove,
    closeAll() {
      for (const port of active.keys()) remove(port)
    }
  }
}

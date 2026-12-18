import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * A local MCP server (Streamable HTTP, JSON responses) so AI agents such as Claude Code and Codex can
 * see KiriXterm's tabs and hosts and suggest commands. It listens on 127.0.0.1 only, needs a bearer
 * token that changes every time KiriXterm starts, and never runs anything: a suggested command is
 * shown to the user, who decides whether to insert it (and then presses Enter themselves).
 */
export interface McpDeps {
  version: string
  tabs: () => { session_id: string; name: string; address?: string; protocol: string; status: string }[]
  hosts: (filter?: string) => { name: string; folder: string; protocol: string; address: string }[]
  output: (sessionId: string) => string | undefined
  suggest: (s: { sessionId: string; command: string; reason?: string; agent: string }) => boolean
}

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const MAX_LINES = 400

const TOOLS = [
  {
    name: 'list_tabs',
    description: 'Lists the terminal tabs open in KiriXterm (SSH, Telnet, serial and local shells) with their session ids and status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'read_terminal',
    description: 'Returns the most recent output of one tab, as plain text without color codes.',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'From list_tabs.' },
        lines: { type: 'integer', minimum: 1, maximum: MAX_LINES, description: 'How many of the last lines to return (default 80).' }
      },
      required: ['session_id'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'list_hosts',
    description: 'Lists saved hosts (name, folder, protocol, address). Never includes passwords or keys.',
    inputSchema: {
      type: 'object',
      properties: { filter: { type: 'string', description: 'Only hosts whose name, folder or address contains this text.' } },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'suggest_command',
    description:
      'Suggests one command for a tab. KiriXterm shows it to the user with Insert and Dismiss buttons. Nothing runs automatically: if the user inserts it, they still press Enter themselves. One line only.',
    inputSchema: {
      type: 'object',
      properties: {
        session_id: { type: 'string', description: 'From list_tabs.' },
        command: { type: 'string', description: 'A single line, without a trailing newline.' },
        reason: { type: 'string', description: 'One short sentence on what it does or why.' }
      },
      required: ['session_id', 'command'],
      additionalProperties: false
    }
  }
]

export const stripAnsi = (s: string) =>
  s
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[()][A-Za-z0-9]/g, '')
    .replace(/\x1b[=>78]/g, '')
    .replace(/\r(?!\n)/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, (c) => (c === '\n' || c === '\t' ? c : ''))

/** The last `n` lines of a session's output, cleaned up. */
export function lastLines(raw: string, n: number): string {
  const lines = stripAnsi(raw).split('\n')
  return lines.slice(-Math.min(Math.max(1, n), MAX_LINES)).join('\n').trimEnd()
}

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> }

export class McpServer {
  private server?: Server
  private token = ''
  private clients = new Map<string, string>()
  constructor(private deps: McpDeps) {}

  get running() {
    return !!this.server
  }
  get url() {
    const a = this.server?.address() as AddressInfo | null
    return a ? `http://127.0.0.1:${a.port}/mcp` : ''
  }
  get bearer() {
    return this.token
  }

  async start(): Promise<void> {
    if (this.server) return
    this.token = randomBytes(24).toString('base64url')
    const server = createServer((req, res) => this.handle(req, res).catch(() => send(res, 500)))
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    this.server = server
  }

  stop() {
    this.server?.close()
    this.server = undefined
    this.token = ''
    this.clients.clear()
  }

  private authorized(req: IncomingMessage) {
    const got = Buffer.from(String(req.headers.authorization ?? ''))
    const want = Buffer.from('Bearer ' + this.token)
    return got.length === want.length && timingSafeEqual(got, want)
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    // A web page can reach 127.0.0.1 too: refuse anything sent by a browser from another origin.
    const origin = req.headers.origin
    if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return send(res, 403)
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/mcp') return send(res, 404)
    if (!this.authorized(req)) return send(res, 401, undefined, { 'WWW-Authenticate': 'Bearer' })
    if (req.method === 'DELETE') {
      this.clients.delete(String(req.headers['mcp-session-id'] ?? ''))
      return send(res, 204)
    }
    if (req.method !== 'POST') return send(res, 405, undefined, { Allow: 'POST, DELETE' })

    let body: Rpc | Rpc[]
    try {
      body = JSON.parse(await readBody(req))
    } catch {
      return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    }
    const session = String(req.headers['mcp-session-id'] ?? '')
    const msgs = Array.isArray(body) ? body : [body]
    const headers: Record<string, string> = {}
    const out: unknown[] = []
    for (const m of msgs) {
      if (m.method === 'initialize') {
        const sid = randomUUID()
        const info = m.params?.clientInfo as { name?: string } | undefined
        this.clients.set(sid, info?.name ?? 'An AI agent')
        headers['Mcp-Session-Id'] = sid
      }
      const r = this.reply(m, this.clients.get(session) ?? 'An AI agent')
      if (r) out.push(r)
    }
    if (!out.length) return send(res, 202, undefined, headers)
    send(res, 200, Array.isArray(body) ? out : out[0], headers)
  }

  private reply(m: Rpc, agent: string): unknown {
    if (m.id === undefined || m.id === null) return undefined // a notification
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result })
    const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } })
    switch (m.method) {
      case 'initialize': {
        const asked = String(m.params?.protocolVersion ?? '')
        return ok({
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'kirixterm', title: 'KiriXterm', version: this.deps.version },
          instructions:
            'KiriXterm is the user’s terminal and SSH app for network devices (Aruba AOS-CX and AOS-S, Cisco). The devices they mention are open or saved in KiriXterm, not on the PC you run on. ' +
            'When they say this switch, the terminal or my session: call list_tabs, then read_terminal for that tab. list_hosts shows saved hosts. ' +
            'To propose a command, call suggest_command: the user sees it and decides; you cannot run commands. Never ask for passwords.'
        })
      }
      case 'ping':
        return ok({})
      case 'tools/list':
        return ok({ tools: TOOLS })
      case 'tools/call':
        return ok(this.call(String(m.params?.name ?? ''), (m.params?.arguments ?? {}) as Record<string, unknown>, agent))
      default:
        return fail(-32601, `Method not found: ${m.method}`)
    }
  }

  private call(name: string, args: Record<string, unknown>, agent: string) {
    const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], isError })
    switch (name) {
      case 'list_tabs': {
        const tabs = this.deps.tabs()
        return text(tabs.length ? JSON.stringify(tabs, null, 2) : 'No tabs are open.')
      }
      case 'read_terminal': {
        const raw = this.deps.output(String(args.session_id ?? ''))
        if (raw === undefined) return text('No open tab has that session_id. Call list_tabs.', true)
        return text(lastLines(raw, Number(args.lines ?? 80)) || '(no output yet)')
      }
      case 'list_hosts': {
        const hosts = this.deps.hosts(args.filter ? String(args.filter) : undefined)
        return text(hosts.length ? JSON.stringify(hosts.slice(0, 500), null, 2) : 'No saved hosts match.')
      }
      case 'suggest_command': {
        const command = String(args.command ?? '').replace(/\r?\n$/, '')
        if (!command.trim()) return text('The command is empty.', true)
        if (/[\r\n]/.test(command)) return text('Suggest one line at a time: the user inserts it and presses Enter.', true)
        if (/[\x00-\x08\x0b-\x1f\x7f]/.test(command)) return text('The command contains control characters.', true)
        const shown = this.deps.suggest({ sessionId: String(args.session_id ?? ''), command, reason: args.reason ? String(args.reason).slice(0, 300) : undefined, agent })
        return shown
          ? text('Shown to the user. They decide whether to insert it, and press Enter themselves. Read the terminal later to see what happened.')
          : text('No open tab has that session_id. Call list_tabs.', true)
      }
      default:
        return text(`Unknown tool: ${name}`, true)
    }
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > 1_000_000) {
        reject(new Error('too large'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers })
  res.end(body !== undefined ? JSON.stringify(body) : undefined)
}

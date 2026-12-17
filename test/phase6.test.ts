import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { autoBackup, backupNow, listBackups, readBackup, restoreBackup } from '../src/main/backup'
import { lastLines, McpServer } from '../src/main/mcp'
import { compareVersions, parseSettingsJson } from '../src/shared/settingsJson'

describe('settings JSON', () => {
  it('accepts known settings with the right kinds of values and refuses the rest', () => {
    expect(parseSettingsJson('{"fontSize": 15, "theme": "dark"}')).toEqual({ settings: { fontSize: 15, theme: 'dark' }, errors: [] })
    const bad = parseSettingsJson('{"fontSize": "big", "nope": 1, "buttons": {}}')
    expect(bad.settings).toBeUndefined()
    expect(bad.errors).toHaveLength(3)
    expect(parseSettingsJson('[1]').errors[0]).toMatch(/one JSON object/)
    expect(parseSettingsJson('{').errors[0]).toMatch(/Not valid JSON/)
  })
})

describe('versions', () => {
  it('orders releases and betas', () => {
    expect(compareVersions('v0.5.0', '0.4.9')).toBe(1)
    expect(compareVersions('0.5.0-beta.2', '0.5.0')).toBe(-1)
    expect(compareVersions('0.5.0-beta.10', '0.5.0-beta.2')).toBe(1)
    expect(compareVersions('1.0.0', 'v1.0.0')).toBe(0)
  })
})

describe('backups', () => {
  it('backs up, keeps a limited number of daily copies, and restores with a safety copy', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kx-'))
    const data = join(dir, 'kirixterm.json')
    writeFileSync(data, JSON.stringify({ version: 2, hosts: [{ id: 'a' }], folders: [], settings: {} }))
    expect(autoBackup(data, dir, 3)).toMatch(/kirixterm-auto-/)
    expect(autoBackup(data, dir, 3)).toBeUndefined() // once a day
    const manual = backupNow(data, dir)
    expect(listBackups(dir)).toHaveLength(2)
    expect(readBackup(manual)).toEqual({ hosts: 1, folders: 0 })
    writeFileSync(data, JSON.stringify({ version: 2, hosts: [], folders: [], settings: {} }))
    const safety = restoreBackup(manual, data, dir)
    expect(JSON.parse(readFileSync(data, 'utf8')).hosts).toHaveLength(1)
    expect(JSON.parse(readFileSync(safety, 'utf8')).hosts).toHaveLength(0)
    const junk = join(dir, 'junk.json')
    writeFileSync(junk, '{"hello": 1}')
    expect(() => restoreBackup(junk, data, dir)).toThrow(/isn't a KiriXterm backup/)
  })
})

describe('MCP server', () => {
  it('strips terminal escapes', () => {
    expect(lastLines('a\r\n\x1b[32mok\x1b[0m\r\nb\x1b]0;title\x07', 2)).toBe('ok\nb')
  })

  it('needs the key, lists tools, reads output and only suggests (never runs) commands', async () => {
    const suggested: unknown[] = []
    const srv = new McpServer({
      version: '0.0.0',
      tabs: () => [{ session_id: 's1', name: 'core-sw1', protocol: 'ssh', status: 'connected' }],
      hosts: () => [],
      output: (id) => (id === 's1' ? 'show ver\r\n\x1b[1mArubaOS-CX\x1b[0m 10.13\r\n' : undefined),
      suggest: (s) => (suggested.push(s), s.sessionId === 's1')
    })
    await srv.start()
    const call = (body: unknown, auth = 'Bearer ' + srv.bearer, extra: Record<string, string> = {}) =>
      fetch(srv.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: auth, ...extra }, body: JSON.stringify(body) })
    try {
      expect((await call({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'Bearer wrong')).status).toBe(401)
      expect((await call({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, undefined, { Origin: 'https://evil.example' })).status).toBe(403)
      const init = await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2' } } })
      const sid = init.headers.get('mcp-session-id')!
      expect((await init.json()).result.protocolVersion).toBe('2025-06-18')
      expect((await call({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202)
      const tools = await (await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()
      expect(tools.result.tools.map((t: { name: string }) => t.name)).toEqual(['list_tabs', 'read_terminal', 'list_hosts', 'suggest_command'])
      const read = await (await call({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'read_terminal', arguments: { session_id: 's1' } } })).json()
      expect(read.result.content[0].text).toBe('show ver\nArubaOS-CX 10.13')
      const multi = await (await call({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'suggest_command', arguments: { session_id: 's1', command: 'conf t\nno vlan 10' } } })).json()
      expect(multi.result.isError).toBe(true)
      const ok = await (await call({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'suggest_command', arguments: { session_id: 's1', command: 'show interface brief' } } }, undefined, { 'Mcp-Session-Id': sid })).json()
      expect(ok.result.isError).toBe(false)
      expect(suggested).toEqual([{ sessionId: 's1', command: 'show interface brief', reason: undefined, agent: 'claude-code' }])
    } finally {
      srv.stop()
    }
  })
})

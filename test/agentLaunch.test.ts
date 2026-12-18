import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { agentLaunch } from '../src/main/agentLaunch'

const dir = mkdtempSync(join(tmpdir(), 'kx-agent-'))
const on = { mcp: { running: true, url: 'http://127.0.0.1:5555/mcp', bearer: 'tok' }, dataDir: dir }
const off = { mcp: { running: false, url: '', bearer: '' }, dataDir: dir }

describe('agentLaunch', () => {
  it('tells Codex it is inside KiriXterm and registers the MCP server', () => {
    const r = agentLaunch('codex', 'codex', on)
    expect(r.command).toContain('-c developer_instructions="You are running inside a tab of KiriXterm')
    expect(r.command).toContain('mcp_servers.kirixterm.url=http://127.0.0.1:5555/mcp')
    expect(r.env).toEqual({ KIRIXTERM_MCP_TOKEN: 'tok' })
  })

  it('gives Claude the same context plus an MCP config file without the token in it', () => {
    const r = agentLaunch('claude', 'claude', on)
    expect(r.command).toContain('--append-system-prompt "You are running inside a tab of KiriXterm')
    const cfg = /--mcp-config "([^"]+)"/.exec(r.command)![1]
    expect(readFileSync(cfg, 'utf8')).not.toContain('tok"')
  })

  it('still explains KiriXterm when the MCP server is off, and says how to turn it on', () => {
    const r = agentLaunch('codex', 'codex', off)
    expect(r.command).toContain('MCP server is turned off')
    expect(r.command).not.toContain('mcp_servers')
    expect(r.env).toBeUndefined()
  })

  it('keeps the injected text safe for cmd.exe and bash', () => {
    for (const id of ['claude', 'codex']) for (const d of [on, off]) {
      const text = /"(You are running[^"]*)"/.exec(agentLaunch(id, id, d).command)![1]
      expect(text).not.toMatch(/[&|<>^%"$`\\]/)
    }
  })

  it('leaves other agents alone', () => {
    expect(agentLaunch('gemini', 'gemini', on).command).toBe('gemini')
  })
})

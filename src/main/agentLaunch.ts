import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Plain ASCII with no quotes or shell metacharacters, so it survives cmd.exe and bash when passed on a command line. */
export const AGENT_CONTEXT_CONNECTED =
  'You are running inside a tab of KiriXterm, a Windows terminal and SSH client used by network engineers (Aruba AOS-CX and AOS-S, Cisco). ' +
  'The switches, routers and servers the user talks about are NOT on this PC. They are open or saved in KiriXterm, and you reach them through the kirixterm MCP server: ' +
  'list_tabs shows the open sessions, read_terminal returns a tab recent output, list_hosts shows saved hosts, and suggest_command puts a command in front of the user to approve. ' +
  'You cannot run commands in those tabs yourself. When the user says this switch, the terminal or my session, call list_tabs first, then read_terminal. ' +
  'Never ask for or repeat passwords.'

export const AGENT_CONTEXT_PLAIN =
  'You are running inside a tab of KiriXterm, a Windows terminal and SSH client used by network engineers (Aruba AOS-CX and AOS-S, Cisco). ' +
  'The user other KiriXterm tabs and saved hosts are not visible to you because the KiriXterm MCP server is turned off. ' +
  'If the user asks about a switch or a terminal session, tell them to turn on Settings, Privacy and data, MCP server, then restart this tab. ' +
  'Never ask for or repeat passwords.'

export interface LaunchDeps {
  mcp: { running: boolean; url: string; bearer: string }
  dataDir: string
}

/** Agent command line and environment, wired to the MCP server when it is on. The token goes in the environment, not on disk. */
export function agentLaunch(agentId: string, command: string, d: LaunchDeps): { command: string; env?: Record<string, string> } {
  const ctx = d.mcp.running ? AGENT_CONTEXT_CONNECTED : AGENT_CONTEXT_PLAIN
  const env = d.mcp.running ? { KIRIXTERM_MCP_TOKEN: d.mcp.bearer } : undefined
  if (agentId === 'claude') {
    let line = `${command} --append-system-prompt "${ctx}"`
    if (d.mcp.running) {
      const cfg = join(d.dataDir, 'mcp-kirixterm.json')
      writeFileSync(cfg, JSON.stringify({ mcpServers: { kirixterm: { type: 'http', url: d.mcp.url, headers: { Authorization: 'Bearer ${KIRIXTERM_MCP_TOKEN}' } } } }, null, 2))
      line += ` --mcp-config "${cfg}"`
    }
    return { command: line, env }
  }
  if (agentId === 'codex') {
    let line = `${command} -c developer_instructions="${ctx}"`
    if (d.mcp.running) line += ` -c mcp_servers.kirixterm.url=${d.mcp.url} -c mcp_servers.kirixterm.bearer_token_env_var=KIRIXTERM_MCP_TOKEN`
    return { command: line, env }
  }
  return { command, env }
}

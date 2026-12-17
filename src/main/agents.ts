import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { CLI_AGENTS, type AgentStatus, type CliAgent } from '@shared/ai'
import { store } from './store'

const isWin = process.platform === 'win32'

/**
 * npm puts global commands in %APPDATA%\npm on Windows. Make sure that folder is on PATH for the
 * agents we start, so a CLI installed a moment ago is found without restarting KiriXterm.
 */
export function ensureNpmOnPath() {
  if (!isWin || !process.env.APPDATA) return
  const npmDir = join(process.env.APPDATA, 'npm')
  const parts = (process.env.PATH ?? '').split(delimiter)
  if (!parts.some((p) => p.toLowerCase() === npmDir.toLowerCase())) process.env.PATH = [npmDir, ...parts].join(delimiter)
}

export function findAgent(id: string): CliAgent | undefined {
  return CLI_AGENTS.find((a) => a.id === id) ?? store.getSettings().customAgents.find((a) => a.id === id)
}

/** True if a command can be found on PATH (or as an npm shim). */
function onPath(cmd: string): Promise<boolean> {
  if (isWin && process.env.APPDATA) {
    for (const ext of ['.cmd', '.exe', '.ps1']) if (existsSync(join(process.env.APPDATA, 'npm', cmd + ext))) return Promise.resolve(true)
  }
  return new Promise((resolve) =>
    execFile(isWin ? 'where.exe' : 'which', [cmd], { windowsHide: true, timeout: 5000 }, (err, out) => resolve(!err && !!String(out).trim()))
  )
}

export async function agentStatus(id: string): Promise<AgentStatus> {
  const a = findAgent(id)
  if (!a) return { installed: false, npm: false }
  const first = a.command.trim().split(/\s+/)[0]
  const [installed, npm] = await Promise.all([onPath(first), onPath('npm')])
  return { installed, npm }
}

/** A shell profile that runs a command line and keeps the window open afterwards. */
export function shellFor(id: string, name: string, commandLine: string, keepOpen: boolean) {
  return isWin
    ? { id, name, command: 'cmd.exe', args: [keepOpen ? '/k' : '/c', commandLine] }
    : { id, name, command: process.env.SHELL || '/bin/bash', args: ['-lc', keepOpen ? `${commandLine}; exec ${process.env.SHELL || '/bin/bash'}` : commandLine] }
}

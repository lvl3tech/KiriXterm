import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { ShellProfile } from '@shared/types'

/** Finds the shells installed on this machine. */
export function detectShells(): ShellProfile[] {
  if (process.platform !== 'win32') {
    const sh = process.env.SHELL || '/bin/bash'
    return [{ id: 'default', name: sh.split('/').pop() || 'shell', command: sh, args: ['-l'] }]
  }
  const sys = process.env.SystemRoot || 'C:\\Windows'
  const pf = process.env.ProgramFiles || 'C:\\Program Files'
  const out: ShellProfile[] = []
  const pwsh7 = join(pf, 'PowerShell', '7', 'pwsh.exe')
  if (existsSync(pwsh7)) out.push({ id: 'pwsh', name: 'PowerShell 7', command: pwsh7, args: ['-NoLogo'] })
  out.push({
    id: 'powershell',
    name: 'Windows PowerShell',
    command: join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    args: ['-NoLogo']
  })
  out.push({ id: 'cmd', name: 'Command Prompt', command: join(sys, 'System32', 'cmd.exe'), args: [] })
  const wsl = join(sys, 'System32', 'wsl.exe')
  if (existsSync(wsl)) out.push({ id: 'wsl', name: 'WSL', command: wsl, args: [] })
  for (const gb of [join(pf, 'Git', 'bin', 'bash.exe'), join(process.env['ProgramFiles(x86)'] || '', 'Git', 'bin', 'bash.exe')]) {
    if (existsSync(gb)) {
      out.push({ id: 'gitbash', name: 'Git Bash', command: gb, args: ['--login', '-i'] })
      break
    }
  }
  return out
}

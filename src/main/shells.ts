import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import type { ShellProfile } from '@shared/types'

/** WSL's list output is UTF-16, one distro per line, with a "(Default)" tag only in the verbose form. */
export function parseWslList(raw: Buffer | string): string[] {
  const text = typeof raw === 'string' ? raw : raw.includes(0) ? raw.toString('utf16le') : raw.toString('utf8')
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\(Default\)/i, '').replace(/\0/g, '').trim())
    // Docker Desktop's helper distros are not for logging in to.
    .filter((l) => l && !/^docker-desktop(-data)?$/i.test(l))
}

const onPath = (exe: string): string | undefined => {
  for (const d of (process.env.PATH ?? '').split(delimiter)) {
    if (d && existsSync(join(d, exe))) return join(d, exe)
  }
}

function wslDistros(wsl: string): string[] {
  try {
    return parseWslList(execFileSync(wsl, ['-l', '-q'], { timeout: 4000, windowsHide: true }))
  } catch {
    return []
  }
}

/** Finds the shells installed on this machine, with every WSL distro as its own profile. */
export function detectShells(extra: ShellProfile[] = []): ShellProfile[] {
  const found = detectBuiltIn()
  const ids = new Set(found.map((p) => p.id))
  return [...found, ...extra.filter((p) => p.id && !ids.has(p.id))]
}

function detectBuiltIn(): ShellProfile[] {
  const mark = (list: Omit<ShellProfile, 'origin'>[]): ShellProfile[] => list.map((p) => ({ ...p, origin: 'detected' as const }))
  if (process.platform !== 'win32') {
    const sh = process.env.SHELL || '/bin/bash'
    return mark([{ id: 'default', name: sh.split('/').pop() || 'shell', command: sh, args: ['-l'] }])
  }
  const sys = process.env.SystemRoot || 'C:\\Windows'
  const pf = process.env.ProgramFiles || 'C:\\Program Files'
  const out: Omit<ShellProfile, 'origin'>[] = []
  const pwsh7 = [join(pf, 'PowerShell', '7', 'pwsh.exe'), onPath('pwsh.exe')].find((p) => p && existsSync(p))
  if (pwsh7) out.push({ id: 'pwsh', name: 'PowerShell 7', command: pwsh7, args: ['-NoLogo'] })
  out.push({
    id: 'powershell',
    name: 'Windows PowerShell',
    command: join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    args: ['-NoLogo']
  })
  out.push({ id: 'cmd', name: 'Command Prompt', command: join(sys, 'System32', 'cmd.exe'), args: [] })
  const wsl = join(sys, 'System32', 'wsl.exe')
  if (existsSync(wsl)) {
    const distros = wslDistros(wsl)
    if (distros.length) for (const d of distros) out.push({ id: 'wsl:' + d, name: d, command: wsl, args: ['-d', d] })
    else out.push({ id: 'wsl', name: 'WSL', command: wsl, args: [] })
  }
  for (const gb of [join(pf, 'Git', 'bin', 'bash.exe'), join(process.env['ProgramFiles(x86)'] || '', 'Git', 'bin', 'bash.exe')]) {
    if (existsSync(gb)) {
      out.push({ id: 'gitbash', name: 'Git Bash', command: gb, args: ['--login', '-i'] })
      break
    }
  }
  // Azure CLI in PowerShell, when it is installed.
  if (onPath('az.cmd') || existsSync(join(pf, 'Microsoft SDKs', 'Azure', 'CLI2', 'wbin', 'az.cmd'))) {
    out.push({ id: 'azcli', name: 'Azure CLI', command: join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), args: ['-NoLogo', '-NoExit', '-Command', 'az --version | Select-Object -First 1'] })
  }
  // Azure Cloud Shell runs on Azure, behind a Microsoft sign-in, so it opens in the browser.
  out.push({ id: 'azure-cloud-shell', name: 'Azure Cloud Shell', command: '', args: [], url: 'https://shell.azure.com' })
  return mark(out)
}

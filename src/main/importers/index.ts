import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { promisify } from 'node:util'
import type { ImportResult, ImportSource } from '@shared/types'
import { decodeText } from './ini'
import { parseKiriXshell } from './kirixshell'
import { parseKiri } from '../exporters'
import { parseMobaXterm } from './mobaxterm'
import { parseOpenSsh } from './openssh'
import { parsePuttyReg } from './putty'
import { mergeResults, parseSecureCrtSession } from './securecrt'
import { looksLikeSuperPutty, parseSuperPutty } from './superputty'
import { parseTabby } from './tabby'
import { parseWinScp } from './winscp'

const run = promisify(execFile)
const env = (k: string) => process.env[k] ?? ''
const isWin = process.platform === 'win32'

const PUTTY_KEY = 'HKCU\\Software\\SimonTatham\\PuTTY\\Sessions'
const WINSCP_KEY = 'HKCU\\Software\\Martin Prikryl\\WinSCP 2\\Sessions'

const paths = {
  mobaxterm: () =>
    [
      join(homedir(), 'Documents', 'MobaXterm', 'MobaXterm.ini'),
      join(env('APPDATA'), 'MobaXterm', 'MobaXterm.ini')
    ].find(existsSync),
  tabby: () => [join(env('APPDATA'), 'tabby', 'config.yaml')].find(existsSync),
  openssh: () => [join(homedir(), '.ssh', 'config')].find(existsSync),
  winscpIni: () => [join(env('APPDATA'), 'WinSCP.ini')].find(existsSync),
  securecrt: () => [join(env('APPDATA'), 'VanDyke', 'Config', 'Sessions')].find(existsSync),
  superputty: () =>
    [join(homedir(), 'Documents', 'SuperPuTTY', 'Sessions.xml'), join(env('APPDATA'), 'SuperPuTTY', 'Sessions.xml')].find(existsSync)
}

async function regExport(key: string): Promise<string | undefined> {
  if (!isWin) return undefined
  const dir = mkdtempSync(join(tmpdir(), 'kirixterm-'))
  const out = join(dir, 'export.reg')
  try {
    await run('reg.exe', ['export', key, out, '/y'], { windowsHide: true })
    return decodeText(readFileSync(out))
  } catch {
    return undefined
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function regExists(key: string) {
  if (!isWin) return false
  try {
    await run('reg.exe', ['query', key], { windowsHide: true })
    return true
  } catch {
    return false
  }
}

export const LABELS: Record<ImportSource, string> = {
  putty: 'PuTTY / KiTTY',
  mobaxterm: 'MobaXterm',
  tabby: 'Tabby',
  openssh: 'OpenSSH config',
  winscp: 'WinSCP',
  securecrt: 'SecureCRT',
  superputty: 'SuperPuTTY',
  termius: 'Termius',
  kirixterm: 'KiriXshell export',
  kirixshell: 'KiriXshell session JSON'
}

export async function detectSources() {
  const found: Record<Exclude<ImportSource, 'termius'>, { available: boolean; path?: string }> = {
    putty: { available: await regExists(PUTTY_KEY), path: PUTTY_KEY },
    mobaxterm: { available: !!paths.mobaxterm(), path: paths.mobaxterm() },
    tabby: { available: !!paths.tabby(), path: paths.tabby() },
    openssh: { available: !!paths.openssh(), path: paths.openssh() },
    winscp: { available: !!paths.winscpIni() || (await regExists(WINSCP_KEY)), path: paths.winscpIni() ?? WINSCP_KEY },
    securecrt: { available: !!paths.securecrt(), path: paths.securecrt() },
    superputty: { available: !!paths.superputty(), path: paths.superputty() },
    // Only from a file someone exported; there is no default location.
    kirixterm: { available: false, path: undefined },
    kirixshell: { available: false, path: undefined }
  }
  return (Object.keys(found) as (keyof typeof found)[]).map((source) => ({ source, label: LABELS[source], ...found[source] }))
}

/** Imports from the app's default location, or from a file the user picked. */
export async function runImport(source: ImportSource, filePath?: string): Promise<ImportResult> {
  const read = (p: string) => decodeText(readFileSync(p))
  switch (source) {
    case 'putty': {
      const text = filePath ? read(filePath) : await regExport(PUTTY_KEY)
      if (!text) throw new Error('No PuTTY sessions found. You can also pick a .reg export file.')
      // A SuperPuTTY Sessions.xml picked under PuTTY still works.
      return looksLikeSuperPutty(text) ? parseSuperPutty(text) : parsePuttyReg(text)
    }
    case 'superputty': {
      const p = filePath ?? paths.superputty()
      if (!p) throw new Error('SuperPuTTY Sessions.xml was not found. In SuperPuTTY use File > Export, then pick that file.')
      const text = read(p)
      if (!looksLikeSuperPutty(text)) throw new Error('That file is not a SuperPuTTY Sessions.xml.')
      return parseSuperPutty(text)
    }
    case 'mobaxterm': {
      const p = filePath ?? paths.mobaxterm()
      if (!p) throw new Error('MobaXterm.ini was not found. Pick the .ini or an exported .mxtsessions file.')
      return parseMobaXterm(read(p))
    }
    case 'tabby': {
      const p = filePath ?? paths.tabby()
      if (!p) throw new Error('Tabby config.yaml was not found.')
      return parseTabby(read(p))
    }
    case 'openssh': {
      const p = filePath ?? paths.openssh()
      if (!p) throw new Error('~/.ssh/config was not found.')
      return parseOpenSsh(read(p), (pattern) => resolveInclude(pattern, dirname(p)).map(read))
    }
    case 'winscp': {
      const text = filePath ? read(filePath) : paths.winscpIni() ? read(paths.winscpIni()!) : await regExport(WINSCP_KEY)
      if (!text) throw new Error('No WinSCP sessions found.')
      return parseWinScp(text)
    }
    case 'securecrt': {
      const root = filePath ?? paths.securecrt()
      if (!root) throw new Error('SecureCRT sessions folder was not found.')
      const files = statSync(root).isDirectory() ? walk(root).filter((f) => f.endsWith('.ini')) : [root]
      const base = statSync(root).isDirectory() ? root : dirname(root)
      const parts = files
        .filter((f) => !/__FolderData__|Default\.ini$/i.test(f))
        .map((f) => {
          const rel = dirname(relative(base, f))
          return parseSecureCrtSession(read(f), basename(f, '.ini'), rel === '.' ? undefined : rel.replace(/[\\/]/g, ' / '))
        })
      return mergeResults('securecrt', parts)
    }
    case 'kirixshell':
      if (!filePath) throw new Error('Pick a KiriXshell session export.')
      if (statSync(filePath).size > 1024 * 1024) throw new Error('The session export must be smaller than 1 MiB.')
      return parseKiriXshell(read(filePath))
    case 'kirixterm':
      if (!filePath) throw new Error('Pick a .kirixshell file.')
      return parseKiri(read(filePath)).result
    case 'termius':
      throw new Error('Termius import is not supported yet: Termius does not offer a session export file this app can read.')
  }
}

function walk(dir: string, depth = 0): string[] {
  if (depth > 8) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name), depth + 1) : [join(dir, e.name)]
  )
}

function resolveInclude(pattern: string, base: string): string[] {
  const p = pattern.replace(/^~/, homedir())
  const full = /^([a-zA-Z]:)?[\\/]/.test(p) ? p : join(base, p)
  if (!full.includes('*')) return existsSync(full) ? [full] : []
  const dir = dirname(full)
  const re = new RegExp('^' + basename(full).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
  return existsSync(dir) ? readdirSync(dir).filter((f) => re.test(f)).map((f) => join(dir, f)) : []
}

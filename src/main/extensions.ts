import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fromWindowsTerminal, type TermScheme } from '@shared/termSchemes'
import type { ShellProfile } from '@shared/types'

/**
 * Extension packs are plain JSON files in the extensions folder. They add color schemes and shell
 * profiles. They hold no code and never run anything: a profile only starts a program when you open it.
 *
 *   { "name": "My pack", "colorSchemes": [ { "name": "...", "background": "#...", ... } ],
 *     "profiles": [ { "id": "dev", "name": "Dev box", "command": "C:\\\\tools\\\\sh.exe", "args": [], "cwd": "C:\\\\src" } ] }
 */
export interface ExtensionPack {
  file: string
  name: string
  schemes: TermScheme[]
  profiles: ShellProfile[]
  error?: string
}

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : undefined)

export function parsePack(file: string, text: string): ExtensionPack {
  const pack: ExtensionPack = { file, name: file.replace(/\.json$/i, ''), schemes: [], profiles: [] }
  try {
    const o = JSON.parse(text.replace(/^\uFEFF/, ''))
    pack.name = str(o?.name, 80) || pack.name
    for (const sc of Array.isArray(o?.colorSchemes) ? o.colorSchemes : []) {
      const parsed = fromWindowsTerminal(sc)
      if (parsed) pack.schemes.push({ ...parsed, id: 'ext-' + parsed.id.replace(/^wt-/, '') })
    }
    for (const p of Array.isArray(o?.profiles) ? o.profiles : []) {
      const id = str(p?.id, 60)
      const name = str(p?.name, 80)
      const command = str(p?.command)
      if (!id || !name || !command) continue
      const env: Record<string, string> = {}
      for (const [k, v] of Object.entries(p?.env ?? {})) if (typeof v === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) env[k] = v
      pack.profiles.push({
        id: 'ext:' + id,
        name,
        command,
        args: Array.isArray(p.args) ? p.args.filter((a: unknown) => typeof a === 'string').slice(0, 50) : [],
        cwd: str(p.cwd),
        env: Object.keys(env).length ? env : undefined,
        origin: 'extension'
      })
    }
  } catch (e) {
    pack.error = (e as Error).message
  }
  return pack
}

export function loadPacks(dir: string): ExtensionPack[] {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return readdirSync(dir)
    .filter((f) => /\.json$/i.test(f))
    .sort()
    .map((f) => parsePack(f, readFileSync(join(dir, f), 'utf8')))
}

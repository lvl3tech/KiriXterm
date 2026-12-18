import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

/**
 * Backups of the data file. Saved passwords inside stay encrypted with this Windows account's DPAPI
 * key, so a backup restores fully only for the same account; use Export for another PC.
 */
import type { BackupInfo } from '@shared/types'
export type { BackupInfo }

const DAY = 24 * 60 * 60 * 1000
const stamp = (d = new Date()) => d.toISOString().slice(0, 19).replace(/[:T]/g, '-')

export function backupsDir(dataDir: string) {
  const d = join(dataDir, 'backups')
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}

export function listBackups(dataDir: string): BackupInfo[] {
  const d = backupsDir(dataDir)
  return readdirSync(d)
    .filter((n) => /^kirix(?:term|shell)-.*\.json$/.test(n))
    .map((n) => {
      const st = statSync(join(d, n))
      return { file: join(d, n), name: n, at: st.mtimeMs, bytes: st.size, auto: n.includes('-auto-') }
    })
    .sort((a, b) => b.at - a.at)
}

/** Copies the data file into the backups folder (or to `dest`). */
export function backupNow(dataFile: string, dataDir: string, dest?: string, auto = false): string {
  if (!existsSync(dataFile)) throw new Error('There is nothing to back up yet.')
  const to = dest ?? join(backupsDir(dataDir), `kirixshell-${auto ? 'auto-' : ''}${stamp()}.json`)
  copyFileSync(dataFile, to)
  return to
}

/** Once a day, keeping the newest `keep` automatic backups. Returns the new file, if one was made. */
export function autoBackup(dataFile: string, dataDir: string, keep: number): string | undefined {
  const auto = listBackups(dataDir).filter((b) => b.auto)
  if (auto[0] && Date.now() - auto[0].at < DAY) return undefined
  const made = existsSync(dataFile) ? backupNow(dataFile, dataDir, undefined, true) : undefined
  for (const old of listBackups(dataDir).filter((b) => b.auto).slice(Math.max(1, keep))) unlinkSync(old.file)
  return made
}

/** Checks that a file is a KiriXshell data file before it replaces the current one. */
export function readBackup(file: string): { hosts: number; folders: number } {
  let raw: { version?: number; hosts?: unknown; folders?: unknown; settings?: unknown }
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new Error(`${basename(file)} isn't a KiriXshell backup (it isn't JSON).`)
  }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.hosts) || typeof raw.settings !== 'object')
    throw new Error(`${basename(file)} isn't a KiriXshell backup.`)
  return { hosts: raw.hosts.length, folders: Array.isArray(raw.folders) ? raw.folders.length : 0 }
}

/** Replaces the data file with a backup, keeping the current one as a backup first. */
export function restoreBackup(file: string, dataFile: string, dataDir: string): string {
  readBackup(file)
  const safety = existsSync(dataFile) ? join(backupsDir(dataDir), `kirixshell-before-restore-${stamp()}.json`) : ''
  if (safety) copyFileSync(dataFile, safety)
  const tmp = dataFile + '.tmp'
  writeFileSync(tmp, readFileSync(file))
  renameSync(tmp, dataFile)
  return safety
}

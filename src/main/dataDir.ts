import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

/** The data file's name now, and the one KiriXterm used. */
export const STORE_FILE = 'kirixshell.json'
export const LEGACY_STORE_FILE = 'kirixterm.json'

/**
 * Where KiriXshell keeps its data. Saved passwords are encrypted with a key Windows keeps inside the
 * data folder (Chromium's "Local State"), so a folder that already holds KiriXterm's passwords has to
 * stay in use as it is: copying only the hosts file would leave every saved password unreadable.
 * Returns the legacy folder when it has a KiriXterm store and the new folder has no store of its own.
 */
export function chooseUserDataDir(appData: string, productName: string, has: (path: string) => boolean = existsSync): string | undefined {
  const fresh = join(appData, productName)
  const legacy = join(appData, 'KiriXterm')
  if (has(join(fresh, STORE_FILE))) return undefined
  if (has(join(legacy, LEGACY_STORE_FILE)) || has(join(legacy, STORE_FILE))) return legacy
  return undefined
}

/** The data file inside a folder: the new name, created from KiriXterm's file the first time. The old file is left alone. */
export function storeFileIn(dir: string): string {
  mkdirSync(dir, { recursive: true })
  const next = join(dir, STORE_FILE)
  const old = join(dir, LEGACY_STORE_FILE)
  if (!existsSync(next) && existsSync(old)) copyFileSync(old, next)
  return next
}

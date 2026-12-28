import { app, net } from 'electron'
import { autoUpdater } from 'electron-updater'
import { compareVersions } from '@shared/settingsJson'

import type { UpdateInfo } from '@shared/types'
import type { UpdateProgress } from '@shared/updateProgress'
export type { UpdateInfo }

const RELEASES = 'https://api.github.com/repos/lvl3tech/KiriXterm/releases?per_page=20'

/**
 * Downloads the installer for a release the check above found, in the background. electron-updater
 * reads `latest.yml` from the same GitHub Release and refuses a file whose SHA-512 does not match.
 * It installs when the app is next quit, or at once on installNow(). Only a packaged Windows build
 * updates itself; anything else (dev runs, Linux test boxes) keeps the "see what's new" link only.
 */
let downloading: string | undefined
export const canSelfUpdate = () => app.isPackaged && process.platform === 'win32'
export function downloadUpdate(version: string, beta: boolean, onProgress: (e: UpdateProgress) => void) {
  if (!canSelfUpdate() || downloading === version) return
  downloading = version
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = beta
  autoUpdater.removeAllListeners()
  autoUpdater.on('download-progress', (p) => onProgress({ percent: p.percent }))
  autoUpdater.on('update-downloaded', () => onProgress({ ready: true }))
  autoUpdater.on('error', (e) => {
    downloading = undefined // try again at the next daily check
    onProgress({ error: e.message })
  })
  autoUpdater.checkForUpdates().catch((e: Error) => {
    downloading = undefined
    onProgress({ error: e.message })
  })
}

/**
 * Runs the downloaded installer with no wizard (isSilent) and starts the new version when it is done
 * (isForceRunAfter). Without isSilent the NSIS wizard opens and the person has to click through it.
 */
export const installNow = () => autoUpdater.quitAndInstall(true, true)

/**
 * Looks for a newer release on GitHub (for the version number and notes shown to the person).
 */
export async function checkForUpdate(current: string, channel: 'stable' | 'beta'): Promise<UpdateInfo> {
  const base: UpdateInfo = { checked: Date.now(), current }
  try {
    const res = await net.fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'KiriXshell' } })
    if (!res.ok) return { ...base, error: `GitHub answered ${res.status}.` }
    const list = (await res.json()) as { tag_name: string; html_url: string; prerelease: boolean; draft: boolean; body?: string }[]
    const newest = list
      .filter((r) => !r.draft && (channel === 'beta' || !r.prerelease))
      .sort((a, b) => compareVersions(b.tag_name, a.tag_name))[0]
    if (!newest || compareVersions(newest.tag_name, current) <= 0) return base
    return { ...base, latest: { version: newest.tag_name.replace(/^v/, ''), url: newest.html_url, prerelease: newest.prerelease, notes: (newest.body ?? '').slice(0, 2000) } }
  } catch (e) {
    return { ...base, error: `Couldn't reach GitHub (${(e as Error).message}).` }
  }
}

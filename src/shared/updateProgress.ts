import type { UpdateInfo } from './types'

/** What the updater reports while it downloads. */
export interface UpdateProgress {
  percent?: number
  ready?: boolean
  error?: string
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

/** Folds one updater event into the update status the window shows. */
export function applyProgress(u: UpdateInfo, e: UpdateProgress): UpdateInfo {
  if (e.ready) return { ...u, ready: true, downloading: false, percent: 100, error: undefined }
  if (e.error !== undefined) return { ...u, downloading: false, percent: undefined, error: `Couldn't download the update (${e.error}).` }
  if (e.percent !== undefined) return { ...u, downloading: true, percent: clamp(e.percent) }
  return u
}

/** One line for the progress bar. */
export function progressLabel(u: UpdateInfo): string {
  if (u.installing) return 'Installing the update. KiriXshell will restart by itself…'
  if (u.ready) return 'Downloaded. Starting the install…'
  return `Downloading… ${u.percent ?? 0}%`
}

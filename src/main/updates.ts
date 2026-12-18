import { net } from 'electron'
import { compareVersions } from '@shared/settingsJson'

import type { UpdateInfo } from '@shared/types'
export type { UpdateInfo }

const RELEASES = 'https://api.github.com/repos/lvl3tech/KiriXterm/releases?per_page=20'

/**
 * Looks for a newer release on GitHub. Nothing is downloaded or installed: the app offers a link to
 * the release page (the installer isn't code-signed yet, so Windows asks before running it anyway).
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

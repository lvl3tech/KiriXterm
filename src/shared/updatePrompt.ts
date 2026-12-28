import type { UpdateInfo } from './types'

/** What the person has already answered about update prompts. */
export interface PromptState {
  /** A version they chose "Skip this version" for; it never prompts again (a newer one does). */
  skipped?: string
  /** Versions they chose "Later" for in this run of the app. */
  later: ReadonlySet<string>
}

/** Whether the "update available" dialog should be in front of the app for this update status. */
export function shouldPrompt(u: UpdateInfo | undefined, s: PromptState): boolean {
  const v = u?.latest?.version
  if (!v) return false
  return v !== s.skipped && !s.later.has(v)
}

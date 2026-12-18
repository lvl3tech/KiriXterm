import type { ITheme } from '@xterm/xterm'
import { BUILTIN_SCHEMES, pickScheme, toXtermTheme, type TermScheme } from '@shared/termSchemes'
import type { Settings } from '@shared/types'

/** Schemes from extension packs, loaded at start. */
let packSchemes: TermScheme[] = []
export const setPackSchemes = (list: TermScheme[]) => {
  packSchemes = list
}
export const allSchemes = (custom: TermScheme[]) => [...BUILTIN_SCHEMES, ...packSchemes, ...custom]

/** The scheme for the current window brightness: the dark one in a dark window, the light one in a light window. */
export function schemeFor(settings: Pick<Settings, 'termScheme' | 'termSchemeLight' | 'customSchemes'>, dark: boolean): TermScheme {
  return pickScheme(allSchemes(settings.customSchemes), dark ? settings.termScheme : settings.termSchemeLight, dark)
}

export const xtermTheme = (scheme: TermScheme): ITheme => toXtermTheme(scheme)

/** The pane behind the text: the scheme's background at the chosen opacity. */
export function paneBackground(scheme: TermScheme, opacity: number): string {
  return opacity >= 1 ? scheme.background : `color-mix(in srgb, ${scheme.background} ${Math.round(opacity * 100)}%, transparent)`
}

/** Terminal color schemes: a built-in set, plus ones imported from Windows Terminal or added by extension packs. */
export interface TermScheme {
  id: string
  name: string
  dark: boolean
  background: string
  foreground: string
  cursor: string
  selection: string
  /** black, red, green, yellow, blue, magenta, cyan, white, then the same eight bright. */
  ansi: string[]
}

const s = (id: string, name: string, dark: boolean, background: string, foreground: string, cursor: string, selection: string, ansi: string): TermScheme => ({
  id, name, dark, background, foreground, cursor, selection, ansi: ansi.split(' ')
})

export const BUILTIN_SCHEMES: TermScheme[] = [
  s('graphite', 'Graphite', true, '#171b2d', '#e3e7f6', '#c8b7ff', '#5b4c86', '#1c1c1e #ff453a #3ddc84 #ffcc66 #6aa8ff #bf5af2 #64d2ff #e5e5ea #636366 #ff6961 #4ae168 #ffe14d #409cff #da8fff #8de4ff #ffffff'),
  s('paper', 'Paper (light)', false, '#fbfbfd', '#2b2d3a', '#6b4de6', '#cfd6f5', '#2b2d3a #c8312b #1f8a4c #a56a00 #2457c5 #8a3fc1 #0a7c8c #d7d9e0 #6c7086 #e0463f #2da85f #c18512 #3a6fe0 #a458dc #1595a8 #ffffff'),
  s('campbell', 'Campbell (Windows)', true, '#0c0c0c', '#cccccc', '#ffffff', '#264f78', '#0c0c0c #c50f1f #13a10e #c19c00 #0037da #881798 #3a96dd #cccccc #767676 #e74856 #16c60c #f9f1a5 #3b78ff #b4009e #61d6d6 #f2f2f2'),
  s('one-half-dark', 'One Half Dark', true, '#282c34', '#dcdfe4', '#a3b3cc', '#474e5d', '#282c34 #e06c75 #98c379 #e5c07b #61afef #c678dd #56b6c2 #dcdfe4 #5a6374 #e06c75 #98c379 #e5c07b #61afef #c678dd #56b6c2 #dcdfe4'),
  s('solarized-dark', 'Solarized Dark', true, '#002b36', '#839496', '#93a1a1', '#073642', '#073642 #dc322f #859900 #b58900 #268bd2 #d33682 #2aa198 #eee8d5 #002b36 #cb4b16 #586e75 #657b83 #839496 #6c71c4 #93a1a1 #fdf6e3'),
  s('solarized-light', 'Solarized Light', false, '#fdf6e3', '#657b83', '#586e75', '#eee8d5', '#073642 #dc322f #859900 #b58900 #268bd2 #d33682 #2aa198 #eee8d5 #002b36 #cb4b16 #586e75 #657b83 #839496 #6c71c4 #93a1a1 #fdf6e3'),
  s('dracula', 'Dracula', true, '#282a36', '#f8f8f2', '#f8f8f2', '#44475a', '#21222c #ff5555 #50fa7b #f1fa8c #bd93f9 #ff79c6 #8be9fd #f8f8f2 #6272a4 #ff6e6e #69ff94 #ffffa5 #d6acff #ff92df #a4ffff #ffffff'),
  s('nord', 'Nord', true, '#2e3440', '#d8dee9', '#d8dee9', '#434c5e', '#3b4252 #bf616a #a3be8c #ebcb8b #81a1c1 #b48ead #88c0d0 #e5e9f0 #4c566a #bf616a #a3be8c #ebcb8b #81a1c1 #b48ead #8fbcbb #eceff4'),
  s('gruvbox-dark', 'Gruvbox Dark', true, '#282828', '#ebdbb2', '#ebdbb2', '#504945', '#282828 #cc241d #98971a #d79921 #458588 #b16286 #689d6a #a89984 #928374 #fb4934 #b8bb26 #fabd2f #83a598 #d3869b #8ec07c #ebdbb2'),
  s('tokyo-night', 'Tokyo Night', true, '#1a1b26', '#c0caf5', '#c0caf5', '#33467c', '#15161e #f7768e #9ece6a #e0af68 #7aa2f7 #bb9af7 #7dcfff #a9b1d6 #414868 #f7768e #9ece6a #e0af68 #7aa2f7 #bb9af7 #7dcfff #c0caf5'),
  s('console-green', 'Console green', true, '#050a05', '#7dff9a', '#7dff9a', '#14401f', '#050a05 #ff5f5f #5fff87 #ffd75f #5f87ff #d787ff #5fd7d7 #c6f7d0 #3a5a3f #ff8787 #87ff9f #ffe78f #87afff #e0afff #87eded #ffffff')
]

const HEX = /^#[0-9a-f]{6}$/i
const hex = (v: unknown, fallback: string) => (typeof v === 'string' && HEX.test(v.trim()) ? v.trim().toLowerCase() : fallback)

/** Luminance 0..1, to guess whether an imported scheme is dark. */
function luminance(c: string): number {
  const n = parseInt(c.slice(1), 16)
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
}

const WT_KEYS = ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightPurple', 'brightCyan', 'brightWhite']

/** Reads one Windows Terminal scheme object ({ name, background, foreground, black… }). Undefined if it has no name. */
export function fromWindowsTerminal(o: Record<string, unknown>): TermScheme | undefined {
  const name = typeof o?.name === 'string' ? o.name.trim().slice(0, 60) : ''
  if (!name) return
  const base = BUILTIN_SCHEMES[0]
  const background = hex(o.background, base.background)
  const ansi = WT_KEYS.map((k, i) => hex(o[k], base.ansi[i]))
  return {
    id: 'wt-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    dark: luminance(background) < 0.5,
    background,
    foreground: hex(o.foreground, base.foreground),
    cursor: hex(o.cursorColor, hex(o.foreground, base.cursor)),
    selection: hex(o.selectionBackground, base.selection),
    ansi
  }
}

/** Accepts a single scheme, an array, or a whole Windows Terminal settings.json ("schemes": [...]). */
export function parseSchemes(text: string): TermScheme[] {
  const data = JSON.parse(text.replace(/^\uFEFF/, '').replace(/^\s*\/\/.*$/gm, ''))
  const list: unknown[] = Array.isArray(data) ? data : Array.isArray(data?.schemes) ? data.schemes : [data]
  return list.map((x) => fromWindowsTerminal(x as Record<string, unknown>)).filter((x): x is TermScheme => !!x)
}

/** The scheme to draw with: the one chosen for the current UI brightness, from built-in and custom ones. */
export function pickScheme(all: TermScheme[], id: string, fallbackDark: boolean): TermScheme {
  return all.find((x) => x.id === id) ?? (fallbackDark ? BUILTIN_SCHEMES[0] : BUILTIN_SCHEMES[1])
}

const ANSI_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'] as const

/** An xterm.js theme. The background stays transparent so the pane's own (opacity-adjustable) background shows. */
export function toXtermTheme(sc: TermScheme): Record<string, string> {
  const t: Record<string, string> = { background: '#00000000', foreground: sc.foreground, cursor: sc.cursor, cursorAccent: sc.background, selectionBackground: sc.selection }
  ANSI_NAMES.forEach((n, i) => (t[n] = sc.ansi[i]))
  return t
}

/** "#abc" or "#aabbcc" (any case) as "#aabbcc"; anything else is undefined. */
export function normalizeHex(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim())
  if (!m) return undefined
  const h = m[1].toLowerCase()
  return '#' + (h.length === 3 ? [...h].map((c) => c + c).join('') : h)
}

/** Opacity as a number from 0 to 1; a missing or bad value counts as fully solid. */
export function clampOpacity(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v)
  if (v === undefined || v === null || v === '' || Number.isNaN(n)) return 1
  return Math.min(1, Math.max(0, n))
}

export interface ColorOverrides {
  colorBackground?: string
  colorForeground?: string
  colorCursor?: string
  colorSelection?: string
}

/** The scheme with the user's own background, text, cursor and selection colors laid over it. Bad colors are ignored. */
export function applyColorOverrides(sc: TermScheme, o: ColorOverrides): TermScheme {
  return {
    ...sc,
    background: normalizeHex(o.colorBackground) ?? sc.background,
    foreground: normalizeHex(o.colorForeground) ?? sc.foreground,
    cursor: normalizeHex(o.colorCursor) ?? sc.cursor,
    selection: normalizeHex(o.colorSelection) ?? sc.selection
  }
}

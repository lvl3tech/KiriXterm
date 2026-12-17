import type { ITheme } from '@xterm/xterm'

export const darkTerm: ITheme = {
  background: '#00000000',
  foreground: '#e5e5ea',
  cursor: '#0a84ff',
  cursorAccent: '#1c1c1e',
  selectionBackground: '#0a84ff55',
  black: '#1c1c1e', red: '#ff453a', green: '#32d74b', yellow: '#ffd60a',
  blue: '#0a84ff', magenta: '#bf5af2', cyan: '#64d2ff', white: '#e5e5ea',
  brightBlack: '#636366', brightRed: '#ff6961', brightGreen: '#4ae168', brightYellow: '#ffe14d',
  brightBlue: '#409cff', brightMagenta: '#da8fff', brightCyan: '#8de4ff', brightWhite: '#ffffff'
}

export const lightTerm: ITheme = {
  background: '#00000000',
  foreground: '#1c1c1e',
  cursor: '#007aff',
  cursorAccent: '#ffffff',
  selectionBackground: '#007aff33',
  black: '#1c1c1e', red: '#d70015', green: '#248a3d', yellow: '#a05a00',
  blue: '#0040dd', magenta: '#ad44ab', cyan: '#0071a4', white: '#8e8e93',
  brightBlack: '#636366', brightRed: '#ff3b30', brightGreen: '#34c759', brightYellow: '#b25000',
  brightBlue: '#007aff', brightMagenta: '#af52de', brightCyan: '#32ade6', brightWhite: '#3a3a3c'
}

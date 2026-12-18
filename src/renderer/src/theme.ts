import type { ITheme } from '@xterm/xterm'

export const darkTerm: ITheme = {
  background: '#00000000',
  foreground: '#e3e7f6',
  cursor: '#c8b7ff',
  cursorAccent: '#171b2d',
  selectionBackground: '#5b4c86',
  black: '#1c1c1e', red: '#ff453a', green: '#3ddc84', yellow: '#ffcc66',
  blue: '#6aa8ff', magenta: '#bf5af2', cyan: '#64d2ff', white: '#e5e5ea',
  brightBlack: '#636366', brightRed: '#ff6961', brightGreen: '#4ae168', brightYellow: '#ffe14d',
  brightBlue: '#409cff', brightMagenta: '#da8fff', brightCyan: '#8de4ff', brightWhite: '#ffffff'
}

export const lightTerm: ITheme = darkTerm

import type { Settings } from '@shared/types'
import { applyColorOverrides, clampOpacity, pickScheme } from '@shared/termSchemes'
import { allSchemes, paneBackground } from '../theme'

export type PreviewLook = Pick<Settings, 'fontFamily' | 'fontSize' | 'lineHeight' | 'cursorStyle' | 'cursorBlink' | 'terminalOpacity' | 'terminalPadding' | 'colorBackground' | 'colorForeground' | 'colorCursor' | 'colorSelection'>

/** A small sample terminal that redraws as you drag a slider or pick a color, with a checkerboard behind it so transparency is visible. */
export function LookPreview({ look, schemeId, customSchemes, dark }: { look: PreviewLook; schemeId: string; customSchemes: Settings['customSchemes']; dark: boolean }) {
  const sc = applyColorOverrides(pickScheme(allSchemes(customSchemes), schemeId, dark), look)
  const [, red, green, yellow, , , cyan] = sc.ansi
  const cursor: React.CSSProperties =
    look.cursorStyle === 'block'
      ? { background: sc.cursor, color: sc.background, width: '0.6em' }
      : look.cursorStyle === 'underline'
        ? { borderBottom: `2px solid ${sc.cursor}`, width: '0.6em' }
        : { borderLeft: `2px solid ${sc.cursor}`, width: 0 }
  return (
    <div className="look-preview" aria-label="Live preview">
      <div className="look-checker" />
      <pre
        className="look-pane"
        style={{
          background: paneBackground(sc, clampOpacity(look.terminalOpacity)),
          color: sc.foreground,
          fontFamily: look.fontFamily,
          fontSize: look.fontSize,
          lineHeight: look.lineHeight,
          padding: look.terminalPadding
        }}
      >
        <span style={{ color: cyan }}>admin@core-sw1</span># show interface 1/1/1{'\n'}
        {'Interface 1/1/1 is '}
        <span style={{ color: green }}>up</span>
        {'\n  Admin state is up\n  MTU 1500, '}
        <span style={{ color: yellow }}>3 warnings</span>
        {', '}
        <span style={{ color: red }}>1 error</span>
        {'\n  '}
        <span style={{ background: sc.selection }}>selected text</span>
        {'\n'}
        <span style={{ color: cyan }}>admin@core-sw1</span>
        {'# '}
        <span className={look.cursorBlink ? 'look-cursor blink' : 'look-cursor'} style={cursor}>
          {look.cursorStyle === 'block' ? ' ' : '\u200b'}
        </span>
      </pre>
    </div>
  )
}

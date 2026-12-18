import type { ReportKind } from '@shared/report'
import { app, globalShortcut, Menu, nativeImage, screen, Tray, type BrowserWindow, type Rectangle } from 'electron'
import { keyFor, toAccelerator } from '@shared/shortcuts'
import type { Host, Settings } from '@shared/types'
import { TRAY_16, TRAY_32 } from './trayIcon'

/**
 * Desktop integration for the main window: the tray icon, close to tray, the show/hide hotkey
 * (registered with Windows so it works from any app) and the drop-down ("Quake") mode.
 */
let tray: Tray | undefined
let quitting = false
let hotkey = ''
/** Where the window was before drop-down mode moved it, to put it back when the mode is turned off. */
let normalBounds: Rectangle | undefined
let deps: { win: () => BrowserWindow | undefined; settings: () => Settings; hosts: () => Host[]; connect: (hostId: string) => void; report: (kind: ReportKind) => void }

app.on('before-quit', () => (quitting = true))

export const desktop = {
  init(d: typeof deps) {
    deps = d
    app.on('will-quit', () => globalShortcut.unregisterAll())
  },

  /** True while the app is really quitting (not just the window closing to the tray). */
  get quitting() {
    return quitting
  },

  /** Applies tray, hotkey and drop-down settings. Returns a message when the hotkey can't be used. */
  apply(s: Settings): string | undefined {
    // Tray: shown when asked for, and always when closing hides to it (or the app could not be reached).
    if (s.trayIcon || s.closeToTray) {
      if (!tray) {
        const img = nativeImage.createFromDataURL(TRAY_16)
        img.addRepresentation({ scaleFactor: 2, dataURL: TRAY_32 })
        tray = new Tray(img)
        tray.setToolTip('KiriXshell')
        tray.on('click', () => desktop.show())
      }
      desktop.refreshTray()
    } else if (tray) {
      tray.destroy()
      tray = undefined
    }

    // Drop-down off: put the window back where it was.
    const w = deps.win()
    if (!s.dropDown && normalBounds && w) {
      w.setAlwaysOnTop(false)
      w.setBounds(normalBounds)
      normalBounds = undefined
    }

    const combo = keyFor('showHide', s.shortcuts)
    if (combo === hotkey) return undefined
    if (hotkey) globalShortcut.unregister(toAccelerator(hotkey))
    hotkey = ''
    if (!combo) return undefined
    try {
      if (globalShortcut.register(toAccelerator(combo), () => desktop.toggle())) {
        hotkey = combo
        return undefined
      }
      return `${combo} is already used by another app. Pick another key for Show or hide KiriXshell.`
    } catch {
      return `${combo} can't be used as a system-wide key. Pick another one.`
    }
  },

  refreshTray() {
    if (!tray) return
    const recent = deps
      .hosts()
      .filter((h) => h.lastUsed && h.protocol !== 'local')
      .sort((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0))
      .slice(0, 8)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Show KiriXshell', click: () => desktop.show() },
        { type: 'separator' },
        ...(recent.length
          ? [{ label: 'Recent', enabled: false }, ...recent.map((h) => ({ label: h.name, click: () => (desktop.show(), deps.connect(h.id)) }))]
          : [{ label: 'No recent hosts', enabled: false }]),
        { type: 'separator' },
        { label: 'Report a bug…', click: () => (desktop.show(), deps.report('bug')) },
        { label: 'Request a feature…', click: () => (desktop.show(), deps.report('feature')) },
        { type: 'separator' },
        { label: 'Quit KiriXshell', click: () => app.quit() }
      ])
    )
  },

  show() {
    const w = deps.win()
    if (!w) return
    if (deps.settings().dropDown) dropDown(w)
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  },

  /** The hotkey: bring the window forward, or hide it if it is already in front. */
  toggle() {
    const w = deps.win()
    if (!w) return
    if (w.isVisible() && w.isFocused() && !w.isMinimized()) {
      // Hiding a normal window would lose it from the taskbar; minimize it instead.
      if (deps.settings().dropDown || tray) w.hide()
      else w.minimize()
    } else desktop.show()
  }
}

/** Docks the window across the top of the screen the mouse is on. */
function dropDown(w: BrowserWindow) {
  const s = deps.settings()
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  if (!normalBounds) normalBounds = w.getBounds()
  if (w.isMaximized()) w.unmaximize()
  const pct = Math.min(100, Math.max(20, s.dropDownHeight || 50))
  w.setBounds({ x: area.x, y: area.y, width: area.width, height: Math.round((area.height * pct) / 100) })
  w.setAlwaysOnTop(true, 'floating')
}

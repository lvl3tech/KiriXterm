import { BookOpen, Bot, Copy, Lock, Shield, Keyboard, Megaphone, FileText, FolderOpen, FolderTree, Highlighter, Info, KeyRound, Monitor, Palette, Plus, RotateCcw, Search, Server, SquareTerminal, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { compileRules, highlightText, HIGHLIGHT_SETS, rulesFor, type HighlightColor, type HighlightRule } from '@shared/highlight'
import type { Credential, Folder, Settings, ShellProfile, TrashEntry, Workspace } from '@shared/types'
import { askedVars, type Snippet, type SnippetPlatform } from '@shared/snippets'
import { scriptFromFile } from '@shared/arubaScripts'
import { SNIPPET_PLATFORM_LABELS } from '@shared/arubaSnippets'
import { SnippetPlatformFilter } from './SnippetPlatformFilter'
import { comboOf, conflicts, keyCapture, keyFor, SHORTCUTS } from '@shared/shortcuts'
import { parseSettingsJson } from '@shared/settingsJson'
import type { BackupInfo, UpdateInfo } from '@shared/types'
import type { ReportKind } from '@shared/report'
import { pathText } from '../tree'
import { errText } from './ui'
import { BUILTIN_SCHEMES } from '@shared/termSchemes'
import { HelpGuide } from './HelpGuide'
import { ExtensionsPanel, ProfilesPanel, SchemesPanel } from './SettingsExtras'
import { allSchemes } from '../theme'

export type SettingsSection = 'appearance' | 'hosts' | 'terminal' | 'profiles' | 'connections' | 'logging' | 'highlighting' | 'snippets' | 'keyboard' | 'credentials' | 'data' | 'trash' | 'help' | 'about'

const ALL_SECTIONS: { id: SettingsSection; label: string; icon: ReactNode }[] = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={15} /> },
  { id: 'hosts', label: 'Hosts & folders', icon: <FolderTree size={15} /> },
  { id: 'terminal', label: 'Terminal', icon: <Monitor size={15} /> },
  { id: 'profiles', label: 'Profiles & extensions', icon: <SquareTerminal size={15} /> },
  { id: 'connections', label: 'Connections', icon: <Server size={15} /> },
  { id: 'logging', label: 'Session logs', icon: <FileText size={15} /> },
  { id: 'highlighting', label: 'Highlighting', icon: <Highlighter size={15} /> },
  { id: 'snippets', label: 'Snippets & sending', icon: <Megaphone size={15} /> },
  { id: 'keyboard', label: 'Keyboard shortcuts', icon: <Keyboard size={15} /> },
  { id: 'credentials', label: 'Credentials', icon: <KeyRound size={15} /> },
  { id: 'data', label: 'Privacy & data', icon: <Shield size={15} /> },
  { id: 'trash', label: 'Recently deleted', icon: <Trash2 size={15} /> },
  { id: 'help', label: 'How to', icon: <BookOpen size={15} /> },
  { id: 'about', label: 'About', icon: <Info size={15} /> }
]

const SECTIONS = ALL_SECTIONS
const BUILTIN_IDS = new Set(BUILTIN_SCHEMES.map((x) => x.id))

export const ACCENTS = ['#7c5cff', '#0a84ff', '#30b0c7', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#8e8e93']

interface Props {
  onReport: (kind: ReportKind) => void
  settings: Settings
  shells: ShellProfile[]
  credentials: Credential[]
  section: SettingsSection
  onSection: (s: SettingsSection) => void
  onChange: (patch: Partial<Settings>) => void
  folders: Folder[]
  /** Snippet to open for editing ('new' adds one). */
  focusSnippet?: string
  onCredentialsChanged: () => void
  onDeleteCredential: (c: Credential) => void
  /** Bumped by the app when something was deleted or restored elsewhere. */
  trashVersion: number
  onRestored: () => void
  onClose: () => void
}

interface Row {
  section: SettingsSection
  label: string
  hint?: string
  control: ReactNode
  /** Extra words for search. */
  keywords?: string
}

export function SettingsPage(p: Props) {
  const { settings: s, onChange: set } = p
  const [q, setQ] = useState('')

  const seg = <K extends keyof Settings>(key: K, opts: [Settings[K], string][]) => (
    <div className="segmented inline">
      {opts.map(([v, label]) => (
        <button key={String(v)} className={s[key] === v ? 'on' : ''} onClick={() => set({ [key]: v } as Partial<Settings>)}>
          {label}
        </button>
      ))}
    </div>
  )
  const toggle = (key: keyof Settings) => (
    <label className="switch">
      <input type="checkbox" checked={!!s[key]} onChange={(e) => set({ [key]: e.target.checked } as Partial<Settings>)} />
      <span />
    </label>
  )
  const num = (key: keyof Settings, min: number, max: number, step = 1, unit = '') => (
    <span className="num">
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={s[key] as number}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (!Number.isNaN(v)) set({ [key]: Math.min(max, Math.max(min, v)) } as Partial<Settings>)
        }}
      />
      {unit && <span className="muted">{unit}</span>}
    </span>
  )
  const text = (key: keyof Settings, placeholder = '') => (
    <input className="wide" value={s[key] as string} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value } as Partial<Settings>)} />
  )

  const rows: Row[] = [
    // Appearance
    { section: 'appearance', label: 'Theme', hint: 'Follow Windows switches automatically with your Windows setting.', keywords: 'dark light mode', control: seg('theme', [['dark', 'Dark'], ['light', 'Light'], ['system', 'Follow Windows']]) },
    {
      section: 'appearance',
      label: 'Accent color',
      keywords: 'colour highlight',
      control: (
        <div className="colors">
          {ACCENTS.map((c) => (
            <button key={c} className={s.accent === c ? 'sel' : ''} style={{ background: c }} onClick={() => set({ accent: c })} title={c} />
          ))}
        </div>
      )
    },
    { section: 'appearance', label: 'Interface text size', hint: 'Menus, sidebar and dialogs. Terminal text has its own size.', keywords: 'font ui zoom', control: num('uiFontSize', 11, 18, 1, 'px') },
    { section: 'appearance', label: 'Host list density', keywords: 'compact comfortable sidebar', control: seg('density', [['comfortable', 'Comfortable'], ['compact', 'Compact']]) },
    {
      section: 'appearance',
      label: 'Sidebar width',
      control: (
        <span className="num">
          <input type="range" min={220} max={460} value={s.sidebarWidth} onChange={(e) => set({ sidebarWidth: Number(e.target.value) })} />
          <span className="muted">{s.sidebarWidth}px</span>
        </span>
      )
    },
    { section: 'appearance', label: 'Show status bar', control: toggle('showStatusBar') },
    { section: 'appearance', label: 'Window background', hint: 'Translucent Windows 11 materials. Takes effect after restarting KiriXshell.', keywords: 'mica acrylic transparency vibrancy', control: seg('vibrancy', [['none', 'Solid'], ['mica', 'Mica'], ['acrylic', 'Acrylic']]) },

    // Hosts
    // Window
    { section: 'appearance', label: 'Show an icon in the notification area', hint: 'The tray icon opens KiriXshell and lists your recent hosts.', keywords: 'tray system notification taskbar', control: toggle('trayIcon') },
    { section: 'appearance', label: 'Closing the window keeps KiriXshell running', hint: 'The window hides to the notification area and connections stay up. Quit from the tray icon’s menu.', keywords: 'tray minimize background close', control: toggle('closeToTray') },
    {
      section: 'appearance',
      label: 'Show or hide from any app',
      hint: 'A system-wide key that brings KiriXshell forward, or hides it when it is already in front.',
      keywords: 'hotkey global quake shortcut',
      control: (
        <span className="ws-row">
          <kbd>{keyFor('showHide', s.shortcuts) || 'Not set'}</kbd>
          <button className="btn small" onClick={() => p.onSection('keyboard')}>
            Change…
          </button>
        </span>
      )
    },
    {
      section: 'appearance',
      label: 'Drop down from the top of the screen',
      hint: 'Like a Quake console: the show/hide key slides KiriXshell across the top of the screen the mouse is on, above other windows. Turning this on sets the key to Ctrl+` if none is set.',
      keywords: 'quake dropdown guake hotkey',
      control: (
        <label className="switch">
          <input
            type="checkbox"
            checked={s.dropDown}
            onChange={(e) => {
              const on = e.target.checked
              set(on && !keyFor('showHide', s.shortcuts) ? { dropDown: on, shortcuts: { ...s.shortcuts, showHide: 'Ctrl+`' } } : { dropDown: on })
            }}
          />
          <span />
        </label>
      )
    },
    { section: 'appearance', label: 'Drop-down height', keywords: 'quake dropdown', control: num('dropDownHeight', 20, 100, 5, '% of the screen') },
    { section: 'hosts', label: 'Sort hosts and folders', hint: 'Manual keeps the order you drag them into.', keywords: 'order', control: seg('hostSort', [['name', 'By name'], ['recent', 'Recently used'], ['manual', 'Manual']]) },
    { section: 'hosts', label: 'Reopen last session’s tabs on startup', keywords: 'restore', control: toggle('restoreTabs') },

    // Terminal
    { section: 'terminal', label: 'Font', keywords: 'family typeface', control: text('fontFamily', 'Cascadia Code') },
    { section: 'terminal', label: 'Font size', control: num('fontSize', 8, 32, 1, 'px') },
    { section: 'terminal', label: 'Line height', control: num('lineHeight', 1, 2, 0.05) },
    { section: 'terminal', label: 'Cursor', control: seg('cursorStyle', [['bar', 'Bar'], ['block', 'Block'], ['underline', 'Underline']]) },
    { section: 'terminal', label: 'Blinking cursor', control: toggle('cursorBlink') },
    { section: 'terminal', label: 'Scrollback', hint: 'Lines kept per tab.', keywords: 'history buffer', control: num('scrollback', 1000, 200000, 1000, 'lines') },
    { section: 'terminal', label: 'GPU rendering', hint: 'Draws the terminal with WebGL for smooth scrolling and fast output. Auto uses it when this PC supports it and switches back by itself if the graphics driver drops it.', keywords: 'gpu webgl hardware acceleration fast render', control: seg('gpuRendering', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']]) },
    { section: 'terminal', label: 'Font weight', keywords: 'bold thin', control: num('fontWeight', 100, 900, 100) },
    { section: 'terminal', label: 'Letter spacing', control: num('letterSpacing', -2, 10, 0.5, 'px') },
    { section: 'terminal', label: 'Background opacity', hint: 'Lower values let the window background show through.', keywords: 'transparent translucent', control: (
        <span className="num">
          <input type="range" min={30} max={100} value={Math.round(s.terminalOpacity * 100)} onChange={(e) => set({ terminalOpacity: Number(e.target.value) / 100 })} />
          <span className="muted">{Math.round(s.terminalOpacity * 100)}%</span>
        </span>
      ) },
    { section: 'terminal', label: 'Padding', hint: 'Space between the window edge and the text.', control: num('terminalPadding', 0, 32, 2, 'px') },
    { section: 'terminal', label: 'Keep text readable', hint: 'Raises the contrast of text that is too close to its background color. 1 is off, 4.5 is the usual readable minimum.', keywords: 'contrast accessibility', control: num('minimumContrast', 1, 21, 0.5) },
    { section: 'terminal', label: 'Bold text uses bright colors', control: toggle('boldIsBright') },
    { section: 'terminal', label: 'Smooth scrolling', control: toggle('smoothScroll') },
    { section: 'terminal', label: 'Scroll speed', control: num('scrollSensitivity', 0.25, 5, 0.25, '×') },
    { section: 'terminal', label: 'Word separators', hint: 'Characters that end a word when you double-click.', keywords: 'select', control: text('wordSeparator', ' ()[]{}\'"') },
    { section: 'terminal', label: 'Copy on select', keywords: 'clipboard', control: toggle('copyOnSelect') },
    { section: 'terminal', label: 'Right-click pastes', hint: 'Like PuTTY and MobaXterm. With a selection, right-click copies it instead.', keywords: 'clipboard mouse', control: toggle('rightClickPaste') },
    { section: 'terminal', label: 'Single-key Y/N prompts', hint: 'Answer the new-host trust question by pressing Y or N, without Enter. A changed host key always needs the full word yes.', keywords: 'ssh host key trust confirm enter', control: toggle('singleKeyYesNo') },
    { section: 'terminal', label: 'Warn before pasting several lines', hint: 'Each line would run as a command.', keywords: 'clipboard paste multi-line', control: toggle('multilinePasteWarning') },
    { section: 'terminal', label: 'Bell', keywords: 'sound beep', control: seg('bell', [['none', 'Off'], ['flash', 'Flash'], ['sound', 'Sound']]) },
    {
      section: 'profiles',
      label: 'Default local shell',
      hint: 'Used by the + button and Ctrl+Shift+T.',
      keywords: 'powershell cmd wsl bash',
      control: (
        <select value={s.defaultShell} onChange={(e) => set({ defaultShell: e.target.value })}>
          <option value="">First found ({p.shells[0]?.name ?? 'none'})</option>
          {p.shells.map((sh) => (
            <option key={sh.id} value={sh.id}>
              {sh.name}
            </option>
          ))}
        </select>
      )
    },
    { section: 'terminal', label: 'Confirm before closing a connected tab', keywords: 'close tab', control: toggle('confirmCloseConnected') },

    // Connections
    { section: 'connections', label: 'Keepalive interval', hint: 'Stops idle connections from being dropped. 0 turns it off.', keywords: 'ssh timeout idle', control: num('keepaliveSec', 0, 600, 5, 'seconds') },
    { section: 'connections', label: 'Connection timeout', keywords: 'ssh', control: num('connectTimeoutSec', 5, 120, 5, 'seconds') },
    { section: 'connections', label: 'Default username', hint: 'For hosts with no username of their own.', keywords: 'user login', control: text('defaultUsername', 'Ask the server') },
    { section: 'connections', label: 'Offer to save passwords', hint: 'After you type a password to connect, ask whether to save it for next time.', keywords: 'credentials remember', control: toggle('offerSavePassword') },
    { section: 'connections', label: 'Allow older SSH algorithms', hint: 'For older switches, routers and firewalls (for example IOS 12, ASA, ProCurve) that only offer diffie-hellman-group1-sha1, ssh-rsa or CBC ciphers. Modern algorithms are still tried first. You can also turn this on for one host or folder.', keywords: 'legacy cipher kex cisco aruba diffie-hellman cbc', control: toggle('legacySsh') },
    { section: 'connections', label: 'Log in automatically on Telnet and serial', hint: 'Answer Username and Password prompts with the host’s saved login, once each.', keywords: 'console autologin aruba cisco', control: toggle('autoLogin') },
    { section: 'connections', label: 'Terminal type', hint: 'Sent to SSH and Telnet servers. Some older devices want vt100.', keywords: 'term xterm vt100 emulation', control: text('terminalType', 'xterm-256color') },
    { section: 'connections', label: 'Character set', keywords: 'encoding latin-1 utf-8 charset', control: seg('encoding', [['utf-8', 'UTF-8'], ['latin1', 'Latin-1'], ['windows-1252', 'Windows-1252']]) },
    { section: 'connections', label: 'Reconnect when a connection drops', hint: 'Tries again after 3, 5, 10, 20 and 30 seconds. Not after you log out or close the session. Press Esc to stop, Enter to try now.', keywords: 'auto reconnect retry dropped', control: toggle('autoReconnect') },
    { section: 'connections', label: 'Proxy', hint: 'socks5://host:1080 or http://host:8080. Empty means direct. You are asked for a login if the proxy wants one.', keywords: 'socks http connect corporate firewall', control: text('proxy', 'Direct') },
    { section: 'connections', label: 'Backspace key sends', hint: 'Some devices erase with ^H instead of DEL.', keywords: 'delete ctrl-h erase', control: seg('backspace', [['del', 'DEL (^?)'], ['ctrl-h', 'Ctrl+H (^H)']]) },

    // Logging
    { section: 'logging', label: 'Log every session automatically', hint: 'Starts a log file when a host connects. You can also turn this on for one host or folder, or log one tab with Ctrl+Shift+L.', keywords: 'record capture transcript', control: toggle('logAuto') },
    {
      section: 'logging',
      label: 'Log folder',
      hint: 'Empty uses Documents\\KiriXshell\\Logs. %USERPROFILE% and other variables work. Hosts and folders can have their own.',
      keywords: 'path directory',
      control: (
        <span className="num">
          {text('logDir', 'Documents\\KiriXshell\\Logs')}
          <button className="btn" title="Open the log folder" onClick={() => window.kiri.session.showLog()}>
            <FolderOpen size={13} />
          </button>
        </span>
      )
    },
    { section: 'logging', label: 'File name', hint: 'Inside the log folder. {host} {address} {folder} {protocol} {date} {time}. A / makes a subfolder.', keywords: 'pattern template', control: text('logFileName', '{folder}/{host}_{date}_{time}.log') },
    { section: 'logging', label: 'Timestamp every line', keywords: 'time date', control: toggle('logTimestamps') },
    { section: 'logging', label: 'Keep raw output', hint: 'Keeps color and cursor codes, for replaying with cat. Off writes clean text.', keywords: 'ansi escape codes', control: toggle('logRaw') },

    // Highlighting
    { section: 'highlighting', label: 'Highlight keywords in output', hint: 'Colors port states, errors and addresses as they arrive. Hosts and folders can pick their own rule sets.', keywords: 'color keyword', control: toggle('highlight') },
    ...HIGHLIGHT_SETS.map(
      (hs): Row => ({
        section: 'highlighting',
        label: hs.name,
        hint: hs.description,
        keywords: 'rule set ' + hs.id,
        control: (
          <label className="switch">
            <input
              type="checkbox"
              checked={s.highlightSets.includes(hs.id)}
              onChange={(e) =>
                set({ highlightSets: e.target.checked ? HIGHLIGHT_SETS.map((x) => x.id).filter((id) => id === hs.id || s.highlightSets.includes(id)) : s.highlightSets.filter((id) => id !== hs.id) })
              }
            />
            <span />
          </label>
        )
      })
    ),

    // Snippets & sending
    { section: 'snippets', label: 'Show the button bar', hint: 'Snippet buttons under a host’s terminal. A button can be for every host or for one folder.', keywords: 'buttons toolbar', control: toggle('showButtonBar') },
    { section: 'snippets', label: 'Pause between lines when pasting', hint: 'For console servers and older switches that drop characters when a config block is pasted at once. Also used by snippets and Send to many. Hosts and folders can have their own.', keywords: 'paste delay pacing slow serial', control: num('pasteLineDelayMs', 0, 5000, 50, 'ms') },
    { section: 'snippets', label: 'Pause between characters', hint: 'Only for very slow consoles. 0 sends each line at once.', keywords: 'paste delay pacing character', control: num('pasteCharDelayMs', 0, 200, 1, 'ms') },
    // Privacy and data
    {
      section: 'data',
      label: 'Lock after I’m away',
      hint: 'Covers every KiriXshell window when your PC has been idle this long. Unlock with Windows Hello (face, fingerprint or PIN). Connections stay up. Restarting KiriXshell also unlocks it, but closes every connection.',
      keywords: 'idle lock windows hello security privacy timeout',
      control: seg('idleLockMinutes', [[0, 'Off'], [5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 hour']])
    },
    { section: 'data', label: 'Lock when Windows locks', hint: 'When you press Win+L or Windows locks itself.', keywords: 'win+l security', control: toggle('lockWithWindows') },
    { section: 'data', label: 'Back up every day', hint: 'A copy of your hosts, folders and settings in the backups folder. Saved passwords stay encrypted for your Windows account.', keywords: 'backup restore', control: toggle('autoBackup') },
    { section: 'data', label: 'Daily backups to keep', keywords: 'backup', control: num('backupKeep', 1, 60, 1, 'backups') },
    { section: 'about', label: 'Check for updates', hint: 'Checks GitHub once a day and downloads a new version in the background. It installs when you press Restart to update, or the next time you close KiriXshell. Only releases from the KiriXshell repository on GitHub are used, and each download is verified.', keywords: 'update upgrade release beta channel auto automatic', control: seg('updateCheck', [['stable', 'Automatically'], ['beta', 'Including betas'], ['off', 'Never']]) }
  ]

  const needle = q.trim().toLowerCase()
  const availableRows = rows
  const shown = needle ? availableRows.filter((r) => (r.label + ' ' + (r.hint ?? '') + ' ' + (r.keywords ?? '')).toLowerCase().includes(needle)) : availableRows.filter((r) => r.section === p.section)
  const sectionMatches = needle ? SECTIONS.filter((x) => x.label.toLowerCase().includes(needle)) : []

  const renderRows = (list: Row[]) =>
    list.map((r) => (
      <div key={r.section + r.label} className="set-row">
        <div className="set-label">
          <span>{r.label}</span>
          {r.hint && <span className="hint">{r.hint}</span>}
        </div>
        <div className="set-control">{r.control}</div>
      </div>
    ))

  return (
    <div className="settings-page" onKeyDown={(e) => e.key === 'Escape' && !q && p.onClose()}>
      <nav className="settings-nav">
        <div className="search">
          <Search size={14} />
          <input autoFocus placeholder="Search settings" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} />
        </div>
        {SECTIONS.map((x) => (
          <button
            key={x.id}
            className={'nav-item' + (!needle && p.section === x.id ? ' on' : '')}
            onClick={() => {
              setQ('')
              p.onSection(x.id)
            }}
          >
            {x.icon} {x.label}
          </button>
        ))}
      </nav>
      <div className="settings-body">
        <div className="settings-head">
          <h1>{needle ? `Results for “${q}”` : SECTIONS.find((x) => x.id === p.section)?.label}</h1>
          <button className="icon-btn" title="Close settings (Esc)" onClick={p.onClose}>
            <X size={16} />
          </button>
        </div>
        {needle ? (
          <>
            {sectionMatches.map((x) => (
              <button key={x.id} className="set-row link-row" onClick={() => (setQ(''), p.onSection(x.id))}>
                {x.icon} Open {x.label}
              </button>
            ))}
            {SECTIONS.map((x) => {
              const list = shown.filter((r) => r.section === x.id)
              return list.length ? (
                <div key={x.id} className="set-group">
                  <div className="set-group-title">{x.label}</div>
                  {renderRows(list)}
                </div>
              ) : null
            })}
            {shown.length === 0 && sectionMatches.length === 0 && <div className="empty">No settings match.</div>}
          </>
        ) : (
          <>
            {shown.length > 0 && <div className="set-group">{renderRows(shown)}</div>}
            {p.section === 'highlighting' && <CustomHighlights settings={s} onChange={set} />}
            {p.section === 'snippets' && <SnippetsEditor settings={s} folders={p.folders} focus={p.focusSnippet} onChange={set} />}
            {p.section === 'terminal' && <SchemesPanel settings={s} onChange={set} packSchemes={allSchemes([]).filter((x) => !BUILTIN_IDS.has(x.id))} />}
            {p.section === 'profiles' && <ProfilesPanel settings={s} shells={p.shells} onChange={set} />}
            {p.section === 'profiles' && <ExtensionsPanel />}
            {p.section === 'keyboard' && <ShortcutEditor settings={s} onChange={set} />}
            {p.section === 'credentials' && <Credentials credentials={p.credentials} onChanged={p.onCredentialsChanged} onDelete={p.onDeleteCredential} />}
            {p.section === 'connections' && <KnownHosts />}
            {p.section === 'hosts' && <Workspaces settings={s} onChange={set} />}
            {p.section === 'data' && !needle && <DataPanels settings={s} onChange={set} />}
            {p.section === 'trash' && <Trash version={p.trashVersion} onRestored={p.onRestored} />}
            {p.section === 'help' && <HelpGuide onReport={p.onReport} />}
            {p.section === 'about' && <About onReport={p.onReport} />}
          </>
        )}
      </div>
    </div>
  )
}

function Credentials({ credentials, onChanged, onDelete }: { credentials: Credential[]; onChanged: () => void; onDelete: (c: Credential) => void }) {
  const [editing, setEditing] = useState<Credential>()
  const [usage, setUsage] = useState<Record<string, number>>({})
  useEffect(() => {
    Promise.all(credentials.map(async (c) => [c.id, await window.kiri.credentials.usage(c.id)] as const)).then((e) => setUsage(Object.fromEntries(e)))
  }, [credentials])

  return (
    <>
      <p className="hint para">
        A credential is a username plus a password or key that many hosts can share. Change the password here once and every host that uses it picks up the
        new one. Passwords are encrypted with Windows DPAPI and are never shown again after saving.
      </p>
      <div className="set-group">
        {credentials.map((c) => (
          <div key={c.id} className="set-row">
            <KeyRound size={16} className="muted" />
            <div className="set-label">
              <span>{c.name}</span>
              <span className="hint">
                {c.username || 'no username'} · {c.kind === 'key' ? `key ${c.keyPath ?? ''}` : c.hasSecret ? 'password saved' : 'asks for password'} · used by{' '}
                {usage[c.id] ?? '…'} {usage[c.id] === 1 ? 'host or folder' : 'hosts or folders'}
              </span>
            </div>
            <button className="btn small" onClick={() => setEditing(c)}>
              Edit
            </button>
            <button className="icon-btn" title="Delete" onClick={() => onDelete(c)}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        {credentials.length === 0 && <div className="set-row muted">No shared credentials yet.</div>}
      </div>
      <button className="btn" onClick={() => setEditing({ id: '', name: '', kind: 'password' })}>
        <Plus size={14} /> Add credential
      </button>
      {editing && (
        <CredentialEditor
          cred={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined)
            onChanged()
          }}
        />
      )}
    </>
  )
}

export function CredentialEditor({ cred, onClose, onSaved }: { cred: Credential; onClose: () => void; onSaved: (c: Credential) => void }) {
  const [c, setC] = useState(cred)
  const [secret, setSecret] = useState('')
  const [error, setError] = useState<string>()
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            onSaved(await window.kiri.credentials.save({ ...c, name: c.name.trim() }, secret || undefined))
          } catch (err) {
            setError(errText(err))
          }
        }}
      >
        <h2>{cred.id ? 'Edit credential' : 'New credential'}</h2>
        <label>
          Name
          <input autoFocus value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} placeholder="Network admin" />
        </label>
        <div className="grid2">
          <label>
            Username
            <input value={c.username ?? ''} onChange={(e) => setC({ ...c, username: e.target.value || undefined })} placeholder="Empty for an enable password" />
          </label>
          <label>
            Type
            <select value={c.kind} onChange={(e) => setC({ ...c, kind: e.target.value as Credential['kind'] })}>
              <option value="password">Password</option>
              <option value="key">Private key file</option>
            </select>
          </label>
        </div>
        {c.kind === 'key' && (
          <label>
            Key file
            <input value={c.keyPath ?? ''} onChange={(e) => setC({ ...c, keyPath: e.target.value })} placeholder="C:\Users\you\.ssh\id_ed25519" />
          </label>
        )}
        <label>
          {c.kind === 'key' ? 'Key passphrase (if any)' : 'Password'} {c.hasSecret && <span className="muted">(saved, leave blank to keep)</span>}
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={c.hasSecret ? '••••••••' : c.kind === 'key' ? 'None' : 'Ask when connecting'} />
          <span className="hint">Encrypted with Windows DPAPI.</span>
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          {c.hasSecret && (
            <button
              type="button"
              className="btn ghost danger"
              onClick={async () => {
                onSaved(await window.kiri.credentials.save(c, ''))
              }}
            >
              Forget saved {c.kind === 'key' ? 'passphrase' : 'password'}
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!c.name.trim()}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}

const KIND_LABEL: Record<TrashEntry['kind'], string> = { host: 'Host', folder: 'Folder', credential: 'Credential' }

function Workspaces({ settings, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  const [renaming, setRenaming] = useState<string>()
  const [confirm, setConfirm] = useState<string>()
  const list = settings.workspaces
  const save = (next: Workspace[]) => onChange({ workspaces: next })
  const move = (i: number, d: number) => {
    const n = [...list]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    save(n)
  }
  return (
    <div className="set-group">
      <div className="set-group-title">Workspaces ({list.length})</div>
      <p className="hint para">Saved sets of tabs. Open one from Workspaces in the status bar or from Quick connect (Ctrl+K). To change one, open it, arrange the tabs, and save again with the same name.</p>
      {list.map((w, i) => (
        <div key={w.id} className="set-row">
          <div className="set-label">
            {renaming === w.id ? (
              <input
                autoFocus
                defaultValue={w.name}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') setRenaming(undefined)
                }}
                onBlur={(e) => {
                  const v = e.currentTarget.value.trim()
                  if (v) save(list.map((x) => (x.id === w.id ? { ...x, name: v } : x)))
                  setRenaming(undefined)
                }}
              />
            ) : (
              <span>{w.name}</span>
            )}
            <span className="hint">
              {w.tabs.map((t) => t.name ?? t.title).join(', ')}
              {w.splitIndex !== undefined ? ' · split' : ''}
            </span>
          </div>
          <span className="ws-row">
            <button className="btn small" disabled={i === 0} onClick={() => move(i, -1)} title="Move up">
              ↑
            </button>
            <button className="btn small" disabled={i === list.length - 1} onClick={() => move(i, 1)} title="Move down">
              ↓
            </button>
            <button className="btn small" onClick={() => setRenaming(w.id)}>
              Rename
            </button>
            {confirm === w.id ? (
              <button className="btn small destructive" onClick={() => (save(list.filter((x) => x.id !== w.id)), setConfirm(undefined))}>
                Delete
              </button>
            ) : (
              <button className="btn small" onClick={() => setConfirm(w.id)}>
                Delete…
              </button>
            )}
          </span>
        </div>
      ))}
      {list.length === 0 && <span className="hint para">No workspaces yet. Open the tabs you want, then Workspaces › Save open tabs as a workspace.</span>}
    </div>
  )
}

function DataPanels({ settings, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  return (
    <>
      <LockPanel />
      <Backups />
      <RawSettings settings={settings} onChange={onChange} />
    </>
  )
}

function LockPanel() {
  const [hello, setHello] = useState<{ ok: boolean; reason?: string }>()
  useEffect(() => {
    window.kiri.lock.available().then(setHello)
  }, [])
  return (
    <div className="set-group">
      <div className="set-row">
        <div className="set-label">
          <span>Windows Hello</span>
          <span className="hint">{hello === undefined ? 'Checking…' : hello.ok ? 'Ready. The lock can be used.' : hello.reason}</span>
        </div>
        <button className="btn small" disabled={!hello?.ok} onClick={() => window.kiri.lock.now()} title="Ctrl+Shift+L">
          <Lock size={13} /> Lock now
        </button>
      </div>
    </div>
  )
}

function Backups() {
  const [list, setList] = useState<BackupInfo[]>([])
  const [msg, setMsg] = useState<{ text: string; bad?: boolean }>()
  const [confirm, setConfirm] = useState<{ file: string; name: string; hosts: number; folders: number }>()
  const load = () => window.kiri.backup.list().then(setList)
  useEffect(() => {
    load()
  }, [])
  const fmt = useMemo(() => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }), [])
  const run = async (fn: () => Promise<unknown>, ok: (r: unknown) => string | undefined) => {
    try {
      const r = await fn()
      const t = ok(r)
      if (t) setMsg({ text: t })
      load()
    } catch (e) {
      setMsg({ text: errText(e), bad: true })
    }
  }
  const ask = async (file: string, name: string) => {
    try {
      setConfirm({ file, name, ...(await window.kiri.backup.inspect(file)) })
    } catch (e) {
      setMsg({ text: errText(e), bad: true })
    }
  }
  return (
    <div className="set-group">
      <div className="set-group-title">Backups</div>
      <p className="hint para">
        Restoring replaces your hosts, folders, credentials and settings with the backup. Your current data is saved as a backup first. Saved passwords only work on the Windows account that saved them;
        to move to another PC, use Export instead.
      </p>
      <div className="set-row">
        <span className="ws-row">
          <button className="btn small" onClick={() => run(() => window.kiri.backup.now(), () => 'Backed up.')}>
            Back up now
          </button>
          <button className="btn small" onClick={() => run(() => window.kiri.backup.saveAs(), (f) => (f ? `Saved to ${f}` : undefined))}>
            Save a copy…
          </button>
          <button
            className="btn small"
            onClick={() =>
              run(
                () => window.kiri.backup.pick(),
                (r) => {
                  const x = r as { file: string; hosts: number; folders: number } | undefined
                  if (x) setConfirm({ ...x, name: x.file.split(/[\\/]/).pop() ?? x.file })
                  return undefined
                }
              )
            }
          >
            Restore from a file…
          </button>
          <button className="btn small" onClick={() => window.kiri.backup.reveal()}>
            <FolderOpen size={13} /> Data folder
          </button>
        </span>
      </div>
      {msg && <div className={msg.bad ? 'error' : 'hint para'}>{msg.text}</div>}
      {confirm && (
        <div className="set-row">
          <div className="set-label">
            <span className="danger-text">Restore {confirm.name}?</span>
            <span className="hint">
              It has {confirm.hosts} hosts and {confirm.folders} folders. Everything you have now is replaced, after a safety backup. Open tabs stay open.
            </span>
          </div>
          <span className="ws-row">
            <button
              className="btn small destructive"
              onClick={() =>
                run(
                  async () => {
                    const safety = await window.kiri.backup.restore(confirm.file)
                    setConfirm(undefined)
                    setTimeout(() => location.reload(), 1200)
                    return safety
                  },
                  () => 'Restored. Reloading…'
                )
              }
            >
              Restore
            </button>
            <button className="btn small" onClick={() => setConfirm(undefined)}>
              Cancel
            </button>
          </span>
        </div>
      )}
      {list.slice(0, 12).map((b) => (
        <div key={b.file} className="set-row backup-row">
          <div className="set-label">
            <span>{fmt.format(b.at)}</span>
            <span className="hint">
              {b.name.includes('before-restore') ? 'Saved before a restore' : b.auto ? 'Daily' : 'Manual'} · {Math.max(1, Math.round(b.bytes / 1024))} KB
            </span>
          </div>
          <span className="ws-row">
            <button className="btn small" onClick={() => window.kiri.backup.reveal(b.file)}>
              Show
            </button>
            <button className="btn small" onClick={() => ask(b.file, fmt.format(b.at))}>
              Restore…
            </button>
          </span>
        </div>
      ))}
      {list.length === 0 && <span className="hint para">No backups yet.</span>}
    </div>
  )
}

function Updates() {
  const [u, setU] = useState<UpdateInfo>()
  const [busy, setBusy] = useState(false)
  const [can, setCan] = useState(true)
  useEffect(() => {
    window.kiri.updates.last().then(setU)
    window.kiri.updates.canInstall().then(setCan)
    return window.kiri.updates.onAvailable(setU)
  }, [])
  const status = u?.error
    ? u.error
    : u?.latest
      ? u.ready
        ? `${u.latest.version}${u.latest.prerelease ? ' (beta)' : ''} is downloaded and ready.`
        : u.downloading
          ? `Downloading ${u.latest.version}…`
          : can
            ? `${u.latest.version} is available.`
            : `${u.latest.version} is available. This copy can’t update itself, so download it from GitHub.`
      : u
        ? `Up to date (checked ${new Date(u.checked).toLocaleTimeString()}).`
        : 'Not checked yet.'
  return (
    <div className="set-row">
      <div className="set-label">
        <span>Updates</span>
        <span className="hint">{status}</span>
      </div>
      <span className="ws-row">
        {u?.latest && (
          <button className="btn small" onClick={() => window.kiri.app.openExternal(u.latest!.url)}>
            See what’s new
          </button>
        )}
        {u?.ready && (
          <button className="btn small primary" onClick={() => window.kiri.updates.install()}>
            Restart to update
          </button>
        )}
        <button
          className="btn small"
          disabled={busy || !!u?.downloading}
          onClick={async () => {
            setBusy(true)
            setU(await window.kiri.updates.check())
            setBusy(false)
          }}
        >
          {busy ? 'Checking…' : 'Check now'}
        </button>
      </span>
    </div>
  )
}

/** The settings as JSON, for quick bulk edits. Hosts and secrets are not in here. */
function RawSettings({ settings, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [applied, setApplied] = useState(false)
  const fresh = () => JSON.stringify(settings, null, 2)
  return (
    <details className="set-group raw-settings" open={open} onToggle={(e) => (setOpen(e.currentTarget.open), e.currentTarget.open && setText(fresh()))}>
      <summary className="set-group-title">Edit settings as JSON</summary>
      <p className="hint para">For bulk changes. Hosts, folders and passwords aren’t in here. Unknown names and wrong kinds of values are refused, and nothing changes until Apply.</p>
      <textarea
        className="raw-json"
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setErrors([])
          setApplied(false)
        }}
      />
      {errors.map((x) => (
        <div key={x} className="bad-text">
          {x}
        </div>
      ))}
      <div className="ws-row">
        <button
          className="btn small primary"
          onClick={() => {
            const r = parseSettingsJson(text)
            setErrors(r.errors)
            if (r.settings) {
              onChange(r.settings)
              setApplied(true)
            }
          }}
        >
          Apply
        </button>
        <button className="btn small" onClick={() => (setText(fresh()), setErrors([]), setApplied(false))}>
          Discard changes
        </button>
        {applied && <span className="hint">Applied.</span>}
      </div>
    </details>
  )
}

function KnownHosts() {
  const [items, setItems] = useState<{ hostPort: string; fingerprint: string; added?: string }[]>([])
  const [q, setQ] = useState('')
  const [confirm, setConfirm] = useState<string>()
  const load = () => window.kiri.knownHosts.list().then(setItems)
  useEffect(() => {
    load()
  }, [])
  const needle = q.trim().toLowerCase()
  const shown = items.filter((x) => !needle || x.hostPort.toLowerCase().includes(needle) || x.fingerprint.toLowerCase().includes(needle))
  return (
    <div className="set-group">
      <div className="set-group-title">Known hosts ({items.length})</div>
      <p className="hint para">
        Host keys you have trusted. If a device was replaced or re-keyed, forget its entry here and you will be asked to trust the new key on the next connect.
      </p>
      {items.length > 6 && <input className="grow" placeholder="Filter by address or fingerprint" value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="known-list">
        {shown.map((x) => (
          <div key={x.hostPort} className="known-row">
            <div className="grow">
              <div>{x.hostPort}</div>
              <code title={x.fingerprint}>{x.fingerprint}</code>
              {x.added && <span className="hint">Trusted {new Date(x.added).toLocaleDateString()}</span>}
            </div>
            {confirm === x.hostPort ? (
              <>
                <button
                  className="btn small destructive"
                  onClick={async () => {
                    await window.kiri.knownHosts.remove(x.hostPort)
                    setConfirm(undefined)
                    load()
                  }}
                >
                  Forget
                </button>
                <button className="btn small" onClick={() => setConfirm(undefined)}>
                  Cancel
                </button>
              </>
            ) : (
              <button className="btn small" onClick={() => setConfirm(x.hostPort)}>
                Forget…
              </button>
            )}
          </div>
        ))}
        {items.length === 0 && <span className="hint">No host keys yet. They are added the first time you trust a server.</span>}
      </div>
    </div>
  )
}

function Trash({ version, onRestored }: { version: number; onRestored: () => void }) {
  const [items, setItems] = useState<TrashEntry[]>([])
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const [confirmOne, setConfirmOne] = useState<string>()
  const load = () => window.kiri.trash.list().then(setItems)
  useEffect(() => {
    load()
  }, [version])
  const days = (t: number) => Math.max(0, 30 - Math.floor((Date.now() - t) / 86400000))
  const fmt = useMemo(() => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }), [])

  return (
    <>
      <p className="hint para">Deleted items stay here for 30 days. Restoring puts them back where they were, with their saved passwords.</p>
      <div className="set-group">
        {items.map((t) => (
          <div key={t.id} className="set-row">
            <div className="set-label">
              <span>
                <span className="kind-tag">{KIND_LABEL[t.kind]}</span> {t.name}
              </span>
              <span className="hint">
                Deleted {fmt.format(t.deletedAt)}
                {t.detail ? ` · ${t.detail}` : ''} · removed for good in {days(t.deletedAt)} days
              </span>
            </div>
            <button
              className="btn small"
              onClick={async () => {
                await window.kiri.trash.restore(t.id)
                load()
                onRestored()
              }}
            >
              <RotateCcw size={13} /> Restore
            </button>
            {confirmOne === t.id ? (
              <button
                className="btn small destructive"
                onClick={async () => {
                  await window.kiri.trash.purge(t.id)
                  setConfirmOne(undefined)
                  load()
                }}
              >
                Delete for good?
              </button>
            ) : (
              <button className="icon-btn" title="Delete permanently" onClick={() => setConfirmOne(t.id)}>
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
        {items.length === 0 && <div className="set-row muted">Nothing here.</div>}
      </div>
      {items.length > 0 &&
        (confirmEmpty ? (
          <div className="label-row">
            <span className="danger-text">Permanently delete all {items.length} items? This can’t be undone.</span>
            <button className="btn" onClick={() => setConfirmEmpty(false)}>
              Cancel
            </button>
            <button
              className="btn destructive"
              onClick={async () => {
                await window.kiri.trash.purge()
                setConfirmEmpty(false)
                load()
              }}
            >
              Empty
            </button>
          </div>
        ) : (
          <button className="btn ghost danger" onClick={() => setConfirmEmpty(true)}>
            Empty Recently deleted
          </button>
        ))}
    </>
  )
}

function About({ onReport }: { onReport: (k: ReportKind) => void }) {
  const [v, setV] = useState('')
  useEffect(() => {
    window.kiri.app.version().then(setV)
  }, [])
  return (
    <div className="set-group">
      <div className="set-row">
        <div className="set-label">
          <span>KiriXshell {v ? `version ${v}` : ''}</span>
          <span className="hint">Your hosts and settings are saved in your Windows user profile (AppData). Saved passwords inside it are encrypted with Windows DPAPI.</span>
        </div>
      </div>
      <Updates />
      <div className="set-row">
        <div className="set-label">
          <span>Feedback</span>
          <span className="hint">Found a bug, or want something added? Write it up here and it opens as a draft issue on GitHub.</span>
        </div>
        <button className="btn small" onClick={() => onReport('bug')}>
          Report a bug
        </button>
        <button className="btn small" onClick={() => onReport('feature')}>
          Request a feature
        </button>
      </div>

    </div>
  )
}

/** Which command-line agents get a tab in the AI panel, including the user's own. */

const COLORS: { id: HighlightColor; label: string; css: string }[] = [
  { id: 'red', label: 'Red', css: '#ff453a' },
  { id: 'yellow', label: 'Yellow', css: '#ffd60a' },
  { id: 'green', label: 'Green', css: '#30d158' },
  { id: 'cyan', label: 'Cyan', css: '#64d2ff' },
  { id: 'blue', label: 'Blue', css: '#0a84ff' },
  { id: 'magenta', label: 'Magenta', css: '#ff5ac8' }
]

const SAMPLE = [
  'I 12/17/26 09:58:02 00076 ports: port 1/1/12 is now on-line',
  'W 12/17/26 10:02:11 00077 ports: port 1/1/14 is now off-line',
  'E 12/17/26 10:02:13 00329 FFI: port 1/1/14-Excessive broadcasts. See help.',
  '%LINEPROTO-5-UPDOWN: Line protocol on Interface Gi1/0/3, changed state to down',
  '%SYS-2-MALLOCFAIL: Memory allocation of 65536 bytes failed',
  'Gi1/0/7 is administratively down, line protocol is down',
  'Te1/1/1  uplink-core  connected  trunk  full  10G',
  'Vlan10 10.20.30.1  aabbcc-ddeeff  0011.2233.4455  established',
  'vlan 210 name SITE-A-USERS  ok'
]

/** Renders the SGR codes highlightText emits as spans, for the preview. */
function ansiToSpans(line: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /\x1b\[(1;)?3(\d)m([\s\S]*?)\x1b\[22;39m/g
  const css: Record<string, string> = { '1': '#ff453a', '2': '#30d158', '3': '#ffd60a', '4': '#0a84ff', '5': '#ff5ac8', '6': '#64d2ff' }
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    out.push(line.slice(last, m.index))
    out.push(
      <span key={m.index} style={{ color: css[m[2]], fontWeight: m[1] ? 700 : undefined }}>
        {m[3]}
      </span>
    )
    last = m.index + m[0].length
  }
  out.push(line.slice(last))
  return out
}

function CustomHighlights({ settings: s, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  const rules = s.customHighlights
  const put = (i: number, patch: Partial<HighlightRule>) => onChange({ customHighlights: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
  const [sample, setSample] = useState(SAMPLE.join('\n'))
  const compiled = useMemo(() => (s.highlight ? compileRules(rulesFor(s.highlightSets, rules)) : undefined), [s.highlight, s.highlightSets, rules])
  const bad = (r: HighlightRule) => {
    if (!r.regex) return false
    try {
      new RegExp(r.text)
      return false
    } catch {
      return true
    }
  }
  return (
    <>
      <div className="set-group">
        <div className="set-group-title">Your words</div>
        <p className="hint" style={{ margin: '0 0 10px' }}>
          Checked before the built-in sets, so your color wins. For example a VLAN name, a site code or a customer’s hostname prefix.
        </p>
        {rules.map((r, i) => (
          <div key={i} className="rule-row">
            <input value={r.text} placeholder={r.regex ? 'Regular expression' : 'Word or phrase'} onChange={(e) => put(i, { text: e.target.value })} style={bad(r) ? { borderColor: '#ff453a' } : undefined} title={bad(r) ? 'This regular expression is not valid and is skipped.' : undefined} />
            <select value={r.color} onChange={(e) => put(i, { color: e.target.value as HighlightColor })}>
              {COLORS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <label className="check" title="Treat the text as a regular expression">
              <input type="checkbox" checked={!!r.regex} onChange={(e) => put(i, { regex: e.target.checked })} /> Regex
            </label>
            <label className="check">
              <input type="checkbox" checked={!!r.caseSensitive} onChange={(e) => put(i, { caseSensitive: e.target.checked })} /> Match case
            </label>
            <label className="check">
              <input type="checkbox" checked={!!r.bold} onChange={(e) => put(i, { bold: e.target.checked })} /> Bold
            </label>
            <button className="icon-btn" title="Remove" onClick={() => onChange({ customHighlights: rules.filter((_, j) => j !== i) })}>
              <X size={14} />
            </button>
          </div>
        ))}
        <button className="btn" onClick={() => onChange({ customHighlights: [...rules, { text: '', color: 'magenta' }] })}>
          <Plus size={13} /> Add a word
        </button>
      </div>
      <div className="set-group">
        <div className="set-group-title">Preview</div>
        <pre className="hl-preview">{sample.split('\n').map((l, i) => <div key={i}>{ansiToSpans(highlightText(l, compiled))}</div>)}</pre>
        <textarea className="hl-sample" rows={3} value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Paste some output to try the rules on" spellCheck={false} />
      </div>
    </>
  )
}

function SnippetsEditor({ settings: s, folders, focus, onChange }: { settings: Settings; folders: Folder[]; focus?: string; onChange: (p: Partial<Settings>) => void }) {
  const list = s.snippets
  const [platform, setPlatform] = useState<SnippetPlatform | ''>('')
  const shownSnippets = list.map((snippet, index) => ({ snippet, index })).filter(({ snippet }) => !platform || snippet.platform === platform)
  const [open, setOpen] = useState<string | undefined>(focus?.startsWith('new') ? undefined : focus)
  const byId = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])
  const sortedFolders = useMemo(() => folders.map((f) => ({ id: f.id, path: pathText(byId, f.id) })).sort((a, b) => a.path.localeCompare(b.path)), [folders, byId])
  const put = (id: string, patch: Partial<Snippet>) => onChange({ snippets: list.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  const [fileMsg, setFileMsg] = useState<string>()
  const importFiles = async () => {
    try {
      const files = await window.kiri.scripts.importFiles()
      if (!files?.length) return
      const made = files.map((f) => scriptFromFile(f.name, f.text, platform || 'aos-cx'))
      onChange({ snippets: [...list, ...made] })
      setOpen(made[0].id)
      setFileMsg(`Added ${made.length} script${made.length === 1 ? '' : 's'}. Comment lines starting with # or ! were left out.`)
    } catch (e) {
      setFileMsg((e as Error).message)
    }
  }
  const add = (script = false) => {
    const sn: Snippet = script
      ? { id: 'sn-' + Math.random().toString(36).slice(2, 10), name: 'New script', text: '', platform: platform || 'aos-cx', script: true, enter: true, confirm: true, lineDelayMs: 100 }
      : { id: 'sn-' + Math.random().toString(36).slice(2, 10), name: 'New snippet', text: '', platform: platform || undefined, button: true, enter: true }
    onChange({ snippets: [...list, sn] })
    setOpen(sn.id)
  }
  useEffect(() => {
    if (focus?.startsWith('new')) add()
    else if (focus) setOpen(focus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange({ snippets: next })
  }
  return (
    <div className="set-group">
      <div className="set-group-title">Snippets</div>
      <p className="hint" style={{ margin: '0 16px 10px' }}>
        Run one with Ctrl+Shift+S, a button, or the Send to many bar. Scripts (multi-line, for example AOS-CX configuration) run with Ctrl+Shift+R and show the lines for a check first. Write variables as {'{{name}}'} or {'{{name:default}}'}: you’re asked for them before sending.
        {' {{host}} {{address}} {{user}} {{folder}} {{date}} {{time}}'} are filled in for each tab.
      </p>
      <div className="snippet-filters">
        <SnippetPlatformFilter value={platform} onChange={setPlatform} />
      </div>
      {shownSnippets.map(({ snippet: sn, index: i }) => (
        <div key={sn.id} className={'snippet-item' + (open === sn.id ? ' open' : '')}>
          <div className="snippet-head" onClick={() => setOpen(open === sn.id ? undefined : sn.id)}>
            <span className="snippet-name">{sn.name || 'Untitled'}</span>
            <span className="muted mono snippet-first">{sn.text.split('\n')[0]}</span>
            {sn.platform && <span className="tag">{SNIPPET_PLATFORM_LABELS[sn.platform]}</span>}
            {sn.button && <span className="tag">{sn.folderId ? pathText(byId, sn.folderId) || 'Folder' : 'Button'}</span>}
            <span className="spacer" />
            <button className="icon-btn" title="Move up" disabled={!!platform} onClick={(e) => (e.stopPropagation(), move(i, -1))}>
              ↑
            </button>
            <button className="icon-btn" title="Move down" disabled={!!platform} onClick={(e) => (e.stopPropagation(), move(i, 1))}>
              ↓
            </button>
            <button className="icon-btn" title="Delete" onClick={(e) => (e.stopPropagation(), onChange({ snippets: list.filter((x) => x.id !== sn.id) }))}>
              <Trash2 size={13} />
            </button>
          </div>
          {open === sn.id && (
            <div className="snippet-body">
              <label>
                Name
                <input value={sn.name} autoFocus onChange={(e) => put(sn.id, { name: e.target.value })} />
              </label>
              {sn.script && (
                <label>
                  What it does
                  <input value={sn.description ?? ''} onChange={(e) => put(sn.id, { description: e.target.value || undefined })} />
                </label>
              )}
              <label>
                Text
                <textarea rows={Math.min(12, Math.max(3, sn.text.split('\n').length + 1))} spellCheck={false} className="mono" value={sn.text} onChange={(e) => put(sn.id, { text: e.target.value })} />
              </label>
              {askedVars(sn.text).length > 0 && <span className="hint">Asks for: {askedVars(sn.text).map((v) => v.name).join(', ')}</span>}
              <div className="grid3">
                <label className="check">
                  <input type="checkbox" checked={!!sn.enter} onChange={(e) => put(sn.id, { enter: e.target.checked })} /> Press Enter at the end
                </label>
                <label className="check" title="Appears in the Ctrl+Shift+R script list">
                  <input type="checkbox" checked={!!sn.script} onChange={(e) => put(sn.id, { script: e.target.checked || undefined })} /> Script
                </label>
                <label className="check" title="Shows the filled-in lines and waits for you to click Send">
                  <input type="checkbox" checked={!!sn.confirm} onChange={(e) => put(sn.id, { confirm: e.target.checked || undefined })} /> Check before sending
                </label>
                <label title="Pause after each line, in milliseconds. Never shorter than the host's own pause.">
                  Pause between lines (ms)
                  <input type="number" min={0} max={5000} step={50} value={sn.lineDelayMs ?? 0} onChange={(e) => put(sn.id, { lineDelayMs: Math.min(5000, Math.max(0, Number(e.target.value) || 0)) || undefined })} />
                </label>
                <button type="button" className="btn small" onClick={() => void window.kiri.scripts.exportFile(sn.name, sn.text).then((p) => p && setFileMsg(`Saved to ${p}`)).catch((e: Error) => setFileMsg(e.message))}>
                  Save to a file…
                </button>
                <label className="check">
                  <input type="checkbox" checked={!!sn.button} onChange={(e) => put(sn.id, { button: e.target.checked })} /> Show as a button
                </label>
                <label>
                  Button shows for
                  <select value={sn.folderId ?? ''} disabled={!sn.button} onChange={(e) => put(sn.id, { folderId: e.target.value || undefined })}>
                    <option value="">Every host</option>
                    {sortedFolders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" onClick={() => add()}>
          <Plus size={13} /> Add a snippet
        </button>
        <button className="btn" onClick={() => add(true)}>
          <Plus size={13} /> Write a script
        </button>
        <button className="btn" onClick={() => void importFiles()}>
          Add scripts from files…
        </button>
      </div>
      {fileMsg && <p className="hint" style={{ margin: '8px 16px' }}>{fileMsg}</p>}
    </div>
  )
}

function ShortcutEditor({ settings: s, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  const [rec, setRec] = useState<string>()
  const clash = conflicts(s.shortcuts)
  const setKey = (id: string, key: string | undefined) => {
    const next = { ...s.shortcuts }
    if (key === undefined || key === SHORTCUTS.find((x) => x.id === id)?.key) delete next[id]
    else next[id] = key
    onChange({ shortcuts: next })
  }
  useEffect(() => {
    keyCapture.active = !!rec
    if (!rec) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setRec(undefined)
      if (e.key === 'Backspace' || e.key === 'Delete') {
        setKey(rec, '')
        return setRec(undefined)
      }
      const c = comboOf(e)
      if (!c) return
      setKey(rec, c)
      setRec(undefined)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      keyCapture.active = false
      window.removeEventListener('keydown', onKey, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec])
  return (
    <div className="set-group">
      {SHORTCUTS.map((a) => {
        const k = keyFor(a.id, s.shortcuts)
        return (
          <div key={a.id} className="set-row">
            <div className="set-label">
              <span>{a.label}</span>
              <span className="hint">
                {a.scope === 'terminal' ? 'In a terminal. ' : a.scope === 'global' ? 'Works from any app, even when KiriXshell is hidden. ' : ''}
                {clash.has(a.id) && <span className="danger-text">Same keys as another shortcut. </span>}
              </span>
            </div>
            <div className="set-control">
              <button className={'kbd-btn' + (rec === a.id ? ' rec' : '')} onClick={() => setRec(rec === a.id ? undefined : a.id)} title="Click, then press the new keys. Backspace turns it off, Esc cancels.">
                {rec === a.id ? 'Press keys…' : k || 'Off'}
              </button>
              {a.id in s.shortcuts && (
                <button className="icon-btn" title={`Reset to ${a.key}`} onClick={() => setKey(a.id, undefined)}>
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
          </div>
        )
      })}
      <div className="set-row">
        <div className="set-label">
          <span>Fixed</span>
          <span className="hint">Ctrl+1 to Ctrl+9 go to a tab. Ctrl+Enter sends in the Send to many bar.</span>
        </div>
      </div>
    </div>
  )
}

import { Bot, FolderTree, Keyboard, Info, KeyRound, Monitor, Palette, Plus, RotateCcw, Search, Server, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CLI_AGENTS, type AiProvider } from '@shared/ai'
import type { Credential, Settings, ShellProfile, TrashEntry } from '@shared/types'
import { ACTIONS, bindingOf, comboOf, conflicts, RESERVED } from '@shared/keys'
import { AiProviders } from './AiProviders'
import { errText } from './ui'

export type SettingsSection = 'appearance' | 'hosts' | 'terminal' | 'shortcuts' | 'connections' | 'credentials' | 'ai' | 'trash' | 'about'

const SECTIONS: { id: SettingsSection; label: string; icon: ReactNode }[] = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={15} /> },
  { id: 'hosts', label: 'Hosts & folders', icon: <FolderTree size={15} /> },
  { id: 'terminal', label: 'Terminal', icon: <Monitor size={15} /> },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: <Keyboard size={15} /> },
  { id: 'connections', label: 'Connections', icon: <Server size={15} /> },
  { id: 'credentials', label: 'Credentials', icon: <KeyRound size={15} /> },
  { id: 'ai', label: 'AI & Integrations', icon: <Bot size={15} /> },
  { id: 'trash', label: 'Recently deleted', icon: <Trash2 size={15} /> },
  { id: 'about', label: 'About', icon: <Info size={15} /> }
]

export const ACCENTS = ['#7c5cff', '#0a84ff', '#30b0c7', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#8e8e93']

interface Props {
  settings: Settings
  shells: ShellProfile[]
  credentials: Credential[]
  providers: AiProvider[]
  section: SettingsSection
  onSection: (s: SettingsSection) => void
  onChange: (patch: Partial<Settings>) => void
  onCredentialsChanged: () => void
  onProvidersChanged: () => void
  onDeleteCredential: (c: Credential) => void
  onRemoveProvider: (p: AiProvider) => void
  /** Bumped by the app when something was deleted or restored elsewhere. */
  trashVersion: number
  onRestored: () => void
  onClose: () => void
  /** Tells the app to ignore its shortcuts while a new one is being recorded. */
  onRecordingShortcut?: (on: boolean) => void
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
    { section: 'appearance', label: 'Window background', hint: 'Translucent Windows 11 materials. Takes effect after restarting KiriXterm.', keywords: 'mica acrylic transparency vibrancy', control: seg('vibrancy', [['none', 'Solid'], ['mica', 'Mica'], ['acrylic', 'Acrylic']]) },

    // Hosts
    { section: 'hosts', label: 'Sort hosts and folders', hint: 'Manual keeps the order you drag them into.', keywords: 'order', control: seg('hostSort', [['name', 'By name'], ['recent', 'Recently used'], ['manual', 'Manual']]) },
    { section: 'hosts', label: 'Reopen last session’s tabs on startup', keywords: 'restore', control: toggle('restoreTabs') },

    // Terminal
    { section: 'terminal', label: 'Font', keywords: 'family typeface', control: text('fontFamily', 'Cascadia Code') },
    { section: 'terminal', label: 'Font size', control: num('fontSize', 8, 32, 1, 'px') },
    { section: 'terminal', label: 'Line height', control: num('lineHeight', 1, 2, 0.05) },
    { section: 'terminal', label: 'Cursor', control: seg('cursorStyle', [['bar', 'Bar'], ['block', 'Block'], ['underline', 'Underline']]) },
    { section: 'terminal', label: 'Blinking cursor', control: toggle('cursorBlink') },
    {
      section: 'terminal',
      label: 'Line delay when pasting',
      hint: 'Pause between lines when you paste, use a button or Send to many. Slow console ports and older switches drop input without it; 50 to 200 ms is typical. Hosts and folders can set their own.',
      keywords: 'paste pacing slow serial console delay throttle',
      control: num('pasteLineDelayMs', 0, 5000, 10, 'ms')
    },
    { section: 'terminal', label: 'Show the button bar', hint: 'Buttons that type saved commands. Add them with + on the bar.', keywords: 'buttons macros commands snippets', control: toggle('showButtonBar') },
    { section: 'terminal', label: 'Scrollback', hint: 'Lines kept per tab.', keywords: 'history buffer', control: num('scrollback', 1000, 200000, 1000, 'lines') },
    { section: 'terminal', label: 'Copy on select', keywords: 'clipboard', control: toggle('copyOnSelect') },
    { section: 'terminal', label: 'Right-click pastes', hint: 'Like PuTTY and MobaXterm. With a selection, right-click copies it instead.', keywords: 'clipboard mouse', control: toggle('rightClickPaste') },
    { section: 'terminal', label: 'Warn before pasting several lines', hint: 'Each line would run as a command.', keywords: 'clipboard paste multi-line', control: toggle('multilinePasteWarning') },
    { section: 'terminal', label: 'Bell', keywords: 'sound beep', control: seg('bell', [['none', 'Off'], ['flash', 'Flash'], ['sound', 'Sound']]) },
    {
      section: 'terminal',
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
    { section: 'connections', label: 'Backspace key sends', hint: 'Some devices erase with ^H instead of DEL.', keywords: 'delete ctrl-h erase', control: seg('backspace', [['del', 'DEL (^?)'], ['ctrl-h', 'Ctrl+H (^H)']]) },

    // AI
    { section: 'ai', label: 'Terminal lines sent as context', hint: 'When “Include terminal output” is ticked in the AI chat. A selection is sent instead when there is one.', keywords: 'privacy context', control: num('aiContextLines', 10, 500, 10, 'lines') }
  ]

  const needle = q.trim().toLowerCase()
  const shown = needle ? rows.filter((r) => (r.label + ' ' + (r.hint ?? '') + ' ' + (r.keywords ?? '')).toLowerCase().includes(needle)) : rows.filter((r) => r.section === p.section)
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
            {p.section === 'credentials' && <Credentials credentials={p.credentials} onChanged={p.onCredentialsChanged} onDelete={p.onDeleteCredential} />}
            {p.section === 'ai' && <AgentTabs settings={s} onChange={set} />}
            {p.section === 'ai' && <AiProviders providers={p.providers} onChange={p.onProvidersChanged} onRemove={p.onRemoveProvider} />}
            {p.section === 'shortcuts' && !needle && <Shortcuts settings={s} onChange={set} onRecording={p.onRecordingShortcut} />}
            {p.section === 'trash' && <Trash version={p.trashVersion} onRestored={p.onRestored} />}
            {p.section === 'about' && <About />}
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

const KIND_LABEL: Record<TrashEntry['kind'], string> = { host: 'Host', folder: 'Folder', credential: 'Credential', aiProvider: 'AI provider' }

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
      <p className="hint para">Deleted hosts, folders, credentials and AI providers stay here for 30 days. Restoring puts them back where they were, with their saved passwords.</p>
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

function About() {
  const [v, setV] = useState('')
  useEffect(() => {
    window.kiri.app.version().then(setV)
  }, [])
  return (
    <div className="set-group">
      <div className="set-row">
        <div className="set-label">
          <span>KiriXterm {v}</span>
          <span className="hint">Your hosts and settings are saved in %APPDATA%\KiriXterm\kirixterm.json. Passwords and API keys inside it are encrypted with Windows DPAPI.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="set-label">
          <span>Privacy</span>
          <span className="hint">KiriXterm sends nothing anywhere on its own. The AI chat only contacts the provider you pick, and only when you send a message.</span>
        </div>
      </div>
    </div>
  )
}

/** Which command-line agents get a tab in the AI panel, including the user's own. */
function AgentTabs({ settings, onChange }: { settings: Settings; onChange: (p: Partial<Settings>) => void }) {
  const [name, setName] = useState('')
  const [command, setCommand] = useState('')
  const on = new Set(settings.agentTabs)
  const toggle = (id: string, v: boolean) => onChange({ agentTabs: v ? [...settings.agentTabs, id] : settings.agentTabs.filter((x) => x !== id) })
  const all = [...CLI_AGENTS, ...settings.customAgents]
  return (
    <div className="set-group">
      <div className="set-group-title">Agent tabs in the AI panel</div>
      {all.map((a) => {
        const custom = !CLI_AGENTS.includes(a as (typeof CLI_AGENTS)[number])
        return (
          <div key={a.id} className="set-row">
            <div className="set-label">
              <span>{a.name}</span>
              <span className="hint">
                {custom ? `Runs: ${a.command}` : `${(a as (typeof CLI_AGENTS)[number]).blurb ?? ''} If it isn't installed, the tab offers to install it.`}
              </span>
            </div>
            {custom && (
              <button
                className="icon-btn"
                title="Remove"
                onClick={() => onChange({ customAgents: settings.customAgents.filter((x) => x.id !== a.id), agentTabs: settings.agentTabs.filter((x) => x !== a.id) })}
              >
                <Trash2 size={14} />
              </button>
            )}
            <label className="switch">
              <input type="checkbox" checked={on.has(a.id)} onChange={(e) => toggle(a.id, e.target.checked)} />
              <span />
            </label>
          </div>
        )
      })}
      <form
        className="set-row"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || !command.trim()) return
          const id = 'custom-' + Date.now().toString(36)
          onChange({ customAgents: [...settings.customAgents, { id, name: name.trim(), command: command.trim() }], agentTabs: [...settings.agentTabs, id] })
          setName('')
          setCommand('')
        }}
      >
        <input placeholder="Name, e.g. Aider" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="grow" placeholder="Command, e.g. aider --model sonnet" value={command} onChange={(e) => setCommand(e.target.value)} />
        <button className="btn small" disabled={!name.trim() || !command.trim()}>
          <Plus size={13} /> Add agent
        </button>
      </form>
    </div>
  )
}

/** Every changeable shortcut, recorded by pressing the new keys. */
function Shortcuts({ settings, onChange, onRecording }: { settings: Settings; onChange: (p: Partial<Settings>) => void; onRecording?: (on: boolean) => void }) {
  const [rec, setRec] = useState<string>()
  const clash = conflicts(settings.shortcuts)
  const setKey = (id: string, combo: string | undefined) => {
    const next = { ...settings.shortcuts }
    const def = ACTIONS.find((a) => a.id === id)?.def
    if (combo === undefined || combo === def) delete next[id]
    else next[id] = combo
    onChange({ shortcuts: next })
  }
  useEffect(() => {
    if (!rec) return
    onRecording?.(true)
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setRec(undefined)
      if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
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
      window.removeEventListener('keydown', onKey, true)
      onRecording?.(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec])

  const groups = [...new Set(ACTIONS.map((a) => a.group))]
  return (
    <div className="keys">
      <p className="hint">
        Click a shortcut and press the new keys. Esc cancels, Backspace turns the shortcut off. Ctrl+1 to Ctrl+9 always jump to a tab.
      </p>
      {groups.map((g) => (
        <div key={g}>
          <h3 className="keys-group">{g}</h3>
          {ACTIONS.filter((a) => a.group === g).map((a) => {
            const combo = bindingOf(settings.shortcuts, a.id)
            const others = combo ? clash.get(combo)?.filter((x) => x !== a.id) : undefined
            const changed = settings.shortcuts[a.id] !== undefined
            return (
              <div key={a.id} className="key-row">
                <span className="grow">
                  {a.label}
                  {others?.length ? <div className="bad">Also used by {others.map((x) => ACTIONS.find((y) => y.id === x)?.label).join(', ')}</div> : null}
                  {combo && RESERVED.has(combo) ? <div className="bad">The terminal needs this key; programs in the terminal won't get it.</div> : null}
                </span>
                <button className={'key-btn' + (rec === a.id ? ' rec' : '')} onClick={() => setRec(rec === a.id ? undefined : a.id)}>
                  {rec === a.id ? 'Press keys…' : combo || 'None'}
                </button>
                <button className="icon-btn" title={`Reset to ${a.def || 'none'}`} disabled={!changed} onClick={() => setKey(a.id, undefined)}>
                  <RotateCcw size={13} />
                </button>
              </div>
            )
          })}
        </div>
      ))}
      <div className="modal-actions">
        <button className="btn" disabled={!Object.keys(settings.shortcuts).length} onClick={() => onChange({ shortcuts: {} })}>
          Reset all shortcuts
        </button>
      </div>
    </div>
  )
}

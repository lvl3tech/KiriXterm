import { FolderOpen, Plus, RefreshCw, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BUILTIN_SCHEMES, parseSchemes, type TermScheme } from '@shared/termSchemes'
import type { Settings, ShellProfile } from '@shared/types'
import { setPackSchemes } from '../theme'
import { errText } from './ui'

type Change = (patch: Partial<Settings>) => void

/** A small strip showing a scheme's background, text and 16 colors. */
export function SchemeSwatch({ scheme }: { scheme: TermScheme }) {
  return (
    <span className="scheme-swatch" style={{ background: scheme.background }} title={scheme.name}>
      <b style={{ color: scheme.foreground }}>Aa</b>
      {scheme.ansi.slice(1, 7).map((c, i) => (
        <i key={i} style={{ background: c }} />
      ))}
    </span>
  )
}

/** Color scheme picker for dark and light windows, with import from Windows Terminal. */
export function SchemesPanel({ settings: s, onChange, packSchemes }: { settings: Settings; onChange: Change; packSchemes: TermScheme[] }) {
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean }>()
  const all = [...BUILTIN_SCHEMES, ...packSchemes, ...s.customSchemes]
  const pick = (key: 'termScheme' | 'termSchemeLight', label: string) => {
    const cur = all.find((x) => x.id === s[key]) ?? all[0]
    return (
      <div className="set-row">
        <div className="set-label">
          <span>{label}</span>
        </div>
        <span className="ws-row">
          <SchemeSwatch scheme={cur} />
          <select value={s[key]} onChange={(e) => onChange({ [key]: e.target.value } as Partial<Settings>)}>
            {all.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </span>
      </div>
    )
  }
  const onFile = async (f?: File) => {
    if (!f) return
    try {
      const found = parseSchemes(await f.text())
      if (!found.length) throw new Error('No color schemes found. Windows Terminal schemes need a "name" and colors like "background".')
      const ids = new Set(found.map((x) => x.id))
      onChange({ customSchemes: [...s.customSchemes.filter((x) => !ids.has(x.id)), ...found] })
      setMsg({ text: `Added ${found.length} scheme${found.length === 1 ? '' : 's'}: ${found.map((x) => x.name).join(', ')}.` })
    } catch (e) {
      setMsg({ text: errText(e), bad: true })
    }
  }
  return (
    <div className="set-group">
      <div className="set-group-title">Color schemes</div>
      {pick('termScheme', 'When the window is dark')}
      {pick('termSchemeLight', 'When the window is light')}
      <div className="set-row">
        <div className="set-label">
          <span>Import schemes</span>
          <span className="hint">Choose a Windows Terminal settings.json (or a file with a scheme) and its color schemes are added here.</span>
          {msg && <span className="hint" style={msg.bad ? { color: '#ff453a' } : undefined}>{msg.text}</span>}
        </div>
        <button className="btn small" onClick={() => file.current?.click()}>
          <Upload size={13} /> Choose file…
        </button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ''))} />
      </div>
      {s.customSchemes.map((x) => (
        <div key={x.id} className="set-row">
          <div className="set-label">
            <span>{x.name}</span>
          </div>
          <span className="ws-row">
            <SchemeSwatch scheme={x} />
            <button className="icon-btn" title="Remove" onClick={() => onChange({ customSchemes: s.customSchemes.filter((y) => y.id !== x.id) })}>
              <Trash2 size={13} />
            </button>
          </span>
        </div>
      ))}
    </div>
  )
}

/** Shells found on this PC, plus the user's own profiles. */
export function ProfilesPanel({ settings: s, shells, onChange }: { settings: Settings; shells: ShellProfile[]; onChange: Change }) {
  const mine = s.customProfiles
  const put = (i: number, patch: Partial<ShellProfile>) => onChange({ customProfiles: mine.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  const add = () => onChange({ customProfiles: [...mine, { id: 'custom-' + Date.now().toString(36), name: 'New profile', command: '', args: [] }] })
  const [envText, setEnvText] = useState<Record<string, string>>({})
  const envOf = (p: ShellProfile) => envText[p.id] ?? Object.entries(p.env ?? {}).map(([k, v]) => `${k}=${v}`).join('\n')
  return (
    <>
      <div className="set-group">
        <div className="set-group-title">Found on this PC</div>
        {shells.filter((x) => x.origin !== 'custom').map((x) => (
          <div key={x.id} className="set-row">
            <div className="set-label">
              <span>{x.name}</span>
              <span className="hint">{x.url ? `Opens ${x.url} in your browser (it needs your Microsoft sign-in)` : [x.command, ...x.args].join(' ')}</span>
            </div>
            <span className="muted">{x.origin === 'extension' ? 'Extension' : 'Automatic'}</span>
          </div>
        ))}
      </div>
      <div className="set-group">
        <div className="set-group-title">Your profiles</div>
        <p className="hint" style={{ margin: '0 0 10px' }}>Start any program in a tab, in a folder of your choice. They appear next to the automatic ones in the sidebar, the + menu and the command palette.</p>
        {mine.map((p, i) => (
          <div key={p.id} className="profile-edit">
            <div className="rule-row">
              <input value={p.name} placeholder="Name" onChange={(e) => put(i, { name: e.target.value })} />
              <input value={p.command} placeholder="Program, e.g. C:\\Windows\\System32\\cmd.exe" onChange={(e) => put(i, { command: e.target.value })} />
              <button className="icon-btn" title="Remove profile" onClick={() => onChange({ customProfiles: mine.filter((_, j) => j !== i) })}>
                <Trash2 size={13} />
              </button>
            </div>
            <div className="rule-row">
              <input value={p.args.join(' ')} placeholder="Arguments" onChange={(e) => put(i, { args: e.target.value.split(' ').filter(Boolean) })} />
              <input value={p.cwd ?? ''} placeholder="Start in folder (optional)" onChange={(e) => put(i, { cwd: e.target.value || undefined })} />
            </div>
            <textarea
              rows={2}
              value={envOf(p)}
              placeholder={'Environment variables, one per line: NAME=value'}
              onChange={(e) => {
                setEnvText((t) => ({ ...t, [p.id]: e.target.value }))
                const env: Record<string, string> = {}
                for (const line of e.target.value.split('\n')) {
                  const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim())
                  if (m) env[m[1]] = m[2]
                }
                put(i, { env: Object.keys(env).length ? env : undefined })
              }}
            />
          </div>
        ))}
        <button className="btn small" onClick={add}>
          <Plus size={13} /> Add a profile
        </button>
      </div>
    </>
  )
}

/** Extension packs: JSON files that add color schemes and profiles. */
export function ExtensionsPanel() {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof window.kiri.extensions.list>>>()
  const load = () =>
    window.kiri.extensions.list().then((r) => {
      setInfo(r)
      setPackSchemes(r.packs.flatMap((p) => p.schemes))
    })
  useEffect(() => void load(), [])
  return (
    <div className="set-group">
      <div className="set-group-title">Extension packs</div>
      <div className="set-row">
        <div className="set-label">
          <span>Extensions folder</span>
          <span className="hint">
            Drop a .json file here to add color schemes and shell profiles. Packs hold settings only, never code, and nothing runs until you open one of their profiles. {info?.dir}
          </span>
        </div>
        <span className="ws-row">
          <button className="btn small" onClick={() => window.kiri.extensions.open()}>
            <FolderOpen size={13} /> Open folder
          </button>
          <button className="btn small" onClick={load}>
            <RefreshCw size={13} /> Reload
          </button>
        </span>
      </div>
      {info?.packs.length === 0 && <p className="hint">No packs yet.</p>}
      {info?.packs.map((p) => (
        <div key={p.file} className="set-row">
          <div className="set-label">
            <span>{p.name}</span>
            <span className="hint" style={p.error ? { color: '#ff453a' } : undefined}>
              {p.error ? `Could not read ${p.file}: ${p.error}` : `${p.file} · ${p.schemes.length} color schemes · ${p.profiles.length} profiles`}
            </span>
          </div>
        </div>
      ))}
      <p className="hint">Changes to profiles apply when you reopen Settings or start a new tab; new color schemes show in the lists above after Reload.</p>
    </div>
  )
}

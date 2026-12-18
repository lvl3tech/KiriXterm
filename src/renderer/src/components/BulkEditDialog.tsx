import { Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { BulkImpact, BulkPatch, BulkRequest } from '@shared/bulk'
import { ENCODINGS, type Credential, type Folder, type Host } from '@shared/types'
import { buildTree, folderOptions } from '../tree'
import { errText } from './ui'

type Kind = 'text' | 'number' | 'tri' | 'select'
interface Field {
  key: string
  label: string
  kind: Kind
  group: string
  choices?: [string, string][]
  hostsOnly?: boolean
  /** Only for the folder and host tree settings, not move or tags. */
  placeholder?: string
}

const FIELDS: Field[] = [
  { key: 'username', label: 'Username', kind: 'text', group: 'Login' },
  { key: 'credentialId', label: 'Shared login', kind: 'select', group: 'Login' },
  { key: 'enableCredentialId', label: 'Enable password login', kind: 'select', group: 'Login' },
  { key: 'options.legacySsh', label: 'Older SSH algorithms', kind: 'tri', group: 'Connection' },
  { key: 'options.autoLogin', label: 'Auto login (Telnet, serial)', kind: 'tri', group: 'Connection' },
  { key: 'options.autoReconnect', label: 'Reconnect when dropped', kind: 'tri', group: 'Connection' },
  { key: 'options.keepaliveSec', label: 'Keepalive (seconds)', kind: 'number', group: 'Connection' },
  { key: 'options.connectTimeoutSec', label: 'Connection timeout (seconds)', kind: 'number', group: 'Connection' },
  { key: 'options.terminalType', label: 'Terminal type', kind: 'text', group: 'Connection', placeholder: 'xterm-256color' },
  { key: 'options.proxy', label: 'Proxy', kind: 'text', group: 'Connection', placeholder: 'socks5://host:1080' },
  { key: 'options.encoding', label: 'Character set', kind: 'select', group: 'Connection', choices: ENCODINGS.map((e) => [e.id, e.label]) },
  { key: 'options.backspace', label: 'Backspace sends', kind: 'select', group: 'Connection', choices: [['del', 'DEL (^?)'], ['ctrl-h', 'Ctrl+H (^H)']] },
  { key: 'options.fontFamily', label: 'Font', kind: 'text', group: 'Terminal look' },
  { key: 'options.fontSize', label: 'Font size', kind: 'number', group: 'Terminal look' },
  { key: 'options.cursorStyle', label: 'Cursor', kind: 'select', group: 'Terminal look', choices: [['bar', 'Bar'], ['block', 'Block'], ['underline', 'Underline']] },
  { key: 'options.scrollback', label: 'Scrollback (lines)', kind: 'number', group: 'Terminal look' },
  {
    key: 'options.highlightSets',
    label: 'Keyword highlighting',
    kind: 'select',
    group: 'Terminal look',
    choices: [['aruba,common', 'Aruba'], ['cisco,common', 'Cisco'], ['aruba,cisco,common', 'Aruba and Cisco'], ['common', 'General words only'], ['none', 'Off']]
  },
  { key: 'options.logAuto', label: 'Log sessions automatically', kind: 'tri', group: 'Logging and pasting' },
  { key: 'options.logDir', label: 'Log folder', kind: 'text', group: 'Logging and pasting' },
  { key: 'options.pasteLineDelayMs', label: 'Paste pause per line (ms)', kind: 'number', group: 'Logging and pasting' },
  { key: 'options.pasteCharDelayMs', label: 'Paste pause per character (ms)', kind: 'number', group: 'Logging and pasting' }
]

/** Turns the form's changed fields into a patch. An empty value means "clear it, inherit again". */
export function buildPatch(changes: Record<string, unknown>): BulkPatch {
  const patch: BulkPatch = {}
  const options: Record<string, unknown> = {}
  const empty = (v: unknown) => v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))
  for (const [key, raw] of Object.entries(changes)) {
    const v = empty(raw) ? null : raw
    if (key.startsWith('options.')) {
      const name = key.slice(8)
      options[name] = name === 'highlightSets' && v !== null ? (v === 'none' ? [] : String(v).split(',')) : v
    } else if (key === 'addTags' || key === 'removeTags') {
      const list = String(raw ?? '').split(',').map((t) => t.trim()).filter(Boolean)
      if (list.length) patch[key] = list
    } else if (key === 'favorite') patch.favorite = raw === 'on'
    else if (key === 'moveTo') patch.moveTo = raw === '' || raw === '__top' ? null : String(raw)
    else if (key === 'color') patch.color = v as string | null
    else (patch as Record<string, unknown>)[key] = v
  }
  // A "tri" field set to on/off is a boolean.
  for (const f of FIELDS) {
    if (f.kind === 'tri' && f.key.startsWith('options.') && f.key.slice(8) in options && options[f.key.slice(8)] !== null) options[f.key.slice(8)] = options[f.key.slice(8)] === 'on'
  }
  if (Object.keys(options).length) patch.options = options as BulkPatch['options']
  return patch
}

const COLORS = ['#ff8fa3', '#ffc46b', '#7ee2a8', '#6fc3ff', '#b9a6ff', '#ff9f6b', '#5fe0d0', '#f39ce6']

export function BulkEditDialog({
  hostIds,
  folderIds,
  hosts,
  folders,
  credentials,
  focusMove,
  onClose,
  onDone
}: {
  hostIds: string[]
  folderIds: string[]
  hosts: Host[]
  folders: Folder[]
  credentials: Credential[]
  focusMove?: boolean
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const k = window.kiri
  const [changes, setChanges] = useState<Record<string, unknown>>(focusMove ? { moveTo: '__top' } : {})
  const [mode, setMode] = useState<BulkRequest['folderMode']>('defaults')
  const [impact, setImpact] = useState<BulkImpact>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const tree = useMemo(() => buildTree(folders, hosts, 'name'), [folders, hosts])
  const where = useMemo(() => folderOptions(tree), [tree])
  const patch = useMemo(() => buildPatch(changes), [changes])
  const req: BulkRequest = { hostIds, folderIds, patch, folderMode: mode }
  const changed = Object.keys(changes).length
  const hasFolders = folderIds.length > 0
  const hasHosts = hostIds.length > 0

  useEffect(() => {
    if (!changed) return setImpact(undefined)
    const t = setTimeout(() => k.bulk.impact(req).then(setImpact, () => undefined), 150)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(req)])

  const setC = (key: string, v: unknown) => setChanges((c) => ({ ...c, [key]: v }))
  const unsetC = (key: string) => setChanges((c) => (({ [key]: _x, ...rest }) => rest)(c))

  const control = (f: Field, value: unknown): ReactNode => {
    const common = { disabled: false }
    if (f.kind === 'text') return <input {...common} value={String(value ?? '')} placeholder={f.placeholder ?? 'Empty puts it back to inherited'} onChange={(e) => setC(f.key, e.target.value)} />
    if (f.kind === 'number') return <input {...common} type="number" value={value === undefined ? '' : String(value)} placeholder="Empty puts it back to inherited" onChange={(e) => setC(f.key, e.target.value === '' ? '' : Number(e.target.value))} />
    if (f.kind === 'tri')
      return (
        <select value={String(value ?? '')} onChange={(e) => setC(f.key, e.target.value)}>
          <option value="">Back to inherited</option>
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
      )
    const choices: [string, string][] =
      f.choices ?? (f.key === 'credentialId' || f.key === 'enableCredentialId' ? credentials.map((c) => [c.id, c.name] as [string, string]) : [])
    return (
      <select value={String(value ?? '')} onChange={(e) => setC(f.key, e.target.value)}>
        <option value="">Back to inherited</option>
        {choices.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    )
  }

  const row = (f: Field) => {
    const on = f.key in changes
    return (
      <div key={f.key} className={'bulk-row' + (on ? ' on' : '')}>
        <label className="check">
          <input type="checkbox" checked={on} onChange={(e) => (e.target.checked ? setC(f.key, '') : unsetC(f.key))} /> {f.label}
        </label>
        {on && control(f, changes[f.key])}
      </div>
    )
  }

  const groups = [...new Set(FIELDS.map((f) => f.group))]
  const title =
    hostIds.length + folderIds.length === 1
      ? `“${(hosts.find((h) => h.id === hostIds[0]) ?? folders.find((f) => f.id === folderIds[0]))?.name}”`
      : `${[hostIds.length && `${hostIds.length} host${hostIds.length === 1 ? '' : 's'}`, folderIds.length && `${folderIds.length} folder${folderIds.length === 1 ? '' : 's'}`].filter(Boolean).join(' and ')}`

  async function save() {
    setBusy(true)
    setError(undefined)
    try {
      const r = await k.bulk.apply(req)
      onDone(`Changed ${r.hosts} host${r.hosts === 1 ? '' : 's'} and ${r.folders} folder${r.folders === 1 ? '' : 's'}.`)
    } catch (e) {
      setError(errText(e))
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal bulk-modal" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Edit settings for {title}</h2>
        <p className="hint">Tick what you want to change. Anything you leave unticked stays as it is.</p>

        {hasFolders && (
          <div className="choices">
            <label className={'choice' + (mode === 'defaults' ? ' sel' : '')}>
              <input type="radio" checked={mode === 'defaults'} onChange={() => setMode('defaults')} />
              <span>
                Set as the folder’s default
                <span className="hint">Hosts and folders inside follow it unless they have a value of their own.</span>
              </span>
            </label>
            <label className={'choice' + (mode === 'everything' ? ' sel' : '')}>
              <input type="radio" checked={mode === 'everything'} onChange={() => setMode('everything')} />
              <span>
                Apply to everything inside
                <span className="hint">Also removes those values from every folder and host inside, so all of them follow it.</span>
              </span>
            </label>
          </div>
        )}

        <div className="bulk-fields">
          {groups.map((g) => (
            <details key={g} open={g === 'Login' || FIELDS.some((f) => f.group === g && f.key in changes) || undefined}>
              <summary>{g}</summary>
              {FIELDS.filter((f) => f.group === g).map(row)}
            </details>
          ))}
          <details open={focusMove || ['color', 'addTags', 'removeTags', 'favorite', 'moveTo'].some((x) => x in changes) || undefined}>
            <summary>Organize</summary>
            <div className={'bulk-row' + ('color' in changes ? ' on' : '')}>
              <label className="check">
                <input type="checkbox" checked={'color' in changes} onChange={(e) => (e.target.checked ? setC('color', COLORS[0]) : unsetC('color'))} /> Color
              </label>
              {'color' in changes && (
                <div className="colors">
                  {COLORS.map((c) => (
                    <button key={c} className={changes.color === c ? 'sel' : ''} style={{ background: c }} onClick={() => setC('color', c)} title={c} />
                  ))}
                  <button onClick={() => setC('color', '')} title="Back to the automatic color">Auto</button>
                </div>
              )}
            </div>
            {(hasHosts || (hasFolders && mode === 'everything')) && (
              <>
                <div className={'bulk-row' + ('addTags' in changes ? ' on' : '')}>
                  <label className="check">
                    <input type="checkbox" checked={'addTags' in changes} onChange={(e) => (e.target.checked ? setC('addTags', '') : unsetC('addTags'))} /> Add tags
                  </label>
                  {'addTags' in changes && <input value={String(changes.addTags)} placeholder="core, lab" onChange={(e) => setC('addTags', e.target.value)} />}
                </div>
                <div className={'bulk-row' + ('removeTags' in changes ? ' on' : '')}>
                  <label className="check">
                    <input type="checkbox" checked={'removeTags' in changes} onChange={(e) => (e.target.checked ? setC('removeTags', '') : unsetC('removeTags'))} /> Remove tags
                  </label>
                  {'removeTags' in changes && <input value={String(changes.removeTags)} placeholder="old, temp" onChange={(e) => setC('removeTags', e.target.value)} />}
                </div>
                <div className={'bulk-row' + ('favorite' in changes ? ' on' : '')}>
                  <label className="check">
                    <input type="checkbox" checked={'favorite' in changes} onChange={(e) => (e.target.checked ? setC('favorite', 'on') : unsetC('favorite'))} /> Favorite
                  </label>
                  {'favorite' in changes && (
                    <select value={String(changes.favorite)} onChange={(e) => setC('favorite', e.target.value)}>
                      <option value="on">Add to favorites</option>
                      <option value="off">Remove from favorites</option>
                    </select>
                  )}
                </div>
              </>
            )}
            <div className={'bulk-row' + ('moveTo' in changes ? ' on' : '')}>
              <label className="check">
                <input type="checkbox" checked={'moveTo' in changes} onChange={(e) => (e.target.checked ? setC('moveTo', '__top') : unsetC('moveTo'))} /> Move to folder
              </label>
              {'moveTo' in changes && (
                <select value={String(changes.moveTo)} onChange={(e) => setC('moveTo', e.target.value)}>
                  <option value="__top">Top level</option>
                  {where.filter((w) => !folderIds.includes(w.id)).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </details>
        </div>

        {impact && (
          <p className="hint bulk-impact">
            Will change {impact.hosts} host{impact.hosts === 1 ? '' : 's'} and {impact.folders} folder{impact.folders === 1 ? '' : 's'}.
            {impact.overridden > 0 && ` ${impact.overridden} of them below the folders have their own value for these settings and will follow the folder instead.`}
          </p>
        )}
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!changed || busy} onClick={save}>
            {busy ? <Loader2 size={14} className="spin" /> : null} Apply
          </button>
        </div>
      </div>
    </div>
  )
}

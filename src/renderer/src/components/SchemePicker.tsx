import { useState } from 'react'
import { allSchemes } from '../theme'
import { SchemeSwatch } from './SettingsExtras'
import type { TermScheme } from '@shared/termSchemes'

export type SchemeScope = 'session' | 'host' | 'folder' | 'all'

/**
 * Pick a color scheme from a list, with a live preview in the terminal behind the dialog, and say where it applies:
 * this tab only, this host, the host's folder (a prod tint, say), or everywhere.
 */
export function SchemePicker({
  current,
  hostName,
  folderName,
  custom,
  onPreview,
  onApply,
  onClose
}: {
  /** The scheme in use now (id), or undefined when it comes from Settings. */
  current?: string
  hostName?: string
  folderName?: string
  custom: TermScheme[]
  onPreview: (id: string | undefined) => void
  onApply: (scope: SchemeScope, id: string | undefined) => void
  onClose: () => void
}) {
  const all = allSchemes(custom)
  const [picked, setPicked] = useState<string | undefined>(current)
  const [scope, setScope] = useState<SchemeScope>(hostName ? 'host' : 'session')
  const choose = (id: string | undefined) => {
    setPicked(id)
    onPreview(id)
  }
  const close = () => {
    onPreview(undefined)
    onClose()
  }
  return (
    <div className="modal-backdrop" onMouseDown={close} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div className="modal scheme-picker" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Color scheme">
        <h3>Color scheme</h3>
        <span className="hint">Click one to preview it in the terminal behind this window.</span>
        <div className="scheme-list" role="listbox">
          {(scope === 'host' || scope === 'folder') && (
            <button role="option" aria-selected={!picked} className={'scheme-item' + (!picked ? ' on' : '')} onClick={() => choose(undefined)}>
              <span>Use the default</span>
            </button>
          )}
          {all.map((x) => (
            <button key={x.id} role="option" aria-selected={picked === x.id} className={'scheme-item' + (picked === x.id ? ' on' : '')} onClick={() => choose(x.id)}>
              <SchemeSwatch scheme={x} />
              <span>{x.name}</span>
            </button>
          ))}
        </div>
        <label>
          Apply to
          <select value={scope} onChange={(e) => setScope(e.target.value as SchemeScope)}>
            <option value="session">This tab only (until it closes)</option>
            {hostName && <option value="host">{`This host: ${hostName}`}</option>}
            {folderName && <option value="folder">{`Every host in the folder: ${folderName}`}</option>}
            <option value="all">Everywhere (Settings)</option>
          </select>
        </label>
        <div className="modal-actions">
          <span className="spacer" />
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={!picked && scope !== 'host' && scope !== 'folder'} onClick={() => onApply(scope, picked)}>
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}

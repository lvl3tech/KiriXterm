import { useState } from 'react'
import type { AuthMethod, Host } from '@shared/types'

const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ffd60a', '#8e8e93']

export function HostEditor({ host, onSave, onClose }: { host?: Host; onSave: (h: Host, pw?: string) => void; onClose: () => void }) {
  const [h, setH] = useState<Host>(host ?? { id: '', name: '', protocol: 'ssh', port: 22, auth: 'password' })
  const [pw, setPw] = useState<string>()
  const set = <K extends keyof Host>(k: K, v: Host[K]) => setH((x) => ({ ...x, [k]: v }))
  const valid = h.name.trim() && h.host?.trim()

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onSave(h, pw || undefined)
        }}
      >
        <h2>{host ? 'Edit host' : 'New host'}</h2>
        <label>
          Name
          <input autoFocus value={h.name} onChange={(e) => set('name', e.target.value)} placeholder="Production web" />
        </label>
        <div className="grid2">
          <label>
            Address
            <input value={h.host ?? ''} onChange={(e) => set('host', e.target.value)} placeholder="10.0.0.5 or example.com" />
          </label>
          <label className="narrow">
            Port
            <input type="number" value={h.port ?? 22} onChange={(e) => set('port', Number(e.target.value))} />
          </label>
        </div>
        <div className="grid2">
          <label>
            Username
            <input value={h.username ?? ''} onChange={(e) => set('username', e.target.value)} placeholder="root" />
          </label>
          <label>
            Group
            <input value={h.group ?? ''} onChange={(e) => set('group', e.target.value || undefined)} placeholder="Hosts" />
          </label>
        </div>
        <label>
          Authentication
          <select value={h.auth ?? 'password'} onChange={(e) => set('auth', e.target.value as AuthMethod)}>
            <option value="password">Password</option>
            <option value="key">Private key</option>
            <option value="agent">SSH agent (Windows OpenSSH / Pageant)</option>
            <option value="interactive">Keyboard-interactive</option>
          </select>
        </label>
        {h.auth === 'key' && (
          <label>
            Key file
            <input value={h.keyPath ?? ''} onChange={(e) => set('keyPath', e.target.value)} placeholder="C:\Users\you\.ssh\id_ed25519" />
          </label>
        )}
        {h.auth === 'password' && (
          <label>
            Password {h.hasSavedPassword && <span className="muted">(saved, leave blank to keep)</span>}
            <input type="password" value={pw ?? ''} onChange={(e) => setPw(e.target.value)} placeholder="Ask every time" />
            <span className="hint">Stored encrypted with Windows DPAPI.</span>
          </label>
        )}
        <div className="colors">
          {COLORS.map((c) => (
            <button type="button" key={c} className={h.color === c ? 'sel' : ''} style={{ background: c }} onClick={() => set('color', c)} />
          ))}
        </div>
        <div className="modal-actions">
          {h.hasSavedPassword && (
            <button type="button" className="btn ghost danger" onClick={() => onSave(h, '')}>
              Forget password
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!valid}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}

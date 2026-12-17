import { useMemo, useState } from 'react'
import type { AuthMethod, Credential, Folder, Host } from '@shared/types'
import { buildTree, folderOptions } from '../tree'

export const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ffd60a', '#8e8e93']

interface Props {
  host?: Host
  /** For a new host: the folder it starts in. */
  folderId?: string
  folders: Folder[]
  credentials: Credential[]
  onSave: (h: Host, pw?: string) => void
  onClose: () => void
}

export function HostEditor({ host, folderId, folders, credentials, onSave, onClose }: Props) {
  const [h, setH] = useState<Host>(host ?? { id: '', name: '', protocol: 'ssh', port: 22, auth: 'password', folderId })
  const [pw, setPw] = useState<string>()
  const set = <K extends keyof Host>(k: K, v: Host[K]) => setH((x) => ({ ...x, [k]: v }))
  const valid = h.name.trim() && h.host?.trim()
  const options = useMemo(() => folderOptions(buildTree(folders, [], 'name')), [folders])
  const cred = credentials.find((c) => c.id === h.credentialId)

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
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
        <label>
          Folder
          <select value={h.folderId ?? ''} onChange={(e) => set('folderId', e.target.value || undefined)}>
            <option value="">(Top level)</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Login
          <select value={h.credentialId ?? ''} onChange={(e) => set('credentialId', e.target.value || undefined)}>
            <option value="">This host's own username and password</option>
            {credentials.map((c) => (
              <option key={c.id} value={c.id}>
                Shared credential: {c.name}
                {c.username ? ` (${c.username})` : ''}
              </option>
            ))}
          </select>
          <span className="hint">Shared credentials are managed in Settings › Credentials and can be used by many hosts.</span>
        </label>

        {cred ? (
          <div className="info-box">
            Signs in as <b>{cred.username || h.username || 'the default user'}</b> with the {cred.kind === 'key' ? 'key file' : 'password'} saved in “{cred.name}”.
          </div>
        ) : (
          <>
            <div className="grid2">
              <label>
                Username
                <input value={h.username ?? ''} onChange={(e) => set('username', e.target.value || undefined)} placeholder="root" />
              </label>
              <label>
                Authentication
                <select value={h.auth ?? 'password'} onChange={(e) => set('auth', e.target.value as AuthMethod)}>
                  <option value="password">Password</option>
                  <option value="key">Private key</option>
                  <option value="agent">SSH agent (Windows OpenSSH / Pageant)</option>
                  <option value="interactive">Keyboard-interactive</option>
                </select>
              </label>
            </div>
            {h.auth === 'key' && (
              <label>
                Key file
                <input value={h.keyPath ?? ''} onChange={(e) => set('keyPath', e.target.value)} placeholder="C:\Users\you\.ssh\id_ed25519" />
              </label>
            )}
            {(h.auth ?? 'password') === 'password' && (
              <label>
                Password {h.hasSavedPassword && <span className="muted">(saved, leave blank to keep)</span>}
                <input type="password" value={pw ?? ''} onChange={(e) => setPw(e.target.value)} placeholder={h.hasSavedPassword ? '••••••••' : 'Ask when connecting'} />
                <span className="hint">Saved passwords are encrypted with Windows DPAPI and only readable by your Windows account.</span>
              </label>
            )}
            {h.neverSavePassword && (
              <label className="check">
                <input type="checkbox" checked={false} onChange={() => set('neverSavePassword', false)} />
                Offer to save the password again (currently “Never for this host”)
              </label>
            )}
          </>
        )}
        <div className="colors">
          {COLORS.map((c) => (
            <button type="button" key={c} className={h.color === c ? 'sel' : ''} style={{ background: c }} onClick={() => set('color', h.color === c ? undefined : c)} />
          ))}
        </div>
        <div className="modal-actions">
          {h.hasSavedPassword && !cred && (
            <button type="button" className="btn ghost danger" onClick={() => onSave(h, '')}>
              Forget saved password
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

/** Name, color, place and login defaults for a folder. */
export function FolderEditor({
  folder,
  parentId,
  folders,
  credentials,
  onSave,
  onClose
}: {
  folder?: Folder
  parentId?: string
  folders: Folder[]
  credentials: Credential[]
  onSave: (f: Folder) => void
  onClose: () => void
}) {
  const [f, setF] = useState<Folder>(folder ?? { id: '', name: '', parentId })
  const options = useMemo(() => {
    // A folder can't move inside itself.
    const banned = new Set<string>()
    if (f.id) {
      banned.add(f.id)
      let grew = true
      while (grew) {
        grew = false
        for (const x of folders)
          if (x.parentId && banned.has(x.parentId) && !banned.has(x.id)) {
            banned.add(x.id)
            grew = true
          }
      }
    }
    return folderOptions(buildTree(folders, [], 'name')).filter((o) => !banned.has(o.id))
  }, [folders, f.id])
  const defaults = f.defaults ?? {}

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={(e) => {
          e.preventDefault()
          if (f.name.trim()) onSave(f)
        }}
      >
        <h2>{folder ? 'Edit folder' : 'New folder'}</h2>
        <label>
          Name
          <input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Production" />
        </label>
        <label>
          Inside
          <select value={f.parentId ?? ''} onChange={(e) => setF({ ...f, parentId: e.target.value || undefined })}>
            <option value="">(Top level)</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <div className="section-title">Defaults for hosts in this folder</div>
        <div className="grid2">
          <label>
            Username
            <input value={defaults.username ?? ''} onChange={(e) => setF({ ...f, defaults: { ...defaults, username: e.target.value || undefined } })} placeholder="Inherited" />
          </label>
          <label>
            Credential
            <select value={defaults.credentialId ?? ''} onChange={(e) => setF({ ...f, defaults: { ...defaults, credentialId: e.target.value || undefined } })}>
              <option value="">None</option>
              {credentials.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <span className="hint">Hosts (and subfolders) without their own username or credential use these.</span>
        <div className="colors">
          {COLORS.map((c) => (
            <button type="button" key={c} className={f.color === c ? 'sel' : ''} style={{ background: c }} onClick={() => setF({ ...f, color: f.color === c ? undefined : c })} />
          ))}
        </div>
        <div className="modal-actions">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!f.name.trim()}>
            Save
          </button>
        </div>
      </form>
    </div>
  )
}

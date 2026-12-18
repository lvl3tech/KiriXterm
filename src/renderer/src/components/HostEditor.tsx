import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_SERIAL, type AuthMethod, type Credential, type Folder, type Host, type Parity, type SerialOptions } from '@shared/types'
import { buildTree, folderOptions } from '../tree'
import { JumpHostsField, LoginScriptField } from './ConnectExtras'
import { HostOptionsEditor } from './HostOptionsEditor'
import { errText } from './ui'

const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400]
const DEFAULT_PORT: Partial<Record<Host['protocol'], number>> = { ssh: 22, telnet: 23 }

export const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ffd60a', '#8e8e93']

interface Props {
  host?: Host
  /** For a new host: the folder it starts in. */
  folderId?: string
  folders: Folder[]
  credentials: Credential[]
  /** All saved hosts, for picking jump hosts. */
  hosts?: Host[]
  onSave: (h: Host, pw?: string) => void
  onClose: () => void
}

export function HostEditor({ host, folderId, folders, credentials, hosts = [], onSave, onClose }: Props) {
  const [h, setH] = useState<Host>(host ?? { id: '', name: '', protocol: 'ssh', port: 22, auth: 'password', folderId })
  const [pw, setPw] = useState<string>()
  const set = <K extends keyof Host>(k: K, v: Host[K]) => setH((x) => ({ ...x, [k]: v }))
  const valid = h.name.trim() && h.host?.trim() &&
    (h.protocol !== 'ssh' || !h.hostKeyFingerprint || /^SHA256:[A-Za-z0-9+/]{43}$/.test(h.hostKeyFingerprint))
  const options = useMemo(() => folderOptions(buildTree(folders, [], 'name')), [folders])
  const cred = credentials.find((c) => c.id === h.credentialId)
  const isSsh = h.protocol === 'ssh'
  const isSerial = h.protocol === 'serial'
  const network = h.protocol === 'ssh' || h.protocol === 'telnet' || h.protocol === 'serial'
  const serial: SerialOptions = { ...DEFAULT_SERIAL, ...h.serial }
  const setSerial = (p: Partial<SerialOptions>) => set('serial', { ...serial, ...p })
  const [ports, setPorts] = useState<{ path: string; label: string }[]>([])
  const [portsError, setPortsError] = useState<string>()
  const loadPorts = () =>
    window.kiri.serial
      .ports()
      .then((p) => {
        setPorts(p)
        setPortsError(undefined)
      })
      .catch((e: Error) => setPortsError(errText(e)))
  useEffect(() => {
    if (isSerial) loadPorts()
  }, [isSerial])
  const setProtocol = (p: Host['protocol']) =>
    setH((x) => ({
      ...x,
      protocol: p,
      // Keep a custom port; swap the standard one.
      port: p === 'serial' ? undefined : !x.port || x.port === DEFAULT_PORT[x.protocol] ? DEFAULT_PORT[p] : x.port,
      serial: p === 'serial' ? { ...DEFAULT_SERIAL, ...x.serial } : x.serial,
      // A COM port isn't an address and the other way round.
      host: (p === 'serial') !== (x.protocol === 'serial') ? '' : x.host
    }))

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
        <h2>{host ? 'Edit saved session' : 'New connection'}</h2>
        <label>
          Name
          <input autoFocus value={h.name} onChange={(e) => set('name', e.target.value)} placeholder="Production web" />
        </label>
        {h.protocol !== 'local' && (
          <div className="segmented">
            {(['ssh', 'telnet', 'serial'] as const).map((p) => (
              <button type="button" key={p} className={h.protocol === p ? 'on' : ''} onClick={() => setProtocol(p)}>
                {p === 'ssh' ? 'SSH' : p === 'telnet' ? 'Telnet' : 'Serial console'}
              </button>
            ))}
          </div>
        )}
        {!network && h.protocol !== 'local' && (
          <div className="info-box">{h.protocol.toUpperCase()} connections aren't supported yet. Switch to SSH, Telnet or Serial to use this host now.</div>
        )}
        {isSsh && (
          <label>
            Host key fingerprint (optional)
            <input value={h.hostKeyFingerprint ?? ''} onChange={(e) => set('hostKeyFingerprint', e.target.value.trim() || undefined)} placeholder="SHA256:…" spellCheck={false} />
            <span className="hint">Use a fingerprint from your server administrator to pin the host key.</span>
          </label>
        )}
        {h.protocol === 'telnet' && <div className="info-box">Telnet isn't encrypted: passwords cross the network in plain text. Use it for lab gear and devices without SSH.</div>}
        {isSerial ? (
          <>
            <label>
              COM port
              <span className="num">
                <input list="kiri-com-ports" value={h.host ?? ''} onChange={(e) => set('host', e.target.value.trim())} placeholder="COM3" />
                <button type="button" className="btn small" onClick={loadPorts}>
                  Refresh
                </button>
              </span>
              <datalist id="kiri-com-ports">
                {ports.map((p) => (
                  <option key={p.path} value={p.path}>
                    {p.label}
                  </option>
                ))}
              </datalist>
              <span className="hint">
                {portsError
                  ? `Couldn't list ports: ${portsError}`
                  : ports.length
                    ? 'Found: ' + ports.map((p) => p.label).join(', ')
                    : 'No COM ports found. Plug in the console cable and press Refresh.'}
              </span>
            </label>
            <div className="grid3">
              <label>
                Speed (baud)
                <select value={serial.baudRate} onChange={(e) => setSerial({ baudRate: Number(e.target.value) })}>
                  {[...new Set([...BAUDS, serial.baudRate])].sort((a, b) => a - b).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Data bits
                <select value={serial.dataBits} onChange={(e) => setSerial({ dataBits: Number(e.target.value) as SerialOptions['dataBits'] })}>
                  {[8, 7, 6, 5].map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Parity
                <select value={serial.parity} onChange={(e) => setSerial({ parity: e.target.value as Parity })}>
                  {['none', 'even', 'odd', 'mark', 'space'].map((p) => (
                    <option key={p} value={p}>
                      {p[0].toUpperCase() + p.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Stop bits
                <select value={serial.stopBits} onChange={(e) => setSerial({ stopBits: Number(e.target.value) as SerialOptions['stopBits'] })}>
                  {[1, 1.5, 2].map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Flow control
                <select value={serial.flowControl} onChange={(e) => setSerial({ flowControl: e.target.value as SerialOptions['flowControl'] })}>
                  <option value="none">None</option>
                  <option value="rtscts">Hardware (RTS/CTS)</option>
                  <option value="xonxoff">Software (XON/XOFF)</option>
                </select>
              </label>
            </div>
            <span className="hint">Cisco and Aruba consoles use 9600 baud, 8 data bits, no parity, 1 stop bit, no flow control (9600 8N1). Newer Aruba CX switches use 115200.</span>
          </>
        ) : (
          h.protocol !== 'local' && (
            <div className="grid2">
              <label>
                Address
                <input value={h.host ?? ''} onChange={(e) => set('host', e.target.value)} placeholder="10.0.0.5 or example.com" />
              </label>
              <label className="narrow">
                Port
                <input type="number" value={h.port ?? DEFAULT_PORT[h.protocol] ?? 22} onChange={(e) => set('port', Number(e.target.value))} />
              </label>
            </div>
          )
        )}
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
              {isSsh && <label>
                Authentication
                <select value={h.auth ?? 'password'} onChange={(e) => set('auth', e.target.value as AuthMethod)}>
                  <option value="password">Password</option>
                  <option value="key">Private key</option>
                  <option value="agent">SSH agent (Windows OpenSSH / Pageant)</option>
                  <option value="interactive">Keyboard-interactive</option>
                </select>
              </label>}
            </div>
            {isSsh && h.auth === 'key' && (
              <label>
                Key file
                <input value={h.keyPath ?? ''} onChange={(e) => set('keyPath', e.target.value)} placeholder="C:\Users\you\.ssh\id_ed25519" />
              </label>
            )}
            {(!isSsh || (h.auth ?? 'password') === 'password') && (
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
        {network && (
          <label>
            Enable password
            <select value={h.enableCredentialId ?? ''} onChange={(e) => set('enableCredentialId', e.target.value || undefined)}>
              <option value="">{h.folderId ? 'From the folder, if it has one' : 'None'}</option>
              {credentials
                .filter((c) => c.kind === 'password')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <span className="hint">Press Ctrl+Shift+E in the tab to type it after “enable”. Add one in Settings › Credentials (the username can be left empty).</span>
          </label>
        )}
        {isSsh && (
          <JumpHostsField
            value={h.jumpHostIds}
            onChange={(v) => set('jumpHostIds', v)}
            hosts={hosts}
            selfId={h.id}
            inheritedHint={h.jumpHost ? `Imported: ${h.jumpHost}. Pick saved hosts here to use their saved logins instead.` : 'None, unless the folder sets some. Use them to reach devices behind a bastion.'}
          />
        )}
        {network && <LoginScriptField value={h.loginScript} onChange={(v) => set('loginScript', v)} placeholderHint="Empty uses the folder's script, if any." />}
        <label className="field">
          <span className="field-label">Notes</span>
          <textarea className="notes-field" value={h.notes ?? ''} placeholder="Rack and port, circuit IDs, who to call, quirks…" onChange={(e) => set('notes', e.target.value || undefined)} />
        </label>
        {network && <HostOptionsEditor value={h.options} onChange={(o) => set('options', o)} />}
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
  hosts = [],
  onSave,
  onClose
}: {
  folder?: Folder
  parentId?: string
  folders: Folder[]
  credentials: Credential[]
  hosts?: Host[]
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
        <label>
          Enable password
          <select value={defaults.enableCredentialId ?? ''} onChange={(e) => setF({ ...f, defaults: { ...defaults, enableCredentialId: e.target.value || undefined } })}>
            <option value="">None</option>
            {credentials
              .filter((c) => c.kind === 'password')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <span className="hint">Hosts (and subfolders) without their own username, credential or enable password use these.</span>
        <JumpHostsField
          value={defaults.jumpHostIds}
          onChange={(v) => setF({ ...f, defaults: { ...defaults, jumpHostIds: v } })}
          hosts={hosts}
          inheritedHint="None. SSH hosts in this folder that pick no jump hosts of their own would go through these."
        />
        <LoginScriptField
          value={defaults.loginScript}
          onChange={(v) => setF({ ...f, defaults: { ...defaults, loginScript: v } })}
          placeholderHint="Hosts with their own script use theirs instead."
        />
        <HostOptionsEditor value={defaults.options} onChange={(o) => setF({ ...f, defaults: { ...defaults, options: o } })} />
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

import { CheckCircle2, FolderOpen, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ExportFormat, ExportScope } from '@shared/types'
import { errText } from './ui'

const FORMATS: { value: ExportFormat; label: string; hint: string }[] = [
  {
    value: 'kirixterm',
    label: 'KiriXshell file (.kirixshell)',
    hint: 'Imports back into KiriXshell on any PC with folders and shared credentials. Can include passwords.'
  },
  { value: 'mobaxterm', label: 'MobaXterm (.mxtsessions)', hint: 'For MobaXterm: Sessions › Import sessions from file. SSH, SFTP and Telnet hosts.' },
  { value: 'openssh', label: 'OpenSSH config', hint: 'For ssh, VS Code Remote-SSH and most other tools. SSH hosts only.' },
  { value: 'csv', label: 'CSV spreadsheet', hint: 'A list for Excel or Google Sheets. Never includes passwords.' }
]

export function ExportDialog({ scope, onClose }: { scope: ExportScope; onClose: () => void }) {
  const k = window.kiri
  const [info, setInfo] = useState<{ label: string; hosts: number; withPasswords: number }>()
  const [format, setFormat] = useState<ExportFormat>('kirixterm')
  const [withPw, setWithPw] = useState(false)
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<{ path: string; count: number; skipped: string[] }>()

  useEffect(() => {
    k.export.preview(scope).then(setInfo)
  }, [scope, k])

  const passwords = format === 'kirixterm' && withPw
  const passProblem = !passwords ? undefined : pass.length < 8 ? 'At least 8 characters.' : pass !== pass2 ? "The two passphrases don't match." : undefined

  async function run() {
    setError(undefined)
    setBusy(true)
    try {
      const r = await k.export.run(scope, format, passwords ? pass : undefined)
      if (r) setDone(r)
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const what = scope.kind === 'all' ? 'all hosts' : `“${info?.label ?? '…'}”`
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Export {what}</h2>
        {!info ? (
          <Loader2 className="spin" />
        ) : done ? (
          <>
            <p className="ok-text">
              <CheckCircle2 size={14} className="ok" /> Exported {done.count} host{done.count === 1 ? '' : 's'}.
            </p>
            <div className="info-box path-box">{done.path}</div>
            {done.skipped.length > 0 && (
              <p className="hint">
                Left out because this format can't hold them: {done.skipped.slice(0, 6).join(', ')}
                {done.skipped.length > 6 ? ` and ${done.skipped.length - 6} more` : ''}.
              </p>
            )}
            <div className="modal-actions">
              <button className="btn" onClick={() => k.export.reveal(done.path)}>
                <FolderOpen size={14} /> Show in folder
              </button>
              <span className="spacer" />
              <button className="btn primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="muted">
              {info.hosts} host{info.hosts === 1 ? '' : 's'}
              {scope.kind === 'folder' ? ', including every folder inside' : ''}.
            </p>
            <div className="choices">
              {FORMATS.map((f) => (
                <label key={f.value} className={'choice' + (format === f.value ? ' sel' : '')}>
                  <input type="radio" name="fmt" checked={format === f.value} onChange={() => setFormat(f.value)} />
                  <span>
                    {f.label}
                    <span className="hint">{f.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {format === 'kirixterm' && info.withPasswords > 0 && (
              <>
                <label className="check">
                  <input type="checkbox" checked={withPw} onChange={(e) => setWithPw(e.target.checked)} />
                  Include saved passwords ({info.withPasswords} host{info.withPasswords === 1 ? '' : 's'})
                </label>
                {withPw && (
                  <>
                    <label>
                      Passphrase to protect them
                      <input type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} />
                    </label>
                    <label>
                      Same passphrase again
                      <input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} />
                    </label>
                    <p className="hint">
                      Passwords are encrypted in the file with this passphrase (AES-256). Whoever imports the file needs it. Nobody can
                      recover it if it's forgotten; the file still imports, just without passwords.
                    </p>
                  </>
                )}
              </>
            )}
            {format === 'kirixterm' && !withPw && <p className="hint">Passwords are left out. Hosts will ask for them on first connect.</p>}
            {error && <div className="error">{error}</div>}
            <div className="modal-actions">
              {passwords && passProblem && (pass || pass2) && <span className="hint">{passProblem}</span>}
              <span className="spacer" />
              <button className="btn" onClick={onClose}>
                Cancel
              </button>
              <button className="btn primary" disabled={busy || info.hosts === 0 || !!passProblem} onClick={run}>
                {busy ? <Loader2 size={14} className="spin" /> : null} Export…
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

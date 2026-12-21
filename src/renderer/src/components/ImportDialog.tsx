import { CheckCircle2, FileUp, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { importRisks } from '@shared/importRisk'
import type { ImportResult, ImportSource } from '@shared/types'

type Source = { source: ImportSource; label: string; available: boolean; path?: string }

export function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (n: number) => void }) {
  const [sources, setSources] = useState<Source[]>()
  const [result, setResult] = useState<ImportResult>()
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const [file, setFile] = useState<string>()
  const [pass, setPass] = useState('')
  const [unlocking, setUnlocking] = useState(false)

  useEffect(() => {
    window.kiri.import.detect().then(setSources)
  }, [])

  async function load(src: ImportSource, fromFile: boolean) {
    setError(undefined)
    const f = fromFile ? await window.kiri.import.pickFile() : undefined
    if (fromFile && !f) return
    setBusy(src)
    try {
      const r = await window.kiri.import.run(src, f)
      setFile(f)
      setPass('')
      setResult(r)
      setPicked(new Set(r.hosts.map((_, i) => i)))
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(undefined)
    }
  }

  /** KiriXshell files: re-read with the passphrase so their saved passwords come along. */
  async function unlock() {
    if (!file) return
    setError(undefined)
    setUnlocking(true)
    try {
      const r = await window.kiri.import.run('kirixterm', file, pass)
      setResult(r)
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setUnlocking(false)
    }
  }

  async function commit() {
    if (!result) return
    const indexes = result.hosts.map((_, i) => i).filter((i) => picked.has(i))
    const n = await window.kiri.import.commit(
      indexes.map((i) => result.hosts[i]),
      indexes
    )
    onImported(n)
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Import sessions</h2>
        {!result && (
          <>
            <p className="muted">Choose an app or a saved session file.</p>
            <div className="import-list">
              {!sources && <Loader2 className="spin" />}
              {sources?.map((s) => (
                <div key={s.source} className="import-row">
                  <div>
                    <div className="row-name">
                      {s.label} {s.available && <CheckCircle2 size={13} className="ok" />}
                    </div>
                    <div className="row-sub">
                      {s.source === 'kirixterm' ? 'A file exported from KiriXshell or KiriXterm' : s.source === 'kirixshell' ? 'A session JSON export from the KiriXshell workspace' : s.available ? s.path : 'Not found on this PC'}
                    </div>
                  </div>
                  <span className="spacer" />
                  {busy === s.source ? (
                    <Loader2 className="spin" size={16} />
                  ) : (
                    <>
                      <button className="btn" title="Pick an exported file" onClick={() => load(s.source, true)}>
                        <FileUp size={14} /> File…
                      </button>
                      {s.source !== 'kirixterm' && (
                        <button className="btn primary" disabled={!s.available} onClick={() => load(s.source, false)}>
                          Import
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
            {error && <div className="error">{error}</div>}
            <div className="modal-actions">
              <span className="spacer" />
              <button className="btn" onClick={onClose}>
                Close
              </button>
            </div>
          </>
        )}

        {result && (
          <>
            <p className="muted">
              Found {result.hosts.length} session{result.hosts.length === 1 ? '' : 's'}
              {result.skipped.length > 0 && `, skipped ${result.skipped.length}`}. Hosts you already have are not added twice.
            </p>
            <div className="preview">
              {result.hosts.map((h, i) => (
                <label key={i} className="preview-row">
                  <input
                    type="checkbox"
                    checked={picked.has(i)}
                    onChange={() =>
                      setPicked((p) => {
                        const n = new Set(p)
                        if (n.has(i)) n.delete(i)
                        else n.add(i)
                        return n
                      })
                    }
                  />
                  <span className="row-name">{h.name}</span>
                  <span className="row-sub">
                    {h.protocol} · {h.username ? h.username + '@' : ''}
                    {h.host}
                    {h.port ? ':' + h.port : ''}
                    {h.group ? ` · ${h.group}` : ''}
                  </span>
                  {importRisks(h).map((r, k) => (
                    <span key={k} className="risk-chip" title={r}>
                      ⚠ {r}
                    </span>
                  ))}
                </label>
              ))}
              {result.skipped.map((s, i) => (
                <div key={'s' + i} className="preview-row skipped">
                  <span className="row-name">{s.name}</span>
                  <span className="row-sub">{s.reason}</span>
                </div>
              ))}
            </div>
            {result.hasSecrets && !result.unlocked && (
              <div className="unlock-row">
                <label>
                  This file has saved passwords. Enter its passphrase to import them too.
                  <input
                    type="password"
                    value={pass}
                    onChange={(e) => setPass(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && pass && unlock()}
                  />
                </label>
                <button className="btn" disabled={!pass || unlocking} onClick={unlock}>
                  {unlocking ? <Loader2 size={14} className="spin" /> : null} Unlock
                </button>
              </div>
            )}
            {error && <div className="error">{error}</div>}
            <p className="hint">
              {result.unlocked
                ? 'Saved passwords will be imported and stored encrypted on this PC.'
                : "Saved passwords are not imported. You'll be asked on first connect."}
            </p>
            <div className="modal-actions">
              <button className="btn ghost" onClick={() => setResult(undefined)}>
                Back
              </button>
              <span className="spacer" />
              <button className="btn primary" disabled={picked.size === 0} onClick={commit}>
                Import {picked.size}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

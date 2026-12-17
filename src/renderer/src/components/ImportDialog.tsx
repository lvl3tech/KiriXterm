import { CheckCircle2, FileUp, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ImportResult, ImportSource } from '@shared/types'

type Source = { source: ImportSource; label: string; available: boolean; path?: string }

export function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (n: number) => void }) {
  const [sources, setSources] = useState<Source[]>()
  const [result, setResult] = useState<ImportResult>()
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    window.kiri.import.detect().then(setSources)
  }, [])

  async function load(src: ImportSource, fromFile: boolean) {
    setError(undefined)
    const file = fromFile ? await window.kiri.import.pickFile() : undefined
    if (fromFile && !file) return
    setBusy(src)
    try {
      const r = await window.kiri.import.run(src, file)
      setResult(r)
      setPicked(new Set(r.hosts.map((_, i) => i)))
    } catch (e) {
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(undefined)
    }
  }

  async function commit() {
    if (!result) return
    const n = await window.kiri.import.commit(result.hosts.filter((_, i) => picked.has(i)))
    onImported(n)
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Import sessions</h2>
        {!result && (
          <>
            <p className="muted">Pick an app. KiriXterm reads its saved sessions; nothing in the other app is changed.</p>
            <div className="import-list">
              {!sources && <Loader2 className="spin" />}
              {sources?.map((s) => (
                <div key={s.source} className="import-row">
                  <div>
                    <div className="row-name">
                      {s.label} {s.available && <CheckCircle2 size={13} className="ok" />}
                    </div>
                    <div className="row-sub">{s.available ? s.path : 'Not found on this PC'}</div>
                  </div>
                  <span className="spacer" />
                  {busy === s.source ? (
                    <Loader2 className="spin" size={16} />
                  ) : (
                    <>
                      <button className="btn" title="Pick an exported file" onClick={() => load(s.source, true)}>
                        <FileUp size={14} /> File…
                      </button>
                      <button className="btn primary" disabled={!s.available} onClick={() => load(s.source, false)}>
                        Import
                      </button>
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
                </label>
              ))}
              {result.skipped.map((s, i) => (
                <div key={'s' + i} className="preview-row skipped">
                  <span className="row-name">{s.name}</span>
                  <span className="row-sub">{s.reason}</span>
                </div>
              ))}
            </div>
            <p className="hint">Saved passwords are not imported. You'll be asked on first connect.</p>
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

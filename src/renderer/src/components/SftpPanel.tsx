import { ArrowUp, Download, File, Folder, FolderPlus, Loader2, RefreshCw, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { RemoteEntry } from '@shared/types'

const size = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(1)} GB`
const date = (s: number) => new Date(s * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Remote file browser on the focused SSH session's connection. */
export function SftpPanel({
  sessionId,
  title,
  onClose,
  height,
  resizer
}: {
  sessionId?: string
  title: string
  onClose: () => void
  height?: number
  resizer?: ReactNode
}) {
  const [path, setPath] = useState('')
  const [entries, setEntries] = useState<RemoteEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [note, setNote] = useState<string>()
  const [drag, setDrag] = useState(false)
  const s = window.kiri.sftp

  const load = useCallback(
    async (dir: string) => {
      if (!sessionId) return
      setLoading(true)
      setError(undefined)
      try {
        const r = await s.list(sessionId, dir)
        setPath(r.path)
        setEntries(r.entries)
      } catch (e) {
        setError(clean(e))
      } finally {
        setLoading(false)
      }
    },
    [sessionId, s]
  )
  useEffect(() => {
    setPath('')
    setEntries([])
    load('')
  }, [load])

  const join = (name: string) => (path.endsWith('/') ? path : path + '/') + name
  const up = () => load(path.replace(/\/[^/]+\/?$/, '') || '/')
  const run = async (label: string, fn: () => Promise<unknown>) => {
    setNote(label)
    try {
      await fn()
      await load(path)
    } catch (e) {
      setError(clean(e))
    } finally {
      setNote(undefined)
    }
  }

  return (
    <section
      className={'sftp' + (drag ? ' drag' : '')}
      style={height ? { height } : undefined}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (!sessionId) return
        const files = [...e.dataTransfer.files].map((f) => s.pathForFile(f)).filter(Boolean)
        if (files.length) run(`Uploading ${files.length} file(s)…`, () => s.upload(sessionId, path, files))
      }}
    >
      <div className="sftp-bar">
        <span className="sftp-title">SFTP · {title}</span>
        <button className="icon-btn" title="Up one folder" onClick={up} disabled={!sessionId}>
          <ArrowUp size={14} />
        </button>
        <input
          className="sftp-path"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load(path)}
          spellCheck={false}
        />
        <button className="icon-btn" title="Refresh" onClick={() => load(path)}>
          {loading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
        </button>
        <button
          className="icon-btn"
          title="New folder"
          onClick={() => {
            const name = prompt('New folder name')
            if (name && sessionId) run('Creating folder…', () => s.mkdir(sessionId, join(name)))
          }}
        >
          <FolderPlus size={14} />
        </button>
        <button className="btn small" disabled={!sessionId} onClick={() => sessionId && run('Uploading…', () => s.upload(sessionId, path))}>
          <Upload size={13} /> Upload
        </button>
        <button className="icon-btn" title="Close file browser" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      {!sessionId ? (
        <div className="sftp-empty">Focus an SSH tab to browse its files.</div>
      ) : (
        <div className="sftp-list">
          {error && <div className="error">{error}</div>}
          {entries.map((en) => (
            <div
              key={en.name}
              className="sftp-row"
              onDoubleClick={() => (en.isDir ? load(join(en.name)) : run('Downloading…', () => s.download(sessionId, join(en.name))))}
              title={en.isDir ? 'Double-click to open' : 'Double-click to download'}
            >
              {en.isDir ? <Folder size={14} className="folder" /> : <File size={14} className="row-icon" />}
              <span className="row-name">{en.name}</span>
              <span className="sz">{en.isDir ? '' : size(en.size)}</span>
              <span className="mt">{date(en.mtime)}</span>
              {!en.isDir && (
                <button className="dl" title="Download" onClick={() => run('Downloading…', () => s.download(sessionId, join(en.name)))}>
                  <Download size={13} />
                </button>
              )}
            </div>
          ))}
          {!loading && !error && entries.length === 0 && <div className="sftp-empty">This folder is empty.</div>}
        </div>
      )}
      {(note || drag) && <div className="sftp-note">{drag ? 'Drop files to upload here' : note}</div>}
      {resizer}
    </section>
  )
}

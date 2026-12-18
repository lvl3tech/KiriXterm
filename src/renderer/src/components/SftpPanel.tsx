import { ArrowUp, Download, File, Folder, FolderPlus, FolderOpen, Loader2, RefreshCw, Upload, X } from 'lucide-react'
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
  resizer,
  requestFolderName,
  idleReason
}: {
  sessionId?: string
  title: string
  onClose: () => void
  height?: number
  resizer?: ReactNode
  requestFolderName?: () => Promise<string | undefined>
  /** Why there is nothing to browse yet, shown in place of the file list. */
  idleReason?: string
}) {
  const [path, setPath] = useState('')
  const [pathInput, setPathInput] = useState('')
  const [entries, setEntries] = useState<RemoteEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [note, setNote] = useState<string>()
  const [drag, setDrag] = useState(false)
  const s = window.kiri.sftp
  const canTransfer = !!sessionId && !!path && !loading && !note

  const load = useCallback(
    async (dir: string) => {
      if (!sessionId) return
      setLoading(true)
      setError(undefined)
      try {
        const r = await s.list(sessionId, dir)
        setPath(r.path)
        setPathInput(r.path)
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
    setPathInput('')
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
        if (!canTransfer || !sessionId) return
        const files = [...e.dataTransfer.files].map((f) => s.pathForFile(f)).filter(Boolean)
        if (files.length) run(`Uploading ${files.length} file(s)…`, () => s.upload(sessionId, path, files))
      }}
    >
      <div className="sftp-bar">
        <div className="sftp-heading">
          <span className="sftp-heading-glyph"><FolderOpen size={17} /></span>
          <div><h2>Remote Files</h2><p>{sessionId ? `SFTP · ${title}` : 'Browse and transfer files over SSH'}</p></div>
        </div>
        {sessionId && (
          <>
        <button className="icon-btn" title="Refresh files" disabled={!sessionId} onClick={() => load(path)}>
          {loading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
        </button>
        <button
          className="icon-btn"
          title="New folder"
          disabled={!requestFolderName || !canTransfer}
          onClick={async () => {
            const name = await requestFolderName?.()
            if (!name || !sessionId) return
            if (name === '.' || name === '..' || /[\/\\]/.test(name)) {
              setError('Enter a single folder name.')
              return
            }
            void run('Creating folder…', () => s.mkdir(sessionId, join(name)))
          }}
        >
          <FolderPlus size={14} />
        </button>
        <button className="btn small" disabled={!canTransfer} onClick={() => sessionId && run('Uploading…', () => s.upload(sessionId, path))}>
          <Upload size={13} /> Upload
        </button>
          </>
        )}
        <button className="icon-btn" title="Close file browser" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      {sessionId && (
        <>
      <div className="sftp-location">
        <button className="icon-btn" title="Up one folder" onClick={up} disabled={!path || loading}>
          <ArrowUp size={14} />
        </button>
        <input
          className="sftp-path"
          aria-label="Remote directory"
          disabled={!sessionId}
          value={pathInput}
          onChange={(e) => setPathInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load(pathInput)}
          spellCheck={false}
        />
      </div>
      <div className="sftp-columns" aria-hidden="true"><span>Name</span><span>Size</span><span>Modified</span><span /></div>
        </>
      )}
      {!sessionId ? (
        <div className="sftp-empty idle"><FolderOpen size={22} /><strong>No files to show</strong><span>{idleReason ?? 'Open an SSH connection to browse its files.'}</span></div>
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

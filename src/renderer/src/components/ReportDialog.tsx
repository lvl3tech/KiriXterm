import { Bug, Check, Copy, ExternalLink, Lightbulb } from 'lucide-react'
import { useEffect, useState } from 'react'
import { copyText, diagnosticsText, issueUrl, type ReportKind, type SystemInfo } from '@shared/report'

export function ReportDialog({ kind: first, onClose }: { kind: ReportKind; onClose: () => void }) {
  const [kind, setKind] = useState<ReportKind>(first)
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [withInfo, setWithInfo] = useState(true)
  const [info, setInfo] = useState<SystemInfo>()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    window.kiri.app.systemInfo().then(setInfo)
  }, [])

  const sent = withInfo ? info : undefined
  const copy = async () => {
    await navigator.clipboard.writeText(copyText(kind, title, text, sent))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h2>{kind === 'bug' ? 'Report a bug' : 'Request a feature'}</h2>
        <div className="segmented">
          <button className={kind === 'bug' ? 'on' : ''} onClick={() => setKind('bug')}>
            <Bug size={13} /> Bug
          </button>
          <button className={kind === 'feature' ? 'on' : ''} onClick={() => setKind('feature')}>
            <Lightbulb size={13} /> Feature request
          </button>
        </div>
        <input autoFocus placeholder="Short title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea
          rows={7}
          placeholder={kind === 'bug' ? 'What happened, and what did you expect?' : 'What would you like KiriXshell to do?'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <label className="check">
          <input type="checkbox" checked={withInfo} onChange={(e) => setWithInfo(e.target.checked)} />
          <span>Include app and Windows version</span>
        </label>
        {info && withInfo && <pre className="info-box">{diagnosticsText(info)}</pre>}
        <p className="hint">
          Nothing is sent from here. “Open on GitHub” opens a draft in your browser that you can edit before posting; it needs a free GitHub account. Host names, user names and
          passwords are never added. Please leave them out of your text too.
        </p>
        <div className="modal-actions">
          <button className="btn" onClick={copy}>
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy report'}
          </button>
          <span className="spacer" />
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
          <button className="btn primary" onClick={() => window.kiri.app.openExternal(issueUrl(kind, title, text, sent))}>
            <ExternalLink size={14} /> Open on GitHub
          </button>
        </div>
      </div>
    </div>
  )
}

import { Bot, Copy, CornerDownLeft, Download, Lock, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { McpSuggestion, UpdateInfo } from '@shared/types'
import { terminals } from '../terminals'
import { Logo } from './Logo'

/** Covers the whole window while KiriXshell is locked. Sessions stay connected underneath. */
export function LockScreen() {
  const [locked, setLocked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState<string>()
  useEffect(() => {
    window.kiri.lock.state().then(setLocked)
    return window.kiri.lock.onChanged((l) => {
      setLocked(l)
      setReason(undefined)
    })
  }, [])
  if (!locked) return null
  const unlock = async () => {
    setBusy(true)
    setReason(undefined)
    const r = await window.kiri.lock.unlock().catch((e: Error) => ({ ok: false, reason: e.message }))
    setBusy(false)
    if (!r.ok) setReason(r.reason)
  }
  return (
    <div
      className="lock-screen"
      onKeyDownCapture={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') unlock()
      }}
    >
      <div className="lock-card">
        <Logo size={44} />
        <h2>KiriXshell is locked</h2>
        <p className="hint">Your connections are still up. Unlock with your face, fingerprint or Windows Hello PIN.</p>
        <button className="btn primary" autoFocus disabled={busy} onClick={unlock}>
          <Lock size={14} /> {busy ? 'Waiting for Windows Hello…' : 'Unlock'}
        </button>
        {reason && <div className="error">{reason}</div>}
      </div>
    </div>
  )
}

/** Commands AI agents suggested through MCP. Nothing is typed until the user clicks Insert. */
export function McpSuggestions() {
  const [items, setItems] = useState<McpSuggestion[]>([])
  useEffect(() => window.kiri.mcp.onSuggest((s) => setItems((l) => [...l.slice(-4), s])), [])
  if (!items.length) return null
  const drop = (id: string) => setItems((l) => l.filter((x) => x.id !== id))
  const tabOf = (sid: string) => [...terminals.values()].find((t) => t.sessionId === sid)
  return (
    <div className="suggestions">
      {items.map((s) => {
        const t = tabOf(s.sessionId)
        return (
          <div key={s.id} className="suggestion">
            <header>
              <Bot size={14} />
              <span className="grow">
                {s.agent} suggests{s.host ? ` for ${s.host}` : ''}
              </span>
              <button className="icon-btn" title="Dismiss" onClick={() => drop(s.id)}>
                <X size={13} />
              </button>
            </header>
            <code className="suggestion-cmd">{s.command}</code>
            {s.reason && <span className="hint">{s.reason}</span>}
            <div className="suggestion-actions">
              <button
                className="btn primary small"
                disabled={!t}
                title={t ? 'Types it at the prompt. Read it, then press Enter yourself.' : 'That tab is closed.'}
                onClick={() => {
                  window.kiri.session.write(s.sessionId, s.command)
                  t?.term.focus()
                  drop(s.id)
                }}
              >
                <CornerDownLeft size={13} /> Insert
              </button>
              <button className="btn small" onClick={() => navigator.clipboard.writeText(s.command)}>
                <Copy size={13} /> Copy
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** A quiet note when a newer release is out. Nothing is downloaded until the user asks. */
export function UpdateNotice() {
  const [u, setU] = useState<UpdateInfo>()
  const [hidden, setHidden] = useState(() => localStorage.getItem('update.skip') ?? '')
  useEffect(() => {
    window.kiri.updates.last().then((x) => x?.latest && setU(x))
    return window.kiri.updates.onAvailable(setU)
  }, [])
  if (!u?.latest || hidden === u.latest.version) return null
  const later = () => {
    localStorage.setItem('update.skip', u.latest!.version)
    setHidden(u.latest!.version)
  }
  return (
    <div className="update-notice">
      <Download size={14} />
      <span className="grow">
        KiriXterm {u.latest.version}
        {u.latest.prerelease ? ' (beta)' : ''} is out. You have {u.current}.
      </span>
      <button className="btn small primary" onClick={() => (window.kiri.app.openExternal(u.latest!.url), later())}>
        See what’s new
      </button>
      <button className="btn small" onClick={later}>
        Later
      </button>
    </div>
  )
}

import { Copy, CornerDownLeft, Download, Lock, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { UpdateInfo } from '@shared/types'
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

/** A quiet note when a newer release is out. The installed app fetches it in the background; the person picks when to restart. */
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
        KiriXshell {u.latest.version}
        {u.latest.prerelease ? ' (beta)' : ''} is {u.ready ? 'ready to install' : 'out'}. You have {u.current}.
      </span>
      {u.ready && (
        <button className="btn small primary" onClick={() => window.kiri.updates.install()}>
          Restart to update
        </button>
      )}
      <button className={'btn small' + (u.ready ? '' : ' primary')} onClick={() => (window.kiri.app.openExternal(u.latest!.url), later())}>
        See what’s new
      </button>
      <button className="btn small" onClick={later}>
        Later
      </button>
    </div>
  )
}

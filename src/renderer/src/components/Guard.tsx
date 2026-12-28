import { Copy, CornerDownLeft, Download, Lock, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { UpdateInfo } from '@shared/types'
import { shouldPrompt } from '@shared/updatePrompt'
import { progressLabel } from '@shared/updateProgress'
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

const SKIP_KEY = 'update.skipVersion'
/** Versions the person said "Later" to; lives for this run of the app so we don't nag again. */
const laterThisSession = new Set<string>()

/**
 * A dialog in front of the app when a newer release is found (at startup or by the daily check).
 * "Update now" restarts into the new version (waiting for the download if it is still coming);
 * "Later" stays quiet until the next launch; "Skip this version" stays quiet until a newer one.
 */
export function UpdateNotice() {
  const [u, setU] = useState<UpdateInfo>()
  const [, bump] = useState(0)
  const [waiting, setWaiting] = useState(false)
  const [canInstall, setCanInstall] = useState(false)
  useEffect(() => {
    window.kiri.updates.last().then((x) => x?.latest && setU(x))
    window.kiri.updates.canInstall().then(setCanInstall)
    return window.kiri.updates.onAvailable(setU)
  }, [])
  // Update now was pressed while the download was still running: restart as soon as it lands.
  useEffect(() => {
    if (waiting && u?.ready) window.kiri.updates.install()
  }, [waiting, u?.ready])
  const state = { skipped: localStorage.getItem(SKIP_KEY) ?? undefined, later: laterThisSession }
  if (!u?.latest || !shouldPrompt(u, state)) return null
  const v = u.latest.version
  const close = (skip: boolean) => {
    laterThisSession.add(v)
    if (skip) localStorage.setItem(SKIP_KEY, v)
    setWaiting(false)
    bump((n) => n + 1)
  }
  const failed = !!u.error && !u.downloading && !u.ready
  const now = () => {
    if (!canInstall || failed) {
      window.kiri.app.openExternal(u.latest!.url)
      return close(false)
    }
    setWaiting(true)
    if (u.ready) window.kiri.updates.install()
  }
  return (
    <div className="modal-backdrop" onMouseDown={() => !waiting && close(false)}>
      <div
        className="modal confirm"
        role="alertdialog"
        aria-label="Update available"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && !waiting && close(false)}
      >
        <h2>
          <Download size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          KiriXshell {v}
          {u.latest.prerelease ? ' (beta)' : ''} is available
        </h2>
        <div className="confirm-body">
          You have {u.current}.{' '}
          {waiting
            ? 'KiriXshell will install the update and restart by itself. Your open sessions will close.'
            : canInstall && !failed
              ? 'Update now downloads it if needed, then installs it and restarts KiriXshell by itself. Open sessions will close.'
              : 'Update now opens the download page.'}
          {waiting && !failed && (
            <div className="update-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.installing || u.ready ? 100 : (u.percent ?? 0)}>
              <div className="update-progress-bar">
                <div className={u.installing || u.ready ? 'fill busy' : 'fill'} style={{ width: `${u.installing || u.ready ? 100 : (u.percent ?? 0)}%` }} />
              </div>
              <span className="hint">{progressLabel(u)}</span>
            </div>
          )}
          {failed && <div className="bad-text">{u.error}</div>}
          {u.latest.notes && (
            <pre className="update-notes">{u.latest.notes.slice(0, 600)}</pre>
          )}
        </div>
        <div className="modal-actions">
          <button className="btn" disabled={waiting} onClick={() => close(true)}>
            Skip this version
          </button>
          <span className="spacer" />
          <button className="btn" disabled={waiting} onClick={() => close(false)}>
            Later
          </button>
          <button className="btn primary" autoFocus disabled={waiting} onClick={now}>
            {waiting ? (u.installing ? 'Installing…' : 'Updating…') : 'Update now'}
          </button>
        </div>
      </div>
    </div>
  )
}

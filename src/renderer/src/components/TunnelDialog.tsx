import { useEffect, useState, type FormEvent } from 'react'
import type { LocalTunnel } from '@shared/types'
import { errText } from './ui'

export function TunnelDialog({ sessionId, title, onClose }: { sessionId?: string; title?: string; onClose: () => void }) {
  const [tunnels, setTunnels] = useState<LocalTunnel[]>([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const api = window.kiri.tunnels

  useEffect(() => {
    if (!sessionId) return
    let active = true
    api.list(sessionId).then((items) => {
      if (active) setTunnels(items)
    }).catch((e) => {
      if (active) setError(errText(e))
    })
    return () => { active = false }
  }, [api, sessionId])

  const open = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!sessionId || pending) return
    const values = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      const tunnel = await api.open(sessionId, {
        localPort: Number(values.get('localPort')),
        targetHost: String(values.get('targetHost')).trim(),
        targetPort: Number(values.get('targetPort'))
      })
      setTunnels((existing) => [...existing.filter((item) => item.localPort !== tunnel.localPort), tunnel])
    } catch (e) {
      setError(errText(e))
    } finally {
      setPending(false)
    }
  }

  const stop = async (localPort: number) => {
    if (!sessionId) return
    setError('')
    try {
      await api.close(sessionId, localPort)
      setTunnels((existing) => existing.filter((item) => item.localPort !== localPort))
    } catch (e) {
      setError(errText(e))
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="tunnel-title" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()} onSubmit={open}>
        <h2 id="tunnel-title">SSH tunnels</h2>
        {!sessionId ? <p className="muted">Focus a connected SSH tab to open a local tunnel.</p> : (
          <>
            <p className="muted">Forward a port on this computer through {title}. Tunnels close when the session ends.</p>
            {tunnels.map(({ localPort, targetHost, targetPort }) => (
              <div className="tunnel-row" key={localPort}>
                <code>127.0.0.1:{localPort} → {targetHost}:{targetPort}</code>
                <button className="btn small" type="button" onClick={() => void stop(localPort)}>Close tunnel</button>
              </div>
            ))}
            <label>Local port<input name="localPort" type="number" min="1024" max="65535" placeholder="15432" required autoFocus /></label>
            <div className="grid2">
              <label>Remote destination<input name="targetHost" defaultValue="127.0.0.1" maxLength={253} required /></label>
              <label>Remote port<input name="targetPort" type="number" min="1" max="65535" placeholder="5432" required /></label>
            </div>
          </>
        )}
        {error && <div className="error" role="alert">{error}</div>}
        <div className="modal-actions">
          <span className="spacer" />
          <button className="btn" type="button" onClick={onClose} autoFocus={!sessionId}>Done</button>
          {sessionId && <button className="btn primary" type="submit" disabled={pending}>Open tunnel</button>}
        </div>
      </form>
    </div>
  )
}

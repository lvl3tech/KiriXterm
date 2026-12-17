import { StickyNote, X } from 'lucide-react'
import { useState } from 'react'
import type { Host } from '@shared/types'
import { errText } from './ui'

/** Notes for the focused host (rack location, circuit IDs, quirks), editable next to the terminal. */
export function HostNotes({ host, onClose, onSaved }: { host: Host; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(host.notes ?? '')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string>()
  const dirty = text !== (host.notes ?? '')
  const save = async () => {
    setState('saving')
    setError(undefined)
    try {
      await window.kiri.hosts.save({ ...host, notes: text.trim() ? text : undefined })
      setState('saved')
      onSaved()
    } catch (e) {
      setError(errText(e))
      setState('idle')
    }
  }
  return (
    <div className="notes-pop" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <header>
        <StickyNote size={14} />
        <span className="grow">Notes for {host.name}</span>
        <button className="icon-btn" title="Close" onClick={onClose}>
          <X size={13} />
        </button>
      </header>
      <textarea
        autoFocus
        value={text}
        placeholder="Rack and port, circuit IDs, who to call, quirks…"
        onChange={(e) => {
          setText(e.target.value)
          setState('idle')
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.ctrlKey && dirty) save()
        }}
      />
      {error && <div className="error">{error}</div>}
      <div className="modal-actions">
        <span className="hint">{state === 'saved' && !dirty ? 'Saved' : 'Ctrl+Enter saves'}</span>
        <span className="spacer" />
        <button className="btn primary small" disabled={!dirty || state === 'saving'} onClick={save}>
          Save notes
        </button>
      </div>
    </div>
  )
}

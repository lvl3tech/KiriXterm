import { Radio, Send, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SessionStatus } from '@shared/types'
import { sendToTabs } from '../send'
import { broadcast } from '../terminals'
import type { TabSpec } from './TerminalView'

interface Props {
  tabs: TabSpec[]
  status: Record<string, SessionStatus>
  /** Line delay for sends, from Settings › Terminal. */
  lineDelayMs: number
  targets: Set<string>
  onTargets: (t: Set<string>) => void
  mirror: boolean
  /** Asks before turning the live mirror on. */
  onMirror: (on: boolean) => void
  onClose: () => void
}

/**
 * Send to many: type once, send to every tab picked. Compose-then-send is the default; the live
 * mirror (every key goes to every picked tab) is a separate switch that asks first.
 */
export function BroadcastBar(p: Props) {
  const [text, setText] = useState(() => sessionStorage.getItem('broadcast.text') ?? '')
  const [enter, setEnter] = useState(true)
  const [note, setNote] = useState<string>()
  const usable = p.tabs.filter((t) => t.kind === 'host' || t.kind === 'local')
  const picked = usable.filter((t) => p.targets.has(t.id))
  const live = picked.filter((t) => p.status[t.id] === 'connected')

  useEffect(() => sessionStorage.setItem('broadcast.text', text), [text])
  // Keep the module state the terminals read in step with what is shown here.
  useEffect(() => {
    broadcast.targets = new Set(p.targets)
    broadcast.mirror = p.mirror
  }, [p.targets, p.mirror])
  useEffect(
    () => () => {
      broadcast.mirror = false
      broadcast.targets = new Set()
    },
    []
  )

  const toggle = (id: string) => {
    const n = new Set(p.targets)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    p.onTargets(n)
  }
  async function send() {
    if (!text.trim() || !live.length) return
    const n = await sendToTabs(
      live.map((t) => t.id),
      text,
      { enter, lineDelayMs: p.lineDelayMs }
    )
    setNote(`Sent to ${n} tab${n === 1 ? '' : 's'}.`)
    setTimeout(() => setNote(undefined), 3000)
  }

  return (
    <div className={'broadcast' + (p.mirror ? ' mirror' : '')}>
      <div className="broadcast-head">
        <Radio size={14} />
        <strong>Send to many</strong>
        <div className="segmented inline">
          <button className={!p.mirror ? 'on' : ''} onClick={() => p.onMirror(false)}>
            Compose
          </button>
          <button className={p.mirror ? 'on' : ''} onClick={() => !p.mirror && p.onMirror(true)} title="Every key you type in a picked tab goes to all of them">
            Live mirror
          </button>
        </div>
        <span className="spacer" />
        <button className="btn small ghost" onClick={() => p.onTargets(new Set(usable.filter((t) => p.status[t.id] === 'connected').map((t) => t.id)))}>
          All connected
        </button>
        <button className="btn small ghost" onClick={() => p.onTargets(new Set())}>
          None
        </button>
        <button className="icon-btn" title="Close (Ctrl+Shift+M)" onClick={p.onClose}>
          <X size={14} />
        </button>
      </div>
      <div className="broadcast-targets">
        {usable.length === 0 && <span className="hint">Open some tabs first.</span>}
        {usable.map((t) => (
          <button key={t.id} className={'chip' + (p.targets.has(t.id) ? ' on' : '')} onClick={() => toggle(t.id)} title={p.status[t.id] ?? 'connecting'}>
            <span className={'status ' + (p.status[t.id] ?? 'connecting')} />
            {t.title}
          </button>
        ))}
      </div>
      {p.mirror ? (
        <div className="mirror-note">
          Live mirror is on. Keys you type in any of the {picked.length} picked tab{picked.length === 1 ? '' : 's'} go to all of them, including Ctrl+C and
          passwords.
          <button className="btn small destructive" onClick={() => p.onMirror(false)}>
            Stop mirroring
          </button>
        </div>
      ) : (
        <div className="broadcast-compose">
          <textarea
            value={text}
            placeholder={'Commands to send, one per line.\nA line with only {wait 2} pauses two seconds.'}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.ctrlKey) {
                e.preventDefault()
                send()
              }
            }}
          />
          <div className="broadcast-actions">
            <label className="check">
              <input type="checkbox" checked={enter} onChange={(e) => setEnter(e.target.checked)} /> Press Enter after each line
            </label>
            {note && <span className="ok-text">{note}</span>}
            <button className="btn primary" disabled={!text.trim() || !live.length} onClick={send} title="Ctrl+Enter">
              <Send size={14} /> Send to {live.length} tab{live.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

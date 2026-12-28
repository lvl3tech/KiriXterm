import { AlertTriangle, Pencil, Plus, Radio, Send as SendIcon, X, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { askedVars, type Snippet, type SnippetPlatform } from '@shared/snippets'
import { SNIPPET_PLATFORM_LABELS } from '@shared/arubaSnippets'
import { SnippetPlatformFilter } from './SnippetPlatformFilter'
import type { SessionStatus } from '@shared/types'
import { mirror } from '../terminals'

export interface SendTarget {
  id: string
  title: string
  /** Folder ids from the top down, for "same folder". */
  folders: string[]
  folderName?: string
  host: boolean
}

/** A text, plus where it goes, waiting for its variables to be filled in. */
export interface PendingSend {
  title: string
  text: string
  enter: boolean
  tabIds: string[]
  /** Ask before sending even when there is nothing to fill in. */
  confirm?: boolean
  lineDelayMs?: number
  description?: string
}

/** Asks for the {{variables}} a snippet needs, once for all target tabs. */
export function VarDialog({ pending, fill, onSend, onCancel }: { pending: PendingSend; fill?: (text: string, answers: Record<string, string>) => string; onSend: (answers: Record<string, string>) => void; onCancel: () => void }) {
  const vars = useMemo(() => askedVars(pending.text), [pending.text])
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(vars.map((v) => [v.name, v.def])))
  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        onSubmit={(e) => {
          e.preventDefault()
          onSend(vals)
        }}
      >
        <h2>{pending.title}</h2>
        {pending.description && <span className="hint">{pending.description}</span>}
        <span className="hint">
          {vars.length === 0 ? 'Check the lines below, then send.' : 'Fill in the values'}{vars.length === 0 ? (pending.tabIds.length > 1 ? ` This goes to ${pending.tabIds.length} tabs.` : '') : pending.tabIds.length > 1 ? `. They're used for all ${pending.tabIds.length} tabs; {{host}} and the like are filled in per tab.` : '.'}
        </span>
        {vars.map((v, i) => (
          <label key={v.name}>
            {v.name}
            <input autoFocus={i === 0} value={vals[v.name] ?? ''} onChange={(e) => setVals({ ...vals, [v.name]: e.target.value })} />
          </label>
        ))}
        <pre className="snippet-preview">{fill ? fill(pending.text, vals) : pending.text}</pre>
        <div className="modal-actions">
          <span className="spacer" />
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Send{pending.tabIds.length > 1 ? ` to ${pending.tabIds.length} tabs` : ''}
          </button>
        </div>
      </form>
    </div>
  )
}

/** Ctrl+Shift+S: pick a snippet to run in the current tab. */
export function SnippetPicker({ snippets, scripts, onRun, onEdit, onClose }: { snippets: Snippet[]; /** Only list scripts (Ctrl+Shift+R). */ scripts?: boolean; onRun: (s: Snippet) => void; onEdit: () => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [platform, setPlatform] = useState<SnippetPlatform | ''>('')
  const n = q.trim().toLowerCase()
  const items = snippets.filter((s) => (!scripts || s.script)).filter((s) => {
    const label = s.platform ? SNIPPET_PLATFORM_LABELS[s.platform] : ''
    return (!platform || s.platform === platform) && `${label} ${s.name} ${s.description ?? ''} ${s.text}`.toLowerCase().includes(n)
  })
  const run = (s?: Snippet) => {
    if (!s) return
    onClose()
    // Next tick, so the Enter that picked it doesn't also submit the variables dialog.
    setTimeout(() => onRun(s), 0)
  }
  return (
    <div className="modal-backdrop top" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          aria-label={scripts ? 'Find a script' : 'Find a snippet'}
          placeholder={scripts ? 'Find a script…' : 'Find a snippet…'}
          value={q}
          onChange={(e) => (setQ(e.target.value), setSel(0))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setSel((s) => Math.min(s + 1, items.length - 1))
            else if (e.key === 'ArrowUp') setSel((s) => Math.max(s - 1, 0))
            else if (e.key === 'Enter') {
              e.preventDefault()
              run(items[sel])
            } else if (e.key === 'Escape') onClose()
          }}
        />
        <div className="snippet-filters">
          <SnippetPlatformFilter value={platform} onChange={(value) => { setPlatform(value); setSel(0) }} />
        </div>
        <div className="palette-list">
          {items.map((s, i) => (
            <button key={s.id} className={'row' + (i === sel ? ' sel' : '')} onMouseEnter={() => setSel(i)} onClick={() => run(s)}>
              <Zap size={14} />
              <span className="snippet-picker-name">{s.name}{s.platform && <small>{SNIPPET_PLATFORM_LABELS[s.platform]}</small>}</span>
              <span className="row-sub muted mono">{s.description ?? s.text.split('\n')[0].slice(0, 60)}</span>
            </button>
          ))}
          {!items.length && <div className="empty">{scripts ? 'No scripts match. Add one in Settings.' : 'No snippets match.'}</div>}
          <button className="row" onClick={() => (onClose(), onEdit())}>
            <Pencil size={14} /> Edit {scripts ? 'scripts' : 'snippets'}…
          </button>
        </div>
      </div>
    </div>
  )
}

/** Snippet buttons under a host's terminal. */
export function ButtonBar({ buttons, onRun, onAdd, onEdit }: { buttons: Snippet[]; onRun: (s: Snippet) => void; onAdd: () => void; onEdit: (s: Snippet) => void }) {
  return (
    <div className="button-bar">
      {buttons.map((b) => (
        <button
          key={b.id}
          className="bb-btn"
          style={b.color ? { borderColor: b.color, color: b.color } : undefined}
          title={b.text + '\n\nRight-click to edit'}
          onClick={() => onRun(b)}
          onContextMenu={(e) => (e.preventDefault(), onEdit(b))}
        >
          {b.name}
        </button>
      ))}
      <button className="bb-btn add" title="Add a button" onClick={onAdd}>
        <Plus size={12} />
      </button>
    </div>
  )
}

const HISTORY_KEY = 'commandBar.history'

/**
 * Send to many: write commands once and send them to the checked tabs. Live mirror sends every
 * keystroke typed in a checked tab to the others, with a warning while it's on.
 */
export function CommandBar({
  targets,
  status,
  focusedId,
  snippets,
  onSend,
  confirmMirror,
  onClose
}: {
  targets: SendTarget[]
  status: Record<string, SessionStatus>
  focusedId?: string
  snippets: Snippet[]
  onSend: (text: string, enter: boolean, tabIds: string[], title: string) => void
  /** Asks before live mirror turns on. */
  confirmMirror: (tabs: number) => Promise<boolean>
  onClose: () => void
}) {
  const live = targets.filter((t) => status[t.id] === 'connected')
  const [picked, setPicked] = useState<Set<string>>(() => new Set(live.filter((t) => t.host).map((t) => t.id)))
  const [text, setText] = useState('')
  const [enter, setEnter] = useState(true)
  const [mirrorOn, setMirrorOn] = useState(false)
  const [hist, setHist] = useState<string[]>(() => JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]'))
  const [hi, setHi] = useState(-1)
  const box = useRef<HTMLTextAreaElement>(null)
  const chosen = live.filter((t) => picked.has(t.id))
  const focused = targets.find((t) => t.id === focusedId)

  // Keep the shared mirror state in step; turn it off when the bar closes.
  useEffect(() => {
    mirror.on = mirrorOn
    mirror.targets = new Set(chosen.map((t) => t.id))
  })
  useEffect(
    () => () => {
      mirror.on = false
      mirror.targets = new Set()
    },
    []
  )
  useEffect(() => {
    if (!mirrorOn) box.current?.focus()
  }, [mirrorOn])

  const toggle = (id: string) => setPicked((p) => (p.has(id) ? (p.delete(id), new Set(p)) : new Set(p.add(id))))
  const send = () => {
    if (!text.trim() || !chosen.length) return
    onSend(text, enter, chosen.map((t) => t.id), `Send to ${chosen.length} tab${chosen.length === 1 ? '' : 's'}`)
    const h = [text, ...hist.filter((x) => x !== text)].slice(0, 30)
    setHist(h)
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h))
    setHi(-1)
    setText('')
  }

  return (
    <div className={'command-bar' + (mirrorOn ? ' mirroring' : '')}>
      <div className="cb-targets">
        <span className="cb-label">Send to</span>
        {live.map((t) => (
          <label key={t.id} className={'chip' + (picked.has(t.id) ? ' on' : '')} title={t.folderName}>
            <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
            {t.title}
          </label>
        ))}
        {!live.length && <span className="muted">No connected tabs.</span>}
        <span className="spacer" />
        <button className="btn small" onClick={() => setPicked(new Set(live.map((t) => t.id)))}>
          All
        </button>
        <button className="btn small" onClick={() => setPicked(new Set())}>
          None
        </button>
        {focused?.folders.length ? (
          <button
            className="btn small"
            title={`Tabs in ${focused.folderName}`}
            onClick={() => {
              const f = focused.folders[focused.folders.length - 1]
              setPicked(new Set(live.filter((t) => t.folders.includes(f)).map((t) => t.id)))
            }}
          >
            Same folder
          </button>
        ) : null}
        <button className="icon-btn" title="Close (Esc)" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      {mirrorOn ? (
        <div className="cb-mirror">
          <AlertTriangle size={15} />
          <span>
            <b>Live mirror is on.</b> Every key you type in {chosen.length > 1 ? `any of the ${chosen.length} checked tabs` : 'a checked tab'} goes to all of them, Enter included.
          </span>
          <span className="spacer" />
          <button className="btn small primary" onClick={() => setMirrorOn(false)}>
            Turn off
          </button>
        </div>
      ) : (
        <div className="cb-compose">
          <textarea
            ref={box}
            rows={Math.min(8, Math.max(2, text.split('\n').length))}
            value={text}
            spellCheck={false}
            placeholder={'Commands to send, one per line. Ctrl+Enter sends. {{host}} becomes each tab’s host name.'}
            onChange={(e) => (setText(e.target.value), setHi(-1))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.ctrlKey) {
                e.preventDefault()
                send()
              } else if (e.key === 'Escape') onClose()
              else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && (!text || hi >= 0) && hist.length) {
                e.preventDefault()
                const n = Math.max(-1, Math.min(hist.length - 1, hi + (e.key === 'ArrowUp' ? 1 : -1)))
                setHi(n)
                setText(n < 0 ? '' : hist[n])
              }
            }}
          />
          <div className="cb-side">
            <select
              value=""
              title="Insert a snippet"
              onChange={(e) => {
                const s = snippets.find((x) => x.id === e.target.value)
                if (s) setText((t) => (t && !t.endsWith('\n') ? t + '\n' : t) + s.text)
                box.current?.focus()
              }}
            >
              <option value="">Snippet…</option>
              {snippets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.platform ? SNIPPET_PLATFORM_LABELS[s.platform] + ' · ' : ''}{s.name}
                </option>
              ))}
            </select>
            <label className="check" title="Press Enter after the last line">
              <input type="checkbox" checked={enter} onChange={(e) => setEnter(e.target.checked)} /> Enter at end
            </label>
            <button className="btn primary" disabled={!text.trim() || !chosen.length} onClick={send}>
              <SendIcon size={13} /> Send to {chosen.length}
            </button>
          </div>
        </div>
      )}
      {!mirrorOn && (
        <div className="cb-foot">
          <button
            className="link-btn"
            disabled={chosen.length < 2}
            title="Type in one tab and every checked tab gets the same keys"
            onClick={() => void confirmMirror(chosen.length).then((ok) => ok && setMirrorOn(true))}
          >
            <Radio size={12} /> Live mirror typing…
          </button>
        </div>
      )}
    </div>
  )
}

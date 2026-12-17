import { Copy, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import type { CommandButton } from '@shared/types'
import { ContextMenu, type MenuItem } from './ui'

const COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2']

interface Props {
  buttons: CommandButton[]
  onRun: (b: CommandButton) => void
  onChange: (buttons: CommandButton[]) => void
  onClose: () => void
}

/** A row of buttons that type saved commands, like SecureCRT's button bar. */
export function ButtonBar({ buttons, onRun, onChange, onClose }: Props) {
  const [edit, setEdit] = useState<CommandButton>()
  const [menu, setMenu] = useState<{ x: number; y: number; items: (MenuItem | null)[] }>()
  const [drag, setDrag] = useState<string>()

  const save = (b: CommandButton) => {
    const i = buttons.findIndex((x) => x.id === b.id)
    onChange(i >= 0 ? buttons.map((x) => (x.id === b.id ? b : x)) : [...buttons, b])
    setEdit(undefined)
  }
  const move = (id: string, beforeId: string) => {
    const b = buttons.find((x) => x.id === id)
    if (!b || id === beforeId) return
    const rest = buttons.filter((x) => x.id !== id)
    rest.splice(rest.findIndex((x) => x.id === beforeId), 0, b)
    onChange(rest)
  }

  return (
    <div className="button-bar">
      {buttons.map((b) => (
        <button
          key={b.id}
          className="cmd-btn"
          style={b.color ? { borderColor: b.color, color: b.color } : undefined}
          title={(b.target === 'many' ? 'Sends to every tab picked in Send to many:\n' : '') + b.text}
          onClick={() => onRun(b)}
          onContextMenu={(e) => {
            e.preventDefault()
            setMenu({
              x: e.clientX,
              y: e.clientY,
              items: [
                { label: 'Edit…', icon: <Pencil size={14} />, run: () => setEdit(b) },
                { label: 'Duplicate', icon: <Copy size={14} />, run: () => onChange([...buttons, { ...b, id: crypto.randomUUID(), label: b.label + ' copy' }]) },
                null,
                { label: 'Delete', icon: <Trash2 size={14} />, danger: true, run: () => onChange(buttons.filter((x) => x.id !== b.id)) }
              ]
            })
          }}
          draggable
          onDragStart={() => setDrag(b.id)}
          onDragOver={(e) => drag && e.preventDefault()}
          onDrop={() => drag && move(drag, b.id)}
          onDragEnd={() => setDrag(undefined)}
        >
          {b.label}
        </button>
      ))}
      <button className="icon-btn" title="Add a button" onClick={() => setEdit({ id: crypto.randomUUID(), label: '', text: '', enter: true, target: 'active' })}>
        <Plus size={14} />
      </button>
      {buttons.length === 0 && <span className="hint">Buttons type saved commands, e.g. “show run” or a config snippet. Click + to add one.</span>}
      <span className="spacer" />
      <button className="icon-btn" title="Hide the button bar (Ctrl+Shift+U)" onClick={onClose}>
        <X size={13} />
      </button>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(undefined)} />}
      {edit && <ButtonEditor button={edit} onSave={save} onClose={() => setEdit(undefined)} />}
    </div>
  )
}

function ButtonEditor({ button, onSave, onClose }: { button: CommandButton; onSave: (b: CommandButton) => void; onClose: () => void }) {
  const [b, setB] = useState(button)
  const ok = b.label.trim() && b.text.trim()
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h2>{button.label ? 'Edit button' : 'New button'}</h2>
        <label>
          Label
          <input autoFocus value={b.label} placeholder="show run" onChange={(e) => setB({ ...b, label: e.target.value })} />
        </label>
        <label>
          Commands, one per line
          <textarea
            className="mono"
            rows={6}
            spellCheck={false}
            value={b.text}
            placeholder={'terminal length 0\nshow running-config'}
            onChange={(e) => setB({ ...b, text: e.target.value })}
          />
        </label>
        <span className="hint">A line with only {'{wait 2}'} pauses two seconds. The line delay from Settings › Terminal applies between lines.</span>
        <label className="check">
          <input type="checkbox" checked={b.enter} onChange={(e) => setB({ ...b, enter: e.target.checked })} /> Press Enter after each line
        </label>
        <label>
          Send to
          <select value={b.target} onChange={(e) => setB({ ...b, target: e.target.value as CommandButton['target'] })}>
            <option value="active">The active tab</option>
            <option value="many">Every tab picked in Send to many</option>
          </select>
        </label>
        <div className="colors" title="Button color">
          {COLORS.filter(Boolean).map((c) => (
            <button type="button" key={c} className={b.color === c ? 'sel' : ''} style={{ background: c }} onClick={() => setB({ ...b, color: b.color === c ? undefined : c })} />
          ))}
        </div>
        <div className="modal-actions">
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!ok} onClick={() => onSave({ ...b, label: b.label.trim() })}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

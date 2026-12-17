import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { parseScript } from '@shared/loginScript'
import type { Host } from '@shared/types'

/** An ordered list of saved SSH hosts to go through first (ProxyJump). */
export function JumpHostsField({
  value,
  onChange,
  hosts,
  selfId,
  inheritedHint
}: {
  value?: string[]
  onChange: (ids: string[] | undefined) => void
  hosts: Host[]
  selfId?: string
  inheritedHint: string
}) {
  const ids = value ?? []
  const [adding, setAdding] = useState('')
  const usable = hosts.filter((h) => h.protocol === 'ssh' && h.host && h.id !== selfId && !ids.includes(h.id))
  const set = (next: string[]) => onChange(next.length ? next : undefined)
  const move = (i: number, d: number) => {
    const n = [...ids]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    set(n)
  }
  return (
    <div className="field">
      <span className="field-label">Jump hosts</span>
      {ids.length === 0 && <span className="hint">{inheritedHint}</span>}
      {ids.map((id, i) => {
        const h = hosts.find((x) => x.id === id)
        return (
          <div key={id} className="jump-row">
            <span className="jump-n">{i + 1}</span>
            <span className="grow">
              {h ? h.name : 'A deleted host'} {h && <span className="muted">{`${h.username ? h.username + '@' : ''}${h.host}${h.port && h.port !== 22 ? ':' + h.port : ''}`}</span>}
            </span>
            <button type="button" className="icon-btn" disabled={i === 0} title="Earlier" onClick={() => move(i, -1)}>
              <ArrowUp size={13} />
            </button>
            <button type="button" className="icon-btn" disabled={i === ids.length - 1} title="Later" onClick={() => move(i, 1)}>
              <ArrowDown size={13} />
            </button>
            <button type="button" className="icon-btn" title="Remove" onClick={() => set(ids.filter((x) => x !== id))}>
              <X size={13} />
            </button>
          </div>
        )
      })}
      <div className="jump-add">
        <select value={adding} onChange={(e) => setAdding(e.target.value)}>
          <option value="">{usable.length ? 'Add a saved SSH host to go through…' : 'No other saved SSH hosts'}</option>
          {usable.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name} ({h.host})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn"
          disabled={!adding}
          onClick={() => {
            set([...ids, adding])
            setAdding('')
          }}
        >
          <Plus size={13} /> Add
        </button>
      </div>
      {ids.length > 0 && <span className="hint">Connects to each in order, then to this host through them. Each uses its own saved login.</span>}
    </div>
  )
}

export function LoginScriptField({ value, onChange, placeholderHint }: { value?: string; onChange: (s: string | undefined) => void; placeholderHint: string }) {
  const { errors } = parseScript(value ?? '')
  return (
    <label>
      Login script
      <textarea
        className="mono"
        rows={value ? Math.min(8, value.split('\n').length + 1) : 3}
        spellCheck={false}
        value={value ?? ''}
        placeholder={'expect #\nsend terminal length 0\nenable'}
        onChange={(e) => onChange(e.target.value.trim() ? e.target.value : undefined)}
      />
      <span className="hint">
        Runs after connecting. One step per line: <code>expect</code> text, <code>send</code> a line (with Enter), <code>type</code> without Enter,{' '}
        <code>wait</code> seconds, <code>enable</code> for the enable password. {placeholderHint}
      </span>
      {errors.length > 0 && <span className="bad-text">{errors[0]}</span>}
    </label>
  )
}

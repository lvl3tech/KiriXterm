import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface ConfirmOptions {
  title: string
  body?: ReactNode
  /** Radio choices; the first is selected by default. */
  choices?: { value: string; label: string; hint?: string; danger?: boolean }[]
  confirmLabel?: string
  danger?: boolean
}
export type ConfirmResult = { ok: boolean; choice?: string }

/** A styled confirmation dialog. Escape or clicking outside cancels; Enter confirms. */
export function ConfirmDialog({ opts, onDone }: { opts: ConfirmOptions; onDone: (r: ConfirmResult) => void }) {
  const [choice, setChoice] = useState(opts.choices?.[0]?.value)
  const danger = opts.danger || opts.choices?.find((c) => c.value === choice)?.danger
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => btn.current?.focus(), [])
  return (
    <div className="modal-backdrop" onMouseDown={() => onDone({ ok: false })}>
      <div
        className="modal confirm"
        role="alertdialog"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone({ ok: false })
        }}
      >
        <h2>{opts.title}</h2>
        {opts.body && <div className="confirm-body">{opts.body}</div>}
        {opts.choices && (
          <div className="choices">
            {opts.choices.map((c) => (
              <label key={c.value} className={'choice' + (choice === c.value ? ' sel' : '')}>
                <input type="radio" name="confirm-choice" checked={choice === c.value} onChange={() => setChoice(c.value)} />
                <span>
                  <span className={c.danger ? 'danger-text' : ''}>{c.label}</span>
                  {c.hint && <span className="hint">{c.hint}</span>}
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="modal-actions">
          <span className="spacer" />
          <button className="btn" onClick={() => onDone({ ok: false })}>
            Cancel
          </button>
          <button ref={btn} className={'btn ' + (danger ? 'destructive' : 'primary')} onClick={() => onDone({ ok: true, choice })}>
            {opts.confirmLabel ?? 'OK'}
          </button>
        </div>
      </div>
    </div>
  )
}

export interface MenuItem {
  label: string
  icon?: ReactNode
  danger?: boolean
  disabled?: boolean
  run: () => void
}

/** A right-click menu at screen coordinates. `null` items draw a separator. */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: (MenuItem | null)[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  useEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (r) setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) })
    const close = () => onClose()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('mousedown', close)
    window.addEventListener('blur', close)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('blur', close)
      window.removeEventListener('keydown', key)
    }
  }, [x, y, onClose])
  return (
    <div ref={ref} className="ctxmenu" style={{ left: pos.x, top: pos.y }} onMouseDown={(e) => e.stopPropagation()}>
      {items.map((it, i) =>
        it ? (
          <button
            key={i}
            disabled={it.disabled}
            className={it.danger ? 'danger-text' : ''}
            onClick={() => {
              onClose()
              it.run()
            }}
          >
            <span className="ctx-icon">{it.icon}</span>
            {it.label}
          </button>
        ) : (
          <hr key={i} />
        )
      )}
    </div>
  )
}

/** Strips Electron's "Error invoking remote method" prefix. */
export const errText = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

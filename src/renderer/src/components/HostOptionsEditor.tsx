import { useEffect, useState } from 'react'
import { ENCODINGS, type HostOptions } from '@shared/types'
import type { TermScheme } from '@shared/termSchemes'
import { allSchemes } from '../theme'

/**
 * Per-host or per-folder settings. Every field starts as "Inherited": the value then comes from the
 * folder above, or from Settings.
 */
export function HostOptionsEditor({ value, onChange, showLogin = true }: { value?: HostOptions; onChange: (o: HostOptions | undefined) => void; showLogin?: boolean }) {
  const o = value ?? {}
  const [schemes, setSchemes] = useState<TermScheme[]>([])
  useEffect(() => {
    window.kiri.settings.get().then((s) => setSchemes(s.customSchemes)).catch(() => {})
  }, [])
  const set = <K extends keyof HostOptions>(k: K, v: HostOptions[K] | undefined) => {
    const next = { ...o, [k]: v }
    if (v === undefined || v === '') delete next[k]
    onChange(Object.keys(next).length ? next : undefined)
  }
  const tri = (k: 'legacySsh' | 'autoLogin' | 'logAuto' | 'autoReconnect') => (
    <select value={o[k] === undefined ? '' : o[k] ? 'on' : 'off'} onChange={(e) => set(k, e.target.value === '' ? undefined : e.target.value === 'on')}>
      <option value="">Inherited</option>
      <option value="on">On</option>
      <option value="off">Off</option>
    </select>
  )
  const num = (k: 'keepaliveSec' | 'connectTimeoutSec' | 'fontSize' | 'scrollback' | 'pasteLineDelayMs' | 'pasteCharDelayMs', placeholder = 'Inherited') => (
    <input type="number" value={o[k] ?? ''} placeholder={placeholder} onChange={(e) => set(k, e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)))} />
  )
  const count = Object.keys(o).length

  return (
    <details className="options-editor" open={count > 0 || undefined}>
      <summary>Advanced settings{count ? ` (${count} changed)` : ''}</summary>
      <span className="hint">Anything left as Inherited comes from the folder above, or from Settings.</span>
      <div className="grid2">
        <label>
          Older SSH algorithms
          {tri('legacySsh')}
        </label>
        {showLogin && (
          <label>
            Auto login (Telnet, serial)
            {tri('autoLogin')}
          </label>
        )}
        <label>
          Character set
          <select value={o.encoding ?? ''} onChange={(e) => set('encoding', (e.target.value || undefined) as HostOptions['encoding'])}>
            <option value="">Inherited</option>
            {ENCODINGS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Backspace sends
          <select value={o.backspace ?? ''} onChange={(e) => set('backspace', (e.target.value || undefined) as HostOptions['backspace'])}>
            <option value="">Inherited</option>
            <option value="del">DEL (^?)</option>
            <option value="ctrl-h">Ctrl+H (^H)</option>
          </select>
        </label>
        <label>
          Terminal type
          <input value={o.terminalType ?? ''} placeholder="Inherited" onChange={(e) => set('terminalType', e.target.value.trim() || undefined)} />
        </label>
        <label>
          Keepalive (seconds)
          {num('keepaliveSec')}
        </label>
        <label>
          Connection timeout (seconds)
          {num('connectTimeoutSec')}
        </label>
        <label>
          Font size
          {num('fontSize')}
        </label>
        <label>
          Font
          <input value={o.fontFamily ?? ''} placeholder="Inherited" onChange={(e) => set('fontFamily', e.target.value || undefined)} />
        </label>
        <label>
          Scrollback (lines)
          {num('scrollback')}
        </label>
        <label>
          Cursor
          <select value={o.cursorStyle ?? ''} onChange={(e) => set('cursorStyle', (e.target.value || undefined) as HostOptions['cursorStyle'])}>
            <option value="">Inherited</option>
            <option value="bar">Bar</option>
            <option value="block">Block</option>
            <option value="underline">Underline</option>
          </select>
        </label>
        <label>
          Color scheme
          <select value={o.termScheme ?? ''} onChange={(e) => set('termScheme', e.target.value || undefined)}>
            <option value="">Inherited</option>
            {allSchemes(schemes).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Log sessions automatically
          {tri('logAuto')}
        </label>
        <label>
          Log folder
          <input value={o.logDir ?? ''} placeholder="Inherited" onChange={(e) => set('logDir', e.target.value || undefined)} />
        </label>
        <label>
          Paste pause per line (ms)
          {num('pasteLineDelayMs')}
        </label>
        <label>
          Paste pause per character (ms)
          {num('pasteCharDelayMs')}
        </label>
        <label>
          Keyword highlighting
          <select
            value={o.highlightSets === undefined ? '' : o.highlightSets.join(',') || 'none'}
            onChange={(e) => set('highlightSets', e.target.value === '' ? undefined : e.target.value === 'none' ? [] : e.target.value.split(','))}
          >
            <option value="">Inherited</option>
            <option value="aruba,common">Aruba</option>
            <option value="cisco,common">Cisco</option>
            <option value="aruba,cisco,common">Aruba and Cisco</option>
            <option value="common">General words only</option>
            <option value="none">Off</option>
          </select>
        </label>
        <label title="Reconnect by itself after the connection drops (not after you log out).">
          Reconnect when dropped
          {tri('autoReconnect')}
        </label>
        <label title="socks5://host:1080 or http://host:8080. A login is asked for when the proxy wants one.">
          Proxy
          <input value={o.proxy ?? ''} placeholder="Inherited" onChange={(e) => set('proxy', e.target.value.trim() || undefined)} />
        </label>
      </div>
    </details>
  )
}

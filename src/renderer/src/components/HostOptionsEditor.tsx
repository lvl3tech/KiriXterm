import { useEffect, useState } from 'react'
import { ENCODINGS, type HostOptions } from '@shared/types'
import type { TermScheme } from '@shared/termSchemes'
import { allSchemes } from '../theme'
import { LookPreview } from './LookPreview'
import { DEFAULT_SETTINGS, type Settings } from '@shared/types'
import { normalizeHex } from '@shared/termSchemes'

/**
 * Per-host or per-folder settings. Every field starts as "Inherited": the value then comes from the
 * folder above, or from Settings.
 */
export function HostOptionsEditor({ value, onChange, showLogin = true }: { value?: HostOptions; onChange: (o: HostOptions | undefined) => void; showLogin?: boolean }) {
  const o = value ?? {}
  const [schemes, setSchemes] = useState<TermScheme[]>([])
  const [global, setGlobal] = useState<Settings>(DEFAULT_SETTINGS)
  useEffect(() => {
    window.kiri.settings.get().then((s) => (setSchemes(s.customSchemes), setGlobal(s))).catch(() => {})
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
  const color = (k: 'colorBackground' | 'colorForeground' | 'colorCursor' | 'colorSelection', fallback: string) => (
    <span className="look-colors">
      <input type="color" value={normalizeHex(o[k]) ?? fallback} onChange={(e) => set(k, e.target.value)} />
      {o[k] ? <button type="button" className="btn small ghost" onClick={() => set(k, undefined)}>Reset</button> : <span className="muted">Inherited</span>}
    </span>
  )
  const dark = global.theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : global.theme === 'dark'
  const opacity = o.terminalOpacity ?? global.terminalOpacity

  return (
    <details className="options-editor" open={count > 0 || undefined}>
      <summary>Advanced settings{count ? ` (${count} changed)` : ''}</summary>
      <span className="hint">Anything left as Inherited comes from the folder above, or from Settings.</span>
      <LookPreview
        look={{ ...global, ...(Object.fromEntries(Object.entries(o).filter(([k]) => ['fontFamily', 'fontSize', 'lineHeight', 'cursorStyle', 'cursorBlink', 'terminalOpacity', 'colorBackground', 'colorForeground', 'colorCursor', 'colorSelection'].includes(k))) as Partial<Settings>) }}
        schemeId={o.termScheme ?? (dark ? global.termScheme : global.termSchemeLight)}
        customSchemes={schemes}
        dark={dark}
      />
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
        <label title="Lets the window behind show through. Inherited uses Settings.">
          Background opacity
          <span className="num">
            <input type="range" min={0} max={100} value={Math.round(opacity * 100)} onChange={(e) => set('terminalOpacity', Number(e.target.value) / 100)} />
            <span className="muted">{Math.round(opacity * 100)}%</span>
            {o.terminalOpacity !== undefined && <button type="button" className="btn small ghost" onClick={() => set('terminalOpacity', undefined)}>Reset</button>}
          </span>
        </label>
        <label>
          Blinking cursor
          <select value={o.cursorBlink === undefined ? '' : o.cursorBlink ? 'on' : 'off'} onChange={(e) => set('cursorBlink', e.target.value === '' ? undefined : e.target.value === 'on')}>
            <option value="">Inherited</option>
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label>Cursor color{color('colorCursor', '#c8b7ff')}</label>
        <label>Background color{color('colorBackground', '#171b2d')}</label>
        <label>Text color{color('colorForeground', '#e3e7f6')}</label>
        <label>Selection color{color('colorSelection', '#5b4c86')}</label>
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

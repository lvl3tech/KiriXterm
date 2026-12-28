import { describe, expect, it } from 'vitest'
import { applyColorOverrides, BUILTIN_SCHEMES, clampOpacity, normalizeHex } from '../src/shared/termSchemes'
import { explicitLook, effectiveOptions } from '../src/main/library'
import { DEFAULT_SETTINGS, type Folder, type Host } from '../src/shared/types'
import { parseSettingsJson } from '../src/shared/settingsJson'

describe('live look helpers', () => {
  it('normalizes hex colors and rejects bad ones', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc')
    expect(normalizeHex(' #1A2b3C ')).toBe('#1a2b3c')
    expect(normalizeHex('red')).toBeUndefined()
    expect(normalizeHex(5)).toBeUndefined()
  })
  it('allows opacity from 0 to 1 and treats junk as solid', () => {
    expect(clampOpacity(0)).toBe(0)
    expect(clampOpacity(0.35)).toBe(0.35)
    expect(clampOpacity(7)).toBe(1)
    expect(clampOpacity(-1)).toBe(0)
    expect(clampOpacity(undefined)).toBe(1)
    expect(clampOpacity('x')).toBe(1)
  })
  it('lays color overrides over a scheme and ignores empty or invalid ones', () => {
    const sc = BUILTIN_SCHEMES[0]
    const o = applyColorOverrides(sc, { colorBackground: '#000', colorCursor: '#ff0000', colorForeground: '', colorSelection: 'nope' })
    expect(o.background).toBe('#000000')
    expect(o.cursor).toBe('#ff0000')
    expect(o.foreground).toBe(sc.foreground)
    expect(o.selection).toBe(sc.selection)
    expect(o.ansi).toBe(sc.ansi)
  })
  it('accepts the new settings in hand-edited JSON', () => {
    expect(parseSettingsJson('{"terminalOpacity":0,"colorCursor":"#fff"}').errors).toEqual([])
    expect(DEFAULT_SETTINGS.colorBackground).toBe('')
  })
})

describe('per-host look inheritance', () => {
  const folder = { id: 'f', name: 'F', defaults: { options: { terminalOpacity: 0.5, colorCursor: '#00ff00', fontSize: 18 } } } as unknown as Folder
  const host = { id: 'h', name: 'H', folderId: 'f', options: { terminalOpacity: 0.2 } } as unknown as Host
  const lib = { folders: [folder] }
  it('lists only what a host or folder set itself, host over folder', () => {
    expect(explicitLook(lib, host)).toEqual({ terminalOpacity: 0.2, colorCursor: '#00ff00', fontSize: 18 })
  })
  it('lists nothing when nothing is set, so Settings changes stay live', () => {
    expect(explicitLook({ folders: [] }, { id: 'x', name: 'X' } as unknown as Host)).toEqual({})
  })
  it('does not push global look values into a host’s effective options', () => {
    const eff = effectiveOptions({ folders: [] }, { id: 'x', name: 'X' } as unknown as Host, DEFAULT_SETTINGS)
    expect(eff.terminalOpacity).toBeUndefined()
    expect(eff.colorBackground).toBeUndefined()
    expect(eff.fontSize).toBe(DEFAULT_SETTINGS.fontSize)
  })
})

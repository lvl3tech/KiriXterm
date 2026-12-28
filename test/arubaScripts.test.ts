import { describe, expect, it } from 'vitest'
import { ARUBA_CX_SCRIPTS, cleanScriptText, scriptFromFile } from '../src/shared/arubaScripts'
import { ARUBA_LIBRARY } from '../src/shared/arubaSnippets'
import { askedVars, fillSnippet, toKeystrokes } from '../src/shared/snippets'
import { DEFAULT_SETTINGS } from '../src/shared/types'
import { comboOf, SHORTCUTS } from '../src/shared/shortcuts'

describe('starter AOS-CX scripts', () => {
  it('are unique, multi-line scripts that ship in the default settings', () => {
    expect(new Set(ARUBA_CX_SCRIPTS.map((s) => s.id)).size).toBe(ARUBA_CX_SCRIPTS.length)
    for (const s of ARUBA_CX_SCRIPTS) {
      expect(s.script).toBe(true)
      expect(s.platform).toBe('aos-cx')
      expect(s.description).toBeTruthy()
      expect(DEFAULT_SETTINGS.snippets).toContainEqual(s)
    }
    expect(ARUBA_LIBRARY).toEqual(expect.arrayContaining(ARUBA_CX_SCRIPTS))
  })

  it('check before sending anything that changes the switch, and leave config mode', () => {
    for (const s of ARUBA_CX_SCRIPTS) {
      const readOnly = s.text.split('\n').every((l) => l.startsWith('show '))
      expect(!!s.confirm).toBe(!readOnly)
      if (s.text.includes('configure terminal')) expect(s.text.split('\n').pop()).toBe('end')
    }
  })

  it('fills in the VLAN script and turns it into keystrokes', () => {
    const vlan = ARUBA_CX_SCRIPTS.find((s) => s.id.endsWith('-vlan'))!
    expect(askedVars(vlan.text).map((v) => v.name)).toEqual(['vlan', 'name'])
    const text = fillSnippet(vlan.text, {}, { vlan: '20', name: 'Voice' })
    expect(text).toBe('configure terminal\nvlan 20\nname Voice\nend')
    expect(toKeystrokes(text, vlan.enter)).toBe('configure terminal\rvlan 20\rname Voice\rend\r')
  })

  it('keeps default values for ports and VLAN lists', () => {
    const trunk = ARUBA_CX_SCRIPTS.find((s) => s.id.endsWith('-trunk-port'))!
    expect(fillSnippet(trunk.text, {}, { port: '1/1/48' })).toContain('vlan trunk native 1\nvlan trunk allowed 10,20,30')
  })
})

describe('script files', () => {
  it('drops blank lines and # or ! comments', () => {
    expect(cleanScriptText('! backup\r\nconfigure terminal  \r\n\r\n  # note\r\nvlan 5\r\nend\r\n')).toBe('configure terminal\nvlan 5\nend')
  })

  it('names a script after its file and asks before sending', () => {
    const s = scriptFromFile('C:\\scripts\\edge_vlan-setup.txt', 'vlan {{vlan}}\n')
    expect(s).toMatchObject({ name: 'edge vlan setup', platform: 'aos-cx', script: true, confirm: true, text: 'vlan {{vlan}}' })
    expect(scriptFromFile('x.cfg', '! keep\nvlan 1', 'aos-cx', true).text).toBe('! keep\nvlan 1')
  })
})

describe('the script shortcut', () => {
  it('is Ctrl+Shift+R in the terminal and does not clash', () => {
    const run = SHORTCUTS.find((s) => s.id === 'scripts')!
    expect(run).toMatchObject({ key: 'Ctrl+Shift+R', scope: 'terminal' })
    expect(SHORTCUTS.filter((s) => s.key === run.key)).toHaveLength(1)
    expect(comboOf({ key: 'R', code: 'KeyR', ctrlKey: true, shiftKey: true, altKey: false })).toBe('Ctrl+Shift+R')
  })
})

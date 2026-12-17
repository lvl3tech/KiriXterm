import { describe, expect, it } from 'vitest'
import { askedVars, buttonsFor, fillSnippet, toKeystrokes } from '../src/shared/snippets'
import { actionFor, comboOf, conflicts, keyFor } from '../src/shared/shortcuts'

const key = (k: string, code: string, mods: Partial<{ ctrlKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: k, code, ctrlKey: false, shiftKey: false, altKey: false, ...mods })

describe('snippets', () => {
  it('finds the variables to ask for, once each, with defaults', () => {
    expect(askedVars('show vlan {{vlan:10}}\ninterface {{port}}\nno shut {{port}} on {{host}}')).toEqual([
      { name: 'vlan', def: '10' },
      { name: 'port', def: '' }
    ])
  })

  it('fills built-ins per tab and answers for the rest', () => {
    const now = new Date(2026, 11, 17, 9, 5, 7)
    expect(fillSnippet('copy run tftp://10.1.1.5/{{host}}_{{date}}.cfg', { host: 'IDF-2' }, {}, now)).toBe('copy run tftp://10.1.1.5/IDF-2_2026-12-17.cfg')
    expect(fillSnippet('vlan {{vlan:10}} {{name}}', {}, { name: 'USERS' })).toBe('vlan 10 USERS')
    expect(fillSnippet('{{HOST}}@{{address}}', { host: 'a', address: '1.2.3.4' })).toBe('a@1.2.3.4')
  })

  it('turns lines into keystrokes', () => {
    expect(toKeystrokes('conf t\ninterface 1/1/1\n')).toBe('conf t\rinterface 1/1/1\r')
    expect(toKeystrokes('show ver')).toBe('show ver')
    expect(toKeystrokes('show ver', true)).toBe('show ver\r')
    expect(toKeystrokes('a\r\nb', true)).toBe('a\rb\r')
  })

  it('shows buttons for every host or for hosts inside a folder', () => {
    const s = [
      { id: '1', name: 'all', text: 'x', button: true },
      { id: '2', name: 'site', text: 'y', button: true, folderId: 'f1' },
      { id: '3', name: 'hidden', text: 'z' }
    ]
    expect(buttonsFor(s, []).map((b) => b.id)).toEqual(['1'])
    expect(buttonsFor(s, ['f1', 'f2']).map((b) => b.id)).toEqual(['1', '2'])
  })
})

describe('shortcuts', () => {
  it('names key presses, using the physical key with Shift', () => {
    expect(comboOf(key('E', 'KeyE', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+E')
    expect(comboOf(key('!', 'Digit1', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+1')
    expect(comboOf(key(',', 'Comma', { ctrlKey: true }))).toBe('Ctrl+,')
    expect(comboOf(key('Tab', 'Tab', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+Tab')
    expect(comboOf(key('Shift', 'ShiftLeft', { shiftKey: true }))).toBeUndefined()
  })

  it('matches defaults and changed keys by scope', () => {
    expect(actionFor(key('e', 'KeyE', { ctrlKey: true, shiftKey: true }), {}, 'terminal')).toBe('enable')
    expect(actionFor(key('e', 'KeyE', { ctrlKey: true, shiftKey: true }), {}, 'app')).toBeUndefined()
    expect(actionFor(key('m', 'KeyM', { ctrlKey: true, shiftKey: true }), {}, 'app')).toBe('commandBar')
    const custom = { enable: 'Alt+E', commandBar: '' }
    expect(actionFor(key('e', 'KeyE', { altKey: true }), custom, 'terminal')).toBe('enable')
    expect(actionFor(key('m', 'KeyM', { ctrlKey: true, shiftKey: true }), custom, 'app')).toBeUndefined()
    expect(keyFor('commandBar', custom)).toBe('')
  })

  it('flags two actions on the same keys', () => {
    expect(conflicts({}).size).toBe(0)
    expect([...conflicts({ log: 'Ctrl+Shift+E' })].sort()).toEqual(['enable', 'log'])
  })
})

import { describe, expect, it } from 'vitest'
import * as lib from '../src/main/library'
import type { Host } from '../src/shared/types'

function fresh(hosts: Partial<Host>[] = []): lib.Library {
  return {
    hosts: hosts.map((h, i) => ({ id: 'h' + i, name: 'host' + i, protocol: 'ssh', ...h })) as Host[],
    folders: [],
    credentials: [],
    vault: {},
    credVault: {},
    aiProviders: [],
    aiKeys: {},
    trash: []
  }
}
const pathOf = (l: lib.Library, h: Host) => lib.folderPath(l, h.folderId).map((f) => f.name).join(' > ')

describe('library', () => {
  it('migrates flat MobaXterm group paths into nested folders, sharing parents', () => {
    const l = fresh([
      { group: 'TEAM 2 / ANTIOCH HS 93 / IDFS' },
      { group: 'TEAM 2 / ANTIOCH HS 93 / LABS' },
      { group: 'Team 2\\Cambridge ELC' },
      { group: '' }
    ])
    expect(lib.migrate(l)).toBe(true)
    expect(pathOf(l, l.hosts[0])).toBe('TEAM 2 > ANTIOCH HS 93 > IDFS')
    expect(pathOf(l, l.hosts[1])).toBe('TEAM 2 > ANTIOCH HS 93 > LABS')
    expect(pathOf(l, l.hosts[2])).toBe('TEAM 2 > Cambridge ELC')
    expect(l.hosts[3].folderId).toBeUndefined()
    expect(l.folders.filter((f) => !f.parentId)).toHaveLength(1)
    expect(l.folders).toHaveLength(5)
    expect(l.hosts.every((h) => h.group === undefined)).toBe(true)
    expect(lib.migrate(l)).toBe(false)
  })

  it('deleting a folder with moveUp keeps its contents and Undo puts them back', () => {
    const l = fresh([{ group: 'A / B' }, { group: 'A / B / C' }])
    lib.migrate(l)
    const b = l.folders.find((f) => f.name === 'B')!
    const a = l.folders.find((f) => f.name === 'A')!
    expect(lib.folderStats(l, b.id)).toEqual({ hosts: 2, folders: 1 })
    const rec = lib.removeFolder(l, b.id, 'moveUp')!
    expect(l.hosts).toHaveLength(2)
    expect(l.hosts[0].folderId).toBe(a.id)
    expect(l.folders.find((f) => f.name === 'C')!.parentId).toBe(a.id)
    lib.restore(l, rec.id)
    expect(pathOf(l, l.hosts[0])).toBe('A > B')
    expect(pathOf(l, l.hosts[1])).toBe('A > B > C')
    expect(l.trash).toHaveLength(0)
  })

  it('deleting a folder with everything inside goes to the trash with secrets and restores fully', () => {
    const l = fresh([{ group: 'A / B' }, { group: 'A / B / C' }, { group: 'Other' }])
    lib.migrate(l)
    l.vault.h1 = 'secret'
    const a = l.folders.find((f) => f.name === 'A')!
    const rec = lib.removeFolder(l, a.id, 'all')!
    expect(rec.detail).toBe('2 hosts, 2 folders')
    expect(l.hosts.map((h) => h.id)).toEqual(['h2'])
    expect(l.vault.h1).toBeUndefined()
    lib.restore(l, rec.id)
    expect(l.hosts).toHaveLength(3)
    expect(l.vault.h1).toBe('secret')
    expect(pathOf(l, l.hosts.find((h) => h.id === 'h1')!)).toBe('A > B > C')
  })

  it('restores a host to the top level if its folder is gone', () => {
    const l = fresh([{ group: 'A' }])
    lib.migrate(l)
    const rec = lib.removeHost(l, 'h0')!
    lib.removeFolder(l, l.folders[0].id, 'all')
    lib.restore(l, rec.id)
    expect(l.hosts[0].folderId).toBeUndefined()
  })

  it('credentials: usage, delete detaches hosts, restore reattaches', () => {
    const l = fresh([{}, {}])
    l.credentials.push({ id: 'c1', name: 'prod admin', username: 'admin', kind: 'password', hasSecret: true })
    l.credVault.c1 = 'enc'
    l.hosts[0].credentialId = 'c1'
    expect(lib.credentialUsage(l, 'c1')).toBe(1)
    expect(lib.resolveLogin(l, { ...l.hosts[0], username: 'me' }).username).toBe('admin')
    const rec = lib.removeCredential(l, 'c1')!
    expect(l.hosts[0].credentialId).toBeUndefined()
    lib.restore(l, rec.id)
    expect(l.hosts[0].credentialId).toBe('c1')
    expect(l.credVault.c1).toBe('enc')
  })

  it('folder defaults are inherited by hosts without their own login', () => {
    const l = fresh([{ group: 'A / B' }])
    lib.migrate(l)
    l.credentials.push({ id: 'c1', name: 'x', kind: 'password' })
    l.folders.find((f) => f.name === 'A')!.defaults = { username: 'netops', credentialId: 'c1' }
    const r = lib.resolveLogin(l, l.hosts[0])
    expect(r.credential?.id).toBe('c1')
    expect(r.username).toBe('netops')
  })

  it('refuses to move a folder into itself and reorders hosts', () => {
    const l = fresh([{}, {}, {}])
    const a = lib.ensureFolderPath(l, 'A')!
    const b = lib.ensureFolderPath(l, 'A / B')!
    expect(lib.moveFolder(l, a, b)).toBe(false)
    lib.moveHost(l, 'h2', undefined, 'h0')
    const order = [...l.hosts].sort((x, y) => (x.order ?? 0) - (y.order ?? 0)).map((h) => h.id)
    expect(order).toEqual(['h2', 'h0', 'h1'])
  })

  it('purges trash older than 30 days', () => {
    const l = fresh([{}])
    const rec = lib.removeHost(l, 'h0')!
    rec.deletedAt = Date.now() - 31 * 24 * 3600 * 1000
    expect(lib.purgeExpired(l)).toBe(true)
    expect(l.trash).toHaveLength(0)
  })
})

import { chatModels, pickModel, AI_PRESETS } from '../src/shared/ai'
import { friendlyAiError } from '../src/main/aiErrors'

describe('AI helpers', () => {
  const openai = AI_PRESETS.find((p) => p.name === 'OpenAI')!
  it('picks a real chat model, not chat-latest or embeddings', () => {
    const models = ['chat-latest', 'gpt-4o', 'gpt-5', 'gpt-5-mini', 'gpt-5.2', 'gpt-5.2-2026-01-01', 'text-embedding-3-large', 'tts-1', 'whisper-1']
    expect(chatModels(models)).not.toContain('tts-1')
    expect(pickModel(models, openai)).toBe('gpt-5.2')
  })
  it('explains an out-of-credits 429 in plain words with a billing link', () => {
    const body = JSON.stringify({ error: { message: 'You have no credits remaining.', type: 'insufficient_quota', code: 'credit_balance_exhausted' } })
    const e = friendlyAiError({ name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5' }, 429, body)
    expect(e.message).toMatch(/out of API credits/)
    expect(e.link?.url).toContain('billing')
  })
  it('explains a bad key', () => {
    const e = friendlyAiError({ name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'x' }, 401, '{"error":{"message":"Incorrect API key"}}')
    expect(e.message).toMatch(/didn't accept the API key/)
  })
})

import { actionFor, bindingOf, comboOf, conflicts } from '../src/shared/keys'
describe('shortcuts', () => {
  const ev = (key: string, code: string, m: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) => ({
    key,
    code,
    ctrlKey: !!m.ctrl,
    shiftKey: !!m.shift,
    altKey: !!m.alt,
    metaKey: false
  })
  it('names key presses by the physical key', () => {
    expect(comboOf(ev('K', 'KeyK', { ctrl: true, shift: true }))).toBe('Ctrl+Shift+K')
    expect(comboOf(ev('!', 'Digit1', { ctrl: true, shift: true }))).toBe('Ctrl+Shift+1')
    expect(comboOf(ev(',', 'Comma', { ctrl: true }))).toBe('Ctrl+,')
    expect(comboOf(ev('Shift', 'ShiftLeft', { shift: true }))).toBeUndefined()
  })
  it('uses overrides, can turn a shortcut off, and finds clashes', () => {
    expect(actionFor({}, ev('m', 'KeyM', { ctrl: true, shift: true }))).toBe('broadcast')
    expect(actionFor({ broadcast: '' }, ev('m', 'KeyM', { ctrl: true, shift: true }))).toBeUndefined()
    expect(actionFor({ broadcast: 'Alt+B' }, ev('b', 'KeyB', { alt: true }))).toBe('broadcast')
    expect(bindingOf({ split: 'Ctrl+K' }, 'split')).toBe('Ctrl+K')
    expect(conflicts({ split: 'Ctrl+K' }).get('Ctrl+K')).toEqual(['palette', 'split'])
  })
})

import { describe, expect, it } from 'vitest'
import { addArubaSnippets, ARUBA_LIBRARY, ARUBA_SNIPPETS, SNIPPET_PLATFORM_LABELS } from '../src/shared/arubaSnippets'
import { askedVars, fillSnippet, toKeystrokes } from '../src/shared/snippets'
import { DEFAULT_SETTINGS } from '../src/shared/types'

describe('the Aruba snippet library', () => {
  it('preloads unique, single-line show commands for every platform', () => {
    expect(new Set(ARUBA_SNIPPETS.map((snippet) => snippet.id)).size).toBe(ARUBA_SNIPPETS.length)
    for (const platform of Object.keys(SNIPPET_PLATFORM_LABELS)) {
      expect(ARUBA_SNIPPETS.filter((snippet) => snippet.platform === platform).length).toBeGreaterThanOrEqual(10)
    }
    for (const snippet of ARUBA_SNIPPETS) {
      expect(DEFAULT_SETTINGS.snippets).toContainEqual(snippet)
      expect(snippet.text).toMatch(/^show [^\r\n]+$/)
      expect(toKeystrokes(snippet.text, snippet.enter)).toBe(snippet.text)
      expect(snippet.button).toBeFalsy()
    }
  })

  it('keeps custom snippets and any edits to an existing library entry', () => {
    const existing = [
      { id: 'user-snippet', name: 'My switch info', text: 'show system' },
      { ...ARUBA_SNIPPETS[0], name: 'Edited firmware check' }
    ]
    const migrated = addArubaSnippets(existing)
    expect(migrated.slice(0, 2)).toEqual(existing)
    expect(migrated).toHaveLength(ARUBA_LIBRARY.length + 1)
    expect(addArubaSnippets(migrated)).toEqual(migrated)
  })

  it('asks for device-specific values before inserting the command', () => {
    const port = ARUBA_SNIPPETS.find((snippet) => snippet.id === 'sn-aruba-aos-cx-port-detail')!
    const client = ARUBA_SNIPPETS.find((snippet) => snippet.id === 'sn-aruba-arubaos-8-client-mac')!
    expect(askedVars(port.text)).toEqual([{ name: 'port', def: '' }])
    expect(fillSnippet(port.text, {}, { port: '1/1/24' })).toBe('show interface 1/1/24')
    expect(fillSnippet(client.text, {}, { mac: '00:11:22:33:44:55' })).toBe('show user-table mac 00:11:22:33:44:55')
  })
})

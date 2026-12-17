import { describe, expect, it } from 'vitest'
import { friendlyNetworkError } from '../src/main/aiErrors'

const refused = Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } })

describe('friendlyNetworkError for local servers', () => {
  it('tells LM Studio users to switch the server on and shows the address', () => {
    const m = friendlyNetworkError({ name: 'LM Studio (local)', baseUrl: 'http://127.0.0.1:1234/v1' }, refused).message
    expect(m).toContain('http://127.0.0.1:1234/v1')
    expect(m).toContain('Status')
    expect(m).toContain('Running')
    expect(m).not.toContain("isn't running")
  })

  it('points Ollama users at ollama serve', () => {
    expect(friendlyNetworkError({ name: 'Ollama (local)', baseUrl: 'http://127.0.0.1:11434/v1' }, refused).message).toContain('ollama serve')
  })

  it('keeps remote hosts short', () => {
    expect(friendlyNetworkError({ name: 'X', baseUrl: 'https://api.example.com/v1' }, refused).message).toBe("Couldn't connect to api.example.com.")
  })
})

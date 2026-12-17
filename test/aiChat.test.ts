import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeThinkSplitter, openAiChat } from '../src/main/ai'
import type { AiProvider } from '../src/shared/ai'

let server: Server
let mode = ''
let provider: AiProvider

const sse = (res: import('node:http').ServerResponse, events: unknown[], done = true) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const e of events) res.write(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`)
  if (done) res.write('data: [DONE]\n\n')
  res.end()
}
const d = (delta: object, finish_reason: string | null = null) => ({ choices: [{ delta, finish_reason }] })

beforeAll(async () => {
  server = createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      if (mode === 'reasoning') return sse(res, [d({ role: 'assistant' }), d({ reasoning_content: 'Let me ' }), d({ reasoning_content: 'think.' }), d({ content: 'Hello' }), d({ content: ' there' }, 'stop')])
      if (mode === 'inline') return sse(res, [d({ content: '<thi' }), d({ content: 'nk>pondering</th' }), d({ content: 'ink>Answer' }, 'stop')])
      if (mode === 'thinkOnly') return sse(res, [d({ reasoning_content: 'hmm' }, 'length')])
      if (mode === 'empty') return sse(res, [d({}, 'stop')])
      if (mode === 'streamError') return sse(res, [d({ content: 'Par' }), { error: { message: 'Model unloaded.' } }], false)
      if (mode === 'context') {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({ error: 'Trying to keep the first 9000 tokens when context overflows. However, the model is loaded with context length of only 8192 tokens.' }))
      }
      if (mode === 'truncated') return sse(res, [d({ content: 'Partial' }, 'length')])
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  provider = { id: 'x', name: 'LM Studio (local)', kind: 'openai', baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, model: 'gemma' } as AiProvider
})
afterAll(() => server.close())

const run = async (m: string) => {
  mode = m
  const text: string[] = []
  const think: string[] = []
  let error = ''
  try {
    await openAiChat(provider, undefined, [{ role: 'user', content: 'hi' }], new AbortController(), (t) => text.push(t), (t) => think.push(t))
  } catch (e) {
    error = (e as Error).message
  }
  return { text: text.join(''), think: think.join(''), error }
}

describe('openAiChat against an LM Studio style server', () => {
  it('shows reasoning_content as thinking and content as the answer', async () => {
    expect(await run('reasoning')).toEqual({ text: 'Hello there', think: 'Let me think.', error: '' })
  })
  it('splits inline <think> tags, even when a tag is cut across chunks', async () => {
    expect(await run('inline')).toEqual({ text: 'Answer', think: 'pondering', error: '' })
  })
  it('says so when the model only thought and ran out of room', async () => {
    const r = await run('thinkOnly')
    expect(r.think).toBe('hmm')
    expect(r.error).toContain('ran out of room while thinking')
  })
  it('does not leave a silent empty bubble', async () => {
    expect((await run('empty')).error).toContain('empty reply')
  })
  it('surfaces an error sent inside the stream', async () => {
    const r = await run('streamError')
    expect(r.error).toContain('Model unloaded.')
  })
  it('explains a context overflow', async () => {
    const r = await run('context')
    expect(r.error).toContain('context window')
    expect(r.error).toContain('Terminal lines sent as context')
  })
  it('flags a cut-off reply', async () => {
    expect((await run('truncated')).text).toContain('cut off')
  })
})

describe('makeThinkSplitter', () => {
  it('passes plain text through', () => {
    const out: string[] = []
    const s = makeThinkSplitter((t) => out.push(t), () => {})
    s.push('a < b and 2 <3')
    s.flush()
    expect(out.join('')).toBe('a < b and 2 <3')
  })
})

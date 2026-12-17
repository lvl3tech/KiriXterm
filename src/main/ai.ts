import Anthropic from '@anthropic-ai/sdk'
import type { WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { SYSTEM_PROMPT, type AiProvider, type ChatMessage } from '@shared/ai'
import { friendlyAiError, friendlyNetworkError, type FriendlyError } from './aiErrors'

/** An error that already carries a plain-language message for the user. */
export class AiError extends Error {
  constructor(public friendly: FriendlyError) {
    super(friendly.message)
  }
}

/** Converts SDK, HTTP and network errors into an AiError. */
export function toAiError(p: AiProvider, e: unknown): AiError {
  if (e instanceof AiError) return e
  const err = e as Error & { status?: number; error?: unknown; cause?: { code?: string } }
  if (typeof err.status === 'number') return new AiError(friendlyAiError(p, err.status, JSON.stringify(err.error ?? { message: err.message })))
  return new AiError(friendlyNetworkError(p, err))
}

const running = new Map<string, AbortController>()

/**
 * Streams a chat reply to the renderer as ai:chunk / ai:done / ai:error events.
 * Returns a request id the renderer can pass to cancel().
 */
export function startChat(wc: WebContents, provider: AiProvider, apiKey: string | undefined, messages: ChatMessage[]) {
  const id = randomUUID()
  const ctrl = new AbortController()
  running.set(id, ctrl)
  const send = (ch: string, ...a: unknown[]) => !wc.isDestroyed() && wc.send(ch, id, ...a)

  const job = provider.kind === 'anthropic' ? anthropicChat(provider, apiKey, messages, ctrl, (t) => send('ai:chunk', t)) : openAiChat(provider, apiKey, messages, ctrl, (t) => send('ai:chunk', t))
  job
    .then(() => send('ai:done'))
    .catch((e: Error) => {
      if (ctrl.signal.aborted) return send('ai:error', 'Stopped.')
      const f = toAiError(provider, e).friendly
      send('ai:error', f.message, f.link)
    })
    .finally(() => running.delete(id))
  return id
}

export function cancelChat(id: string) {
  running.get(id)?.abort()
}

async function anthropicChat(p: AiProvider, apiKey: string | undefined, messages: ChatMessage[], ctrl: AbortController, onText: (t: string) => void) {
  if (!apiKey) throw new Error('Add an Anthropic API key in AI settings first.')
  const client = new Anthropic({ apiKey, baseURL: p.baseUrl || undefined })
  const stream = client.beta.messages.stream(
    {
      model: p.model || 'claude-opus-5-5',
      max_tokens: 64000,
      output_config: { effort: 'medium' },
      // On a policy decline, let the API retry on a suitable fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM_PROMPT,
      messages
    } as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming,
    { signal: ctrl.signal }
  )
  for await (const ev of stream) {
    if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') onText(ev.delta.text)
  }
  const final = await stream.finalMessage()
  if (final.stop_reason === 'refusal') onText('\n\n_The model declined to answer this request._')
  if (final.stop_reason === 'max_tokens') onText('\n\n_Reply was cut off at the length limit._')
}

/** Works with OpenAI and any OpenAI-compatible endpoint (DeepSeek, Kimi, GLM, Qwen, Ollama...). */
async function openAiChat(p: AiProvider, apiKey: string | undefined, messages: ChatMessage[], ctrl: AbortController, onText: (t: string) => void) {
  if (!p.baseUrl) throw new Error('Set a base URL for this provider in AI settings.')
  if (!p.model) throw new Error('Set a model name for this provider in AI settings.')
  const res = await fetch(p.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
    method: 'POST',
    signal: ctrl.signal,
    headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify({ model: p.model, stream: true, messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages] })
  })
  if (!res.ok || !res.body) throw new AiError(friendlyAiError(p, res.status, await res.text()))
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      try {
        const delta = JSON.parse(data).choices?.[0]?.delta?.content
        if (delta) onText(delta)
      } catch {
        /* ignore keep-alive or partial lines */
      }
    }
  }
}

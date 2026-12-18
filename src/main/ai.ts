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

  const job =
    provider.kind === 'anthropic'
      ? anthropicChat(provider, apiKey, messages, ctrl, (t) => send('ai:chunk', t))
      : openAiChat(provider, apiKey, messages, ctrl, (t) => send('ai:chunk', t), (t) => send('ai:thinking', t))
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

/** Splits `<think>…</think>` out of streamed text, for servers that leave a reasoning model's thoughts inline. */
export function makeThinkSplitter(onText: (t: string) => void, onThinking: (t: string) => void) {
  let inThink = false
  let hold = ''
  const emit = (t: string) => t && (inThink ? onThinking(t) : onText(t))
  return {
    push(chunk: string) {
      let s = hold + chunk
      hold = ''
      for (;;) {
        const tag = inThink ? '</think>' : '<think>'
        const at = s.indexOf(tag)
        if (at >= 0) {
          emit(s.slice(0, at))
          s = s.slice(at + tag.length)
          inThink = !inThink
          continue
        }
        // Keep back a possible half-arrived tag.
        let keep = 0
        for (let n = Math.min(tag.length - 1, s.length); n > 0; n--) if (tag.startsWith(s.slice(s.length - n))) { keep = n; break }
        emit(s.slice(0, s.length - keep))
        hold = s.slice(s.length - keep)
        return
      }
    },
    flush() {
      emit(hold)
      hold = ''
    }
  }
}

/** Works with OpenAI and any OpenAI-compatible endpoint (DeepSeek, Kimi, GLM, Qwen, Ollama, LM Studio...). */
export async function openAiChat(
  p: AiProvider,
  apiKey: string | undefined,
  messages: ChatMessage[],
  ctrl: AbortController,
  onText: (t: string) => void,
  onThinking: (t: string) => void = () => {}
) {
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
  let answered = false
  let thought = false
  let finish = ''
  const text = (t: string) => ((answered = true), onText(t))
  const think = (t: string) => ((thought = true), onThinking(t))
  const splitter = makeThinkSplitter(text, think)

  const handle = (data: string): boolean => {
    if (data === '[DONE]') return true
    let j: { error?: unknown; choices?: { delta?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null }; finish_reason?: string | null }[] }
    try {
      j = JSON.parse(data)
    } catch {
      return false
    }
    // Some servers report a failure inside the stream instead of an HTTP status.
    if (j.error) {
      const e = j.error as { message?: string } | string
      const msg = typeof e === 'string' ? e : (e.message ?? JSON.stringify(e))
      const f = friendlyAiError(p, 400, JSON.stringify({ error: j.error }))
      throw new AiError(/context window/.test(f.message) ? f : { message: `${p.name} stopped mid-reply: ${msg}` })
    }
    const c = j.choices?.[0]
    if (!c) return false
    const r = c.delta?.reasoning_content ?? c.delta?.reasoning
    if (r) think(r)
    if (c.delta?.content) splitter.push(c.delta.content)
    if (c.finish_reason) finish = c.finish_reason
    return false
  }

  outer: for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line.startsWith('data:')) continue
      if (handle(line.slice(5).trim())) break outer
    }
  }
  splitter.flush()
  if (!answered) {
    if (finish === 'length')
      throw new AiError({
        message: `${p.name} ran out of room${thought ? ' while thinking' : ''} before it wrote an answer. The model's context is too small for this chat plus the terminal output. Lower "Terminal lines sent as context" in Settings › AI & Integrations, or raise the context length where the model is loaded.`
      })
    throw new AiError({
      message: thought
        ? `${p.name} stopped after thinking without writing an answer. Try again, or pick a different model.`
        : `${p.name} sent back an empty reply. If it is a local server, check that a model is loaded and try again.`
    })
  }
  if (finish === 'length') onText('\n\n_Reply was cut off at the length limit._')
}

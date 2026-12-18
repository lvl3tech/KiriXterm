import { AI_PRESETS, type AiProvider } from '@shared/ai'

export interface FriendlyError {
  message: string
  /** A page that fixes it, such as the provider's billing or key page. */
  link?: { label: string; url: string }
}

const presetFor = (p: Pick<AiProvider, 'baseUrl' | 'name'>) =>
  AI_PRESETS.find((x) => x.baseUrl && p.baseUrl && new URL(x.baseUrl).host === safeHost(p.baseUrl)) ?? AI_PRESETS.find((x) => x.name === p.name)

function safeHost(url: string) {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

/** Pulls the provider's own error message and code out of a JSON (or plain text) error body. */
function parseBody(body: string): { message?: string; type?: string; code?: string } {
  try {
    const j = JSON.parse(body)
    const e = j.error ?? j
    if (typeof e === 'string') return { message: e }
    return { message: e.message ?? j.message, type: e.type, code: e.code ?? e.status }
  } catch {
    return { message: body.trim() || undefined }
  }
}

/** Turns an HTTP error from an AI provider into one plain sentence and, where it helps, a link. */
export function friendlyAiError(p: Pick<AiProvider, 'baseUrl' | 'name' | 'model'>, status: number, body: string): FriendlyError {
  const preset = presetFor(p)
  const name = p.name
  const { message = '', type = '', code = '' } = parseBody(body)
  const all = `${type} ${code} ${message}`.toLowerCase()
  const billing = preset?.billingUrl ? { label: 'Add credits', url: preset.billingUrl } : undefined
  const keys = preset?.keyUrl ? { label: 'Manage API keys', url: preset.keyUrl } : undefined

  if (/context.{0,20}(length|overflow|window|size)|maximum context|too many tokens|n_ctx|keep the first \d+ tokens/.test(all))
    return {
      message: `This chat plus the terminal output is longer than ${name}'s context window. Lower "Terminal lines sent as context" in Settings › AI & Integrations, start a new chat, or raise the context length where the model is loaded.${message ? ` (${message.slice(0, 200)})` : ''}`
    }
  if (/insufficient_quota|credit|balance|billing|quota|payment|402/.test(all) || status === 402)
    return {
      message: `Your ${name} account is out of API credits. The key works, but the provider won't answer until credits are added. A ChatGPT or Claude subscription doesn't include API credits.`,
      link: billing
    }
  if (status === 401 || /invalid.?api.?key|authentication|unauthorized|incorrect api key/.test(all))
    return { message: `${name} didn't accept the API key. It may have been revoked or copied incompletely. Paste it again in Settings › AI & Integrations.`, link: keys }
  if (status === 403) return { message: `${name} refused the request: this key or account doesn't have access to ${p.model || 'that model'}.${message ? ` (${message})` : ''}`, link: keys }
  if (status === 404 || /model.*(not found|does not exist)|unknown model/.test(all))
    return { message: `${name} doesn't know the model "${p.model}". Pick another one in Settings › AI & Integrations (use Test connection to load the list).` }
  if (status === 429) return { message: `${name} is rate limiting this key. Wait a minute and try again.${message ? ` (${message})` : ''}` }
  if (status === 529 || /overloaded/.test(all)) return { message: `${name} is overloaded right now. Try again in a moment.` }
  if (status >= 500) return { message: `${name} had a server error (${status}). Try again in a moment.` }
  return { message: `${name} returned an error (${status})${message ? `: ${message}` : '.'}` }
}

/** A local server refuses connections both when the app is closed and when its server switch is off, so the message covers both. */
function localRefused(p: Pick<AiProvider, 'baseUrl' | 'name'>): string {
  const at = `Couldn't reach ${p.name} at ${p.baseUrl}.`
  const how = /lm ?studio|:1234\b/i.test(`${p.name} ${p.baseUrl}`)
    ? 'In LM Studio open Developer (Model Server) and turn Status on so it says Running.'
    : /ollama|:11434\b/i.test(`${p.name} ${p.baseUrl}`)
      ? 'For Ollama, make sure it is running (the llama icon in the tray, or `ollama serve`).'
      : 'Make sure its local server is switched on.'
  return `${at} If the app is open, its local server may be off. ${how} Also check the port in the Base URL matches the one it shows.`
}

/** Network-level failures: nothing listening, no internet, DNS, timeouts. */
export function friendlyNetworkError(p: Pick<AiProvider, 'baseUrl' | 'name'>, err: Error & { cause?: { code?: string } }): FriendlyError {
  const code = err.cause?.code ?? ''
  const local = /127\.0\.0\.1|localhost/.test(p.baseUrl)
  if (code === 'ECONNREFUSED')
    return { message: local ? localRefused(p) : `Couldn't connect to ${safeHost(p.baseUrl)}.` }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return { message: `Couldn't find ${safeHost(p.baseUrl)}. Check your internet connection or the base URL.` }
  if (err.name === 'TimeoutError' || code === 'ETIMEDOUT') return { message: `${p.name} didn't answer in time. Check your connection and try again.` }
  return { message: err.message }
}

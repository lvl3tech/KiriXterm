import Anthropic from '@anthropic-ai/sdk'
import { AI_PRESETS, chatModels, type AiProvider } from '@shared/ai'
import { friendlyAiError, friendlyNetworkError } from './aiErrors'

export interface ModelCheck {
  ok: boolean
  models: string[]
  error?: string
}

/** Lists the provider's models; doubles as a "test connection" for the key and URL. */
export async function listModels(p: Pick<AiProvider, 'kind' | 'baseUrl' | 'name' | 'model'>, apiKey: string | undefined): Promise<ModelCheck> {
  try {
    if (p.kind === 'anthropic') {
      if (!apiKey) return { ok: false, models: [], error: 'Paste an API key first.' }
      const client = new Anthropic({ apiKey, baseURL: p.baseUrl || undefined, timeout: 10000, maxRetries: 0 })
      const models: string[] = []
      for await (const m of client.models.list({ limit: 100 })) models.push(m.id)
      return { ok: true, models: chatModels(models) }
    }
    if (!p.baseUrl) return { ok: false, models: [], error: 'Enter the base URL first.' }
    const res = await fetch(p.baseUrl.replace(/\/+$/, '') + '/models', {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(10000)
    })
    if (!res.ok) return { ok: false, models: [], error: friendlyAiError(p, res.status, await res.text()).message }
    const body = (await res.json()) as { data?: { id: string }[]; models?: { id?: string; name?: string }[] }
    const models = (body.data ?? body.models ?? []).map((m) => ('id' in m && m.id) || (m as { name?: string }).name || '').filter(Boolean)
    return { ok: true, models: chatModels(models) }
  } catch (e) {
    const err = e as Error & { status?: number; error?: unknown; cause?: { code?: string } }
    if (typeof err.status === 'number') return { ok: false, models: [], error: friendlyAiError(p, err.status, JSON.stringify(err.error ?? {})).message }
    return { ok: false, models: [], error: friendlyNetworkError(p, err).message }
  }
}

export interface LocalServer {
  preset: string
  baseUrl: string
  models: string[]
}

/** Looks for Ollama and LM Studio running on this PC. Nothing is sent anywhere else. */
export async function detectLocal(): Promise<LocalServer[]> {
  const candidates = AI_PRESETS.filter((p) => p.local)
  const found = await Promise.all(
    candidates.map(async (p) => {
      try {
        const res = await fetch(p.baseUrl + '/models', { signal: AbortSignal.timeout(1500) })
        if (!res.ok) return undefined
        const body = (await res.json()) as { data?: { id: string }[] }
        return { preset: p.name, baseUrl: p.baseUrl, models: (body.data ?? []).map((m) => m.id) }
      } catch {
        return undefined
      }
    })
  )
  return found.filter((x): x is LocalServer => !!x)
}

/** API keys already set as environment variables, by preset name. Values never leave the main process. */
export function envKeys(): { env: string; preset: string }[] {
  return AI_PRESETS.filter((p) => p.envVar && process.env[p.envVar]?.trim()).map((p) => ({ env: p.envVar!, preset: p.name }))
}

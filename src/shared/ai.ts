export type AiKind = 'openai' | 'anthropic'

export interface AiProvider {
  id: string
  name: string
  kind: AiKind
  baseUrl: string
  model: string
  hasKey?: boolean
}

export interface AiPreset extends Omit<AiProvider, 'id'> {
  /** Where to create an API key. */
  keyUrl?: string
  /** Where to add API credits. */
  billingUrl?: string
  /** Model ids to prefer when picking a default, best first (regular expressions). */
  prefer?: string[]
  /** Environment variable that commonly holds this provider's key. */
  envVar?: string
  /** Runs on this PC; no key needed. */
  local?: boolean
  blurb: string
}

/** Providers the user can add with one click. Model names come from the provider's model list. */
export const AI_PRESETS: AiPreset[] = [
  { name: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-opus-5-5', keyUrl: 'https://console.anthropic.com/settings/keys', billingUrl: 'https://console.anthropic.com/settings/billing', prefer: ['^claude-opus-\\d', '^claude-sonnet-\\d'], envVar: 'ANTHROPIC_API_KEY', blurb: 'Claude models' },
  { name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: '', keyUrl: 'https://platform.openai.com/api-keys', billingUrl: 'https://platform.openai.com/settings/organization/billing', prefer: ['^gpt-\\d+(\\.\\d+)?$', '^gpt-\\d'], envVar: 'OPENAI_API_KEY', blurb: 'GPT models' },
  { name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '', keyUrl: 'https://openrouter.ai/keys', billingUrl: 'https://openrouter.ai/settings/credits', prefer: ['^anthropic/claude-opus', '^anthropic/claude-sonnet'], envVar: 'OPENROUTER_API_KEY', blurb: 'Hundreds of models, one key' },
  { name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys', billingUrl: 'https://platform.deepseek.com/top_up', prefer: ['^deepseek-chat$'], envVar: 'DEEPSEEK_API_KEY', blurb: 'DeepSeek chat and reasoner' },
  { name: 'Kimi (Moonshot)', kind: 'openai', baseUrl: 'https://api.moonshot.ai/v1', model: '', keyUrl: 'https://platform.moonshot.ai/console/api-keys', envVar: 'MOONSHOT_API_KEY', blurb: 'Kimi models' },
  { name: 'GLM (Zhipu)', kind: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: '', keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', envVar: 'ZHIPUAI_API_KEY', blurb: 'GLM models' },
  { name: 'Alibaba Cloud (Qwen)', kind: 'openai', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: '', keyUrl: 'https://modelstudio.console.alibabacloud.com/', envVar: 'DASHSCOPE_API_KEY', blurb: 'Qwen models' },
  { name: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: '', keyUrl: 'https://console.groq.com/keys', envVar: 'GROQ_API_KEY', blurb: 'Very fast open models' },
  { name: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', model: '', keyUrl: 'https://console.mistral.ai/api-keys', envVar: 'MISTRAL_API_KEY', blurb: 'Mistral models' },
  { name: 'Ollama (local)', kind: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', model: '', local: true, blurb: 'Runs on this PC' },
  { name: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', model: '', local: true, blurb: 'Runs on this PC' },
  { name: 'Custom OpenAI-compatible', kind: 'openai', baseUrl: '', model: '', blurb: 'Any server with an OpenAI-style API' }
]

export interface CliAgent {
  id: string
  name: string
  /** Command that starts it. */
  command: string
  /** npm package that installs it (none for custom agents). */
  pkg?: string
  blurb?: string
  /** What the first start asks for. */
  signIn?: string
  docs?: string
}

/** Command-line AI agents the sidebar can run in an embedded terminal. */
export const CLI_AGENTS: CliAgent[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    command: 'claude',
    pkg: '@anthropic-ai/claude-code',
    blurb: "Anthropic's coding agent. It can read files, run commands you approve and explain output.",
    signIn: 'The first start opens your browser to sign in with a Claude subscription or an Anthropic Console account.',
    docs: 'https://docs.anthropic.com/en/docs/claude-code/overview'
  },
  {
    id: 'codex',
    name: 'Codex CLI',
    command: 'codex',
    pkg: '@openai/codex',
    blurb: "OpenAI's coding agent for the terminal.",
    signIn: 'The first start asks you to sign in with ChatGPT or an OpenAI API key.',
    docs: 'https://github.com/openai/codex'
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    command: 'gemini',
    pkg: '@google/gemini-cli',
    blurb: "Google's Gemini agent for the terminal.",
    signIn: 'The first start asks you to sign in with a Google account or a Gemini API key.',
    docs: 'https://github.com/google-gemini/gemini-cli'
  },
  {
    id: 'qwen',
    name: 'Qwen Code',
    command: 'qwen',
    pkg: '@qwen-code/qwen-code',
    blurb: "Alibaba's Qwen coding agent for the terminal.",
    signIn: 'The first start asks how to sign in (Qwen account or an OpenAI-compatible API key).',
    docs: 'https://github.com/QwenLM/qwen-code'
  }
]

export interface AgentStatus {
  installed: boolean
  /** Node.js and npm are available to install it. */
  npm: boolean
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export const SYSTEM_PROMPT = `You are an assistant built into a terminal and SSH client.
Help the user understand terminal output, debug errors and write shell commands.
Put each command in its own fenced code block with the shell as the language.
Never claim to have run anything: the user decides whether to insert and run a command.
Point out when a command is destructive or needs elevated rights.`

const NOT_CHAT = /embed|tts|whisper|dall-e|davinci|babbage|moderation|image|audio|realtime|transcribe|search|computer-use|sora|instruct|rerank|ocr/i

/** Models usable for chat, newest-looking first. Lists from providers mix in embeddings, speech, images and so on. */
export function chatModels(models: string[]): string[] {
  const nums = (id: string) => (id.match(/\d+(\.\d+)?/g) ?? []).map(Number)
  const cmp = (a: string, b: string) => {
    const x = nums(a)
    const y = nums(b)
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((y[i] ?? -1) !== (x[i] ?? -1)) return (y[i] ?? -1) - (x[i] ?? -1)
    return a.length - b.length || a.localeCompare(b)
  }
  const chat = models.filter((m) => !NOT_CHAT.test(m))
  return (chat.length ? chat : models).slice().sort(cmp)
}

/** A sensible default model: the newest match for the preset's preferences, else the newest chat model. */
export function pickModel(models: string[], preset?: Pick<AiPreset, 'prefer'>): string | undefined {
  const list = chatModels(models)
  for (const pat of preset?.prefer ?? []) {
    const re = new RegExp(pat)
    // Plain ids (no -mini, -nano, dated snapshots) before variants.
    const hits = list.filter((m) => re.test(m))
    const plain = hits.find((m) => !/-(mini|nano|lite|preview|\d{4}-\d{2}-\d{2}|latest)/.test(m))
    if (plain ?? hits[0]) return plain ?? hits[0]
  }
  return list[0]
}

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
  /** Environment variable that commonly holds this provider's key. */
  envVar?: string
  /** Runs on this PC; no key needed. */
  local?: boolean
  blurb: string
}

/** Providers the user can add with one click. Model names come from the provider's model list. */
export const AI_PRESETS: AiPreset[] = [
  { name: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-opus-5-5', keyUrl: 'https://console.anthropic.com/settings/keys', envVar: 'ANTHROPIC_API_KEY', blurb: 'Claude models' },
  { name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: '', keyUrl: 'https://platform.openai.com/api-keys', envVar: 'OPENAI_API_KEY', blurb: 'GPT models' },
  { name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '', keyUrl: 'https://openrouter.ai/keys', envVar: 'OPENROUTER_API_KEY', blurb: 'Hundreds of models, one key' },
  { name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys', envVar: 'DEEPSEEK_API_KEY', blurb: 'DeepSeek chat and reasoner' },
  { name: 'Kimi (Moonshot)', kind: 'openai', baseUrl: 'https://api.moonshot.ai/v1', model: '', keyUrl: 'https://platform.moonshot.ai/console/api-keys', envVar: 'MOONSHOT_API_KEY', blurb: 'Kimi models' },
  { name: 'GLM (Zhipu)', kind: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: '', keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', envVar: 'ZHIPUAI_API_KEY', blurb: 'GLM models' },
  { name: 'Alibaba Cloud (Qwen)', kind: 'openai', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: '', keyUrl: 'https://modelstudio.console.alibabacloud.com/', envVar: 'DASHSCOPE_API_KEY', blurb: 'Qwen models' },
  { name: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: '', keyUrl: 'https://console.groq.com/keys', envVar: 'GROQ_API_KEY', blurb: 'Very fast open models' },
  { name: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', model: '', keyUrl: 'https://console.mistral.ai/api-keys', envVar: 'MISTRAL_API_KEY', blurb: 'Mistral models' },
  { name: 'Ollama (local)', kind: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', model: '', local: true, blurb: 'Runs on this PC' },
  { name: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', model: '', local: true, blurb: 'Runs on this PC' },
  { name: 'Custom OpenAI-compatible', kind: 'openai', baseUrl: '', model: '', blurb: 'Any server with an OpenAI-style API' }
]

/** Command-line coding agents the sidebar can run in an embedded terminal. */
export const CLI_AGENTS = [
  { id: 'claude', name: 'Claude Code', command: 'claude', install: 'npm install -g @anthropic-ai/claude-code' },
  { id: 'codex', name: 'Codex CLI', command: 'codex', install: 'npm install -g @openai/codex' }
] as const

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export const SYSTEM_PROMPT = `You are an assistant built into a terminal and SSH client.
Help the user understand terminal output, debug errors and write shell commands.
Put each command in its own fenced code block with the shell as the language.
Never claim to have run anything: the user decides whether to insert and run a command.
Point out when a command is destructive or needs elevated rights.`

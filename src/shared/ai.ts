export type AiKind = 'openai' | 'anthropic'

export interface AiProvider {
  id: string
  name: string
  kind: AiKind
  baseUrl: string
  model: string
  hasKey?: boolean
}

/** Presets the user can add with one click. Model names are editable. */
export const AI_PRESETS: Omit<AiProvider, 'id'>[] = [
  { name: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-opus-5-5' },
  { name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: '' },
  { name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { name: 'Kimi (Moonshot)', kind: 'openai', baseUrl: 'https://api.moonshot.ai/v1', model: '' },
  { name: 'GLM (Zhipu)', kind: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: '' },
  { name: 'Alibaba Cloud (Qwen)', kind: 'openai', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: '' },
  { name: 'Ollama (local)', kind: 'openai', baseUrl: 'http://localhost:11434/v1', model: '' },
  { name: 'Custom OpenAI-compatible', kind: 'openai', baseUrl: '', model: '' }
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

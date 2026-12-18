import { Bot, Copy, CornerDownLeft, Download, ExternalLink, Loader2, Plus, RotateCcw, Send, Settings2, Square, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { CLI_AGENTS, type AiProvider, type ChatMessage, type CliAgent } from '@shared/ai'
import type { Settings } from '@shared/types'
import { insertIntoTerminal, readContext } from '../terminals'
import { TerminalView } from './TerminalView'

interface Props {
  activeTabId?: string
  dark: boolean
  settings: Settings
  providers: AiProvider[]
  onOpenSettings: () => void
  onSettings: (p: Partial<Settings>) => void
  onClose: () => void
}

export function AiPanel({ activeTabId, dark, settings, providers, onOpenSettings, onSettings, onClose }: Props) {
  const [view, setView] = useState<string>(() => localStorage.getItem('ai.view') ?? 'chat')
  const agents = settings.agentTabs.map((id) => CLI_AGENTS.find((a) => a.id === id) ?? settings.customAgents.find((a) => a.id === id)).filter((a): a is CliAgent => !!a)
  const current = view === 'chat' || agents.some((a) => a.id === view) ? view : 'chat'
  // Agent tabs stay mounted once opened, so a running agent keeps its session while you switch.
  const [visited, setVisited] = useState<Set<string>>(() => new Set([current]))
  useEffect(() => localStorage.setItem('ai.view', current), [current])
  // "Ask AI about this output" switches to the chat, which sends it.
  useEffect(() => {
    const go = () => setView('chat')
    window.addEventListener('kiri:ask', go)
    return () => window.removeEventListener('kiri:ask', go)
  }, [])

  return (
    <aside className="ai-panel">
      <div className="ai-header">
        <div className="segmented">
          <button className={current === 'chat' ? 'on' : ''} onClick={() => setView('chat')}>
            Chat
          </button>
          {agents.map((a) => (
            <button
              key={a.id}
              className={current === a.id ? 'on' : ''}
              onClick={() => {
                setView(a.id)
                setVisited((s) => new Set(s).add(a.id))
              }}
            >
              {a.name}
            </button>
          ))}
        </div>
        <button className="icon-btn" title="Choose agents and AI providers" onClick={onOpenSettings}>
          <Settings2 size={15} />
        </button>
        <button className="icon-btn" title="Close AI panel (Ctrl+Shift+A)" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="ai-body">
        <div style={{ display: current === 'chat' ? 'flex' : 'none' }} className="ai-chat-wrap">
          <Chat activeTabId={activeTabId} providers={providers} contextLines={settings.aiContextLines} onOpenSettings={onOpenSettings} />
        </div>
        {agents
          .filter((a) => visited.has(a.id) || current === a.id)
          .map((a) => (
            <div key={a.id} className="ai-agent" style={{ display: current === a.id ? 'flex' : 'none' }}>
              <AgentView agent={a} active={current === a.id} dark={dark} settings={settings} onSettings={onSettings} />
            </div>
          ))}
      </div>
    </aside>
  )
}

type AgentState = { step: 'checking' } | { step: 'missing'; npm: boolean } | { step: 'installing'; run: number } | { step: 'running'; run: number } | { step: 'connect' }

/** Checks whether the agent is installed; offers to install it; runs it once it is. */
function AgentView({ agent, active, dark, settings, onSettings }: { agent: CliAgent; active: boolean; dark: boolean; settings: Settings; onSettings: (p: Partial<Settings>) => void }) {
  const [state, setState] = useState<AgentState>({ step: 'checking' })
  const [installFailed, setInstallFailed] = useState(false)
  // Claude Code and Codex can use KiriXterm's local MCP server; ask once before turning it on.
  const offerConnect = !settings.mcpServer && (agent.id === 'claude' || agent.id === 'codex') && localStorage.getItem('ai.mcpAsked') !== '1'
  const connect = async (yes: boolean) => {
    localStorage.setItem('ai.mcpAsked', '1')
    if (yes) {
      onSettings({ mcpServer: true })
      for (let i = 0; i < 20 && !(await window.kiri.mcp.status()).running; i++) await new Promise((r) => setTimeout(r, 150))
    }
    setState({ step: 'running', run: Date.now() })
  }
  const check = async (launch = true) => {
    setState({ step: 'checking' })
    const s = await window.kiri.ai.agentStatus(agent.id)
    if (s.installed && launch) setState(offerConnect ? { step: 'connect' } : { step: 'running', run: Date.now() })
    else setState({ step: 'missing', npm: s.npm })
    return s.installed
  }
  useEffect(() => {
    check()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent.id])
  const termSettings = { ...settings, fontSize: Math.max(11, settings.fontSize - 1) }

  if (state.step === 'checking')
    return (
      <div className="agent-card">
        <Loader2 size={18} className="spin" /> Checking for {agent.name}…
      </div>
    )

  if (state.step === 'connect')
    return (
      <div className="agent-card">
        <Bot size={26} />
        <h3>Let {agent.name} see KiriXterm?</h3>
        <p>
          Without this, {agent.name} only knows about its own folder and has no idea your switches and sessions exist. Turning it on starts a private server on this PC. {agent.name} can then list your open tabs and
          saved hosts, read a tab's recent output when it asks, and suggest a command that you approve. It can't run anything in your tabs, and it never sees saved passwords or keys.
        </p>
        <div className="agent-actions">
          <button className="btn primary" onClick={() => connect(true)}>
            Connect {agent.name} to KiriXterm
          </button>
          <button className="btn" onClick={() => connect(false)}>
            Start without
          </button>
        </div>
        <p className="hint">You can change this later in Settings › Privacy &amp; data › MCP server.</p>
      </div>
    )

  if (state.step === 'installing')
    return (
      <div className="agent-term">
        <div className="agent-bar">
          <Loader2 size={13} className="spin" /> Installing {agent.name} with npm…
        </div>
        <TerminalView
          key={state.run}
          tab={{ id: `install-${agent.id}-${state.run}`, title: 'Install ' + agent.name, kind: 'install', target: agent.id }}
          active={active}
          dark={dark}
          settings={termSettings}
          onStatus={async (_id, st) => {
            if (st !== 'closed' && st !== 'error') return
            const ok = await check(false)
            if (ok) setState({ step: 'running', run: Date.now() })
            else setInstallFailed(true)
          }}
        />
      </div>
    )

  if (state.step === 'running')
    return (
      <div className="agent-term">
        <TerminalView
          key={state.run}
          tab={{ id: `agent-${agent.id}-${state.run}`, title: agent.name, kind: 'agent', target: agent.id }}
          active={active}
          dark={dark}
          settings={termSettings}
          onStatus={() => {}}
        />
        <div className="agent-bar bottom">
          <span className="spacer" />
          <button className="btn small ghost" title="Start a new session" onClick={() => setState({ step: 'running', run: Date.now() })}>
            <RotateCcw size={12} /> Restart
          </button>
        </div>
      </div>
    )

  return (
    <div className="agent-card">
      <Bot size={28} />
      <h3>{agent.name} isn't installed</h3>
      {agent.blurb && <p>{agent.blurb}</p>}
      {installFailed && <div className="ai-error">The install didn't finish. Check the messages above it, or try again.</div>}
      {agent.pkg ? (
        state.npm ? (
          <>
            <button className="btn primary" onClick={() => (setInstallFailed(false), setState({ step: 'installing', run: Date.now() }))}>
              <Download size={14} /> Install {agent.name}
            </button>
            <p className="hint">
              Runs <code>npm install -g {agent.pkg}</code> here so you can watch it.
            </p>
          </>
        ) : (
          <>
            <p>
              {agent.name} installs with npm, which comes with Node.js. Install Node.js (the LTS version), then come back and press Check again.
            </p>
            <button className="btn primary" onClick={() => window.kiri.app.openExternal('https://nodejs.org/en/download')}>
              Get Node.js <ExternalLink size={12} />
            </button>
          </>
        )
      ) : (
        <p>The command “{agent.command}” wasn't found. Install it, or change the command in Settings › AI & Integrations.</p>
      )}
      {agent.signIn && <p className="hint">{agent.signIn}</p>}
      <div className="label-row">
        <button className="btn small" onClick={() => check()}>
          Check again
        </button>
        {agent.docs && (
          <button className="btn small ghost" onClick={() => window.kiri.app.openExternal(agent.docs!)}>
            About {agent.name} <ExternalLink size={11} />
          </button>
        )}
      </div>
    </div>
  )
}

function Chat({ activeTabId, providers, contextLines, onOpenSettings }: { activeTabId?: string; providers: AiProvider[]; contextLines: number; onOpenSettings: () => void }) {
  const [providerId, setProviderId] = useState<string>(() => localStorage.getItem('ai.provider') ?? '')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [withContext, setWithContext] = useState(true)
  const [pending, setPending] = useState<string>()
  const pendingRef = useRef<string>(undefined)
  const [thoughts, setThoughts] = useState<Record<number, string>>({})
  const [error, setError] = useState<{ message: string; link?: { label: string; url: string } }>()
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!providers.find((x) => x.id === providerId) && providers[0]) setProviderId(providers[0].id)
  }, [providers, providerId])
  useEffect(() => localStorage.setItem('ai.provider', providerId), [providerId])

  useEffect(() => {
    const ai = window.kiri.ai
    const offs = [
      ai.onThinking((id, text) => {
        if (id !== pendingRef.current) return
        setThoughts((t) => {
          const i = messagesLen.current - 1
          return { ...t, [i]: (t[i] ?? '') + text }
        })
      }),
      ai.onChunk((id, text) => {
        if (id !== pendingRef.current) return
        setMessages((m) => {
          const last = m[m.length - 1]
          return [...m.slice(0, -1), { ...last, content: last.content + text }]
        })
      }),
      ai.onDone((id) => {
        if (id !== pendingRef.current) return
        pendingRef.current = undefined
        setPending(undefined)
      }),
      ai.onError((id, message, link) => {
        if (id !== pendingRef.current) return
        pendingRef.current = undefined
        setPending(undefined)
        // Drop the empty assistant bubble left by a failed reply.
        setMessages((m) => (m[m.length - 1]?.role === 'assistant' && !m[m.length - 1].content ? m.slice(0, -1) : m))
        setError({ message, link })
      })
    ]
    return () => offs.forEach((f) => f())
  }, [])
  const messagesLen = useRef(0)
  messagesLen.current = messages.length

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [messages])

  // Asked from a terminal (Ctrl+Shift+X or the tab menu): send the prompt with that tab's output.
  const askRef = useRef<(text: string, output: string) => void>(undefined)
  askRef.current = (text, output) => send(text, output)
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ prompt: string; output: string }>).detail
      askRef.current?.(d.prompt, d.output)
    }
    window.addEventListener('kiri:ask', on)
    return () => window.removeEventListener('kiri:ask', on)
  }, [])

  async function send(asked?: string, output?: string) {
    const text = (asked ?? input).trim()
    if (!text || pending) return
    if (!providers.find((x) => x.id === providerId)) return setError({ message: 'Pick an AI provider first.' })
    setError(undefined)
    const ctx = output ?? (withContext ? readContext(activeTabId, contextLines) : '')
    const content = ctx ? `${text}\n\nTerminal output:\n\`\`\`\n${ctx}\n\`\`\`` : text
    const next: ChatMessage[] = [...messages, { role: 'user', content }]
    setMessages([...next, { role: 'assistant', content: '' }])
    setThoughts((t) => {
      const { [next.length]: _drop, ...rest } = t
      return rest
    })
    if (asked === undefined) setInput('')
    try {
      const id = await window.kiri.ai.chat(providerId, next)
      pendingRef.current = id
      setPending(id)
    } catch (e) {
      setMessages(next)
      setError({ message: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
    }
  }

  if (providers.length === 0)
    return (
      <div className="ai-chat">
        <div className="empty">
          <Bot size={28} />
          <p>Connect an AI provider to start. Claude, OpenAI, DeepSeek, Kimi, GLM, Qwen, OpenRouter and local models through Ollama or LM Studio are all one click away.</p>
          <button className="btn primary" onClick={onOpenSettings}>
            Connect a provider
          </button>
        </div>
      </div>
    )

  return (
    <div className="ai-chat">
      <div className="ai-toolbar">
        <select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} {p.model ? `· ${p.model}` : ''}
            </option>
          ))}
        </select>
        <button className="icon-btn" title="AI providers (Settings)" onClick={onOpenSettings}>
          <Settings2 size={15} />
        </button>
        <button className="icon-btn" title="New chat" onClick={() => (setMessages([]), setThoughts({}))}>
          <Plus size={15} />
        </button>
      </div>

      <div className="ai-messages" ref={scroller}>
        {messages.length === 0 && (
          <div className="empty">
            <Bot size={28} />
            <p>Ask about an error, or describe what you want to do. Suggested commands can be inserted into the active terminal. They never run on their own.</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={'msg ' + m.role}>
            {m.role === 'assistant' && thoughts[i] && (
              <details className="ai-thoughts" open={!m.content && !!pending && i === messages.length - 1}>
                <summary>{!m.content && pending && i === messages.length - 1 ? 'Thinking…' : 'Reasoning'}</summary>
                <div>{thoughts[i]}</div>
              </details>
            )}
            {m.role === 'assistant' && !m.content && !thoughts[i] && pending && i === messages.length - 1 ? (
              <div className="ai-waiting">Waiting for the model…</div>
            ) : (
              <MessageBody text={m.role === 'user' ? m.content.split('\n\nTerminal output:')[0] : m.content} tabId={activeTabId} />
            )}
            {m.role === 'user' && m.content.includes('\n\nTerminal output:') && <div className="ctx-tag">+ terminal output</div>}
          </div>
        ))}
        {error && (
          <div className="ai-error">
            <span>{error.message}</span>
            <span className="ai-error-actions">
              {error.link && (
                <button className="btn small primary" onClick={() => window.kiri.app.openExternal(error.link!.url)}>
                  {error.link.label}
                </button>
              )}
              <button className="btn small" onClick={onOpenSettings}>
                AI settings
              </button>
            </span>
          </div>
        )}
      </div>

      <div className="ai-input">
        <textarea
          rows={3}
          value={input}
          placeholder="Ask anything… (Enter to send, Shift+Enter for a new line)"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
        <div className="ai-input-bar">
          <label className="check">
            <input type="checkbox" checked={withContext} onChange={(e) => setWithContext(e.target.checked)} />
            Include terminal selection or recent output
          </label>
          <span className="spacer" />
          {pending ? (
            <button className="btn" onClick={() => window.kiri.ai.cancel(pending)}>
              <Square size={12} /> Stop
            </button>
          ) : (
            <button className="btn primary" disabled={!input.trim() || !providerId} onClick={() => send()}>
              <Send size={13} /> Send
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Renders text with fenced code blocks; each block gets Insert and Copy buttons. */
function MessageBody({ text, tabId }: { text: string; tabId?: string }) {
  const parts = text.split(/```[\w-]*\n?/)
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <div key={i} className="code">
            <pre>{p.replace(/\n$/, '')}</pre>
            <div className="code-actions">
              <button title="Insert into terminal (does not press Enter)" onClick={() => insertIntoTerminal(tabId, p)}>
                <CornerDownLeft size={12} /> Insert
              </button>
              <button title="Copy" onClick={() => navigator.clipboard.writeText(p.replace(/\n$/, ''))}>
                <Copy size={12} /> Copy
              </button>
            </div>
          </div>
        ) : (
          <Fragment key={i}>{p && <p className="msg-text">{p.trim()}</p>}</Fragment>
        )
      )}
    </>
  )
}

import { Bot, Copy, CornerDownLeft, Plus, Send, Settings2, Square, Trash2, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { AI_PRESETS, CLI_AGENTS, type AiProvider, type ChatMessage } from '@shared/ai'
import type { Settings } from '@shared/types'
import { insertIntoTerminal, readContext } from '../terminals'
import { TerminalView } from './TerminalView'

interface Props {
  activeTabId?: string
  dark: boolean
  settings: Settings
  onClose: () => void
}

type View = 'chat' | (typeof CLI_AGENTS)[number]['id']

export function AiPanel({ activeTabId, dark, settings, onClose }: Props) {
  const [view, setView] = useState<View>('chat')
  // CLI agents start on first open and then stay running while the panel is open.
  const [started, setStarted] = useState<Set<string>>(new Set())

  return (
    <aside className="ai-panel">
      <div className="ai-header">
        <div className="segmented">
          <button className={view === 'chat' ? 'on' : ''} onClick={() => setView('chat')}>
            Chat
          </button>
          {CLI_AGENTS.map((a) => (
            <button
              key={a.id}
              className={view === a.id ? 'on' : ''}
              onClick={() => {
                setView(a.id)
                setStarted((s) => new Set(s).add(a.id))
              }}
            >
              {a.name}
            </button>
          ))}
        </div>
        <button className="icon-btn" title="Close AI panel (Ctrl+Shift+A)" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="ai-body">
        <div style={{ display: view === 'chat' ? 'flex' : 'none' }} className="ai-chat-wrap">
          <Chat activeTabId={activeTabId} />
        </div>
        {CLI_AGENTS.filter((a) => started.has(a.id)).map((a) => (
          <div key={a.id} className="ai-agent" style={{ display: view === a.id ? 'block' : 'none' }}>
            <TerminalView
              tab={{ id: 'agent-' + a.id, title: a.name, kind: 'agent', target: a.id }}
              active={view === a.id}
              dark={dark}
              settings={{ ...settings, fontSize: Math.max(11, settings.fontSize - 1) }}
              onStatus={() => {}}
            />
            <div className="hint agent-hint">
              Not installed? Run <code>{a.install}</code> in a local shell.
            </div>
          </div>
        ))}
      </div>
    </aside>
  )
}

function Chat({ activeTabId }: { activeTabId?: string }) {
  const [providers, setProviders] = useState<AiProvider[]>([])
  const [providerId, setProviderId] = useState<string>(() => localStorage.getItem('ai.provider') ?? '')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [withContext, setWithContext] = useState(true)
  const [pending, setPending] = useState<string>()
  const [error, setError] = useState<string>()
  const [showSettings, setShowSettings] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  const reload = () =>
    window.kiri.ai.providers().then((p) => {
      setProviders(p)
      if (!p.find((x) => x.id === providerId) && p[0]) setProviderId(p[0].id)
      if (p.length === 0) setShowSettings(true)
    })
  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => localStorage.setItem('ai.provider', providerId), [providerId])

  useEffect(() => {
    const ai = window.kiri.ai
    const offs = [
      ai.onChunk((id, text) => {
        if (id !== pending) return
        setMessages((m) => {
          const last = m[m.length - 1]
          return [...m.slice(0, -1), { ...last, content: last.content + text }]
        })
      }),
      ai.onDone((id) => id === pending && setPending(undefined)),
      ai.onError((id, msg) => {
        if (id !== pending) return
        setPending(undefined)
        setError(msg)
      })
    ]
    return () => offs.forEach((f) => f())
  }, [pending])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [messages])

  async function send() {
    const text = input.trim()
    if (!text || pending) return
    setError(undefined)
    const ctx = withContext ? readContext(activeTabId) : ''
    const content = ctx ? `${text}\n\nTerminal output:\n\`\`\`\n${ctx}\n\`\`\`` : text
    const next: ChatMessage[] = [...messages, { role: 'user', content }]
    setMessages([...next, { role: 'assistant', content: '' }])
    setInput('')
    try {
      setPending(await window.kiri.ai.chat(providerId, next))
    } catch (e) {
      setMessages(next)
      setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  if (showSettings) return <ProviderSettings providers={providers} onChange={reload} onDone={() => setShowSettings(false)} />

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
        <button className="icon-btn" title="AI providers" onClick={() => setShowSettings(true)}>
          <Settings2 size={15} />
        </button>
        <button className="icon-btn" title="New chat" onClick={() => setMessages([])}>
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
            <MessageBody text={m.role === 'user' ? m.content.split('\n\nTerminal output:')[0] : m.content} tabId={activeTabId} />
            {m.role === 'user' && m.content.includes('\n\nTerminal output:') && <div className="ctx-tag">+ terminal output</div>}
          </div>
        ))}
        {error && <div className="error">{error}</div>}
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
            <button className="btn primary" disabled={!input.trim() || !providerId} onClick={send}>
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

function ProviderSettings({ providers, onChange, onDone }: { providers: AiProvider[]; onChange: () => void; onDone: () => void }) {
  const [editing, setEditing] = useState<AiProvider>()
  const [key, setKey] = useState('')

  async function save() {
    if (!editing) return
    await window.kiri.ai.saveProvider(editing, key || undefined)
    setEditing(undefined)
    setKey('')
    onChange()
  }

  if (editing)
    return (
      <div className="ai-settings">
        <h3>{editing.id ? 'Edit provider' : 'Add provider'}</h3>
        <label>
          Name
          <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
        </label>
        <label>
          API type
          <select value={editing.kind} onChange={(e) => setEditing({ ...editing, kind: e.target.value as AiProvider['kind'] })}>
            <option value="openai">OpenAI-compatible</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </label>
        <label>
          Base URL
          <input value={editing.baseUrl} onChange={(e) => setEditing({ ...editing, baseUrl: e.target.value })} placeholder="https://…/v1" />
        </label>
        <label>
          Model
          <input value={editing.model} onChange={(e) => setEditing({ ...editing, model: e.target.value })} placeholder="Model name from the provider's docs" />
        </label>
        <label>
          API key {editing.hasKey && <span className="muted">(saved, leave blank to keep)</span>}
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={editing.baseUrl.includes('localhost') ? 'Not needed for local models' : ''} />
          <span className="hint">Stored encrypted with Windows DPAPI.</span>
        </label>
        <div className="modal-actions">
          <button className="btn" onClick={() => setEditing(undefined)}>
            Cancel
          </button>
          <span className="spacer" />
          <button className="btn primary" onClick={save}>
            Save
          </button>
        </div>
      </div>
    )

  return (
    <div className="ai-settings">
      <h3>AI providers</h3>
      {providers.map((p) => (
        <div key={p.id} className="import-row">
          <div>
            <div className="row-name">{p.name}</div>
            <div className="row-sub">
              {p.model || 'no model set'} · {p.hasKey ? 'key saved' : 'no key'}
            </div>
          </div>
          <span className="spacer" />
          <button className="btn" onClick={() => setEditing(p)}>
            Edit
          </button>
          <button className="icon-btn" title="Remove" onClick={() => window.kiri.ai.removeProvider(p.id).then(onChange)}>
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <div className="section-title">Add</div>
      <div className="preset-grid">
        {AI_PRESETS.map((p) => (
          <button key={p.name} className="btn" onClick={() => setEditing({ ...p, id: '' })}>
            {p.name}
          </button>
        ))}
      </div>
      <div className="modal-actions">
        <span className="spacer" />
        <button className="btn primary" disabled={providers.length === 0} onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  )
}

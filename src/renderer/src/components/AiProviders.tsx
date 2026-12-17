import { CheckCircle2, ExternalLink, KeyRound, Laptop, Loader2, Pencil, PlugZap, Trash2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AI_PRESETS, pickModel, type AiPreset, type AiProvider } from '@shared/ai'
import type { ModelCheck } from '@shared/types'
import { errText } from './ui'

const k = () => window.kiri

interface Props {
  providers: AiProvider[]
  onChange: () => void
  onRemove: (p: AiProvider) => void
}

/** AI & Integrations: one-click provider cards, local model detection and key import. */
export function AiProviders({ providers, onChange, onRemove }: Props) {
  const [editing, setEditing] = useState<{ p: AiProvider; preset?: AiPreset }>()
  const [local, setLocal] = useState<{ preset: string; baseUrl: string; models: string[] }[]>()
  const [env, setEnv] = useState<{ env: string; preset: string }[]>([])
  const [checks, setChecks] = useState<Record<string, ModelCheck | 'busy'>>({})

  useEffect(() => {
    k().ai.detectLocal().then(setLocal)
    k().ai.envKeys().then(setEnv)
  }, [])

  const test = async (p: AiProvider) => {
    setChecks((c) => ({ ...c, [p.id]: 'busy' }))
    const r = await k().ai.models(p)
    setChecks((c) => ({ ...c, [p.id]: r }))
  }

  if (editing) return <ProviderEditor initial={editing.p} preset={editing.preset} onClose={() => setEditing(undefined)} onSaved={() => (setEditing(undefined), onChange())} />

  const configured = new Set(providers.map((p) => p.baseUrl.replace(/localhost/, '127.0.0.1').replace(/\/+$/, '')))
  const newLocal = (local ?? []).filter((l) => !configured.has(l.baseUrl))
  const newEnv = env.filter((e) => !providers.some((p) => p.name === e.preset))

  return (
    <div className="ai-providers">
      {providers.length > 0 && (
        <div className="set-group">
          <div className="set-group-title">Connected providers</div>
          {providers.map((p) => {
            const c = checks[p.id]
            return (
              <div key={p.id} className="set-row provider-row">
                <div className="set-label">
                  <span>{p.name}</span>
                  <span className="hint">
                    {p.model || 'No model chosen'} · {p.baseUrl.includes('127.0.0.1') || p.baseUrl.includes('localhost') ? 'local, no key' : p.hasKey ? 'key saved' : 'no key'}
                    {c && c !== 'busy' && (c.ok ? ` · works (${c.models.length} models)` : ` · ${c.error}`)}
                  </span>
                </div>
                {c === 'busy' ? (
                  <Loader2 size={15} className="spin" />
                ) : c ? (
                  c.ok ? (
                    <CheckCircle2 size={15} className="ok" />
                  ) : (
                    <XCircle size={15} className="bad" />
                  )
                ) : null}
                <button className="btn small" onClick={() => test(p)}>
                  <PlugZap size={13} /> Test
                </button>
                <button className="icon-btn" title="Edit" onClick={() => setEditing({ p })}>
                  <Pencil size={14} />
                </button>
                <button className="icon-btn" title="Remove" onClick={() => onRemove(p)}>
                  <Trash2 size={14} />
                </button>
              </div>
            )
          })}
        </div>
      )}

      {(newLocal.length > 0 || newEnv.length > 0) && (
        <div className="set-group">
          <div className="set-group-title">Found on this PC</div>
          {newLocal.map((l) => (
            <div key={l.baseUrl} className="set-row">
              <Laptop size={16} className="muted" />
              <div className="set-label">
                <span>{l.preset} is running</span>
                <span className="hint">{l.models.length ? `${l.models.length} model${l.models.length === 1 ? '' : 's'}: ${l.models.slice(0, 3).join(', ')}${l.models.length > 3 ? '…' : ''}` : 'No models downloaded yet'}</span>
              </div>
              <button
                className="btn small primary"
                onClick={async () => {
                  const preset = AI_PRESETS.find((p) => p.name === l.preset)!
                  await k().ai.saveProvider({ id: '', name: preset.name, kind: 'openai', baseUrl: l.baseUrl, model: pickModel(l.models) ?? '' })
                  onChange()
                }}
              >
                Use it
              </button>
            </div>
          ))}
          {newEnv.map((e) => (
            <div key={e.env} className="set-row">
              <KeyRound size={16} className="muted" />
              <div className="set-label">
                <span>{e.preset} key found</span>
                <span className="hint">From the {e.env} environment variable. It will be stored encrypted.</span>
              </div>
              <button
                className="btn small primary"
                onClick={async () => {
                  const p = await k().ai.importEnvKey(e.env)
                  onChange()
                  if (p) test(p)
                }}
              >
                Use it
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="set-group">
        <div className="set-group-title">Add a provider</div>
        <div className="provider-cards">
          {AI_PRESETS.map((preset) => (
            <button
              key={preset.name}
              className="provider-card"
              onClick={() => {
                const { keyUrl: _a, envVar: _b, local: _c, blurb: _d, ...base } = preset
                setEditing({ p: { ...base, id: '' }, preset })
              }}
            >
              <span className="pc-name">{preset.name}</span>
              <span className="hint">{preset.blurb}</span>
            </button>
          ))}
        </div>
        {local && local.length === 0 && (
          <div className="hint">
            No local model server found. Install Ollama or LM Studio and start it, and it will show up here.
          </div>
        )}
      </div>
    </div>
  )
}

function ProviderEditor({ initial, preset, onClose, onSaved }: { initial: AiProvider; preset?: AiPreset; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState(initial)
  const [key, setKey] = useState('')
  const [check, setCheck] = useState<ModelCheck | 'busy'>()
  const [error, setError] = useState<string>()
  const isLocal = preset?.local || /127\.0\.0\.1|localhost/.test(p.baseUrl)
  const custom = !preset || preset.name.startsWith('Custom')
  const presetInfo = preset ?? AI_PRESETS.find((x) => x.baseUrl === p.baseUrl)

  const test = async (withKey: string = key) => {
    setCheck('busy')
    const r = await window.kiri.ai.models(p, withKey.trim() || undefined)
    setCheck(r)
    if (r.ok && r.models.length && !r.models.includes(p.model)) setP((x) => ({ ...x, model: pickModel(r.models, presetInfo) ?? r.models[0] }))
  }
  // Local servers need no key: load their models straight away.
  useEffect(() => {
    if (isLocal && p.baseUrl) test()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = async () => {
    setError(undefined)
    try {
      await window.kiri.ai.saveProvider(p, key.trim() || undefined)
      onSaved()
    } catch (e) {
      setError(errText(e))
    }
  }

  const models = check && check !== 'busy' ? check.models : []
  return (
    <div className="provider-editor">
      <h3>{initial.id ? `Edit ${initial.name}` : `Connect ${initial.name}`}</h3>
      {!isLocal && (
        <label>
          <span className="label-row">
            API key {p.hasKey && <span className="muted">(saved, leave blank to keep)</span>}
            {presetInfo?.keyUrl && (
              <button type="button" className="link" onClick={() => window.kiri.app.openExternal(presetInfo.keyUrl!)}>
                Get a key <ExternalLink size={11} />
              </button>
            )}
          </span>
          <input
            type="password"
            autoFocus
            value={key}
            onChange={(e) => {
              setKey(e.target.value)
              setCheck(undefined)
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text')
              setTimeout(() => test(pasted), 0)
            }}
            placeholder={p.hasKey ? '••••••••' : 'Paste your API key'}
          />
          <span className="hint">Stored encrypted with Windows DPAPI. It is only sent to {p.baseUrl ? new URL(p.baseUrl).host : 'the provider'}.</span>
        </label>
      )}
      {(custom || isLocal) && (
        <label>
          Base URL
          <input value={p.baseUrl} onChange={(e) => setP({ ...p, baseUrl: e.target.value })} placeholder="https://…/v1" />
        </label>
      )}
      <div className="label-row">
        <button className="btn small" onClick={() => test()} disabled={check === 'busy' || (!isLocal && !key && !p.hasKey)}>
          {check === 'busy' ? <Loader2 size={13} className="spin" /> : <PlugZap size={13} />} Test connection
        </button>
        {check && check !== 'busy' && (check.ok ? <span className="ok-text">Connected. {check.models.length} models available.</span> : <span className="danger-text">{check.error}</span>)}
      </div>
      <label>
        Model
        {models.length ? (
          <select value={p.model} onChange={(e) => setP({ ...p, model: e.target.value })}>
            {!models.includes(p.model) && p.model && <option value={p.model}>{p.model}</option>}
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        ) : (
          <input value={p.model} onChange={(e) => setP({ ...p, model: e.target.value })} placeholder="Test the connection to pick from a list" />
        )}
      </label>
      <details>
        <summary>Advanced</summary>
        <label>
          Display name
          <input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
        </label>
        <label>
          API type
          <select value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value as AiProvider['kind'] })}>
            <option value="openai">OpenAI-compatible</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </label>
        {!custom && !isLocal && (
          <label>
            Base URL
            <input value={p.baseUrl} onChange={(e) => setP({ ...p, baseUrl: e.target.value })} />
          </label>
        )}
      </details>
      {error && <div className="error">{error}</div>}
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <span className="spacer" />
        <button className="btn primary" onClick={save} disabled={!p.baseUrl || (!isLocal && !key && !p.hasKey)}>
          Save
        </button>
      </div>
    </div>
  )
}

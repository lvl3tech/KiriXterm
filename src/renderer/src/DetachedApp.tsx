import { setPackSchemes } from './theme'
import { LockScreen } from './components/Guard'
import { FolderOpen, Moon, PanelTopClose, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_SETTINGS, type SessionStatus, type Settings } from '@shared/types'
import { useDark } from './App'
import { SftpPanel } from './components/SftpPanel'
import { TerminalView, type TabSpec } from './components/TerminalView'
import { errText, Resizer } from './components/ui'
import { handedOff, terminals } from './terminals'

const k = window.kiri

/** A single tab moved into its own window. It keeps the session it had in the main window. */
export function DetachedApp({ token }: { token: string }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [tab, setTab] = useState<TabSpec>()
  const [missing, setMissing] = useState(false)
  const [status, setStatus] = useState<SessionStatus>('connecting')
  const [sftp, setSftp] = useState(false)
  const [sftpHeight, setSftpHeight] = useState(240)
  const [error, setError] = useState<string>()
  const dark = useDark(settings.theme)
  const dragBase = useRef<number>(undefined)

  useEffect(() => {
    k.extensions.list().then((r) => setPackSchemes(r.packs.flatMap((p) => p.schemes)), () => undefined).then(() =>
      k.settings.get().then((s) => {
        setSettings(s)
        setSftpHeight(s.sftpHeight)
      })
    )
    k.window.handoffInfo(token).then((info) => {
      if (!info) setMissing(true)
      else setTab({ ...info, id: 'detached', handoff: token })
    })
  }, [token])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    k.window.setTheme(dark)
  }, [dark])
  useEffect(() => {
    const st = document.documentElement.style
    st.setProperty('--accent', settings.accent)
    st.setProperty('--ui-size', `${settings.uiFontSize}px`)
  }, [settings.accent, settings.uiFontSize])
  useEffect(() => {
    if (tab) document.title = `${tab.title} · KiriXshell`
  }, [tab])

  const moveBack = async () => {
    const entry = tab && terminals.get(tab.id)
    if (!tab || !entry?.sessionId) return
    handedOff.add(tab.id)
    try {
      await k.window.reattach({ sessionId: entry.sessionId, title: tab.title, kind: tab.kind, target: tab.target, snapshot: entry.serialize?.() ?? '' })
      k.window.close()
    } catch (e) {
      handedOff.delete(tab.id)
      setError(errText(e))
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f' && tab?.kind === 'host') {
        e.preventDefault()
        setSftp((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [tab])

  const sessionId = tab ? terminals.get(tab.id)?.sessionId : undefined

  return (
    <div className="detached" style={{ fontSize: settings.uiFontSize }}>
      <header className="titlebar">
        <span className={'status ' + status} />
        <span className="detached-title">{tab?.title ?? 'KiriXshell'}</span>
        <span className="drag-fill" />
        {error && <span className="detached-error">{error}</span>}
        {tab?.kind === 'host' && (
          <button className={'icon-btn nodrag' + (sftp ? ' on' : '')} title="File browser (Ctrl+Shift+F)" onClick={() => setSftp((v) => !v)}>
            <FolderOpen size={15} />
          </button>
        )}
        <button
          className="icon-btn nodrag"
          title={`Switch to ${dark ? 'light' : 'dark'} mode`}
          onClick={() => {
            const theme = dark ? 'light' : 'dark'
            setSettings((s) => ({ ...s, theme }))
            k.settings.set({ theme })
          }}
        >
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button className="btn small nodrag" title="Put this tab back in the main window" disabled={!sessionId} onClick={moveBack}>
          <PanelTopClose size={14} /> Move back
        </button>
        <span className="caption-space" />
      </header>
      <main className="content">
        <div className="workspace">
          {missing && <div className="empty">This tab is no longer available. You can close this window.</div>}
          {tab && <TerminalView tab={tab} active focused dark={dark} settings={settings} onStatus={(_id, s) => setStatus(s)} />}
        </div>
        {sftp && tab?.kind === 'host' && (
          <SftpPanel
            sessionId={sessionId}
            title={tab.title}
            height={sftpHeight}
            onClose={() => setSftp(false)}
            resizer={
              <Resizer
                axis="y"
                onDrag={(d) => {
                  dragBase.current ??= sftpHeight
                  setSftpHeight(Math.min(window.innerHeight * 0.7, Math.max(120, dragBase.current - d)))
                }}
                onEnd={() => {
                  dragBase.current = undefined
                  setSftpHeight((h) => {
                    k.settings.set({ sftpHeight: h })
                    return h
                  })
                }}
                onReset={() => setSftpHeight(240)}
              />
            }
          />
        )}
      </main>
      <LockScreen />
    </div>
  )
}

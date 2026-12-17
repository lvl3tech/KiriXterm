import { FitAddon } from '@xterm/addon-fit'
import { SerializeAddon } from '@xterm/addon-serialize'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal } from '@xterm/xterm'
import { KeyRound } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { TERMINAL_OPTION_KEYS, type HostOptions, type SaveOffer, type SessionStatus, type Settings, type TabKind } from '@shared/types'
import { actionFor } from '@shared/keys'
import { sendLines } from '../send'
import { broadcast, handedOff, terminals } from '../terminals'
import { darkTerm, lightTerm } from '../theme'
import { errText } from './ui'

export interface TabSpec {
  id: string
  title: string
  kind: TabKind
  /** host id, shell profile id or agent id */
  target: string
  /** Set when the tab came from another window: take over that live session instead of opening one. */
  handoff?: string
}

interface Props {
  tab: TabSpec
  /** Shown on screen (in a pane slot). */
  active: boolean
  /** Has keyboard focus among visible panes. */
  focused?: boolean
  /** Grid column for split view; omit for a single full-size view. */
  slot?: number
  dark: boolean
  settings: Settings
  onStatus: (tabId: string, status: SessionStatus) => void
  onFocus?: (tabId: string) => void
  onSize?: (tabId: string, cols: number, rows: number) => void
  /** Pane header shown in split view. */
  header?: ReactNode
  /** Keys typed here are mirrored to other tabs (Send to many, live mirror). */
  mirroring?: boolean
}

export function TerminalView({ tab, active, focused, slot, dark, settings, onStatus, onFocus, onSize, header, mirroring }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const fitRef = useRef<FitAddon>(undefined)
  const termRef = useRef<Terminal>(undefined)
  /** Line delay for pastes: the host's own (after folder defaults), else the global setting. */
  const paceRef = useRef<number | undefined>(undefined)
  const pasteNowRef = useRef<(text: string) => void>(() => {})
  const [banner, setBanner] = useState<{ status: SessionStatus; message?: string }>()
  const [offer, setOffer] = useState<SaveOffer>()
  const [pasteAsk, setPasteAsk] = useState<string>()
  const [saveError, setSaveError] = useState<string>()
  const [bell, setBell] = useState(false)
  const [notice, setNotice] = useState<string>()
  /** A host's own (or its folder's) font, size and scrollback, over the global settings. */
  const [hostLook, setHostLook] = useState<Partial<HostOptions>>()
  const sidRef = useRef<string>(undefined)
  const look: Settings = { ...settings, ...hostLook }
  // Event handlers set up once read the latest settings through this ref.
  const settingsRef = useRef(look)
  settingsRef.current = look
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const flash = (text: string) => {
    setNotice(text)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(undefined), 6000)
  }

  useEffect(() => {
    const term = new Terminal({
      allowTransparency: true,
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      cursorStyle: settings.cursorStyle,
      cursorBlink: settings.cursorBlink,
      lineHeight: settings.lineHeight,
      scrollback: settings.scrollback,
      theme: dark ? darkTerm : lightTerm
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    const serializer = new SerializeAddon()
    term.loadAddon(serializer)
    term.loadAddon(new WebLinksAddon((_e, url) => window.open(url)))
    term.open(el.current!)
    fit.fit()
    termRef.current = term
    fitRef.current = fit
    const entry: NonNullable<ReturnType<typeof terminals.get>> = {
      term,
      serialize: () => serializer.serialize({ scrollback: Math.min(settingsRef.current.scrollback, 5000) })
    }
    terminals.set(tab.id, entry)

    if (tab.kind === 'host')
      window.kiri.hosts
        .effective(tab.target)
        .then((o) => {
          const pick: Partial<HostOptions> = {}
          for (const k of TERMINAL_OPTION_KEYS) if (o[k] !== undefined) (pick as Record<string, unknown>)[k] = o[k]
          setHostLook(pick)
          paceRef.current = o.pasteLineDelayMs
        })
        .catch(() => {})

    // Answers to password / host-key prompts are typed into the terminal, like OpenSSH.
    let prompt: { echo: boolean; buf: string } | undefined
    let sessionId: string | undefined
    /** The host's connection ended; Enter opens it again in this tab. */
    let ended = false
    const offs: (() => void)[] = []
    const h = window.kiri

    // Events can arrive before open() resolves with our session id; hold them until then.
    const early: { sid: string; run: () => void }[] = []
    const route = (sid: string, run: () => void) => {
      if (sessionId === undefined) early.push({ sid, run })
      else if (sid === sessionId) run()
    }

    offs.push(
      h.session.onData((sid, data) => route(sid, () => term.write(data))),
      h.session.onStatus((sid, status, message) =>
        route(sid, () => {
          onStatus(tab.id, status)
          setBanner(status === 'connected' ? undefined : { status, message })
          if (status === 'closed' || status === 'error') {
            term.write(`\r\n\x1b[90m[${message ?? status}]\x1b[0m\r\n`)
            if (tab.kind === 'host') {
              ended = true
              term.write('\x1b[90mPress Enter to reconnect.\x1b[0m\r\n')
            }
          }
        })
      ),
      h.session.onPrompt((sid, text, echo) =>
        route(sid, () => {
          prompt = { echo, buf: '' }
          term.write('\r\n' + text)
        })
      ),
      h.session.onOfferSave((sid, o) => route(sid, () => setOffer(o)))
    )

    // Clipboard: copy on select, right-click copy/paste, and a check before pasting several lines.
    // Several lines go one at a time with a pause when a line delay is set (slow console ports drop input).
    const pasteNow = (text: string) => {
      const delay = paceRef.current ?? settingsRef.current.pasteLineDelayMs
      const multi = /\r?\n./.test(text.replace(/\r?\n$/, ''))
      if (multi && delay > 0 && sessionId && !prompt) sendLines(sessionId, text, { enter: /\r?\n$/.test(text), lineDelayMs: delay })
      else term.paste(text)
    }
    pasteNowRef.current = pasteNow
    const paste = (text: string) => {
      if (!text) return
      if (settingsRef.current.multilinePasteWarning && !prompt && /\r?\n./.test(text.replace(/\r?\n$/, ''))) setPasteAsk(text)
      else pasteNow(text)
    }
    entry.paste = paste
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain') ?? ''
      e.preventDefault()
      e.stopImmediatePropagation()
      paste(text)
    }
    const onContext = (e: MouseEvent) => {
      if (!settingsRef.current.rightClickPaste) return
      e.preventDefault()
      const sel = term.getSelection()
      if (sel) {
        navigator.clipboard.writeText(sel)
        term.clearSelection()
      } else navigator.clipboard.readText().then(paste)
    }
    const host = el.current!
    host.addEventListener('paste', onPaste, true)
    host.addEventListener('contextmenu', onContext)
    offs.push(
      () => host.removeEventListener('paste', onPaste, true),
      () => host.removeEventListener('contextmenu', onContext)
    )
    const selDisp = term.onSelectionChange(() => {
      const sel = term.getSelection()
      if (settingsRef.current.copyOnSelect && sel) navigator.clipboard.writeText(sel)
    })
    const bellDisp = term.onBell(() => {
      const mode = settingsRef.current.bell
      if (mode === 'flash') {
        setBell(true)
        setTimeout(() => setBell(false), 160)
      } else if (mode === 'sound') beep()
    })
    offs.push(() => selDisp.dispose(), () => bellDisp.dispose())

    const input = term.onData((d) => {
      if (ended) {
        if (d === '\r') {
          ended = false
          prompt = undefined
          term.write('\r\n')
          connect(h.session.open(tab.target, term.cols, term.rows))
        }
        return
      }
      if (!sessionId) return
      if (prompt) {
        if (d === '\r') {
          h.session.answerPrompt(sessionId, prompt.buf)
          prompt = undefined
          term.write('\r\n')
        } else if (d === '\x7f') {
          if (prompt.buf) {
            prompt.buf = prompt.buf.slice(0, -1)
            if (prompt.echo) term.write('\b \b')
          }
        } else if (d >= ' ') {
          prompt.buf += d
          if (prompt.echo) term.write(d)
        }
        return
      }
      h.session.write(sessionId, d)
      // Live mirror: the same keys go to the other tabs picked in Send to many.
      if (broadcast.mirror && broadcast.targets.has(tab.id))
        for (const other of broadcast.targets) {
          const sid = other !== tab.id ? terminals.get(other)?.sessionId : undefined
          if (sid) h.session.write(sid, d)
        }
    })

    const { cols, rows } = term
    const open: Promise<string> = tab.handoff
      ? h.session.adopt(tab.handoff).then((r) => {
          // Show what the other window showed, then anything that arrived on the way.
          term.write(r.snapshot)
          if (r.held) term.write(r.held)
          onStatus(tab.id, r.status)
          if (r.status !== 'connected') setBanner({ status: r.status, message: r.message })
          h.session.resize(r.sessionId, term.cols, term.rows)
          return r.sessionId
        })
      : tab.kind === 'host'
        ? h.session.open(tab.target, cols, rows)
        : tab.kind === 'agent'
          ? h.ai.openAgent(tab.target, cols, rows)
          : tab.kind === 'install'
            ? h.ai.installAgent(tab.target, cols, rows)
            : h.session.openLocal(tab.target, cols, rows)
    const connect = (p: Promise<string>) => {
      sessionId = undefined
      sidRef.current = undefined
      entry.sessionId = undefined
      early.length = 0
      p.then((sid) => {
        sessionId = sid
        sidRef.current = sid
        entry.sessionId = sid
        for (const e of early.splice(0)) if (e.sid === sid) e.run()
      }).catch((e: Error) => {
        term.write(`\x1b[31m${errText(e)}\x1b[0m\r\n`)
        onStatus(tab.id, 'error')
        if (tab.kind === 'host') {
          ended = true
          term.write('\x1b[90mPress Enter to try again.\x1b[0m\r\n')
        }
      })
    }
    connect(open)

    // Network gear shortcuts: Ctrl+Shift+E types the enable password, Ctrl+Shift+B sends a serial break.
    entry.sendEnable = () => {
      if (!sessionId) return
      h.session.sendEnable(sessionId).then((err) => err && flash(err))
      term.focus()
    }
    entry.sendBreak = () => {
      if (!sessionId) return
      h.session
        .sendBreak(sessionId)
        .then(() => flash('Break sent.'))
        .catch((e: Error) => flash(errText(e)))
      term.focus()
    }
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown' || tab.kind !== 'host') return true
      const k = actionFor(settingsRef.current.shortcuts, ev)
      if (k === 'sendEnable') {
        ev.preventDefault()
        entry.sendEnable?.()
        return false
      }
      if (k === 'sendBreak') {
        ev.preventDefault()
        entry.sendBreak?.()
        return false
      }
      return true
    })

    onSize?.(tab.id, term.cols, term.rows)
    const resize = term.onResize(({ cols, rows }) => {
      onSize?.(tab.id, cols, rows)
      if (sessionId) h.session.resize(sessionId, cols, rows)
    })
    const ro = new ResizeObserver(() => {
      if (el.current?.offsetParent) fit.fit()
    })
    ro.observe(el.current!)

    return () => {
      offs.forEach((f) => f())
      input.dispose()
      resize.dispose()
      ro.disconnect()
      if (sessionId && !handedOff.has(tab.id)) h.session.close(sessionId)
      handedOff.delete(tab.id)
      terminals.delete(tab.id)
      term.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id])

  useEffect(() => {
    const t = termRef.current
    if (!t) return
    t.options.theme = dark ? darkTerm : lightTerm
    t.options.fontFamily = look.fontFamily
    t.options.fontSize = look.fontSize
    t.options.cursorStyle = look.cursorStyle
    t.options.cursorBlink = look.cursorBlink
    t.options.lineHeight = look.lineHeight
    t.options.scrollback = look.scrollback
    fitRef.current?.fit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, settings, hostLook])

  useEffect(() => {
    if (active) requestAnimationFrame(() => fitRef.current?.fit())
  }, [active, slot])
  useEffect(() => {
    if (active && focused !== false) requestAnimationFrame(() => termRef.current?.focus())
  }, [active, focused])

  return (
    <div
      className={'terminal-wrap' + (slot !== undefined ? ' in-split' : '') + (focused ? ' focused' : '') + (mirroring ? ' mirroring' : '')}
      style={{ display: active ? 'flex' : 'none', gridColumn: slot }}
      onMouseDown={() => onFocus?.(tab.id)}
    >
      {header}
      {banner?.status === 'connecting' && <div className="term-banner">{banner.message ?? 'Connecting…'}</div>}
      {offer && (
        <div className="term-bar">
          <KeyRound size={14} />
          <span>
            {offer.replaced
              ? `The saved password for ${offer.name} didn't work. Update it with the one you just typed?`
              : offer.kind === 'credential'
                ? `Save this password in the shared credential “${offer.name}”?`
                : `Save the password for ${offer.name}? You won't need to type it next time.`}
          </span>
          <span className="spacer" />
          <button
            className="btn small primary"
            onClick={async () => {
              const err = sidRef.current ? await window.kiri.session.answerSave(sidRef.current, 'save') : undefined
              setOffer(undefined)
              if (err) {
                setSaveError(err)
                setTimeout(() => setSaveError(undefined), 6000)
              }
            }}
          >
            {offer.replaced ? 'Update' : 'Save'}
          </button>
          <button
            className="btn small"
            onClick={() => {
              if (sidRef.current) window.kiri.session.answerSave(sidRef.current, 'later')
              setOffer(undefined)
            }}
          >
            Not now
          </button>
          {offer.kind === 'host' && !offer.replaced && (
            <button
              className="btn small ghost"
              onClick={() => {
                if (sidRef.current) window.kiri.session.answerSave(sidRef.current, 'never')
                setOffer(undefined)
              }}
            >
              Never for this host
            </button>
          )}
        </div>
      )}
      {saveError && <div className="term-bar warn">The password was not saved: {saveError}</div>}
      {notice && <div className="term-bar">{notice}</div>}
      {pasteAsk !== undefined && (
        <div className="term-bar warn">
          <span>
            Paste {pasteAsk.replace(/\r?\n$/, '').split(/\r?\n/).length} lines? Each line may run as a command.
          </span>
          <span className="spacer" />
          <button
            className="btn small primary"
            onClick={() => {
              pasteNowRef.current(pasteAsk)
              setPasteAsk(undefined)
              termRef.current?.focus()
            }}
          >
            Paste
          </button>
          <button
            className="btn small"
            onClick={() => {
              setPasteAsk(undefined)
              termRef.current?.focus()
            }}
          >
            Cancel
          </button>
        </div>
      )}
      <div className={'terminal' + (bell ? ' bell' : '')} ref={el} />
    </div>
  )
}

let audio: AudioContext | undefined
function beep() {
  audio ??= new AudioContext()
  const o = audio.createOscillator()
  const g = audio.createGain()
  o.frequency.value = 880
  g.gain.setValueAtTime(0.08, audio.currentTime)
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.15)
  o.connect(g).connect(audio.destination)
  o.start()
  o.stop(audio.currentTime + 0.16)
}

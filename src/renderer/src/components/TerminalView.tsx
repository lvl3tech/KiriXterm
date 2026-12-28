import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { SerializeAddon } from '@xterm/addon-serialize'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal } from '@xterm/xterm'
import { ChevronDown, ChevronUp, KeyRound, X } from 'lucide-react'
import { compileRules, makeHighlighter, rulesFor } from '@shared/highlight'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { TERMINAL_OPTION_KEYS, type HostOptions, type SaveOffer, type SessionStatus, type Settings, type TabKind } from '@shared/types'
import { handedOff, mirror, terminals } from '../terminals'
import { toKeystrokes } from '@shared/snippets'
import { actionFor, keyCapture } from '@shared/shortcuts'
import { paneBackground, schemeFor, xtermTheme } from '../theme'
import { WebglAddon } from '@xterm/addon-webgl'
import { isSingleKeyPrompt, singleKeyAnswer } from '@shared/prompts'
import { pickScheme } from '@shared/termSchemes'
import { allSchemes } from '../theme'
import { ContextMenu, errText, type MenuRow } from './ui'

export interface TabSpec {
  id: string
  title: string
  kind: TabKind
  /** host id, shell profile id or agent id */
  target: string
  /** Set when the tab came from another window: take over that live session instead of opening one. */
  handoff?: string
  /** The user's own name for the tab (Rename tab). */
  name?: string
  /** The user's tab color; host tabs otherwise use the host's color. */
  color?: string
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
  /** The session log's path while it records, undefined when it stops. */
  onLog?: (tabId: string, path: string | undefined) => void
  /** Ctrl+Shift+S: pick a snippet to run in this tab. */
  onSnippets?: (tabId: string, scripts?: boolean) => void
  /** Shown under the terminal, e.g. the button bar. */
  footer?: ReactNode
  /** Pane header shown in split view. */
  header?: ReactNode
  /** Color scheme id to draw with while the picker previews one (not saved). */
  schemePreview?: string
  /** Bumps when a host's or folder's saved options change, so the terminal reads them again. */
  lookRev?: number
  /** Open the color scheme picker for this tab. */
  onPickScheme?: (tabId: string) => void
}

/** Seconds between automatic reconnect tries after a drop. */
const BACKOFF = [3, 5, 10, 20, 30]

export function TerminalView({ tab, active, focused, slot, dark, settings, onStatus, onFocus, onSize, onLog, onSnippets, header, footer, schemePreview, onPickScheme, lookRev }: Props) {
  const onSnippetsRef = useRef(onSnippets)
  onSnippetsRef.current = onSnippets
  const el = useRef<HTMLDivElement>(null)
  const fitRef = useRef<FitAddon>(undefined)
  const termRef = useRef<Terminal>(undefined)
  /** Reconnect after a drop: the host's own setting (after folder defaults), else the global one. */
  const autoRef = useRef<boolean | undefined>(undefined)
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
  const schemeId = schemePreview ?? hostLook?.termScheme
  const scheme = schemeId ? pickScheme(allSchemes(settings.customSchemes), schemeId, dark) : schemeFor(look, dark)
  const [menu, setMenu] = useState<{ x: number; y: number }>()
  const webgl = useRef<WebglAddon>(undefined)
  /** Turns GPU drawing on or off. If the GPU or driver lets go of the context, drawing falls back to the normal renderer. */
  const applyGpu = (t: Terminal, mode: Settings['gpuRendering']) => {
    if (mode === 'off') {
      webgl.current?.dispose()
      webgl.current = undefined
      return
    }
    if (webgl.current) return
    try {
      const a = new WebglAddon()
      a.onContextLoss(() => {
        a.dispose()
        if (webgl.current === a) webgl.current = undefined
      })
      t.loadAddon(a)
      webgl.current = a
    } catch (e) {
      console.warn('GPU rendering unavailable:', e)
      webgl.current = undefined // no WebGL here: keep the normal renderer
    }
  }
  // Event handlers set up once read the latest settings through this ref.
  const settingsRef = useRef(look)
  settingsRef.current = look
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const searchRef = useRef<SearchAddon>(undefined)
  const [find, setFind] = useState<{ text: string; all: boolean; count?: string }>()
  const findInput = useRef<HTMLInputElement>(null)
  // Keyword highlighting applies to saved hosts (network gear), not to local shells and agents.
  const rules = useMemo(
    () => (tab.kind === 'host' && settings.highlight ? compileRules(rulesFor(look.highlightSets ?? [], settings.customHighlights)) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab.kind, settings.highlight, settings.customHighlights, JSON.stringify(look.highlightSets)]
  )
  const highlighter = useRef<ReturnType<typeof makeHighlighter>>(undefined)
  const writeOut = useRef<(s: string) => void>(() => {})
  const pasteNowRef = useRef<(s: string) => void>(() => {})
  const flash = (text: string) => {
    setNotice(text)
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(undefined), 6000)
  }

  /** Reads the host's own look (after folder defaults) from the library. */
  const loadLook = () => {
    if (tab.kind !== 'host') return
    window.kiri.hosts
      .effective(tab.target)
      .then((o) => {
        const pick: Partial<HostOptions> = {}
        for (const k of TERMINAL_OPTION_KEYS) if (o[k] !== undefined) (pick as Record<string, unknown>)[k] = o[k]
        setHostLook(pick)
        autoRef.current = o.autoReconnect
      })
      .catch(() => {})
  }
  useEffect(() => {
    if (lookRev) loadLook()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookRev])

  useEffect(() => {
    const term = new Terminal({
      allowTransparency: true,
      // The search addon's highlight-all uses decorations.
      allowProposedApi: true,
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      cursorStyle: settings.cursorStyle,
      cursorBlink: settings.cursorBlink,
      lineHeight: settings.lineHeight,
      scrollback: settings.scrollback,
      fontWeight: look.fontWeight as never,
      letterSpacing: look.letterSpacing,
      minimumContrastRatio: look.minimumContrast,
      drawBoldTextInBrightColors: look.boldIsBright,
      scrollSensitivity: look.scrollSensitivity,
      smoothScrollDuration: look.smoothScroll ? 125 : 0,
      wordSeparator: look.wordSeparator,
      theme: xtermTheme(scheme)
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    const serializer = new SerializeAddon()
    term.loadAddon(serializer)
    term.loadAddon(new WebLinksAddon((_e, url) => window.open(url)))
    const search = new SearchAddon()
    term.loadAddon(search)
    searchRef.current = search
    const results = search.onDidChangeResults(({ resultIndex, resultCount }) =>
      setFind((f) => f && { ...f, count: resultCount ? `${resultIndex + 1} of ${resultCount}${resultCount >= 1000 ? '+' : ''}` : 'No matches' })
    )
    writeOut.current = (d: string) => (highlighter.current ? highlighter.current.push(d) : term.write(d))
    term.open(el.current!)
    applyGpu(term, look.gpuRendering)
    fit.fit()
    termRef.current = term
    fitRef.current = fit
    const entry: NonNullable<ReturnType<typeof terminals.get>> = {
      term,
      serialize: () => serializer.serialize({ scrollback: Math.min(settingsRef.current.scrollback, 5000) })
    }
    terminals.set(tab.id, entry)
    entry.openSnippets = () => onSnippetsRef.current?.(tab.id)
    entry.openScripts = () => onSnippetsRef.current?.(tab.id, true)

    loadLook()

    // Answers to password / host-key prompts are typed into the terminal, like OpenSSH.
    let prompt: { echo: boolean; buf: string; single?: boolean } | undefined
    let sessionId: string | undefined
    /** The host's connection ended; Enter opens it again in this tab. */
    let ended = false
    let wasConnected = false
    let tries = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    const offs: (() => void)[] = []
    const h = window.kiri

    // Events can arrive before open() resolves with our session id; hold them until then.
    const early: { sid: string; run: () => void }[] = []
    const route = (sid: string, run: () => void) => {
      if (sessionId === undefined) early.push({ sid, run })
      else if (sid === sessionId) run()
    }

    offs.push(
      h.session.onData((sid, data) => route(sid, () => writeOut.current(data))),
      h.session.onLog((sid, path) => route(sid, () => onLog?.(tab.id, path))),
      h.session.onStatus((sid, status, message) =>
        route(sid, () => {
          onStatus(tab.id, status)
          setBanner(status === 'connected' ? undefined : { status, message })
          if (status === 'connected') {
            wasConnected = true
            tries = 0
          }
          if (status === 'closed' || status === 'error') {
            term.write(`\r\n\x1b[90m[${message ?? status}]\x1b[0m\r\n`)
            if (tab.kind === 'host') {
              ended = true
              // Dropped (not logged out) after being connected: try again on a backoff.
              const auto = autoRef.current ?? settingsRef.current.autoReconnect
              if (status === 'error' && wasConnected && auto && tries < BACKOFF.length) scheduleRetry()
              else term.write('\x1b[90mPress Enter to reconnect.\x1b[0m\r\n')
            }
          }
        })
      ),
      h.session.onPrompt((sid, text, echo) =>
        route(sid, () => {
          prompt = { echo, buf: '', single: settingsRef.current.singleKeyYesNo && isSingleKeyPrompt(text) }
          term.write('\r\n' + text)
        })
      ),
      h.session.onOfferSave((sid, o) => route(sid, () => setOffer(o)))
    )

    // Clipboard: copy on select, right-click copy/paste, and a check before pasting several lines.
    const paste = (text: string) => {
      if (!text) return
      if (settingsRef.current.multilinePasteWarning && !prompt && /\r?\n./.test(text.replace(/\r?\n$/, ''))) setPasteAsk(text)
      else pasteNow(text)
    }
    /** Pastes, line by line with pauses when the host asks for paste pacing. */
    const pasteNow = (text: string) => {
      const { pasteLineDelayMs: l, pasteCharDelayMs: c } = settingsRef.current
      if (tab.kind === 'host' && sessionId && !prompt && (l > 0 || c > 0)) {
        void h.session.sendText(sessionId, toKeystrokes(text)).catch((e: Error) => flash(errText(e)))
        mirrorOut(toKeystrokes(text))
      } else term.paste(text)
    }
    pasteNowRef.current = pasteNow
    /** Live mirror: what is typed here also goes to the other mirrored tabs. */
    const mirrorOut = (d: string) => {
      if (!mirror.on || !mirror.targets.has(tab.id)) return
      for (const id of mirror.targets) {
        if (id === tab.id) continue
        const sid = terminals.get(id)?.sessionId
        if (sid) h.session.write(sid, d)
      }
    }
    entry.paste = paste
    const onPaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text/plain') ?? ''
      e.preventDefault()
      e.stopImmediatePropagation()
      paste(text)
    }
    const onContext = (e: MouseEvent) => {
      e.preventDefault()
      // Right-click pastes (PuTTY style) unless that is off; Shift+right-click always opens the menu.
      if (!settingsRef.current.rightClickPaste || e.shiftKey) return setMenu({ x: e.clientX, y: e.clientY })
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

    const reopen = () => {
      clearTimeout(retryTimer)
      retryTimer = undefined
      ended = false
      prompt = undefined
      connect(h.session.open(tab.target, term.cols, term.rows))
    }
    const scheduleRetry = () => {
      const wait = BACKOFF[tries++]
      term.write(`\x1b[90mReconnecting in ${wait} s (try ${tries} of ${BACKOFF.length}). Enter to try now, Esc to stop.\x1b[0m\r\n`)
      retryTimer = setTimeout(reopen, wait * 1000)
    }
    entry.reconnect = () => {
      if (ended) reopen()
    }
    offs.push(() => clearTimeout(retryTimer))

    const input = term.onData((d) => {
      if (ended) {
        if (d === '\r') {
          term.write('\r\n')
          tries = 0
          reopen()
        } else if (d === '\x1b' && retryTimer) {
          clearTimeout(retryTimer)
          retryTimer = undefined
          tries = 0
          term.write('\x1b[90mStopped. Press Enter to reconnect.\x1b[0m\r\n')
        }
        return
      }
      if (!sessionId) return
      if (prompt) {
        if (prompt.single) {
          // Y or N answers a first-time host key question at once. Anything else is ignored; Enter or Esc means no.
          const a = singleKeyAnswer(d)
          const answer = a ?? (d === '\r' || d === '\x1b' ? 'no' : undefined)
          if (answer) {
            term.write(a === 'yes' ? 'yes' : 'no')
            h.session.answerPrompt(sessionId, answer)
            prompt = undefined
            term.write('\r\n')
          }
        } else if (d === '\r') {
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
      mirrorOut(d)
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
        : h.session.openLocal(tab.target, cols, rows)
    /** Where this session is being logged, if it is. */
    let logging: string | undefined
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
        // A tab moved from another window may already be logging.
        h.session
          .logState(sid)
          .then((path) => {
            if (sessionId !== sid) return
            logging = path
            onLog?.(tab.id, path)
          })
          .catch(() => {})
      }).catch((e: Error) => {
        term.write(`\x1b[31m${errText(e)}\x1b[0m\r\n`)
        onStatus(tab.id, 'error')
        if (tab.kind === 'host') {
          ended = true
          const auto = autoRef.current ?? settingsRef.current.autoReconnect
          if (wasConnected && auto && tries < BACKOFF.length) scheduleRetry()
          else term.write('\x1b[90mPress Enter to try again.\x1b[0m\r\n')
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
    offs.push(h.session.onLog((sid, path) => route(sid, () => (logging = path))))
    entry.toggleLog = () => {
      if (!sessionId) return
      h.session
        .setLogging(sessionId, !logging, tab.title)
        .then((path) => flash(path ? `Logging to ${path}` : 'Logging stopped.'))
        .catch((e: Error) => flash(errText(e)))
    }
    const openFind = () => {
      const sel = term.getSelection().split('\n')[0]
      setFind((f) => ({ text: sel || f?.text || '', all: f?.all ?? true }))
      requestAnimationFrame(() => findInput.current?.select())
    }
    entry.openFind = openFind
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown' || keyCapture.active) return true
      const act = actionFor(ev, settingsRef.current.shortcuts, 'terminal')
      const run: Record<string, (() => void) | undefined> = {
        enable: tab.kind === 'host' ? entry.sendEnable : undefined,
        break: tab.kind === 'host' ? entry.sendBreak : undefined,
        log: entry.toggleLog,
        find: openFind,
        snippets: entry.openSnippets,
        scripts: entry.openScripts
      }
      const fn = act ? run[act] : undefined
      if (!fn) return true
      ev.preventDefault()
      fn()
      return false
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
      results.dispose()
      highlighter.current?.dispose()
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
    t.options.theme = xtermTheme(scheme)
    t.options.fontWeight = look.fontWeight as never
    t.options.letterSpacing = look.letterSpacing
    t.options.minimumContrastRatio = look.minimumContrast
    t.options.drawBoldTextInBrightColors = look.boldIsBright
    t.options.scrollSensitivity = look.scrollSensitivity
    t.options.smoothScrollDuration = look.smoothScroll ? 125 : 0
    t.options.wordSeparator = look.wordSeparator
    applyGpu(t, look.gpuRendering)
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
    const term = termRef.current
    if (!term) return
    highlighter.current?.flush()
    highlighter.current = rules ? makeHighlighter(rules, (s) => term.write(s)) : undefined
  }, [rules])

  // Find in scrollback: every keystroke searches; "Highlight all" marks every match.
  const searchOpts = (all: boolean) => ({
    decorations: all
      ? { matchBackground: '#4d4100', matchBorder: '#ffd60a', matchOverviewRuler: '#ffd60a', activeMatchBackground: '#7a4300', activeMatchBorder: '#ff9f0a', activeMatchColorOverviewRuler: '#ff9f0a' }
      : { matchOverviewRuler: '#ffd60a', activeMatchColorOverviewRuler: '#ff9f0a', activeMatchBackground: '#7a4300', activeMatchBorder: '#ff9f0a' }
  })
  const runFind = (text: string, all: boolean, back = false) => {
    const s = searchRef.current
    if (!s) return
    if (!text) {
      s.clearDecorations()
      setFind((f) => f && { ...f, count: undefined })
      return
    }
    if (back) s.findPrevious(text, searchOpts(all))
    else s.findNext(text, searchOpts(all))
  }
  const closeFind = () => {
    searchRef.current?.clearDecorations()
    termRef.current?.clearSelection()
    setFind(undefined)
    termRef.current?.focus()
  }

  useEffect(() => {
    if (active) requestAnimationFrame(() => fitRef.current?.fit())
  }, [active, slot])
  useEffect(() => {
    if (active && focused !== false) requestAnimationFrame(() => termRef.current?.focus())
  }, [active, focused])

  const menuItems = (): MenuRow[] => {
    const t = termRef.current
    const sel = t?.getSelection()
    return [
      { label: 'Copy', disabled: !sel, run: () => navigator.clipboard.writeText(sel ?? '') },
      { label: 'Paste', run: () => navigator.clipboard.readText().then((x) => terminals.get(tab.id)?.paste?.(x)) },
      { label: 'Select all', run: () => t?.selectAll() },
      null,
      { label: 'Color scheme…', run: () => onPickScheme?.(tab.id), disabled: !onPickScheme },
      null,
      { label: 'Clear screen', run: () => t?.clear() }
    ]
  }
  return (
    <div
      className={'terminal-wrap' + (slot !== undefined ? ' in-split' : '') + (focused ? ' focused' : '')}
      style={{ display: active ? 'flex' : 'none', gridColumn: slot, background: paneBackground(scheme, look.terminalOpacity), padding: look.terminalPadding }}
      onMouseDown={() => onFocus?.(tab.id)}
    >
      {header}
      {menu && <ContextMenu {...menu} items={menuItems()} onClose={() => setMenu(undefined)} />}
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
      {find && (
        <div className="find-bar" onMouseDown={(e) => e.stopPropagation()}>
          <input
            ref={findInput}
            autoFocus
            value={find.text}
            placeholder="Find in scrollback"
            onChange={(e) => {
              setFind({ ...find, text: e.target.value })
              runFind(e.target.value, find.all)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeFind()
              else if (e.key === 'Enter') runFind(find.text, find.all, e.shiftKey)
            }}
          />
          <span className="muted count">{find.text ? find.count : ''}</span>
          <button className="icon-btn" title="Previous (Shift+Enter)" onClick={() => runFind(find.text, find.all, true)}>
            <ChevronUp size={14} />
          </button>
          <button className="icon-btn" title="Next (Enter)" onClick={() => runFind(find.text, find.all)}>
            <ChevronDown size={14} />
          </button>
          <label className="check small">
            <input
              type="checkbox"
              checked={find.all}
              onChange={(e) => {
                setFind({ ...find, all: e.target.checked })
                searchRef.current?.clearDecorations()
                runFind(find.text, e.target.checked)
              }}
            />
            Highlight all
          </label>
          <button className="icon-btn" title="Close (Esc)" onClick={closeFind}>
            <X size={14} />
          </button>
        </div>
      )}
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
      {footer}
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

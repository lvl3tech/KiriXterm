import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal } from '@xterm/xterm'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SessionStatus, Settings } from '@shared/types'
import { terminals } from '../terminals'
import { darkTerm, lightTerm } from '../theme'

export interface TabSpec {
  id: string
  title: string
  kind: 'host' | 'local' | 'agent'
  /** host id, shell profile id or agent id */
  target: string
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
}

export function TerminalView({ tab, active, focused, slot, dark, settings, onStatus, onFocus, onSize, header }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const fitRef = useRef<FitAddon>(undefined)
  const termRef = useRef<Terminal>(undefined)
  const [banner, setBanner] = useState<{ status: SessionStatus; message?: string }>()

  useEffect(() => {
    const term = new Terminal({
      allowTransparency: true,
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      cursorStyle: settings.cursorStyle,
      cursorBlink: true,
      scrollback: 10000,
      theme: dark ? darkTerm : lightTerm
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.loadAddon(new WebLinksAddon((_e, url) => window.open(url)))
    term.open(el.current!)
    fit.fit()
    termRef.current = term
    fitRef.current = fit
    const entry: { term: Terminal; sessionId?: string } = { term }
    terminals.set(tab.id, entry)

    // Answers to password / host-key prompts are typed into the terminal, like OpenSSH.
    let prompt: { echo: boolean; buf: string } | undefined
    let sessionId: string | undefined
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
          if (status === 'closed' || status === 'error') term.write(`\r\n\x1b[90m[${message ?? status}]\x1b[0m\r\n`)
        })
      ),
      h.session.onPrompt((sid, text, echo) =>
        route(sid, () => {
          prompt = { echo, buf: '' }
          term.write('\r\n' + text)
        })
      )
    )

    const input = term.onData((d) => {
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
    })

    const { cols, rows } = term
    const open =
      tab.kind === 'host'
        ? h.session.open(tab.target, cols, rows)
        : tab.kind === 'agent'
          ? h.ai.openAgent(tab.target, cols, rows)
          : h.session.openLocal(tab.target, cols, rows)
    open
      .then((sid) => {
        sessionId = sid
        entry.sessionId = sid
        for (const e of early.splice(0)) if (e.sid === sid) e.run()
      })
      .catch((e: Error) => {
        term.write(`\x1b[31m${e.message}\x1b[0m\r\n`)
        onStatus(tab.id, 'error')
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
      if (sessionId) h.session.close(sessionId)
      terminals.delete(tab.id)
      term.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id])

  useEffect(() => {
    const t = termRef.current
    if (!t) return
    t.options.theme = dark ? darkTerm : lightTerm
    t.options.fontFamily = settings.fontFamily
    t.options.fontSize = settings.fontSize
    t.options.cursorStyle = settings.cursorStyle
    fitRef.current?.fit()
  }, [dark, settings])

  useEffect(() => {
    if (active) requestAnimationFrame(() => fitRef.current?.fit())
  }, [active, slot])
  useEffect(() => {
    if (active && focused !== false) requestAnimationFrame(() => termRef.current?.focus())
  }, [active, focused])

  return (
    <div
      className={'terminal-wrap' + (slot !== undefined ? ' in-split' : '') + (focused ? ' focused' : '')}
      style={{ display: active ? 'flex' : 'none', gridColumn: slot }}
      onMouseDown={() => onFocus?.(tab.id)}
    >
      {header}
      {banner?.status === 'connecting' && <div className="term-banner">{banner.message ?? 'Connecting…'}</div>}
      <div className="terminal" ref={el} />
    </div>
  )
}

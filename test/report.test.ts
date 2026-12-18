import { describe, expect, it } from 'vitest'
import { copyText, issueUrl, reportBody } from '../src/shared/report'

const info = { version: '0.7.0', os: '10.0.22631', arch: 'x64', electron: '45.0.0', chrome: '140.0.0.0' }

describe('report', () => {
  it('builds a GitHub link with title, label and diagnostics only when asked', () => {
    const u = new URL(issueUrl('bug', 'Crash on connect', 'It closes', info))
    expect(u.origin + u.pathname).toBe('https://github.com/lvl3tech/KiriXterm/issues/new')
    expect(u.searchParams.get('title')).toBe('Crash on connect')
    expect(u.searchParams.get('labels')).toBe('bug')
    expect(u.searchParams.get('body')).toContain('KiriXshell 0.7.0')
    expect(new URL(issueUrl('feature', '', 'More', undefined)).searchParams.get('body')).not.toContain('Diagnostics')
    expect(new URL(issueUrl('feature', '', 'More')).searchParams.get('labels')).toBe('enhancement')
  })

  it('keeps the link short but the copied report whole', () => {
    const long = 'x'.repeat(20000)
    expect(issueUrl('bug', 't', long).length).toBeLessThan(9000)
    expect(copyText('bug', 't', long)).toContain(long)
  })

  it('never adds anything but the typed text and the system info', () => {
    const b = reportBody('bug', 'hello', info)
    expect(b).not.toMatch(/hostname|username|password/i)
  })
})

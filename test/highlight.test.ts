import { describe, expect, it, vi } from 'vitest'
import { caseless, compileRules, highlightText, makeHighlighter, rulesFor } from '../src/shared/highlight'

const RED = '\x1b[31m'
const RED_B = '\x1b[1;31m'
const END = '\x1b[22;39m'
const all = compileRules(rulesFor(['aruba', 'cisco', 'common'], [{ text: 'core-sw1', color: 'blue' }]))!

describe('highlighting', () => {
  it('makes patterns case-insensitive without breaking escapes or ranges', () => {
    expect(caseless('\\bdown\\b')).toBe('\\b[dD][oO][wW][nN]\\b')
    expect(caseless('[0-9a-f]{2}')).toBe('[0-9a-fA-F]{2}')
    expect(caseless('\\x1b\\d')).toBe('\\x1b\\d')
    expect(new RegExp(caseless('[0-9a-f]{4}')).test('AB12')).toBe(true)
  })

  it('colors Cisco states, syslog severities and error counters', () => {
    const out = highlightText('Gi1/0/1 is down, line protocol is down\r\n%LINK-3-UPDOWN: changed\r\n 12 input errors, 0 CRC\r\n', all)
    expect(out).toContain(`${RED_B}line protocol is down${END}`)
    expect(out).toContain(`${RED_B}%LINK-3-UPDOWN${END}`)
    expect(out).toContain(`${RED}12 input errors${END}`)
    expect(out).not.toContain(`${RED}0 CRC`)
  })

  it('colors Aruba events, MACs, IPs and your own words in any case', () => {
    const out = highlightText('W 12/17/26 10:02:11 00076 ports: port 1/1 is now off-line\r\nhost 10.1.2.3/24 aabbcc-ddeeff on CORE-SW1\r\n', all)
    expect(out).toMatch(/^\x1b\[33mW 12\/17\/26/)
    expect(out).toContain('\x1b[36m10.1.2.3/24' + END)
    expect(out).toContain('\x1b[35maabbcc-ddeeff' + END)
    expect(out).toContain('\x1b[34mCORE-SW1' + END)
  })

  it('leaves escape sequences alone', () => {
    const out = highlightText('\x1b[32mdown\x1b[0m', all)
    expect(out).toBe(`\x1b[32m${RED}down${END}\x1b[0m`)
  })

  it('skips broken custom patterns and empty rules', () => {
    expect(compileRules([{ text: '([', color: 'red', regex: true }, { text: ' ', color: 'red' }])).toBeUndefined()
  })

  it('waits briefly for the rest of a line from a slow console', () => {
    vi.useFakeTimers()
    const out: string[] = []
    const h = makeHighlighter(all, (s) => out.push(s))
    h.push("link went do")
    h.push('wn\r\nnext')
    expect(out[0]).toContain(`${RED}down${END}`)
    vi.advanceTimersByTime(30)
    expect(out[1]).toBe('next')
    vi.useRealTimers()
  })
})

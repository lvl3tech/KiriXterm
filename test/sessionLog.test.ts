import { describe, expect, it } from 'vitest'
import { expandPath, logFilePath, makePlainText } from '../src/main/sessionLog'
import { join, normalize } from 'node:path'

const plain = (chunks: string[]) => {
  const lines: string[] = []
  const p = makePlainText((l) => lines.push(l))
  for (const c of chunks) p.write(c)
  p.end()
  return lines
}

describe('session logs', () => {
  it('expands %VAR% and ~', () => {
    expect(expandPath('%USERPROFILE%\\Logs', { UserProfile: 'C:\\Users\\ct' }, '/h')).toBe('C:\\Users\\ct\\Logs')
    expect(expandPath('~/logs', {}, '/home/ct')).toBe('/home/ct/logs')
    expect(expandPath('%NOPE%/x', {}, '/h')).toBe('%NOPE%/x')
  })

  it('builds file names from the pattern and stays inside the folder', () => {
    const now = new Date(2026, 11, 17, 9, 5, 7)
    expect(logFilePath('/logs', '{folder}/{host}_{date}_{time}.log', { host: 'core-sw1', folder: 'Team 2/Site A' }, now)).toBe(
      normalize(join('/logs', 'Team 2', 'Site A', 'core-sw1_2026-12-17_090507.log'))
    )
    expect(logFilePath('/logs', '../../etc/{host}', { host: 'a:b?' }, now)).toBe(normalize(join('/logs', 'etc', 'a_b_.log')))
    expect(logFilePath('/logs', '', { host: 'x' }, now)).toBe(normalize(join('/logs', 'x_2026-12-17_090507.log')))
  })

  it('writes clean text: colors gone, backspaces and pagers erased', () => {
    expect(plain(['\x1b[32mup\x1b[0m line\r\n'])).toEqual(['up line'])
    // An escape split across chunks
    expect(plain(['a\x1b[3', '1mred\x1b[0m\r\n'])).toEqual(['ared'])
    // Typed then corrected
    expect(plain(['show vlna\b\b\x1b[Kan\r\n'])).toEqual(['show vlan'])
    // Cisco erases --More-- with backspaces and spaces
    expect(plain([' --More-- ', '\b\b\b\b\b\b\b\b\b\b          \b\b\b\b\b\b\b\b\b\bGi1/0/2 up\r\n'])).toEqual(['Gi1/0/2 up'])
    // Aruba erases its pager with CR and erase-line
    expect(plain(['-- MORE --, next page: Space', '\r\x1b[2K1/1/3  up\r\n'])).toEqual(['1/1/3  up'])
    // Unfinished prompt is kept on close
    expect(plain(['switch# '])).toEqual(['switch#'])
  })
})

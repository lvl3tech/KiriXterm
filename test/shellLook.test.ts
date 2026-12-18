import { describe, expect, it } from 'vitest'
import { BUILTIN_SCHEMES, parseSchemes, pickScheme, toXtermTheme } from '../src/shared/termSchemes'
import { parseWslList } from '../src/main/shells'
import { parsePack } from '../src/main/extensions'

describe('color schemes', () => {
  it('reads Windows Terminal schemes, tolerating comments and a BOM, and guesses dark or light', () => {
    const text = '\uFEFF// my file\n{"schemes":[{"name":"Mine","background":"#101010","foreground":"#EEEEEE","black":"#000000","red":"#ff0000"},{"name":"Day","background":"#ffffff"},{"background":"#123456"}]}'
    const list = parseSchemes(text)
    expect(list.map((x) => [x.name, x.dark])).toEqual([['Mine', true], ['Day', false]])
    expect(list[0].ansi).toHaveLength(16)
    expect(list[0].ansi[1]).toBe('#ff0000')
    expect(list[0].foreground).toBe('#eeeeee')
  })
  it('ignores bad colors and falls back to a built-in scheme for an unknown id', () => {
    const [x] = parseSchemes('{"name":"Odd","background":"red","foreground":"#abc"}')
    expect(x.background).toBe(BUILTIN_SCHEMES[0].background)
    expect(pickScheme(BUILTIN_SCHEMES, 'nope', false).id).toBe('paper')
    expect(pickScheme(BUILTIN_SCHEMES, 'nope', true).id).toBe('graphite')
  })
  it('keeps the xterm background transparent so opacity is the pane’s job', () => {
    const t = toXtermTheme(BUILTIN_SCHEMES[0])
    expect(t.background).toBe('#00000000')
    expect(t.brightWhite).toBe('#ffffff')
  })
  it('every built-in scheme has 16 valid colors', () => {
    for (const sc of BUILTIN_SCHEMES) {
      expect(sc.ansi).toHaveLength(16)
      for (const c of [sc.background, sc.foreground, sc.cursor, sc.selection, ...sc.ansi]) expect(c).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })
})

describe('WSL distros', () => {
  it('parses UTF-16 output and skips Docker’s helper distros', () => {
    const raw = Buffer.from('\uFEFFUbuntu-22.04\r\ndocker-desktop\r\ndocker-desktop-data\r\nDebian\r\n', 'utf16le')
    expect(parseWslList(raw)).toEqual(['Ubuntu-22.04', 'Debian'])
  })
  it('handles the (Default) tag and plain text', () => {
    expect(parseWslList('Ubuntu (Default)\nKali')).toEqual(['Ubuntu', 'Kali'])
  })
})

describe('extension packs', () => {
  it('reads schemes and profiles, dropping incomplete ones and bad variable names', () => {
    const p = parsePack('lab.json', JSON.stringify({
      name: 'Lab',
      colorSchemes: [{ name: 'Lab green', background: '#001100' }, { background: '#fff' }],
      profiles: [{ id: 'sh', name: 'Shell', command: 'C:\\sh.exe', args: ['-l', 3], env: { OK: '1', 'bad name': 'x' } }, { id: 'x', name: 'No command' }]
    }))
    expect(p.error).toBeUndefined()
    expect(p.schemes.map((x) => x.id)).toEqual(['ext-lab-green'])
    expect(p.profiles).toHaveLength(1)
    expect(p.profiles[0]).toMatchObject({ id: 'ext:sh', args: ['-l'], env: { OK: '1' }, origin: 'extension' })
  })
  it('reports a file that is not JSON instead of throwing', () => {
    expect(parsePack('bad.json', '{oops').error).toBeTruthy()
  })
})

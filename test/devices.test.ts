import { describe, expect, it } from 'vitest'
import { makeAutoLogin } from '../src/main/autologin'
import { makeCodec } from '../src/main/codec'
import { parseMobaXterm } from '../src/main/importers/mobaxterm'
import { parsePuttyReg } from '../src/main/importers/putty'
import { parseSecureCrtSession } from '../src/main/importers/securecrt'
import * as lib from '../src/main/library'
import { TelnetProtocol } from '../src/main/telnet'
import { DEFAULT_SETTINGS, type Host } from '../src/shared/types'

const bytes = (...b: number[]) => Buffer.from(b)

describe('telnet', () => {
  it('strips negotiation from data and answers it', () => {
    const sent: number[][] = []
    const t = new TelnetProtocol((b) => sent.push([...b]), 'vt100')
    // IAC DO TTYPE, "hi", IAC WILL ECHO, IAC DO 99 (unknown), IAC IAC (a literal 255)
    const out = t.receive(bytes(255, 253, 24, 0x68, 0x69, 255, 251, 1, 255, 253, 99, 255, 255))
    expect([...out]).toEqual([0x68, 0x69, 255])
    expect(sent).toContainEqual([255, 251, 24]) // WILL TTYPE
    expect(sent).toContainEqual([255, 253, 1]) // DO ECHO
    expect(sent).toContainEqual([255, 252, 99]) // WONT unknown
  })

  it('answers terminal type and window size, and never repeats an answer', () => {
    const sent: number[][] = []
    const t = new TelnetProtocol((b) => sent.push([...b]), 'vt100')
    t.resize(132, 50)
    t.receive(bytes(255, 250, 24, 1, 255, 240)) // SB TTYPE SEND SE
    expect(sent.pop()).toEqual([255, 250, 24, 0, ...Buffer.from('VT100'), 255, 240])
    t.receive(bytes(255, 253, 31)) // DO NAWS
    expect(sent).toContainEqual([255, 251, 31])
    expect(sent).toContainEqual([255, 250, 31, 0, 132, 0, 50, 255, 240])
    const n = sent.length
    t.receive(bytes(255, 251, 1, 255, 251, 1)) // WILL ECHO twice
    expect(sent.length).toBe(n + 1)
  })

  it('handles commands split across packets', () => {
    const sent: number[][] = []
    const t = new TelnetProtocol((b) => sent.push([...b]))
    expect([...t.receive(bytes(0x41, 255))]).toEqual([0x41])
    expect([...t.receive(bytes(251, 3, 0x42))]).toEqual([0x42])
    expect(sent).toContainEqual([255, 253, 3])
  })

  it('escapes 255 and sends Enter as CR LF', () => {
    const t = new TelnetProtocol(() => {})
    expect([...t.encode(bytes(0x61, 13, 255, 13, 10))]).toEqual([0x61, 13, 10, 255, 255, 13, 10])
  })
})

describe('codec', () => {
  it('keeps UTF-8 characters split across packets', () => {
    const c = makeCodec('utf-8')
    const e = Buffer.from('é', 'utf8')
    expect(c.decode(e.subarray(0, 1)) + c.decode(e.subarray(1))).toBe('é')
  })
  it('reads and writes Latin-1', () => {
    const c = makeCodec('latin1')
    expect(c.decode(bytes(0xe9))).toBe('é')
    expect([...c.encode('é€')]).toEqual([0xe9, 0x3f])
  })
  it('maps Backspace to ^H when asked', () => {
    expect([...makeCodec('utf-8', 'ctrl-h').encode('a\x7f')]).toEqual([0x61, 8])
    expect([...makeCodec('utf-8', 'del').encode('a\x7f')]).toEqual([0x61, 0x7f])
  })
})

describe('auto login', () => {
  it('answers Username then Password once each', () => {
    const sent: string[] = []
    const a = makeAutoLogin({ username: 'admin', password: 'pw' }, (s) => sent.push(s))
    a.see('\r\nUser Access Verification\r\n\r\nUser')
    a.see('name: ')
    a.see('\r\nPassword: ')
    a.see('\r\n% Login invalid\r\nPassword: ')
    expect(sent).toEqual(['admin\r', 'pw\r'])
    expect(a.finished).toBe(true)
  })
  it('handles Aruba login prompts', () => {
    const sent: string[] = []
    const a = makeAutoLogin({ username: 'manager', password: 'x' }, (s) => sent.push(s))
    a.see('Press any key to continue\r\n')
    a.see('login as: ')
    a.see('manager@10.0.0.2\'s password: ')
    expect(sent).toEqual(['manager\r', 'x\r'])
  })
  it('does nothing without a login', () => {
    const sent: string[] = []
    makeAutoLogin({}, (s) => sent.push(s)).see('Username: ')
    expect(sent).toEqual([])
  })
})

describe('host options', () => {
  const l: lib.Library = {
    hosts: [],
    folders: [
      { id: 'a', name: 'Aruba', defaults: { options: { legacySsh: true, encoding: 'latin1', fontSize: 12 }, enableCredentialId: 'en' } },
      { id: 'b', name: 'Core', parentId: 'a', defaults: { options: { fontSize: 16, terminalType: '' } } }
    ],
    credentials: [{ id: 'en', name: 'Enable', kind: 'password', hasSecret: true }],
    vault: {},
    credVault: {},
    aiProviders: [],
    aiKeys: {},
    trash: []
  }
  const host: Host = { id: 'h', name: 'sw1', protocol: 'ssh', folderId: 'b', options: { backspace: 'ctrl-h' } }

  it('takes the host, then the nearest folder, then Settings', () => {
    const o = lib.effectiveOptions(l, host, DEFAULT_SETTINGS)
    expect(o.backspace).toBe('ctrl-h')
    expect(o.fontSize).toBe(16)
    expect(o.legacySsh).toBe(true)
    expect(o.encoding).toBe('latin1')
    expect(o.terminalType).toBe(DEFAULT_SETTINGS.terminalType) // empty string means inherited
    expect(o.keepaliveSec).toBe(DEFAULT_SETTINGS.keepaliveSec)
  })

  it('finds the enable credential through folders, and removing it is undoable', () => {
    expect(lib.resolveEnable(l, host)?.id).toBe('en')
    const l2 = structuredClone({ ...l, hosts: [{ ...host, enableCredentialId: 'en' }] })
    expect(lib.credentialUsage(l2, 'en')).toBe(2)
    const rec = lib.removeCredential(l2, 'en')!
    expect(l2.hosts[0].enableCredentialId).toBeUndefined()
    expect(lib.restore(l2, rec.id)).toBe(true)
    expect(l2.hosts[0].enableCredentialId).toBe('en')
  })
})

describe('serial import', () => {
  it('reads PuTTY serial settings', () => {
    const r = parsePuttyReg(`Windows Registry Editor Version 5.00

[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Console]
"Protocol"="serial"
"SerialLine"="COM4"
"SerialSpeed"=dword:0001c200
"SerialDataBits"=dword:00000008
"SerialStopHalfbits"=dword:00000002
"SerialParity"=dword:00000000
"SerialFlowControl"=dword:00000000
`)
    expect(r.hosts[0]).toMatchObject({ protocol: 'serial', host: 'COM4', serial: { baudRate: 115200, dataBits: 8, parity: 'none', stopBits: 1, flowControl: 'none' } })
  })
  it('reads SecureCRT serial sessions', () => {
    const r = parseSecureCrtSession('S:"Protocol Name"=Serial\nS:"Com Port"=COM1\nD:"Baud Rate"=00002580\nD:"Data Bits"=00000008\nD:"Parity"=00000000\nD:"Stop Bits"=00000000', 'con')
    expect(r.hosts[0]).toMatchObject({ protocol: 'serial', host: 'COM1', serial: { baudRate: 9600 } })
  })
  it('keeps only the COM port from MobaXterm', () => {
    const r = parseMobaXterm('[Bookmarks]\nSubRep=\nImgNum=42\nconsole=#131#8%COM3  (USB Serial Port (COM3))%9600%3%0%0%1%2%\n')
    expect(r.hosts[0]).toMatchObject({ protocol: 'serial', host: 'COM3', serial: { baudRate: 9600 } })
  })
})

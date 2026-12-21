import { describe, expect, it } from 'vitest'
import { parseMobaXterm } from '../src/main/importers/mobaxterm'
import { parseOpenSsh } from '../src/main/importers/openssh'
import { parsePuttyReg } from '../src/main/importers/putty'
import { parseSecureCrtSession } from '../src/main/importers/securecrt'
import { looksLikeSuperPutty, parseSuperPutty } from '../src/main/importers/superputty'
import { parseTabby } from '../src/main/importers/tabby'
import { parseWinScp } from '../src/main/importers/winscp'

describe('PuTTY', () => {
  const reg = `Windows Registry Editor Version 5.00

[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Default%20Settings]
"HostName"=""

[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Prod%20Web]
"HostName"="deploy@web1.example.com"
"PortNumber"=dword:00000916
"Protocol"="ssh"
"PublicKeyFile"="C:\\\\Users\\\\me\\\\keys\\\\prod.ppk"

[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Old%20Switch]
"HostName"="10.0.0.2"
"Protocol"="telnet"
"PortNumber"=dword:00000017

[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Raw]
"HostName"="10.0.0.3"
"Protocol"="raw"
`
  it('parses ssh and telnet sessions, user@host and keys', () => {
    const r = parsePuttyReg(reg)
    expect(r.hosts).toHaveLength(2)
    expect(r.hosts[0]).toMatchObject({ name: 'Prod Web', host: 'web1.example.com', username: 'deploy', port: 2326, auth: 'key', keyPath: 'C:\\Users\\me\\keys\\prod.ppk' })
    expect(r.hosts[1]).toMatchObject({ name: 'Old Switch', protocol: 'telnet', port: 23 })
    expect(r.skipped).toEqual([{ name: 'Raw', reason: 'Protocol "raw" is not supported yet' }])
  })
})

describe('MobaXterm', () => {
  const ini = `[Bookmarks]
SubRep=
ImgNum=42
db01=#109#0%db01.internal%22%postgres%%-1%-1%%%%%0%0%0%_ProfileDir_\\keys\\db.ppk%%-1%0%0%0%%1080%%0%0%1#MobaFont%10%0%0%-1%15%236,236,236%30,30,30%180,180,192%0%-1%0%%xterm%-1%0%_Std_Colors_0_%80%24%0%1%-1%<none>%%0%0%-1#0# #-1

[Bookmarks_1]
SubRep=Clients\\Acme
ImgNum=41
acme-web=#109#0%203.0.113.10%2222%ubuntu%%-1%-1%%%%%0%0%0%%%-1%0%0%0%%1080%%0%0%1#MobaFont#0# #-1
acme-rdp=#91#4%203.0.113.11%3389%Administrator%0%-1%-1%-1%-1%0%0%-1%%%%%0%0%%-1%%-1%-1%0%-1%0%-1#MobaFont#0# #-1
acme-vnc=#128#5%203.0.113.12%5900%%-1%0%0%0%#MobaFont#0# #-1
`
  it('parses bookmarks with folders and keys, skips unsupported types', () => {
    const r = parseMobaXterm(ini)
    const db = r.hosts.find((h) => h.name === 'db01')!
    expect(db).toMatchObject({ protocol: 'ssh', host: 'db01.internal', port: 22, username: 'postgres', auth: 'key' })
    expect(db.keyPath).toContain('db.ppk')
    expect(r.hosts.find((h) => h.name === 'acme-web')).toMatchObject({ group: 'Clients / Acme', port: 2222, username: 'ubuntu' })
    expect(r.hosts.find((h) => h.name === 'acme-rdp')).toBeUndefined() // RDP cannot be opened, so it is skipped with a reason
    expect(r.skipped.map((s) => s.name)).toEqual(['acme-rdp', 'acme-vnc'])
  })
})

describe('Tabby', () => {
  const yaml = `
version: 7
groups:
  - id: g1
    name: Homelab
profiles:
  - type: ssh
    name: nas
    group: g1
    options:
      host: 192.168.1.10
      port: 2200
      user: admin
      auth: publicKey
      privateKeys:
        - file://C:\\Users\\me\\.ssh\\id_ed25519
  - type: local
    name: Ubuntu
    options:
      command: wsl.exe
      args: ['-d', 'Ubuntu']
  - type: serial
    name: Console cable
    options: {}
`
  it('parses ssh and local profiles with group names', () => {
    const r = parseTabby(yaml)
    expect(r.hosts[0]).toMatchObject({ name: 'nas', group: 'Homelab', host: '192.168.1.10', port: 2200, username: 'admin', auth: 'key', keyPath: 'C:\\Users\\me\\.ssh\\id_ed25519' })
    expect(r.hosts[1]).toMatchObject({ protocol: 'local', shell: 'wsl.exe', shellArgs: ['-d', 'Ubuntu'] })
    expect(r.skipped).toHaveLength(1)
  })
})

describe('OpenSSH', () => {
  // Like ssh itself, the first value found in file order wins, so defaults go last.
  const cfg = `
Host bastion
  HostName bastion.example.com
  Port 2222

Host app-* !app-legacy
  ProxyJump bastion

Host app-1 app-2
  User deploy

Include extra.conf

Host *
  User defaultuser
  IdentityFile ~/.ssh/id_ed25519
`
  it('merges wildcard defaults, first value wins, follows Include', () => {
    const r = parseOpenSsh(cfg, (p) => (p === 'extra.conf' ? ['Host extra\n  HostName 10.9.9.9'] : []))
    const byName = Object.fromEntries(r.hosts.map((h) => [h.name, h]))
    expect(Object.keys(byName).sort()).toEqual(['app-1', 'app-2', 'bastion', 'extra'])
    expect(byName.bastion).toMatchObject({ host: 'bastion.example.com', port: 2222, username: 'defaultuser', auth: 'key' })
    expect(byName['app-1']).toMatchObject({ host: 'app-1', username: 'deploy', jumpHost: 'bastion' })
    expect(byName.extra).toMatchObject({ host: '10.9.9.9' })
  })
})

describe('WinSCP', () => {
  const ini = `[Configuration\\Interface]
Foo=1

[Sessions\\Work/files%20server]
HostName=files.example.com
UserName=me
PortNumber=2022
FSProtocol=2

[Sessions\\ftp%20box]
HostName=ftp.example.com
FSProtocol=5
`
  it('parses folders and skips FTP', () => {
    const r = parseWinScp(ini)
    expect(r.hosts).toEqual([
      expect.objectContaining({ name: 'files server', group: 'Work', host: 'files.example.com', port: 2022, username: 'me' })
    ])
    expect(r.skipped[0].name).toBe('ftp box')
  })
})

describe('SecureCRT', () => {
  it('parses a session file with hex port', () => {
    const r = parseSecureCrtSession(`S:"Protocol Name"=SSH2\nS:"Hostname"=router.example.com\nS:"Username"=netops\nD:"[SSH2] Port"=00000016\n`, 'core-router', 'Network')
    expect(r.hosts[0]).toMatchObject({ name: 'core-router', group: 'Network', host: 'router.example.com', port: 22, username: 'netops' })
  })
})

describe('SuperPuTTY', () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<ArrayOfSessionData xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <SessionData SessionId="Site A/Core/core-1" SessionName="core-1" ImageKey="computer" Host="10.0.0.1" Port="22" Proto="SSH" PuttySession="Default Settings" Username="admin" ExtraArgs="" SPSLFileName="" />
  <SessionData SessionId="Site A/old &amp; slow" SessionName="old &amp; slow" Host="10.0.0.2" Port="23" Proto="Telnet" PuttySession="Default Settings" Username="" ExtraArgs="" />
  <SessionData SessionId="Lab/key box" SessionName="key box" Host="lab.example" Port="2222" Proto="SSH2" Username="" ExtraArgs='-l root -i "C:\\keys\\lab.ppk"' />
  <SessionData SessionId="Top" SessionName="Top" Host="1.1.1.1" Port="22" Proto="SSH" Username="u" />
  <SessionData SessionId="Console" SessionName="Console" Host="COM3" Port="9600" Proto="Serial" />
  <SessionData SessionId="Remote" SessionName="Remote" Host="10.9.9.9" Port="3389" Proto="RDP" />
  <SessionData SessionId="Empty" SessionName="Empty" Host="" Port="22" Proto="SSH" />
</ArrayOfSessionData>`
  const r = parseSuperPutty(xml)
  it('detects the file', () => {
    expect(looksLikeSuperPutty(xml)).toBe(true)
    expect(looksLikeSuperPutty('Windows Registry Editor Version 5.00')).toBe(false)
  })
  it('keeps folders from the session path', () => {
    const core = r.hosts.find((h) => h.name === 'core-1')!
    expect(core).toMatchObject({ host: '10.0.0.1', port: 22, username: 'admin', protocol: 'ssh', group: 'Site A / Core' })
    expect(r.hosts.find((h) => h.name === 'Top')!.group).toBeUndefined()
  })
  it('reads telnet, serial, entities and ExtraArgs', () => {
    expect(r.hosts.find((h) => h.name === 'old & slow')).toMatchObject({ protocol: 'telnet', port: 23 })
    expect(r.hosts.find((h) => h.name === 'Console')).toMatchObject({ protocol: 'serial', host: 'COM3' })
    expect(r.hosts.find((h) => h.name === 'key box')).toMatchObject({ username: 'root', keyPath: 'C:\\keys\\lab.ppk', auth: 'key', port: 2222 })
  })
  it('skips what it cannot convert', () => {
    expect(r.hosts).toHaveLength(5)
    expect(r.skipped.map((s) => s.name).sort()).toEqual(['Empty', 'Remote'])
  })
})

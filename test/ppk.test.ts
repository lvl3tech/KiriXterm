import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { utils } from 'ssh2'
import { isPpk3, ppk3ToPpk2 } from '../src/main/ppk'

// Fixtures were made with puttygen 0.81 (--ppk-param version=3). Public parts match `puttygen -O public-openssh`.
const fx = (n: string) => readFileSync(join(__dirname, 'fixtures', n), 'utf8')
const pubOf = (text: string) => {
  const k = utils.parseKey(text)
  if (k instanceof Error) throw k
  return (Array.isArray(k) ? k[0] : k).getPublicSSH().toString('base64')
}

describe('PuTTY .ppk version 3', () => {
  it('is recognised, and ssh2 alone cannot read it', () => {
    expect(isPpk3(fx('v3-ed25519-plain.ppk'))).toBe(true)
    expect(utils.parseKey(fx('v3-ed25519-plain.ppk'))).toBeInstanceOf(Error)
  })
  it('opens an unencrypted ed25519 key', () => {
    expect(pubOf(ppk3ToPpk2(fx('v3-ed25519-plain.ppk')))).toBe('AAAAC3NzaC1lZDI1NTE5AAAAIBPOAszSFoeeGLy22eTebVCKMQvslbPl6jut6JtaTkkY')
  })
  it('opens an unencrypted RSA key', () => {
    expect(pubOf(ppk3ToPpk2(fx('v3-rsa-plain.ppk')))).toMatch(/^AAAAB3NzaC1yc2EAAAADAQAB/)
  })
  it('opens an ECDSA key', () => {
    expect(pubOf(ppk3ToPpk2(fx('v3-ecdsa-plain.ppk')))).toMatch(/^AAAAE2VjZHNhLXNoYTItbmlzdHAyNTY/)
  })
  it.each(['v3-ed25519-plain.ppk', 'v3-rsa-plain.ppk', 'v3-ecdsa-plain.ppk'])('%s: the private half matches the public half', (f) => {
    const k = utils.parseKey(ppk3ToPpk2(fx(f))) as ReturnType<typeof utils.parseKey> & { sign(d: Buffer): Buffer; verify(d: Buffer, s: Buffer): boolean }
    if (k instanceof Error) throw k
    const sig = k.sign(Buffer.from('hello'))
    expect(k.verify(Buffer.from('hello'), sig)).toBe(true)
  })
  it('opens a passphrase-protected key (Argon2id)', () => {
    expect(pubOf(ppk3ToPpk2(fx('v3-ed25519-enc.ppk'), 'secret123'))).toBe('AAAAC3NzaC1lZDI1NTE5AAAAIILAv7Qz93495t3FkQoXN+kHhZioXBnOOjaBOnKwe4Fu')
  })
  it('says so for a wrong or missing passphrase', () => {
    expect(() => ppk3ToPpk2(fx('v3-ed25519-enc.ppk'), 'nope')).toThrow(/Wrong passphrase/)
    expect(() => ppk3ToPpk2(fx('v3-ed25519-enc.ppk'))).toThrow(/passphrase/)
  })
  it('rejects a damaged file', () => {
    const bad = fx('v3-ed25519-plain.ppk').replace(/Private-MAC: ./, 'Private-MAC: 0')
    expect(() => ppk3ToPpk2(bad)).toThrow(/damaged/)
  })
})

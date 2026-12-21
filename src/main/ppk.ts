import { createDecipheriv, createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { argon2id } from '@noble/hashes/argon2.js'

/**
 * PuTTY 0.75+ writes .ppk "version 3" keys (Argon2id + HMAC-SHA256), which the ssh2 library cannot
 * read. This opens one in memory and re-emits it unencrypted: as a version 2 .ppk for RSA and DSA, or
 * as an OpenSSH private key for Ed25519 and ECDSA (ssh2 reads only RSA and DSA from .ppk files).
 * Nothing is written to disk.
 */
export function isPpk3(text: string): boolean {
  return /^PuTTY-User-Key-File-3:/m.test(text)
}

const field = (lines: string[], name: string) => {
  const l = lines.find((x) => x.startsWith(name + ':'))
  return l ? l.slice(name.length + 1).trim() : undefined
}
const block = (lines: string[], countName: string) => {
  const i = lines.findIndex((x) => x.startsWith(countName + ':'))
  const n = Number(lines[i]?.slice(countName.length + 1))
  if (i < 0 || !Number.isInteger(n) || n < 1 || n > 1000) throw new Error('This .ppk file is damaged.')
  return Buffer.from(lines.slice(i + 1, i + 1 + n).join(''), 'base64')
}
const str = (b: Buffer | string) => {
  const buf = typeof b === 'string' ? Buffer.from(b) : b
  const len = Buffer.alloc(4)
  len.writeUInt32BE(buf.length)
  return Buffer.concat([len, buf])
}
const take = (b: Buffer, at: number): [Buffer, number] => {
  if (at + 4 > b.length) throw new Error('This .ppk file is damaged.')
  const n = b.readUInt32BE(at)
  if (at + 4 + n > b.length) throw new Error('This .ppk file is damaged.')
  return [b.subarray(at + 4, at + 4 + n), at + 4 + n]
}

/** Ed25519 and ECDSA keys, written as an unencrypted openssh-key-v1 file. */
function toOpenSsh(algo: string, comment: string, pub: Buffer, priv: Buffer): string {
  let secret: Buffer[]
  if (algo === 'ssh-ed25519') {
    const [, a] = take(pub, 0)
    const [pk] = take(pub, a)
    const [seed] = take(priv, 0) // PuTTY keeps the 32-byte seed; OpenSSH wants seed + public key
    secret = [str(algo), str(pk), str(Buffer.concat([seed, pk]))]
  } else {
    let at = 0
    let name: Buffer, curve: Buffer, point: Buffer
    ;[name, at] = take(pub, at)
    ;[curve, at] = take(pub, at)
    ;[point, at] = take(pub, at)
    const [d] = take(priv, 0) // an mpint
    secret = [str(name), str(curve), str(point), str(d)]
  }
  const check = Buffer.from([1, 2, 3, 4])
  let body = Buffer.concat([check, check, ...secret, str(comment)])
  for (let i = 1; body.length % 8; i++) body = Buffer.concat([body, Buffer.from([i])])
  const out = Buffer.concat([
    Buffer.from('openssh-key-v1\0'),
    str('none'),
    str('none'),
    str(''),
    Buffer.from([0, 0, 0, 1]),
    str(pub),
    str(body)
  ])
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrap(out).join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n`
}

const wrap = (b: Buffer) => b.toString('base64').match(/.{1,64}/g)!

export function ppk3ToPpk2(text: string, passphrase?: string): string {
  const lines = text.split(/\r?\n/)
  const algo = field(lines, 'PuTTY-User-Key-File-3')
  const enc = field(lines, 'Encryption')
  const comment = field(lines, 'Comment') ?? ''
  if (!algo || !enc) throw new Error('This .ppk file is damaged.')
  const pub = block(lines, 'Public-Lines')
  let priv = block(lines, 'Private-Lines')
  const mac = field(lines, 'Private-MAC')
  let macKey = Buffer.alloc(0)
  if (enc !== 'none') {
    if (enc !== 'aes256-cbc') throw new Error(`This .ppk uses the cipher ${enc}, which is not supported. Convert it in PuTTYgen.`)
    if (!passphrase) throw new Error('This .ppk key is protected by a passphrase.')
    const kdf = field(lines, 'Key-Derivation')
    const flavor = { Argon2id: argon2id }[kdf as 'Argon2id']
    if (!flavor) throw new Error(`This .ppk uses the key derivation ${kdf}, which is not supported. Convert it in PuTTYgen.`)
    const memory = Number(field(lines, 'Argon2-Memory'))
    const passes = Number(field(lines, 'Argon2-Passes'))
    const parallelism = Number(field(lines, 'Argon2-Parallelism'))
    const salt = Buffer.from(field(lines, 'Argon2-Salt') ?? '', 'hex')
    // Cap the cost a file can ask for so a hostile .ppk cannot hang the app.
    if (!(memory > 0 && memory <= 1_048_576 && passes > 0 && passes <= 1000 && parallelism > 0 && parallelism <= 64) || !salt.length)
      throw new Error('This .ppk file has unusable key-derivation settings.')
    const out = Buffer.from(flavor(passphrase, salt, { m: memory, t: passes, p: parallelism, dkLen: 80 }))
    const d = createDecipheriv('aes-256-cbc', out.subarray(0, 32), out.subarray(32, 48))
    d.setAutoPadding(false)
    priv = Buffer.concat([d.update(priv), d.final()])
    macKey = out.subarray(48, 80)
  }
  const signed = Buffer.concat([str(algo), str(enc), str(comment), str(pub), str(priv)])
  const want = createHmac('sha256', macKey).update(signed).digest()
  const got = Buffer.from(mac ?? '', 'hex')
  if (got.length !== want.length || !timingSafeEqual(got, want))
    throw new Error(enc === 'none' ? 'This .ppk file is damaged (its checksum does not match).' : 'Wrong passphrase for this .ppk key.')
  if (algo === 'ssh-ed25519' || algo.startsWith('ecdsa-sha2-')) return toOpenSsh(algo, comment, pub, priv)
  // Re-sign as an unencrypted version 2 file (HMAC-SHA1 keyed by a fixed string).
  const key2 = createHash('sha1').update('putty-private-key-file-mac-key').digest()
  const mac2 = createHmac('sha1', key2)
    .update(Buffer.concat([str(algo), str('none'), str(comment), str(pub), str(priv)]))
    .digest('hex')
  const p = wrap(pub)
  const q = wrap(priv)
  return [
    `PuTTY-User-Key-File-2: ${algo}`,
    'Encryption: none',
    `Comment: ${comment}`,
    `Public-Lines: ${p.length}`,
    ...p,
    `Private-Lines: ${q.length}`,
    ...q,
    `Private-MAC: ${mac2}`,
    ''
  ].join('\n')
}

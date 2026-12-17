import type { Encoding } from '@shared/types'

/**
 * Turns bytes from a device into text and typed text back into bytes, in the session's character set.
 * Also applies the Backspace choice: xterm.js sends DEL (0x7f); some devices want ^H (0x08).
 */
export function makeCodec(encoding: Encoding = 'utf-8', backspace: 'del' | 'ctrl-h' = 'del') {
  const enc = encoding === 'latin1' || encoding === 'windows-1252' || encoding === 'utf-8' ? encoding : 'utf-8'
  // TextDecoder in streaming mode keeps a multi-byte character that is split across packets.
  const decoder = enc === 'latin1' ? undefined : new TextDecoder(enc)
  return {
    decode: (b: Buffer | Uint8Array): string =>
      decoder ? decoder.decode(b, { stream: true }) : Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('latin1'),
    encode: (s: string): Buffer => {
      if (backspace === 'ctrl-h') s = s.replace(/\x7f/g, '\x08')
      if (enc === 'utf-8') return Buffer.from(s, 'utf8')
      // Single-byte sets: anything outside them becomes '?'.
      return Buffer.from(s.replace(/[^\x00-\xff]/g, '?'), 'latin1')
    }
  }
}

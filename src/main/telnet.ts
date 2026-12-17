/**
 * A small Telnet (RFC 854) option handler. It agrees to what network devices usually ask for
 * (server echo, suppress go-ahead, terminal type, window size) and refuses everything else.
 */

export const IAC = 255
const DONT = 254
const DO = 253
const WONT = 252
const WILL = 251
const SB = 250
const SE = 240
const ECHO = 1
const SGA = 3
const TTYPE = 24
const NAWS = 31

/** Options we will turn on at our end when the server asks (DO). */
const WE_WILL = new Set([SGA, TTYPE, NAWS])
/** Options we accept the server turning on (WILL). */
const THEY_MAY = new Set([ECHO, SGA])

export class TelnetProtocol {
  private state: 'data' | 'iac' | 'cmd' | 'sb' | 'sb-iac' = 'data'
  private cmd = 0
  private sb: number[] = []
  /** Options on at our end / at the server's end, so we never answer the same request twice. */
  private ours = new Set<number>()
  private theirs = new Set<number>()
  private cols = 80
  private rows = 24

  constructor(
    private send: (b: Buffer) => void,
    private termType = 'xterm-256color'
  ) {}

  /** Sends what most clients announce up front. */
  start() {
    this.send(Buffer.from([IAC, WILL, NAWS, IAC, WILL, TTYPE, IAC, DO, SGA, IAC, DO, ECHO]))
    this.ours.add(NAWS).add(TTYPE)
    this.theirs.add(SGA).add(ECHO)
    this.sendSize()
  }

  /** Strips Telnet commands from incoming bytes and answers them. Returns the plain data. */
  receive(chunk: Uint8Array): Buffer {
    const out: number[] = []
    for (const byte of chunk) {
      switch (this.state) {
        case 'data':
          if (byte === IAC) this.state = 'iac'
          else out.push(byte)
          break
        case 'iac':
          if (byte === IAC) {
            out.push(IAC)
            this.state = 'data'
          } else if (byte >= WILL && byte <= DONT) {
            this.cmd = byte
            this.state = 'cmd'
          } else if (byte === SB) {
            this.sb = []
            this.state = 'sb'
          } else this.state = 'data' // NOP, GA, and other one-byte commands
          break
        case 'cmd':
          this.negotiate(this.cmd, byte)
          this.state = 'data'
          break
        case 'sb':
          if (byte === IAC) this.state = 'sb-iac'
          else this.sb.push(byte)
          break
        case 'sb-iac':
          if (byte === SE) {
            this.subnegotiation(this.sb)
            this.state = 'data'
          } else {
            if (byte === IAC) this.sb.push(IAC)
            this.state = 'sb'
          }
          break
      }
    }
    return Buffer.from(out)
  }

  /** Escapes IAC bytes in outgoing data and sends Enter as CR LF (Telnet's newline). */
  encode(data: Buffer): Buffer {
    const out: number[] = []
    for (let i = 0; i < data.length; i++) {
      const b = data[i]
      if (b === IAC) out.push(IAC, IAC)
      else if (b === 13 && data[i + 1] !== 10) out.push(13, 10)
      else out.push(b)
    }
    return Buffer.from(out)
  }

  resize(cols: number, rows: number) {
    this.cols = cols
    this.rows = rows
    if (this.ours.has(NAWS)) this.sendSize()
  }

  private sendSize() {
    const w = Math.max(1, Math.min(this.cols, 0xffff))
    const h = Math.max(1, Math.min(this.rows, 0xffff))
    const body = [w >> 8, w & 0xff, h >> 8, h & 0xff].flatMap((b) => (b === IAC ? [IAC, IAC] : [b]))
    this.send(Buffer.from([IAC, SB, NAWS, ...body, IAC, SE]))
  }

  private negotiate(cmd: number, opt: number) {
    if (cmd === DO) {
      if (WE_WILL.has(opt)) {
        if (!this.ours.has(opt)) {
          this.ours.add(opt)
          this.send(Buffer.from([IAC, WILL, opt]))
        }
        if (opt === NAWS) this.sendSize()
      } else this.send(Buffer.from([IAC, WONT, opt]))
    } else if (cmd === DONT) {
      if (this.ours.delete(opt)) this.send(Buffer.from([IAC, WONT, opt]))
    } else if (cmd === WILL) {
      if (THEY_MAY.has(opt)) {
        if (!this.theirs.has(opt)) {
          this.theirs.add(opt)
          this.send(Buffer.from([IAC, DO, opt]))
        }
      } else this.send(Buffer.from([IAC, DONT, opt]))
    } else if (cmd === WONT) {
      if (this.theirs.delete(opt)) this.send(Buffer.from([IAC, DONT, opt]))
    }
  }

  private subnegotiation(sb: number[]) {
    // TERMINAL-TYPE SEND (1) -> IS (0) <type>
    if (sb[0] === TTYPE && sb[1] === 1) {
      this.send(Buffer.concat([Buffer.from([IAC, SB, TTYPE, 0]), Buffer.from(this.termType.toUpperCase(), 'ascii'), Buffer.from([IAC, SE])]))
    }
  }
}

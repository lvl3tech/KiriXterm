import { describe, expect, it } from 'vitest'
import { parseScript } from '../src/shared/loginScript'
import { runLoginScript } from '../src/main/loginScript'

describe('login scripts', () => {
  it('parses steps and reports mistakes by line', () => {
    const { steps, errors } = parseScript('# Aruba\nexpect Username:\nsend admin\ntype  no page\nwait 1.5\nenable\nfrobnicate\nwait x')
    expect(steps.map((s) => s.op)).toEqual(['expect', 'send', 'send', 'wait', 'enable'])
    expect(steps[2]).toMatchObject({ text: ' no page', enter: false })
    expect(errors).toEqual([expect.stringMatching(/^Line 7:/), expect.stringMatching(/^Line 8:/)])
  })

  it('waits for prompts, sends, and stops when a prompt never comes', async () => {
    const sent: string[] = []
    const notes: string[] = []
    let cb: (d: string) => void = () => {}
    const io = {
      write: (t: string) => {
        sent.push(t)
        if (t === 'admin\r') setTimeout(() => cb('\x1b[1mswitch#\x1b[0m '), 20)
      },
      onData: (f: (d: string) => void) => ((cb = f), () => (cb = () => {})),
      sendEnable: () => (sent.push('<enable>'), undefined),
      note: (t: string) => notes.push(t),
      isOpen: () => true
    }
    setTimeout(() => cb('User'), 10)
    setTimeout(() => cb('name: '), 30)
    await runLoginScript('expect Username:\nsend admin\nexpect switch#\nenable\nsend no page\nexpect never-shows', io, 300)
    expect(sent).toEqual(['admin\r', '<enable>', 'no page\r'])
    expect(notes[0]).toMatch(/line 6.*never-shows/)
  })
})

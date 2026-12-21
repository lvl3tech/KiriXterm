import { describe, expect, it, vi } from 'vitest'
import { listRemote, uploadFiles } from '../src/main/sessions'

type Cb = (err: Error | null | undefined, v?: unknown) => void
const attrs = (o: { dir?: boolean; link?: boolean } = {}) => ({ size: 1, mtime: 1, isDirectory: () => !!o.dir, isSymbolicLink: () => !!o.link })

function fake(remote: Record<string, { dir?: boolean; link?: boolean; target?: string }>) {
  const uploaded: string[] = []
  const sftp = {
    realpath: (p: string, cb: Cb) => cb(null, p),
    readdir: (p: string, cb: Cb) =>
      cb(null, Object.entries(remote).filter(([k]) => k.startsWith(p + '/')).map(([k, v]) => ({ filename: k.slice(p.length + 1), attrs: attrs(v) }))),
    stat: (p: string, cb: Cb) => {
      const e = remote[p]
      if (!e) return cb(new Error('No such file'))
      if (e.link) {
        const t = e.target ? remote[e.target] : undefined
        return t ? cb(null, attrs(t)) : cb(new Error('No such file'))
      }
      cb(null, attrs(e))
    },
    fastPut: (l: string, r: string, cb: Cb) => (uploaded.push(r), cb(null)),
    fastGet: vi.fn(),
    mkdir: vi.fn()
  }
  return { sftp: sftp as never, uploaded }
}

describe('SFTP listing (M2)', () => {
  it('shows a symlink to a folder as a folder, a link to a file as a file, and a broken link as a file', async () => {
    const { sftp } = fake({
      '/srv/real': { dir: true },
      '/srv/file.txt': {},
      '/srv/to-dir': { link: true, target: '/srv/real' },
      '/srv/to-file': { link: true, target: '/srv/file.txt' },
      '/srv/dead': { link: true }
    })
    const { entries } = await listRemote(sftp, '/srv')
    const by = Object.fromEntries(entries.map((e) => [e.name, e.isDir]))
    expect(by).toEqual({ real: true, 'to-dir': true, 'file.txt': false, 'to-file': false, dead: false })
    expect(entries.slice(0, 2).every((e) => e.isDir)).toBe(true) // folders sort first
  })
})

describe('SFTP upload (M2)', () => {
  const noDir = () => false
  it('uploads straight away when nothing would be overwritten', async () => {
    const { sftp, uploaded } = fake({})
    const ask = vi.fn()
    expect(await uploadFiles(sftp, ['/l/a.txt'], '/srv', ask, noDir)).toBe(1)
    expect(ask).not.toHaveBeenCalled()
    expect(uploaded).toEqual(['/srv/a.txt'])
  })
  it('asks before overwriting, and honours replace / skip / cancel', async () => {
    const remote = { '/srv/a.txt': {} }
    for (const [choice, sent] of [['replace', 2], ['skip', 1], ['cancel', 0]] as const) {
      const { sftp, uploaded } = fake(remote)
      const ask = vi.fn().mockResolvedValue(choice)
      expect(await uploadFiles(sftp, ['/l/a.txt', '/l/b.txt'], '/srv', ask, noDir)).toBe(sent)
      expect(ask).toHaveBeenCalledWith(['a.txt'])
      expect(uploaded.length).toBe(sent)
    }
  })
  it('reports dropped folders instead of failing half way', async () => {
    const { sftp, uploaded } = fake({})
    await expect(uploadFiles(sftp, ['/l/a.txt', '/l/dir'], '/srv', vi.fn(), (p) => p === '/l/dir')).rejects.toThrow(/Uploaded 1 file.*dir/)
    expect(uploaded).toEqual(['/srv/a.txt'])
  })
})

import { isYes } from '../src/main/sessions'
describe('yes/no prompts', () => {
  it.each(['y', 'Y', 'yes', 'YES', ' y '])('%j means yes', (a) => expect(isYes(a)).toBe(true))
  it.each(['', 'n', 'N', 'no', 'yep', 'ye'])('%j means no', (a) => expect(isYes(a)).toBe(false))
})

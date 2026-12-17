import { DEFAULT_SETTINGS, type Settings } from './types'

/** Checks hand-edited settings JSON: every key must be a known setting with the right kind of value. */
export function parseSettingsJson(text: string): { settings?: Partial<Settings>; errors: string[] } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { errors: [`Not valid JSON: ${(e as Error).message}`] }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { errors: ['The settings must be one JSON object: { "name": value, … }'] }
  const errors: string[] = []
  const out: Record<string, unknown> = {}
  const kind = (v: unknown) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v === 'object' ? 'object' : typeof v)
  for (const [k, v] of Object.entries(raw)) {
    if (!(k in DEFAULT_SETTINGS)) {
      errors.push(`"${k}" isn't a setting.`)
      continue
    }
    const want = kind(DEFAULT_SETTINGS[k as keyof Settings])
    if (kind(v) !== want) errors.push(`"${k}" should be ${want === 'object' ? 'an object' : want === 'list' ? 'a list' : 'a ' + want}, not ${kind(v)}.`)
    else out[k] = v
  }
  return errors.length ? { errors } : { settings: out as Partial<Settings>, errors }
}

/** -1, 0 or 1, comparing "1.2.3" style versions (a "-beta.1" suffix sorts before the release). */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre] = v.replace(/^v/, '').split('-', 2)
    return { nums: core.split('.').map((n) => Number(n) || 0), pre }
  }
  const x = parse(a)
  const y = parse(b)
  for (let i = 0; i < 3; i++) if ((x.nums[i] ?? 0) !== (y.nums[i] ?? 0)) return (x.nums[i] ?? 0) > (y.nums[i] ?? 0) ? 1 : -1
  if (x.pre === y.pre) return 0
  if (!x.pre) return 1
  if (!y.pre) return -1
  return x.pre.localeCompare(y.pre, undefined, { numeric: true }) > 0 ? 1 : -1
}

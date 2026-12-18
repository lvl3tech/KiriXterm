export type ReportKind = 'bug' | 'feature'

export interface SystemInfo {
  version: string
  os: string
  arch: string
  electron: string
  chrome: string
}

export const REPO_ISSUES_URL = 'https://github.com/lvl3tech/KiriXterm/issues/new'

// GitHub refuses very long prefilled links, so the link carries a trimmed body; "Copy report" keeps the full text.
const MAX_URL_BODY = 5500

export function diagnosticsText(i: SystemInfo): string {
  return `KiriXshell ${i.version}\nWindows ${i.os} (${i.arch})\nElectron ${i.electron}, Chrome ${i.chrome}`
}

export function reportBody(kind: ReportKind, text: string, info?: SystemInfo): string {
  const t = text.trim()
  const head = kind === 'bug' ? '## What happened\n' : '## What I would like\n'
  const tail = kind === 'bug' ? '\n\n## Steps to reproduce\n1. \n\n## What I expected\n' : '\n\n## Why it would help\n'
  const diag = info ? `\n\n## Diagnostics\n\`\`\`\n${diagnosticsText(info)}\n\`\`\`` : ''
  return head + (t || '(describe it here)') + tail + diag + '\n'
}

export function reportTitle(kind: ReportKind, title: string): string {
  const t = title.trim()
  return t || (kind === 'bug' ? 'Bug: ' : 'Feature: ')
}

export function issueUrl(kind: ReportKind, title: string, text: string, info?: SystemInfo): string {
  let body = reportBody(kind, text, info)
  if (body.length > MAX_URL_BODY) body = body.slice(0, MAX_URL_BODY) + '\n\n(trimmed, the full text was copied)\n'
  const q = new URLSearchParams({ title: reportTitle(kind, title), body, labels: kind === 'bug' ? 'bug' : 'enhancement' })
  return `${REPO_ISSUES_URL}?${q.toString()}`
}

export function copyText(kind: ReportKind, title: string, text: string, info?: SystemInfo): string {
  return `${reportTitle(kind, title)}\n\n${reportBody(kind, text, info)}`
}

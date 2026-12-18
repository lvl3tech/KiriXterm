import { SNIPPET_PLATFORM_LABELS } from '@shared/arubaSnippets'
import type { SnippetPlatform } from '@shared/snippets'

export function SnippetPlatformFilter({ value, onChange }: {
  value: SnippetPlatform | ''
  onChange: (platform: SnippetPlatform | '') => void
}) {
  return (
    <select className="snippet-platform-filter" aria-label="Snippet platform" value={value} onChange={(event) => onChange(event.target.value as SnippetPlatform | '')}>
      <option value="">All platforms</option>
      {Object.entries(SNIPPET_PLATFORM_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  )
}

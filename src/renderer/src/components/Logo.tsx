/** KiriXshell mark: a rounded tile with a prompt chevron and cursor. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="6.5" fill="#6246d8" />
      <path d="M7 8.5l3.5 3.5L7 15.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="12.5" y="14" width="5" height="2" rx="1" fill="#fff" />
    </svg>
  )
}

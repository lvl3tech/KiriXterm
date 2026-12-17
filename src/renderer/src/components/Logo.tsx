/** KiriXterm mark: a rounded tile with a prompt chevron and cursor. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <defs>
        <linearGradient id="kx" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b6cff" />
          <stop offset="1" stopColor="#3ec8ff" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="22" height="22" rx="6.5" fill="url(#kx)" />
      <path d="M7 8.5l3.5 3.5L7 15.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="12.5" y="14" width="5" height="2" rx="1" fill="#fff" />
    </svg>
  )
}

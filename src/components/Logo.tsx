import { Link } from 'react-router'

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect width="12" height="12" rx="3" fill="var(--color-video)" />
      <rect x="16" width="12" height="12" rx="6" fill="var(--color-image)" />
      <rect y="16" width="12" height="12" rx="6" fill="var(--color-maps)" />
      <rect x="16" y="16" width="12" height="12" rx="3" fill="var(--color-pdf)" />
    </svg>
  )
}

export function Logo() {
  return (
    <Link to="/" className="display flex items-center gap-2.5 text-[26px] tracking-[-0.04em]">
      <LogoMark />
      allume
    </Link>
  )
}

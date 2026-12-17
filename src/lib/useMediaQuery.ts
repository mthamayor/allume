import { useSyncExternalStore } from 'react'

/** Whether a CSS media query matches, kept up to date (e.g. on rotating a phone). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => matchMedia(query).matches,
    () => false,
  )
}

/** Phones and small tablets: below Tailwind's `lg` breakpoint, where tools use their compact layout. */
export const COMPACT = '(max-width: 1023.98px)'

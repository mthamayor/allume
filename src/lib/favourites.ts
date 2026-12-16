/** Pinned tools, stored in this browser only. */
import { useSyncExternalStore } from 'react'

const KEY = 'allume:favourites'
const listeners = new Set<() => void>()
let cached: string[] | null = null

function read(): string[] {
  if (cached) return cached
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    cached = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    cached = []
  }
  return cached
}

function write(ids: string[]) {
  cached = ids
  try {
    localStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    // Storage full or blocked (private mode): favourites just won't persist.
  }
  listeners.forEach((l) => l())
}

export const getFavourites = read

export function toggleFavourite(toolId: string) {
  const ids = read()
  write(ids.includes(toolId) ? ids.filter((id) => id !== toolId) : [...ids, toolId])
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Keep tabs in sync.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return
    cached = null
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

const EMPTY: string[] = []
export function useFavourites(): string[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY)
}

/** For tests. */
export function resetFavouritesCache() {
  cached = null
}

/** "Install app" support and online/offline status. */
import { useEffect, useState, useSyncExternalStore } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// The browser fires this once, early, so listen from the moment this module loads.
let deferred: BeforeInstallPromptEvent | null = null
const installListeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    installListeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installListeners.forEach((l) => l())
  })
}

/**
 * Returns a function that shows the browser's install dialog, or null when installing isn't offered
 * (already installed, or a browser like Safari that uses "Add to Home Screen" instead).
 */
export function useInstallPrompt(): (() => Promise<void>) | null {
  const [available, setAvailable] = useState(() => deferred !== null)
  useEffect(() => {
    const update = () => setAvailable(deferred !== null)
    installListeners.add(update)
    update()
    return () => void installListeners.delete(update)
  }, [])
  if (!available) return null
  return async () => {
    const e = deferred
    if (!e) return
    await e.prompt()
    await e.userChoice
    deferred = null
    installListeners.forEach((l) => l())
  }
}

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  )
}

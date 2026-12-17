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

/**
 * True on iPhone and iPad. iPadOS reports itself as a Mac, so a "Mac" with a touch screen counts too.
 * iOS never offers an install button to websites: people have to use Share → Add to Home Screen.
 */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1
}

/** True when Allume is running as an installed app rather than in a browser tab. */
export function isInstalled(): boolean {
  if (typeof window === 'undefined') return false
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches
}

const IOS_HINT_KEY = 'allume:ios-install-hint-dismissed'

/** Whether to show the "Add to Home Screen" hint, and a function to hide it for good. */
export function useIosInstallHint(): { show: boolean; dismiss: () => void } {
  const [show, setShow] = useState(() => {
    if (typeof window === 'undefined') return false
    if (!isIos(navigator.userAgent, navigator.maxTouchPoints) || isInstalled()) return false
    try {
      return localStorage.getItem(IOS_HINT_KEY) === null
    } catch {
      return true
    }
  })
  const dismiss = () => {
    setShow(false)
    try {
      localStorage.setItem(IOS_HINT_KEY, '1')
    } catch {
      // Storage blocked (private mode): the hint just comes back next visit.
    }
  }
  return { show, dismiss }
}

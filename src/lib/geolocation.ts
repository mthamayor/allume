/** The device's location, for "go to my location" and walking a boundary with GPS. */
import { useCallback, useEffect, useRef, useState } from 'react'

export interface Fix {
  lng: number
  lat: number
  /** Radius in metres the true position is likely within (the browser's 68% confidence). */
  accuracy: number
  time: number
}

export type PermissionStatus = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported'

/**
 * Follows the device's position. With `autoStart`, starts by itself only if location permission was already
 * granted, so nobody gets a permission prompt just for opening the page. Call `start()` from a button to ask,
 * and `stop()` to stop using the location.
 */
export function useGeolocation(autoStart = true) {
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator
  const [status, setStatus] = useState<PermissionStatus>(supported ? 'unknown' : 'unsupported')
  const [fix, setFix] = useState<Fix | null>(null)
  const [error, setError] = useState<string | null>(null)
  const watchId = useRef<number | null>(null)
  const autoStartRef = useRef(autoStart)
  useEffect(() => {
    autoStartRef.current = autoStart
  })

  const start = useCallback(() => {
    if (!supported || watchId.current !== null) return
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        setStatus('granted')
        setError(null)
        setFix({
          lng: p.coords.longitude,
          lat: p.coords.latitude,
          accuracy: p.coords.accuracy,
          time: p.timestamp,
        })
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          setStatus('denied')
          setError('Location is blocked. Allow it for this site in your browser settings.')
          if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
          watchId.current = null
        } else {
          setError('Waiting for a location signal…')
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    )
  }, [supported])

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
    setFix(null)
    setError(null)
  }, [])

  useEffect(() => {
    if (!supported) return
    let alive = true
    let perm: PermissionStatus | null = null
    let permStatus: globalThis.PermissionStatus | null = null
    const onChange = () => {
      if (!alive || !permStatus) return
      perm = permStatus.state as PermissionStatus
      setStatus(perm)
      if (perm === 'granted' && autoStartRef.current) start()
    }
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        permStatus = p
        p.addEventListener('change', onChange)
        onChange()
      })
      .catch(() => alive && setStatus('prompt'))
    return () => {
      alive = false
      permStatus?.removeEventListener('change', onChange)
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
      watchId.current = null
    }
  }, [supported, start])

  return { status, fix, error, start, stop }
}

/**
 * Combines several GPS readings taken while standing still into one, weighting each by how precise it is
 * (1 / accuracy²). Readings far worse than the best one are dropped as outliers.
 * Returns the averaged point and an accuracy estimate for it, or null with no readings.
 */
export function averageFixes(fixes: Fix[]): { lng: number; lat: number; accuracy: number } | null {
  if (!fixes.length) return null
  const best = Math.min(...fixes.map((f) => f.accuracy))
  const usable = fixes.filter((f) => f.accuracy <= Math.max(best * 3, best + 5))
  let wSum = 0
  let lng = 0
  let lat = 0
  for (const f of usable) {
    const w = 1 / Math.max(f.accuracy, 0.5) ** 2
    wSum += w
    lng += f.lng * w
    lat += f.lat * w
  }
  // Averaging n independent readings narrows the error by about √n; never claim better than 1 m.
  const accuracy = Math.max(1, Math.sqrt(1 / wSum))
  return { lng: lng / wSum, lat: lat / wSum, accuracy }
}

export type SignalQuality = 'good' | 'fair' | 'poor'
export function signalQuality(accuracy: number): SignalQuality {
  if (accuracy <= 6) return 'good'
  if (accuracy <= 15) return 'fair'
  return 'poor'
}

/** Keeps the screen awake while walking a boundary (where supported); re-acquired after switching apps. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let alive = true
    const acquire = async () => {
      try {
        const l = await navigator.wakeLock.request('screen')
        if (alive) lock = l
        else void l.release()
      } catch {
        // Not allowed right now (e.g. low battery mode): the screen may sleep.
      }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire()
    }
    void acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [active])
}

/** A circle of `radius` metres around a point, as a GeoJSON ring (for the accuracy circle). */
export function circleRing(lng: number, lat: number, radius: number, steps = 48): [number, number][] {
  const R = 6_371_008.8
  const d = radius / R
  const φ1 = (lat * Math.PI) / 180
  const λ1 = (lng * Math.PI) / 180
  const ring: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const θ = (i / steps) * 2 * Math.PI
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ))
    const λ2 =
      λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2))
    ring.push([(λ2 * 180) / Math.PI, (φ2 * 180) / Math.PI])
  }
  return ring
}

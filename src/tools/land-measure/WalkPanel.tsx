import { useEffect, useRef, useState, type Ref } from 'react'
import { averageFixes, signalQuality, type Fix } from '../../lib/geolocation'

/** How long to collect readings for each corner. Longer is steadier; 4 s is a good balance on foot. */
export const SAMPLE_MS = 4000

const QUALITY_STYLE = {
  good: { label: 'Good signal', dot: 'bg-maps' },
  fair: { label: 'Fair signal', dot: 'bg-image' },
  poor: { label: 'Weak signal', dot: 'bg-pdf' },
} as const

interface Props {
  ref?: Ref<HTMLElement>
  fix: Fix | null
  error: string | null
  isArea: boolean
  pointCount: number
  closed: boolean
  onMark: (point: { lng: number; lat: number; accuracy: number }) => void
  onUndo: () => void
  onFinish: () => void
  onExit: () => void
}

/** Walk the boundary: stand on each corner, tap "Mark", and the app averages a few seconds of GPS. */
export function WalkPanel({
  ref,
  fix,
  error,
  isArea,
  pointCount,
  closed,
  onMark,
  onUndo,
  onFinish,
  onExit,
}: Props) {
  const [sampling, setSampling] = useState<{ started: number; elapsed: number } | null>(null)
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null)
  const samples = useRef<Fix[]>([])
  const latest = useRef(fix)
  const onMarkRef = useRef(onMark)
  useEffect(() => {
    latest.current = fix
    onMarkRef.current = onMark
    if (sampling && fix && !samples.current.includes(fix)) samples.current.push(fix)
  })

  // Progress tick, then average what was collected.
  useEffect(() => {
    if (!sampling) return
    const tick = setInterval(() => {
      const elapsed = Date.now() - sampling.started
      if (elapsed < SAMPLE_MS) {
        setSampling({ started: sampling.started, elapsed })
        return
      }
      clearInterval(tick)
      const readings = samples.current.length ? samples.current : latest.current ? [latest.current] : []
      const result = averageFixes(readings)
      setSampling(null)
      if (result) {
        setLastAccuracy(result.accuracy)
        onMarkRef.current(result)
      }
    }, 200)
    return () => clearInterval(tick)
  }, [sampling])

  const start = () => {
    samples.current = fix ? [fix] : []
    setLastAccuracy(null)
    setSampling({ started: Date.now(), elapsed: 0 })
  }

  const quality = fix ? QUALITY_STYLE[signalQuality(fix.accuracy)] : null
  const noun = isArea ? 'corner' : 'point'
  const secondsLeft = sampling ? Math.ceil((SAMPLE_MS - sampling.elapsed) / 1000) : 0

  return (
    <section
      ref={ref}
      aria-label="Walk the boundary"
      className="absolute inset-x-3 bottom-8 z-10 mx-auto flex max-w-[480px] flex-col gap-2.5 rounded-[22px] bg-ink p-3 shadow-2xl lg:bottom-9 lg:gap-3 lg:p-5"
    >
      <div className="flex items-center gap-2.5 text-sm" aria-live="polite">
        {fix && quality ? (
          <>
            <span className={`size-2.5 rounded-full ${quality.dot}`} aria-hidden="true" />
            <span className="font-semibold">GPS ±{Math.round(fix.accuracy)} m</span>
            <span className="text-muted">· {quality.label}</span>
          </>
        ) : (
          <span className="text-muted">{error ?? 'Waiting for GPS… go outside for the best signal.'}</span>
        )}
        <div className="flex-1" />
        <button
          type="button"
          onClick={onExit}
          className="min-h-10 px-2 text-sm font-semibold text-soft hover:text-paper"
        >
          Done
        </button>
      </div>

      {closed ? (
        <p className="rounded-2xl bg-surface px-4 py-3 text-sm text-soft">
          Shape closed. Undo to keep adding corners, or clear to start a new one.
        </p>
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={!fix || sampling !== null}
          className="relative min-h-14 overflow-hidden rounded-full bg-image text-base font-semibold text-ink disabled:opacity-60 lg:min-h-16 lg:text-lg"
        >
          {sampling && (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 bg-black/15"
              style={{ width: `${(sampling.elapsed / SAMPLE_MS) * 100}%` }}
            />
          )}
          <span className="relative">
            {sampling
              ? `Hold still… ${secondsLeft}`
              : `Mark ${noun} ${String.fromCharCode(65 + (pointCount % 26))} here`}
          </span>
        </button>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onUndo}
          disabled={!pointCount || sampling !== null}
          className="min-h-10 flex-1 rounded-full border border-edge-strong text-sm font-semibold disabled:opacity-40 lg:min-h-11"
        >
          Undo
        </button>
        {isArea && (
          <button
            type="button"
            onClick={onFinish}
            disabled={pointCount < 3 || closed || sampling !== null}
            className="min-h-10 flex-1 rounded-full border border-edge-strong text-sm font-semibold disabled:opacity-40 lg:min-h-11"
          >
            Finish shape
          </button>
        )}
      </div>

      {lastAccuracy !== null && lastAccuracy > 10 ? (
        <p className="text-[13px] text-image">
          That {noun} is ±{Math.round(lastAccuracy)} m. For better accuracy, wait for a stronger signal, undo
          and mark it again.
        </p>
      ) : (
        pointCount === 0 && (
          <p className="text-[13px] text-muted">
            Stand on each {noun} and keep the phone still while it measures. Keep this screen open while you
            walk.
          </p>
        )
      )}
    </section>
  )
}

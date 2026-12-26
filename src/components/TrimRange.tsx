import type { RefObject } from 'react'
import { formatTime } from '../lib/video'

const MIN_LENGTH = 0.2

/** Two handles on a track, plus "Set start / Set end" at the player's current moment. */
export function TrimRange({
  duration,
  start,
  end,
  onChange,
  playerRef,
}: {
  duration: number
  start: number
  end: number
  onChange: (range: { start: number; end: number }) => void
  playerRef: RefObject<HTMLVideoElement | null>
}) {
  const seek = (t: number) => {
    if (playerRef.current) playerRef.current.currentTime = t
  }
  const now = () => playerRef.current?.currentTime ?? 0

  return (
    <section aria-label="Trim" className="flex flex-col gap-3">
      <div className="relative h-10">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-surface" />
        <div
          className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-video"
          style={{ left: `${(start / duration) * 100}%`, right: `${100 - (end / duration) * 100}%` }}
        />
        <label className="sr-only" htmlFor="trim-start">
          Start time
        </label>
        <input
          id="trim-start"
          type="range"
          className="dual-range absolute inset-0"
          min={0}
          max={duration}
          step={0.1}
          value={start}
          onChange={(e) => {
            const v = Math.min(Number(e.target.value), end - MIN_LENGTH)
            onChange({ start: v, end })
            seek(v)
          }}
        />
        <label className="sr-only" htmlFor="trim-end">
          End time
        </label>
        <input
          id="trim-end"
          type="range"
          className="dual-range absolute inset-0"
          min={0}
          max={duration}
          step={0.1}
          value={end}
          onChange={(e) => {
            const v = Math.max(Number(e.target.value), start + MIN_LENGTH)
            onChange({ start, end: v })
            seek(v)
          }}
        />
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <button
          type="button"
          onClick={() => onChange({ start: Math.min(now(), end - MIN_LENGTH), end })}
          className="rounded-2xl bg-surface p-3 hover:bg-edge"
        >
          <span className="block text-[13px] text-muted">Set start</span>
          <span className="font-semibold tabular-nums">{formatTime(start)}</span>
        </button>
        <div className="rounded-2xl p-3">
          <span className="block text-[13px] text-muted">Length</span>
          <span className="font-semibold tabular-nums">{formatTime(end - start)}</span>
        </div>
        <button
          type="button"
          onClick={() => onChange({ start, end: Math.max(now(), start + MIN_LENGTH) })}
          className="rounded-2xl bg-surface p-3 hover:bg-edge"
        >
          <span className="block text-[13px] text-muted">Set end</span>
          <span className="font-semibold tabular-nums">{formatTime(end)}</span>
        </button>
      </div>
      <p className="text-[13px] text-muted">
        Drag the handles, or play the video and tap Start or End to set them at the current moment.
      </p>
    </section>
  )
}

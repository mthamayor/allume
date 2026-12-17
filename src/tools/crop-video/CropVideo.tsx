import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { DropZone, FieldLabel, Pill, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory } from '../../lib/history'
import { useFfmpegJob } from '../../lib/useFfmpegJob'
import { useVideoFile } from '../../lib/useVideoFile'
import { buildCropArgs, formatTime, inputNameFor, outputNameFor } from '../../lib/video'
import {
  dragBox,
  fractionRatio,
  FULL,
  isFull,
  reshape,
  SHAPES,
  toPixels,
  type Box,
  type Handle,
} from './crop'

const TOOL_ID = 'crop-video'
/** Smallest crop, in video pixels. */
const MIN_PX = 32
const CORNERS: { id: Exclude<Handle, 'move'>; className: string; label: string }[] = [
  { id: 'nw', className: '-left-2 -top-2 cursor-nwse-resize', label: 'top-left' },
  { id: 'ne', className: '-right-2 -top-2 cursor-nesw-resize', label: 'top-right' },
  { id: 'sw', className: '-bottom-2 -left-2 cursor-nesw-resize', label: 'bottom-left' },
  { id: 'se', className: '-bottom-2 -right-2 cursor-nwse-resize', label: 'bottom-right' },
]

/** Cut the edges off a video: drag a box, or pick a shape for Stories, square posts or widescreen. */
export default function CropVideo() {
  const [file, setFile] = useState<File | null>(() => peekHandOff(TOOL_ID))
  useEffect(() => clearHandOff(TOOL_ID), [])
  const video = useVideoFile(file)
  const meta = video?.meta
  const [box, setBox] = useState<Box>(FULL)
  const [shapeId, setShapeId] = useState('free')
  const { job, run, cancel, reset, busy } = useFfmpegJob()

  const W = meta?.width ?? 1
  const H = meta?.height ?? 1
  const shape = SHAPES.find((s) => s.id === shapeId)!
  const ratio = shape.ratio ? fractionRatio(shape.ratio, W, H) : null
  const min = { w: MIN_PX / W, h: MIN_PX / H }
  const px = toPixels(box, W, H)

  const update = (b: Box) => {
    reset()
    setBox(b)
  }
  const chooseShape = (id: string) => {
    const next = SHAPES.find((s) => s.id === id)!
    setShapeId(id)
    update(reshape(box, next.ratio, W, H))
  }

  const crop = async () => {
    if (!file || !meta) return
    const inputName = inputNameFor(file.name)
    const { args, output } = buildCropArgs({ inputName, crop: px })
    const out = await run({
      file,
      inputName,
      args,
      output,
      duration: meta.duration,
      outName: outputNameFor(file.name, 'cropped', 'mp4'),
      outType: 'video/mp4',
      errorMessage: 'Something went wrong cropping the video.',
    })
    if (out) {
      downloadBlob(out, out.name)
      void addHistory({
        toolId: TOOL_ID,
        title: out.name,
        detail: `${px.w}×${px.h} · ${formatBytes(out.size)}`,
        file: out,
        fileName: out.name,
      })
    }
  }

  if (!file || video?.error) {
    return (
      <DropZone
        title="Drop a video here"
        hint="Cut off the edges, or reshape it for Stories or a square post. Nothing is uploaded."
        accept="video/*"
        color="video"
        error={video?.error ? 'That video couldn’t be opened in this browser.' : null}
        onFile={(f) => {
          if (!f) return
          setBox(FULL)
          setShapeId('free')
          reset()
          setFile(f)
        }}
      />
    )
  }

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-col items-center gap-4 p-4 md:p-8 lg:flex-1">
        {meta && video ? (
          <Stage
            url={video.url}
            W={W}
            H={H}
            duration={meta.duration}
            box={box}
            ratio={ratio}
            min={min}
            onChange={update}
          />
        ) : (
          <p className="py-20 text-muted">Opening the video…</p>
        )}
      </div>

      <SidePanel title="Crop">
        <div>
          <FieldLabel id="shape">Shape</FieldLabel>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="shape">
            {SHAPES.map((s) => (
              <Pill key={s.id} compact selected={shapeId === s.id} onClick={() => chooseShape(s.id)}>
                {s.label}
              </Pill>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">{shape.hint}</p>
        </div>

        {meta && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl bg-surface p-3.5">
              <dt className="text-[13px] text-muted">Original</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">
                {W} × {H}
              </dd>
            </div>
            <div className="rounded-2xl bg-surface p-3.5">
              <dt className="text-[13px] text-muted">Cropped</dt>
              <dd className="mt-0.5 font-semibold tabular-nums" data-testid="crop-size">
                {px.w} × {px.h}
              </dd>
            </div>
          </dl>
        )}

        {busy ? (
          <JobProgress job={job} doing="Cropping" color="video" onCancel={cancel} />
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={crop}
              disabled={!meta || isFull(box)}
              className="min-h-14 flex-1 rounded-full bg-video font-semibold text-white disabled:opacity-50"
            >
              Crop video
            </button>
            <button
              type="button"
              onClick={() => update(shape.ratio ? reshape(FULL, shape.ratio, W, H) : FULL)}
              disabled={isFull(box)}
              className="min-h-14 rounded-full border border-edge-strong px-5 font-semibold disabled:opacity-40"
            >
              Reset
            </button>
          </div>
        )}
        {meta && isFull(box) && !busy && (
          <p className="text-[13px] text-muted">Drag the corners of the box, or pick a shape.</p>
        )}
        {job.status === 'error' && (
          <p role="alert" className="text-sm text-image">
            {job.message}
          </p>
        )}
        {job.status === 'done' && (
          <div className="flex flex-col gap-4">
            <p role="status" className="text-sm text-maps">
              Done: {job.file.name} ({formatBytes(job.file.size)}) was downloaded.
            </p>
            <SendTo file={job.file} fromToolId={TOOL_ID} />
          </div>
        )}
        <div className="mt-auto flex flex-col gap-2 text-[13px] text-muted">
          <button
            type="button"
            onClick={() => {
              setFile(null)
              reset()
            }}
            className="self-start font-semibold text-soft hover:underline"
          >
            Choose a different video
          </button>
          <span>
            Runs on your device. Your video is never uploaded. Cropping re-encodes the video as MP4.
          </span>
        </div>
      </SidePanel>
    </div>
  )
}

/** The video with the crop box over it, plus simple play and scrub controls (native ones would steal drags). */
function Stage({
  url,
  W,
  H,
  duration,
  box,
  ratio,
  min,
  onChange,
}: {
  url: string
  W: number
  H: number
  duration: number
  box: Box
  ratio: number | null
  min: { w: number; h: number }
  onChange: (b: Box) => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  const player = useRef<HTMLVideoElement>(null)
  const drag = useRef<{ handle: Handle; start: Box; x: number; y: number } | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)

  const down = (e: PointerEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      handle: e.currentTarget.dataset.handle as Handle,
      start: box,
      x: e.clientX,
      y: e.clientY,
    }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    const rect = stage.current?.getBoundingClientRect()
    if (!d || !rect) return
    onChange(
      dragBox(d.start, d.handle, (e.clientX - d.x) / rect.width, (e.clientY - d.y) / rect.height, ratio, min),
    )
  }
  const up = () => {
    drag.current = null
  }

  /** Arrow keys move the box by 1% (10% with Alt); Shift + arrows resize it from the bottom-right corner. */
  const key = (e: KeyboardEvent) => {
    const step = e.altKey ? 0.1 : 0.01
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[
      e.key
    ] as [number, number] | undefined
    if (!delta) return
    e.preventDefault()
    onChange(dragBox(box, e.shiftKey ? 'se' : 'move', delta[0], delta[1], ratio, min))
  }

  const toggle = () => {
    const v = player.current
    if (!v) return
    if (v.paused) void v.play()
    else v.pause()
  }

  const pct = (n: number) => `${n * 100}%`
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div
        ref={stage}
        className="relative rounded-[18px] bg-black select-none"
        style={{ aspectRatio: `${W} / ${H}`, width: `min(100%, calc(58dvh * ${W / H}))` }}
      >
        <video
          ref={player}
          src={url}
          playsInline
          muted
          loop
          className="absolute inset-0 size-full rounded-[18px]"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        />
        {/* Dims everything outside the box; clipped on its own so the corner handles can overhang the edge. */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]">
          <div
            className="absolute"
            style={{
              left: pct(box.x),
              top: pct(box.y),
              width: pct(box.w),
              height: pct(box.h),
              boxShadow: '0 0 0 9999px rgba(0,0,0,0.6)',
            }}
          />
        </div>
        <div
          role="group"
          tabIndex={0}
          aria-label={`Crop area, ${toPixels(box, W, H).w} by ${toPixels(box, W, H).h} pixels. Drag it or its corners. Arrow keys move it; Shift and arrows resize it.`}
          data-handle="move"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={key}
          className="absolute cursor-move touch-none outline-none focus-visible:ring-2 focus-visible:ring-paper"
          style={{
            left: pct(box.x),
            top: pct(box.y),
            width: pct(box.w),
            height: pct(box.h),
          }}
        >
          <div className="pointer-events-none absolute inset-0 border-2 border-white" />
          {/* Rule-of-thirds guides */}
          <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/35" />
          <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/35" />
          <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/35" />
          <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/35" />
          {CORNERS.map((c) => (
            <div
              key={c.id}
              aria-hidden="true"
              data-handle={c.id}
              title={`Drag the ${c.label} corner`}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              className={`absolute size-7 touch-none p-1.5 max-lg:size-9 max-lg:p-2.5 ${c.className}`}
            >
              <span className="block size-full rounded-full border-2 border-video bg-white shadow" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex w-full max-w-[640px] items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause' : 'Play'}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface hover:bg-edge"
        >
          {playing ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <rect x="3" y="2" width="3.5" height="12" rx="1" />
              <rect x="9.5" y="2" width="3.5" height="12" rx="1" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M4 2.5v11a1 1 0 0 0 1.5.86l9-5.5a1 1 0 0 0 0-1.72l-9-5.5A1 1 0 0 0 4 2.5z" />
            </svg>
          )}
        </button>
        <input
          type="range"
          aria-label="Position in video"
          min={0}
          max={duration || 0}
          step={0.05}
          value={time}
          onChange={(e) => {
            const t = Number(e.target.value)
            if (player.current) player.current.currentTime = t
            setTime(t)
          }}
          className="min-w-0 flex-1 accent-[var(--color-video)]"
        />
        <span className="shrink-0 text-right text-[13px] whitespace-nowrap text-muted tabular-nums">
          {formatTime(time)} / {formatTime(duration)}
        </span>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { useSearchParams } from 'react-router'
import { PauseIcon, PlayIcon, UploadIcon } from '../../components/icons'
import { SendTo } from '../../components/SendTo'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory, getHistory } from '../../lib/history'
import { getFFmpeg, terminateFFmpeg } from '../../lib/ffmpeg'
import {
  buildGifArgs,
  estimateGifBytes,
  formatBytes,
  formatTime,
  FPS_OPTIONS,
  frameCount,
  gifNameFor,
  inputNameFor,
  MAX_CLIP_SECONDS,
  MAX_WIDTH,
  OUTPUT_NAME,
  parseLogTime,
  QUALITY,
  type Quality,
} from './gifOptions'
import { useVideoThumbnails } from './useVideoThumbnails'

interface Meta {
  duration: number
  width: number
  height: number
}

type Job =
  | { status: 'idle' }
  | { status: 'loading'; progress: number }
  | { status: 'converting'; progress: number }
  | { status: 'done'; url: string; bytes: number; name: string; blob: Blob }
  | { status: 'error'; message: string }

export default function Mp4ToGif() {
  const [file, setFile] = useState<File | null>(() => peekHandOff('mp4-to-gif'))
  const [videoUrl, setVideoUrl] = useState<string | null>(() => {
    const incoming = peekHandOff('mp4-to-gif')
    return incoming ? URL.createObjectURL(incoming) : null
  })
  const [meta, setMeta] = useState<Meta | null>(null)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [fps, setFps] = useState<number>(15)
  const [width, setWidth] = useState(480)
  const [quality, setQuality] = useState<Quality>('balanced')
  const [loop, setLoop] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [job, setJob] = useState<Job>({ status: 'idle' })
  const videoRef = useRef<HTMLVideoElement>(null)
  const cancelled = useRef(false)

  const thumbs = useVideoThumbnails(videoUrl, meta?.duration ?? 0, 12)

  // Free memory held by object URLs when they're replaced or the page closes.
  useEffect(() => () => void (videoUrl && URL.revokeObjectURL(videoUrl)), [videoUrl])
  const resultUrl = job.status === 'done' ? job.url : null
  useEffect(() => () => void (resultUrl && URL.revokeObjectURL(resultUrl)), [resultUrl])
  useEffect(() => () => void terminateFFmpeg(), [])

  const pickFile = useCallback((f: File | undefined) => {
    if (!f) return
    if (!f.type.startsWith('video/') && !/\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(f.name)) {
      setJob({ status: 'error', message: 'That file doesn’t look like a video. Try an MP4, MOV or WebM.' })
      return
    }
    setFile(f)
    setMeta(null)
    setJob({ status: 'idle' })
    setVideoUrl(URL.createObjectURL(f))
  }, [])

  // A video handed over from the home page (dropped file) or another tool: start with it loaded.
  useEffect(() => clearHandOff('mp4-to-gif'), [])

  // Reopening a GIF from "Pick up where you left off".
  const [searchParams, setSearchParams] = useSearchParams()
  const historyId = searchParams.get('history')
  const [restored, setRestored] = useState<Restored | 'missing' | null>(null)
  useEffect(() => {
    if (!historyId) return
    let url: string | null = null
    let alive = true
    getHistory(historyId)
      .then((entry) => {
        if (!alive) return
        if (!entry?.file) return setRestored('missing')
        url = URL.createObjectURL(entry.file)
        setRestored({ url, blob: entry.file, name: entry.fileName ?? entry.title, bytes: entry.file.size })
      })
      .catch(() => alive && setRestored('missing'))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
      setRestored(null)
    }
  }, [historyId])
  const startOver = () => setSearchParams({}, { replace: true })

  const onLoadedMetadata = () => {
    const v = videoRef.current
    if (!v) return
    const duration = Number.isFinite(v.duration) ? v.duration : 0
    setMeta({ duration, width: v.videoWidth, height: v.videoHeight })
    setStart(0)
    setEnd(Math.min(duration, 5))
    setWidth(Math.min(480, v.videoWidth || 480))
  }

  // Keep the preview looping inside the selected range.
  const onTimeUpdate = () => {
    const v = videoRef.current
    if (v && v.currentTime >= end) v.currentTime = start
  }

  const seek = (t: number) => {
    if (videoRef.current) videoRef.current.currentTime = t
  }

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      if (v.currentTime < start || v.currentTime >= end) v.currentTime = start
      void v.play()
    } else v.pause()
  }

  const clipLength = end - start
  const tooLong = clipLength > MAX_CLIP_SECONDS
  const aspect = meta && meta.width ? meta.height / meta.width : 9 / 16
  const opts = { start, end, fps, width, quality }
  const estimate = useMemo(
    () => estimateGifBytes({ start, end, fps, width, quality }, aspect),
    [start, end, fps, width, quality, aspect],
  )
  const busy = job.status === 'loading' || job.status === 'converting'

  async function convert() {
    if (!file || !meta || tooLong) return
    cancelled.current = false
    setJob({ status: 'loading', progress: 0 })
    const inputName = inputNameFor(file.name)
    const duration = clipLength
    const recentLog: string[] = []
    const onLog = ({ message }: { message: string }) => {
      recentLog.push(message)
      if (recentLog.length > 30) recentLog.shift()
      const t = parseLogTime(message)
      if (t !== null) setJob({ status: 'converting', progress: Math.min(t / duration, 1) })
    }
    try {
      const ffmpeg = await getFFmpeg((progress) => setJob({ status: 'loading', progress }))
      setJob({ status: 'converting', progress: 0 })
      await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()))
      ffmpeg.on('log', onLog)
      try {
        const code = await ffmpeg.exec(buildGifArgs({ inputName, start, end, fps, width, quality, loop }))
        if (code !== 0) throw new Error(`FFmpeg exited with code ${code}`)
        const data = await ffmpeg.readFile(OUTPUT_NAME)
        if (typeof data === 'string') throw new Error('Unexpected output')
        const blob = new Blob([new Uint8Array(data)], { type: 'image/gif' })
        const name = gifNameFor(file.name)
        setJob({ status: 'done', url: URL.createObjectURL(blob), bytes: blob.size, name, blob })
        // Save it to "Pick up where you left off". Failing to save (e.g. private mode) isn't an error for the user.
        addHistory({
          toolId: 'mp4-to-gif',
          title: name,
          detail: `${formatBytes(blob.size)} · ${frameCount(opts)} frames`,
          thumb: thumbs[0],
          file: blob,
          fileName: name,
        }).catch(() => {})
      } finally {
        ffmpeg.off('log', onLog)
        await Promise.allSettled([ffmpeg.deleteFile(inputName), ffmpeg.deleteFile(OUTPUT_NAME)])
      }
    } catch (err) {
      if (cancelled.current) return
      console.error(err, '\nLast FFmpeg output:\n' + recentLog.join('\n'))
      setJob({
        status: 'error',
        message: 'Something went wrong making the GIF. Try a shorter clip or a smaller width.',
      })
    }
  }

  async function cancel() {
    cancelled.current = true
    await terminateFFmpeg()
    setJob({ status: 'idle' })
  }

  if (!videoUrl && historyId && restored) {
    return <RestoredGif restored={restored} onStartOver={startOver} />
  }
  if (!videoUrl) {
    return <DropZone onFile={pickFile} error={job.status === 'error' ? job.message : null} />
  }

  return (
    <div className="flex flex-1 flex-wrap">
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5 p-6 md:p-8">
        <div className="relative grid min-h-[360px] flex-1 place-items-center overflow-hidden rounded-3xl border border-line bg-surface p-6">
          {job.status === 'done' && (
            <img src={job.url} alt="Your GIF" className="max-h-[60vh] max-w-full rounded-2xl" />
          )}
          {/* Stays mounted while the result shows, so going back keeps the trim and settings. */}
          <video
            ref={videoRef}
            src={videoUrl}
            muted
            playsInline
            onLoadedMetadata={onLoadedMetadata}
            onTimeUpdate={onTimeUpdate}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            className={`max-h-[60vh] max-w-full rounded-2xl ${job.status === 'done' ? 'hidden' : ''}`}
          />
          <span className="absolute right-5 bottom-4 text-[13px] text-muted">
            {file?.name}
            {meta && ` · ${meta.width}×${meta.height} · ${formatTime(meta.duration)}`}
          </span>
        </div>

        {meta && job.status !== 'done' && (
          <section aria-label="Trim" className="rounded-[20px] border border-line bg-surface px-5 py-4">
            <div className="mb-3.5 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? 'Pause preview' : 'Play preview'}
                className="grid size-11 place-items-center rounded-full bg-paper text-ink"
              >
                {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
              </button>
              <span className="text-sm font-semibold tabular-nums">
                {formatTime(start)} – {formatTime(end)}
              </span>
              <span className={`text-sm ${tooLong ? 'font-semibold text-image' : 'text-muted'}`}>
                {clipLength.toFixed(1)} s selected{tooLong && ` · keep it under ${MAX_CLIP_SECONDS} s`}
              </span>
            </div>
            <div className="relative h-16 overflow-hidden rounded-xl">
              <div className="absolute inset-0 grid grid-cols-12 gap-[3px] overflow-hidden rounded-xl">
                {Array.from({ length: 12 }, (_, i) =>
                  thumbs[i] ? (
                    <img key={i} src={thumbs[i]} alt="" className="h-full w-full object-cover opacity-90" />
                  ) : (
                    <span key={i} className="bg-edge" />
                  ),
                )}
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 rounded-xl border-[3px] border-video shadow-[0_0_0_9999px_rgba(10,10,11,0.6)]"
                style={{
                  left: `${(start / meta.duration) * 100}%`,
                  width: `${((end - start) / meta.duration) * 100}%`,
                }}
              />
              <label className="sr-only" htmlFor="trim-start">
                Start time
              </label>
              <input
                id="trim-start"
                type="range"
                className="dual-range"
                min={0}
                max={meta.duration}
                step={0.1}
                value={start}
                onChange={(e) => {
                  const v = Math.min(Number(e.target.value), end - 0.2)
                  setStart(v)
                  seek(v)
                }}
              />
              <label className="sr-only" htmlFor="trim-end">
                End time
              </label>
              <input
                id="trim-end"
                type="range"
                className="dual-range"
                min={0}
                max={meta.duration}
                step={0.1}
                value={end}
                onChange={(e) => {
                  const v = Math.max(Number(e.target.value), start + 0.2)
                  setEnd(v)
                  seek(Math.max(start, v - 0.5))
                }}
              />
            </div>
          </section>
        )}
      </div>

      <aside className="flex flex-[1_1_320px] flex-col gap-6 border-line p-7 md:max-w-[380px] md:border-l">
        <h2 className="display text-[28px] font-extrabold tracking-[-0.03em]">Output</h2>

        <fieldset
          disabled={busy || job.status === 'done'}
          className="flex flex-col gap-6 disabled:opacity-60"
        >
          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-muted" id="fps-label">
              Frame rate
            </p>
            <div className="flex gap-2" role="group" aria-labelledby="fps-label">
              {FPS_OPTIONS.map((v) => (
                <Pill key={v} selected={fps === v} onClick={() => setFps(v)}>
                  {v} fps
                </Pill>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="gif-width" className="mb-2.5 block text-[13px] font-semibold text-muted">
              Width
            </label>
            <div className="flex items-center gap-2">
              <input
                id="gif-width"
                type="number"
                min={16}
                max={Math.min(MAX_WIDTH, meta?.width || MAX_WIDTH)}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) || 0)}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-edge bg-surface px-3.5 text-[15px] font-medium"
              />
              <span className="text-sm text-muted">px · height auto</span>
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-[13px] font-semibold text-muted" id="quality-label">
              Quality
            </p>
            <div className="flex gap-2" role="group" aria-labelledby="quality-label">
              {(Object.keys(QUALITY) as Quality[]).map((q) => (
                <Pill key={q} selected={quality === q} onClick={() => setQuality(q)}>
                  {QUALITY[q].label}
                </Pill>
              ))}
            </div>
          </div>

          <label className="flex min-h-11 items-center justify-between text-[15px] font-medium">
            Loop forever
            <input
              type="checkbox"
              checked={loop}
              onChange={(e) => setLoop(e.target.checked)}
              className="size-5 accent-video"
            />
          </label>
        </fieldset>

        {job.status === 'done' ? (
          <>
            <div className="rounded-[18px] border border-line bg-surface p-[18px]">
              <p className="text-[13px] text-muted">Your GIF</p>
              <p className="display mt-1 text-[40px] tracking-[-0.04em]">{formatBytes(job.bytes)}</p>
            </div>
            <a
              href={job.url}
              download={job.name}
              className="grid min-h-14 place-items-center rounded-full bg-video font-semibold text-white"
            >
              Download GIF
            </a>
            <button
              type="button"
              onClick={() => setJob({ status: 'idle' })}
              className="min-h-12 rounded-full border border-edge-strong font-semibold"
            >
              Change settings
            </button>
            <SendTo file={new File([job.blob], job.name, { type: 'image/gif' })} fromToolId="mp4-to-gif" />
          </>
        ) : (
          <>
            <div className="flex items-end justify-between rounded-[18px] border border-line bg-surface p-[18px]">
              <div>
                <p className="text-[13px] text-muted">Estimated size</p>
                <p className="display mt-1 text-[40px] tracking-[-0.04em]">≈ {formatBytes(estimate)}</p>
              </div>
              <p className="text-right text-[13px] text-muted">{frameCount(opts)} frames</p>
            </div>

            {busy ? (
              <div className="flex flex-col gap-3">
                <div
                  role="progressbar"
                  aria-label={job.status === 'loading' ? 'Downloading the converter' : 'Making GIF'}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(job.progress * 100)}
                  className="h-3 overflow-hidden rounded-full bg-surface"
                >
                  <div
                    className="h-full rounded-full bg-video transition-[width]"
                    style={{ width: `${Math.max(job.progress * 100, 2)}%` }}
                  />
                </div>
                <p className="text-sm text-muted" aria-live="polite">
                  {job.status === 'loading'
                    ? `Downloading the converter, first time only… ${Math.round(job.progress * 100)}%`
                    : `Making your GIF… ${Math.round(job.progress * 100)}%`}
                </p>
                <button
                  type="button"
                  onClick={cancel}
                  className="min-h-12 rounded-full border border-edge-strong font-semibold"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={convert}
                disabled={!meta || tooLong || width < 16}
                className="min-h-14 rounded-full bg-video font-semibold text-white disabled:opacity-50"
              >
                Make GIF
              </button>
            )}
            {job.status === 'error' && (
              <p role="alert" className="text-sm text-image">
                {job.message}
              </p>
            )}
          </>
        )}

        <div className="mt-auto flex flex-col gap-2 text-[13px] text-muted">
          <label className="cursor-pointer font-semibold text-soft underline-offset-4 hover:underline">
            Choose a different video
            <input
              type="file"
              accept="video/*"
              className="sr-only"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
          </label>
          <span>Runs on your device. Your video is never uploaded.</span>
        </div>
      </aside>
    </div>
  )
}

interface Restored {
  url: string
  blob: Blob
  name: string
  bytes: number
}

/** A GIF reopened from history: show it, offer the download, or start a new one. */
function RestoredGif({ restored, onStartOver }: { restored: Restored | 'missing'; onStartOver: () => void }) {
  if (restored === 'missing') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 p-10 text-center">
        <p className="display text-[clamp(36px,5vw,56px)] leading-[0.95]">That GIF isn’t saved anymore.</p>
        <p className="max-w-md text-muted">
          Older GIFs are cleared to save space on your device. You can make it again from the video.
        </p>
        <button
          type="button"
          onClick={onStartOver}
          className="min-h-12 rounded-full bg-video px-6 font-semibold text-white"
        >
          Make a new GIF
        </button>
      </div>
    )
  }
  return (
    <div className="flex flex-1 flex-wrap">
      <div className="flex min-w-0 flex-[999_1_560px] p-6 md:p-8">
        <div className="grid flex-1 place-items-center rounded-3xl border border-line bg-surface p-6">
          <img src={restored.url} alt={restored.name} className="max-h-[70vh] max-w-full rounded-2xl" />
        </div>
      </div>
      <aside className="flex flex-[1_1_320px] flex-col gap-6 border-line p-7 md:max-w-[380px] md:border-l">
        <h2 className="display text-[28px] font-extrabold tracking-[-0.03em]">From your history</h2>
        <div className="rounded-[18px] border border-line bg-surface p-[18px]">
          <p className="truncate text-[13px] text-muted">{restored.name}</p>
          <p className="display mt-1 text-[40px] tracking-[-0.04em]">{formatBytes(restored.bytes)}</p>
        </div>
        <a
          href={restored.url}
          download={restored.name}
          className="grid min-h-14 place-items-center rounded-full bg-video font-semibold text-white"
        >
          Download GIF
        </a>
        <button
          type="button"
          onClick={onStartOver}
          className="min-h-12 rounded-full border border-edge-strong font-semibold"
        >
          Make a new GIF
        </button>
        <SendTo
          file={new File([restored.blob], restored.name, { type: 'image/gif' })}
          fromToolId="mp4-to-gif"
        />
      </aside>
    </div>
  )
}

function Pill({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-11 flex-1 rounded-full border text-sm font-semibold ${
        selected ? 'border-paper bg-paper text-ink' : 'border-edge-strong hover:border-soft'
      }`}
    >
      {children}
    </button>
  )
}

function DropZone({ onFile, error }: { onFile: (f: File | undefined) => void; error: string | null }) {
  const [over, setOver] = useState(false)
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    onFile(e.dataTransfer.files[0])
  }
  return (
    <div className="flex flex-1 p-6 md:p-8">
      <label
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`flex flex-1 cursor-pointer flex-col items-center justify-center gap-5 rounded-[28px] border-2 border-dashed p-10 text-center transition-colors ${
          over ? 'border-video bg-video/10' : 'border-edge-strong hover:border-soft'
        }`}
      >
        <span className="grid size-20 place-items-center rounded-3xl bg-video text-white">
          <UploadIcon size={34} />
        </span>
        <span className="display text-[clamp(40px,5vw,64px)] leading-[0.95]">Drop a video here</span>
        <span className="max-w-md text-lg text-muted">
          MP4, MOV or WebM. It stays on your device: nothing is uploaded.
        </span>
        <span className="rounded-full bg-paper px-6 py-3.5 font-semibold text-ink">Choose a file</span>
        <input
          type="file"
          accept="video/*"
          className="sr-only"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        {error && (
          <span role="alert" className="text-image">
            {error}
          </span>
        )}
      </label>
    </div>
  )
}

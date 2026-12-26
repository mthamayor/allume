import { useEffect, useRef, useState } from 'react'
import { FieldLabel, Pill } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { MAX_MUSIC_BYTES, musicLength } from './music'
import {
  filledPages,
  MAX_SECONDS,
  MAX_VIDEO_SECONDS,
  MIN_SECONDS,
  type Change,
  type QuoteProject,
  type VideoSettings,
} from './quote'
import { canShareFiles, shareFiles } from './share'
import { clock } from './timing'

const CHANGES: { id: Change; label: string }[] = [
  { id: 'fade', label: 'Fade' },
  { id: 'slide', label: 'Slide' },
  { id: 'cut', label: 'Cut' },
]

const small =
  'min-h-11 rounded-full border border-edge-strong px-4 text-sm font-semibold hover:border-soft disabled:opacity-30'

/** Points a player at a file for as long as it's shown. */
function useSource<T extends HTMLMediaElement>(file: File | null) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!file || !ref.current) return
    const url = URL.createObjectURL(file)
    ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return ref
}

/** Settings for the video, the user's music, and making it. */
export function VideoPanel({
  project,
  update,
  onBusy,
}: {
  project: QuoteProject
  /** Told when a video starts and stops being made. */
  onBusy: (busy: boolean) => void
  update: (next: Partial<QuoteProject>) => void
}) {
  const { video, music } = project
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [made, setMade] = useState<{ project: QuoteProject; file: File } | null>(null)
  const job = useRef<AbortController | null>(null)
  useEffect(() => () => job.current?.abort(), [])

  // Any change to the quotes or settings makes the finished video out of date.
  const file = made?.project === project ? made.file : null
  const player = useSource<HTMLVideoElement>(file)
  const songRef = useSource<HTMLAudioElement>(music)

  useEffect(() => {
    if (songRef.current) songRef.current.volume = video.volume
  }, [songRef, music, video.volume])

  const count = filledPages(project).length
  const length = count * video.seconds
  const tooLong = length > MAX_VIDEO_SECONDS
  const busy = progress !== null

  const set = (next: Partial<VideoSettings>) => {
    setError(null)
    update({ video: { ...video, ...next } })
  }

  const addMusic = async (picked: File | undefined) => {
    if (!picked) return
    setError(null)
    if (picked.size > MAX_MUSIC_BYTES)
      return setError(`That file is too big (${formatBytes(picked.size)}). Use one under 40 MB.`)
    try {
      await musicLength(picked)
    } catch {
      return setError('That music couldn’t be opened in this browser. Try an MP3 or M4A file.')
    }
    update({ music: picked, video: { ...video, musicStart: 0 } })
  }

  const make = async () => {
    const controller = new AbortController()
    job.current = controller
    songRef.current?.pause()
    setError(null)
    setMade(null)
    setProgress(0)
    onBusy(true)
    try {
      const { makeVideo } = await import('./makeVideo')
      const out = await makeVideo(
        project,
        (p) => !controller.signal.aborted && setProgress(p),
        controller.signal,
      )
      if (out) setMade({ project, file: out })
    } catch (e) {
      console.error(e)
      setError(
        e instanceof Error && 'forUser' in e
          ? e.message
          : 'The video couldn’t be made. Try fewer pages, or close other tabs to free up memory.',
      )
    } finally {
      onBusy(false)
      if (job.current === controller) setProgress(null)
    }
  }

  return (
    <>
      <fieldset disabled={busy} className="flex flex-col gap-6 disabled:opacity-50">
        <div>
          <label className="text-[13px] font-semibold text-muted">
            <span className="flex justify-between">
              Each page shows for
              <span className="text-paper tabular-nums">{video.seconds} seconds</span>
            </span>
            <input
              type="range"
              aria-label="Seconds per page"
              min={MIN_SECONDS}
              max={MAX_SECONDS}
              step={0.5}
              value={video.seconds}
              onChange={(e) => set({ seconds: Number(e.target.value) })}
              className="min-h-11 w-full accent-image"
            />
          </label>
        </div>
        <div>
          <FieldLabel id="quote-change">Changing pages</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="quote-change">
            {CHANGES.map((c) => (
              <Pill key={c.id} selected={video.change === c.id} onClick={() => set({ change: c.id })}>
                {c.label}
              </Pill>
            ))}
          </div>
          <label className="mt-2 flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={video.startFull}
              onChange={(e) => set({ startFull: e.target.checked })}
              className="size-5 accent-image"
            />
            Show the first quote straight away
          </label>
          <p className="text-[13px] text-muted">
            Gives the video a better cover picture in apps that use its first moment.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <FieldLabel id="quote-music">Your music (optional)</FieldLabel>
          {music && (
            <>
              <p className="-mt-3 truncate font-semibold">{music.name}</p>
              <audio ref={songRef} controls aria-label="Your music" className="w-full" />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={small}
                  onClick={() =>
                    set({ musicStart: Math.floor((songRef.current?.currentTime ?? 0) * 10) / 10 })
                  }
                >
                  Start from here
                </button>
                <span className="text-[13px] text-muted">
                  Starts at <span className="text-paper tabular-nums">{clock(video.musicStart)}</span>
                </span>
              </div>
              <p className="text-[13px] text-muted">
                Play to the part you like, then tap Start from here. Short songs repeat, and the music fades
                out at the end.
              </p>
              <label className="flex items-center gap-3 text-[13px] text-muted">
                Volume
                <input
                  type="range"
                  aria-label="Music volume"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={video.volume}
                  onChange={(e) => set({ volume: Number(e.target.value) })}
                  className="min-h-11 flex-1 accent-image"
                />
              </label>
            </>
          )}
          <div className={`flex flex-wrap gap-2 ${music ? '' : '-mt-3'}`}>
            <label className={`${small} flex cursor-pointer items-center focus-within:border-soft`}>
              {music ? 'Change music' : 'Add music'}
              <input
                type="file"
                accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac"
                className="sr-only"
                onChange={(e) => {
                  void addMusic(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            {music && (
              <button type="button" className={small} onClick={() => update({ music: null })}>
                Remove music
              </button>
            )}
          </div>
          <p className="text-[13px] text-muted">
            Use music you have the right to share: apps like Instagram and YouTube can mute songs you don’t.
          </p>
        </div>
      </fieldset>

      <div className="flex flex-col gap-3">
        {busy ? (
          <>
            <div
              role="progressbar"
              aria-label="Making the video"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              className="h-3 overflow-hidden rounded-full bg-surface"
            >
              <div
                className="h-full rounded-full bg-image transition-[width]"
                style={{ width: `${Math.max(progress * 100, 2)}%` }}
              />
            </div>
            <p className="text-sm text-muted">
              Making your video… {Math.round(progress * 100)}%. Keep this page open.
            </p>
            <button
              type="button"
              className={small}
              onClick={() => {
                job.current?.abort()
                job.current = null
                setProgress(null)
              }}
            >
              Cancel
            </button>
          </>
        ) : file ? (
          <>
            <video
              ref={player}
              controls
              playsInline
              aria-label="Your video"
              className="max-h-[60vh] w-full rounded-2xl bg-black"
            />
            <p role="status" className="text-sm text-maps">
              Ready: {file.name} ({clock(length)}, {formatBytes(file.size)})
            </p>
            <button
              type="button"
              onClick={() => downloadBlob(file, file.name)}
              className="min-h-14 rounded-full bg-image font-semibold text-ink"
            >
              Download video
            </button>
            {canShareFiles && (
              <button
                type="button"
                className={small}
                onClick={() =>
                  void shareFiles([file]).then(
                    (r) => r !== 'done' && setError('Sharing didn’t work here. Download the video instead.'),
                  )
                }
              >
                Share video
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={!count || tooLong}
              onClick={() => void make()}
              className="min-h-14 rounded-full bg-image font-semibold text-ink disabled:opacity-50"
            >
              Make video{count > 0 && ` (${clock(length)})`}
            </button>
            {tooLong && (
              <p className="text-sm text-image">
                Videos can be up to {clock(MAX_VIDEO_SECONDS)}. Show each page for less time, or use fewer
                pages.
              </p>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-image">
            {error}
          </p>
        )}
      </div>
    </>
  )
}

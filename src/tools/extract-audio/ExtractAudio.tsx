import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { TrimRange } from '../../components/TrimRange'
import { DropZone, FieldLabel, Pill, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory, getHistory, type HistoryEntry } from '../../lib/history'
import { useFfmpegJob } from '../../lib/useFfmpegJob'
import { useVideoFile } from '../../lib/useVideoFile'
import { formatTime, inputNameFor, outputNameFor } from '../../lib/video'
import { buildAudioArgs, MP3_KBPS, parseMediaInfo, type AudioFormat } from './audio'

const TOOL_ID = 'extract-audio'

const FORMATS: { id: AudioFormat; label: string; detail: string }[] = [
  {
    id: 'original',
    label: 'Original',
    detail:
      'Quick, with no quality loss for most videos: the sound is copied as it is, usually as an M4A file. Rare types are converted.',
  },
  { id: 'mp3', label: 'MP3', detail: 'Plays almost anywhere.' },
  { id: 'wav', label: 'WAV', detail: 'Uncompressed, for editing. About 10 MB a minute.' },
]

/** Save the sound from a video, or from part of it, as an audio file. */
export default function ExtractAudio() {
  const [file, setFile] = useState<File | null>(() => peekHandOff(TOOL_ID))
  useEffect(() => clearHandOff(TOOL_ID), [])
  const video = useVideoFile(file)
  const [range, setRange] = useState<{ start: number; end: number } | null>(null)
  const [format, setFormat] = useState<AudioFormat>('original')
  const [mp3Kbps, setMp3Kbps] = useState<number>(192)
  const player = useRef<HTMLVideoElement>(null)
  const { job, run, cancel, reset, busy } = useFfmpegJob()

  // Opened from "Pick up where you left off": show the saved audio again.
  const [params, setParams] = useSearchParams()
  const historyId = params.get('history')
  const [saved, setSaved] = useState<{ id: string; entry: HistoryEntry | null } | null>(null)
  useEffect(() => {
    if (!historyId) return
    let alive = true
    const show = (entry: HistoryEntry | null) => alive && setSaved({ id: historyId, entry })
    getHistory(historyId).then(
      (entry) => show(entry ?? null),
      () => show(null),
    )
    return () => {
      alive = false
    }
  }, [historyId])

  const duration = video?.meta?.duration ?? 0
  const start = range?.start ?? 0
  const end = range?.end ?? duration

  const extract = async () => {
    if (!file) return
    player.current?.pause()
    const inputName = inputNameFor(file.name)
    const part = range && (start > 0 || end < duration) ? { start, end } : null
    let length = end - start
    const out = await run({
      file,
      inputName,
      errorMessage:
        format === 'original'
          ? 'The sound couldn’t be copied out of this video. Try MP3 instead.'
          : 'Something went wrong getting the sound out of this video.',
      plan: (info) => {
        const media = parseMediaInfo(info)
        if (!media.codec) return { error: 'No sound was found in this file, so there’s nothing to extract.' }
        length ||= media.duration
        const { args, output, ext, type } = buildAudioArgs({
          inputName,
          format,
          codec: media.codec,
          mp3Kbps,
          range: part,
        })
        return {
          args,
          output,
          outName: outputNameFor(file.name, 'audio', ext),
          outType: type,
          duration: length,
        }
      },
    })
    if (out) {
      void addHistory({
        toolId: TOOL_ID,
        title: out.name,
        detail: `${formatTime(length)} · ${formatBytes(out.size)}`,
        file: out,
        fileName: out.name,
      })
    }
  }

  if (historyId && !file) {
    if (saved?.id !== historyId) return null
    const { entry } = saved
    const audio =
      entry?.file && new File([entry.file], entry.fileName ?? entry.title, { type: entry.file.type })
    return (
      <div className="flex w-full max-w-xl flex-col gap-4 p-4 md:p-8">
        {audio ? (
          <>
            <p className="font-semibold break-words">{entry.title}</p>
            <p className="text-sm text-muted">{entry.detail}</p>
            <AudioPlayer file={entry.file!} />
            <button
              type="button"
              onClick={() => downloadBlob(audio, audio.name)}
              className="min-h-14 rounded-full bg-video font-semibold text-white"
            >
              Download
            </button>
          </>
        ) : (
          <p className="text-muted">This audio is no longer saved in your history.</p>
        )}
        <button
          type="button"
          onClick={() => setParams({}, { replace: true })}
          className="min-h-11 self-start font-semibold text-soft hover:underline"
        >
          Extract from another video
        </button>
      </div>
    )
  }

  if (!file) {
    return (
      <DropZone
        title="Drop a video here"
        hint="MP4, MOV, WebM or MKV. It stays on your device: nothing is uploaded."
        accept="video/*,.mkv"
        color="video"
        onFile={(f) => {
          if (!f) return
          setRange(null)
          reset()
          setFile(f)
        }}
      />
    )
  }

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-col gap-4 p-4 md:p-8 lg:flex-1">
        {video?.error ? (
          <p className="rounded-[22px] bg-surface p-6 text-soft">
            This browser can’t play {file.name}, so there’s no preview, but you can still try to extract all
            of its sound.
          </p>
        ) : (
          <video
            ref={player}
            src={video?.url}
            controls
            playsInline
            className="max-h-[55vh] w-full rounded-[22px] bg-black"
          />
        )}
        {video?.meta && !busy && (
          <TrimRange
            duration={duration}
            start={start}
            end={end}
            onChange={(next) => {
              reset()
              setRange(next)
            }}
            playerRef={player}
          />
        )}
      </div>

      <SidePanel title="Extract audio">
        {!busy && (
          <>
            <div>
              <FieldLabel id="format">Save as</FieldLabel>
              <div className="flex gap-2" role="group" aria-labelledby="format">
                {FORMATS.map((f) => (
                  <Pill
                    key={f.id}
                    selected={format === f.id}
                    onClick={() => {
                      reset()
                      setFormat(f.id)
                    }}
                  >
                    {f.label}
                  </Pill>
                ))}
              </div>
              <p className="mt-2 text-[13px] text-muted">{FORMATS.find((f) => f.id === format)!.detail}</p>
            </div>
            {format === 'mp3' && (
              <div>
                <FieldLabel id="quality">Quality (kbit/s)</FieldLabel>
                <div className="flex gap-2" role="group" aria-labelledby="quality">
                  {MP3_KBPS.map((k) => (
                    <Pill
                      key={k}
                      selected={mp3Kbps === k}
                      onClick={() => {
                        reset()
                        setMp3Kbps(k)
                      }}
                    >
                      {k}
                    </Pill>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {busy ? (
          <JobProgress job={job} doing="Extracting" color="video" onCancel={cancel} />
        ) : (
          job.status !== 'done' && (
            <button
              type="button"
              onClick={extract}
              disabled={!video}
              className="min-h-14 rounded-full bg-video font-semibold text-white disabled:opacity-50"
            >
              Extract audio
            </button>
          )
        )}
        {job.status === 'error' && (
          <p role="alert" className="text-sm text-image">
            {job.message}
          </p>
        )}
        {job.status === 'done' && (
          <div className="flex flex-col gap-4">
            <p role="status" className="text-sm text-maps">
              Ready: {job.file.name} ({formatBytes(job.file.size)})
            </p>
            <AudioPlayer file={job.file} />
            <button
              type="button"
              onClick={() => downloadBlob(job.file, job.file.name)}
              className="min-h-14 rounded-full bg-video font-semibold text-white"
            >
              Download
            </button>
            <SendTo file={job.file} fromToolId={TOOL_ID} />
          </div>
        )}
        <div className="mt-auto flex flex-col gap-2 text-[13px] text-muted">
          {!busy && (
            <button
              type="button"
              onClick={() => {
                setFile(null)
                setRange(null)
                reset()
              }}
              className="self-start font-semibold text-soft hover:underline"
            >
              Choose a different video
            </button>
          )}
          <span>Runs on your device. Your video is never uploaded.</span>
        </div>
      </SidePanel>
    </div>
  )
}

function AudioPlayer({ file }: { file: Blob }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <audio ref={ref} controls aria-label="Extracted audio" className="w-full" />
}

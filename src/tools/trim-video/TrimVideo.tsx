import { useEffect, useRef, useState } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { TrimRange } from '../../components/TrimRange'
import { DropZone, FieldLabel, Pill, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory } from '../../lib/history'
import { useFfmpegJob } from '../../lib/useFfmpegJob'
import { useVideoFile } from '../../lib/useVideoFile'
import {
  buildTrimArgs,
  formatTime,
  inputNameFor,
  mimeFor,
  outputNameFor,
  type TrimMode,
} from '../../lib/video'

const TOOL_ID = 'trim-video'

/** Cut a video to the part you want. Fast mode is lossless and instant; exact mode cuts on the frame. */
export default function TrimVideo() {
  const [file, setFile] = useState<File | null>(() => peekHandOff(TOOL_ID))
  useEffect(() => clearHandOff(TOOL_ID), [])
  const video = useVideoFile(file)
  const meta = video?.meta
  const [range, setRange] = useState<{ start: number; end: number } | null>(null)
  const [mode, setMode] = useState<TrimMode>('fast')
  const player = useRef<HTMLVideoElement>(null)
  const { job, run, cancel, reset, busy } = useFfmpegJob()

  const duration = meta?.duration ?? 0
  const start = range?.start ?? 0
  const end = range?.end ?? duration

  const trim = async () => {
    if (!file) return
    const inputName = inputNameFor(file.name)
    const { args, output, ext } = buildTrimArgs({ inputName, start, end, mode })
    const out = await run({
      file,
      inputName,
      args,
      output,
      duration: end - start,
      outName: outputNameFor(file.name, 'trimmed', ext),
      outType: mimeFor(ext),
      errorMessage:
        mode === 'fast'
          ? 'This video couldn’t be trimmed quickly. Try the Exact mode.'
          : 'Something went wrong trimming the video.',
    })
    if (out) {
      downloadBlob(out, out.name)
      void addHistory({
        toolId: TOOL_ID,
        title: out.name,
        detail: `${formatTime(end - start)} · ${formatBytes(out.size)}`,
        file: out,
        fileName: out.name,
      })
    }
  }

  if (!file || video?.error) {
    return (
      <DropZone
        title="Drop a video here"
        hint="MP4, MOV or WebM. It stays on your device: nothing is uploaded."
        accept="video/*"
        color="video"
        error={video?.error ? 'That video couldn’t be opened in this browser.' : null}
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
        <video
          ref={player}
          src={video?.url}
          controls
          playsInline
          className="max-h-[55vh] w-full rounded-[22px] bg-black"
        />
        {meta && (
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

      <SidePanel title="Trim">
        <div>
          <FieldLabel id="mode">Cut</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="mode">
            <Pill selected={mode === 'fast'} onClick={() => setMode('fast')}>
              Fast
            </Pill>
            <Pill selected={mode === 'exact'} onClick={() => setMode('exact')}>
              Exact
            </Pill>
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {mode === 'fast'
              ? 'Instant and no quality loss, but the start can land up to a few seconds early (on the nearest keyframe).'
              : 'Cuts on the exact frame. Re-encodes as MP4, so it takes longer on long clips.'}
          </p>
        </div>

        {busy ? (
          <JobProgress job={job} doing="Trimming" color="video" onCancel={cancel} />
        ) : (
          <button
            type="button"
            onClick={trim}
            disabled={!meta}
            className="min-h-14 rounded-full bg-video font-semibold text-white disabled:opacity-50"
          >
            Trim to {formatTime(end - start)}
          </button>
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
              setRange(null)
              reset()
            }}
            className="self-start font-semibold text-soft hover:underline"
          >
            Choose a different video
          </button>
          <span>Runs on your device. Your video is never uploaded.</span>
        </div>
      </SidePanel>
    </div>
  )
}

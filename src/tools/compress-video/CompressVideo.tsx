import { useEffect, useState } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { DropZone, FieldLabel, Pill, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory } from '../../lib/history'
import { useFfmpegJob } from '../../lib/useFfmpegJob'
import { useVideoFile } from '../../lib/useVideoFile'
import {
  buildCompressArgs,
  formatTime,
  inputNameFor,
  outputNameFor,
  PRESETS,
  TARGETS_MB,
  type CompressPreset,
} from '../../lib/video'

const TOOL_ID = 'compress-video'
/** Past this, single-threaded encoding in the browser gets slow; warn but allow. */
const SLOW_SECONDS = 180

/** Make a video file smaller, by quality preset or to fit a size limit. */
export default function CompressVideo() {
  const [file, setFile] = useState<File | null>(() => peekHandOff(TOOL_ID))
  useEffect(() => clearHandOff(TOOL_ID), [])
  const video = useVideoFile(file)
  const meta = video?.meta
  const [preset, setPreset] = useState<CompressPreset>('balanced')
  const [targetMB, setTargetMB] = useState(16)
  const [removeAudio, setRemoveAudio] = useState(false)
  const { job, run, cancel, reset, busy } = useFfmpegJob()
  const resultFile = job.status === 'done' ? job.file : null
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!resultFile) return
    const url = URL.createObjectURL(resultFile)
    void Promise.resolve().then(() => setResultUrl(url))
    return () => {
      URL.revokeObjectURL(url)
      setResultUrl(null)
    }
  }, [resultFile])

  const planned =
    file && meta
      ? buildCompressArgs({
          inputName: inputNameFor(file.name),
          preset,
          targetMB,
          duration: meta.duration,
          removeAudio,
        })
      : null
  const alreadySmall = preset === 'target' && file ? file.size <= targetMB * 1024 * 1024 : false

  const compress = async () => {
    if (!file || !meta || !planned || 'error' in planned) return
    const out = await run({
      file,
      inputName: inputNameFor(file.name),
      args: planned.args,
      output: planned.output,
      duration: meta.duration,
      outName: outputNameFor(file.name, 'compressed', 'mp4'),
      outType: 'video/mp4',
      errorMessage: 'Something went wrong compressing the video. Try a different setting.',
    })
    if (out) {
      downloadBlob(out, out.name)
      void addHistory({
        toolId: TOOL_ID,
        title: out.name,
        detail: `${formatBytes(file.size)} → ${formatBytes(out.size)}`,
        file: out,
        fileName: out.name,
      })
    }
  }

  if (!file || video?.error) {
    return (
      <DropZone
        title="Drop a video here"
        hint="MP4, MOV or WebM. It’s compressed on your device: nothing is uploaded."
        accept="video/*"
        color="video"
        error={video?.error ? 'That video couldn’t be opened in this browser.' : null}
        onFile={(f) => {
          if (!f) return
          reset()
          setFile(f)
        }}
      />
    )
  }

  const choose = (fn: () => void) => () => {
    reset()
    fn()
  }
  const saved = job.status === 'done' ? Math.round((1 - job.file.size / file.size) * 100) : 0

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-col gap-4 p-4 md:p-8 lg:flex-1">
        <video
          src={resultUrl ?? video?.url}
          controls
          playsInline
          className="max-h-[55vh] w-full rounded-[22px] bg-black"
        />
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-surface p-4">
            <dt className="text-[13px] text-muted">Original</dt>
            <dd className="mt-1 font-semibold">
              {formatBytes(file.size)}
              {meta && ` · ${meta.width}×${meta.height} · ${formatTime(meta.duration)}`}
            </dd>
          </div>
          <div className="rounded-2xl bg-surface p-4">
            <dt className="text-[13px] text-muted">Compressed</dt>
            <dd className="mt-1 font-semibold" aria-live="polite">
              {job.status === 'done' ? (
                <>
                  {formatBytes(job.file.size)}{' '}
                  <span className={saved > 0 ? 'text-maps' : 'text-image'}>
                    ({saved > 0 ? `−${saved}` : `+${-saved}`}%)
                  </span>
                </>
              ) : (
                '–'
              )}
            </dd>
          </div>
        </dl>
      </div>

      <SidePanel title="Compress">
        <div>
          <FieldLabel id="preset">Goal</FieldLabel>
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="preset">
            {PRESETS.map((p) => (
              <Pill key={p.id} selected={preset === p.id} onClick={choose(() => setPreset(p.id))}>
                {p.label}
              </Pill>
            ))}
            <Pill selected={preset === 'target'} onClick={choose(() => setPreset('target'))}>
              Fit a size
            </Pill>
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {preset === 'target'
              ? 'Aims just under the size you pick, for email or messaging limits.'
              : PRESETS.find((p) => p.id === preset)!.detail}
          </p>
        </div>

        {preset === 'target' && (
          <div>
            <FieldLabel id="target">Under</FieldLabel>
            <div className="flex gap-2" role="group" aria-labelledby="target">
              {TARGETS_MB.map((mb) => (
                <Pill key={mb} selected={targetMB === mb} onClick={choose(() => setTargetMB(mb))}>
                  {mb} MB
                </Pill>
              ))}
            </div>
            {alreadySmall && (
              <p className="mt-2 text-[13px] text-maps">This video is already under {targetMB} MB.</p>
            )}
          </div>
        )}

        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={removeAudio}
            onChange={(e) => {
              reset()
              setRemoveAudio(e.target.checked)
            }}
            className="size-5 accent-[var(--color-video)]"
          />
          Remove sound
        </label>

        {meta && meta.duration > SLOW_SECONDS && (
          <p className="text-[13px] text-image">
            Long video: compressing in the browser can take a while, especially on phones. Keep this tab open.
          </p>
        )}

        {busy ? (
          <JobProgress job={job} doing="Compressing" color="video" onCancel={cancel} />
        ) : (
          <button
            type="button"
            onClick={compress}
            disabled={!planned || 'error' in planned}
            className="min-h-14 rounded-full bg-video font-semibold text-white disabled:opacity-50"
          >
            Compress video
          </button>
        )}
        {planned && 'error' in planned && (
          <p role="alert" className="text-sm text-image">
            {planned.error}
          </p>
        )}
        {job.status === 'error' && (
          <p role="alert" className="text-sm text-image">
            {job.message}
          </p>
        )}
        {job.status === 'done' && (
          <div className="flex flex-col gap-4">
            <p role="status" className="text-sm text-maps">
              Done: {job.file.name} was downloaded.
              {saved <= 0 &&
                ' It came out bigger: this video was already well compressed. Keep the original.'}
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
          <span>Runs on your device. Your video is never uploaded.</span>
        </div>
      </SidePanel>
    </div>
  )
}

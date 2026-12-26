import type { FFmpeg } from '@ffmpeg/ffmpeg'
import { useEffect, useRef, useState } from 'react'
import { getFFmpeg, terminateFFmpeg } from './ffmpeg'
import { parseLogTime } from './video'

export type FfmpegJob =
  | { status: 'idle' }
  | { status: 'loading'; progress: number }
  | { status: 'working'; progress: number }
  | { status: 'done'; file: File }
  | { status: 'error'; message: string }

/** What to run once the file has been inspected, or why it can't be done. */
export type FfmpegPlan =
  { args: string[]; output: string; outName: string; outType: string; duration: number } | { error: string }

/**
 * Runs one FFmpeg command on a file: loads the engine (first time only), tracks progress from FFmpeg's log,
 * reads the result and tidies up. Leaving the page stops the job.
 */
export function useFfmpegJob() {
  const [job, setJob] = useState<FfmpegJob>({ status: 'idle' })
  const cancelled = useRef(false)
  useEffect(() => () => void terminateFFmpeg(), [])

  async function run(
    o: { file: File; inputName: string; errorMessage: string } & (
      | {
          args: string[]
          output: string
          /** Length of the output in seconds, for progress. */
          duration: number
          outName: string
          outType: string
        }
      /** Decides the command from FFmpeg's description of the file (its streams and codecs). */
      | { plan: (info: string) => FfmpegPlan }
    ),
  ): Promise<File | null> {
    cancelled.current = false
    const log: string[] = []
    let duration = 0
    const onLog = ({ message }: { message: string }) => {
      log.push(message)
      if (log.length > 30) log.shift()
      const t = parseLogTime(message)
      if (t !== null && duration > 0)
        setJob({ status: 'working', progress: Math.min(Math.max(t / duration, 0), 1) })
    }
    try {
      setJob({ status: 'loading', progress: 0 })
      const ffmpeg = await getFFmpeg((progress) => setJob({ status: 'loading', progress }))
      setJob({ status: 'working', progress: 0 })
      await ffmpeg.writeFile(o.inputName, new Uint8Array(await o.file.arrayBuffer()))
      let output: string | null = null
      try {
        const plan = 'plan' in o ? o.plan(await describe(ffmpeg, o.inputName)) : o
        if ('error' in plan) {
          setJob({ status: 'error', message: plan.error })
          return null
        }
        duration = plan.duration
        output = plan.output
        ffmpeg.on('log', onLog)
        const code = await ffmpeg.exec(plan.args)
        if (code !== 0) throw new Error(`FFmpeg exited with code ${code}`)
        const data = await ffmpeg.readFile(plan.output)
        if (typeof data === 'string') throw new Error('Unexpected output')
        const file = new File([new Uint8Array(data)], plan.outName, { type: plan.outType })
        setJob({ status: 'done', file })
        return file
      } finally {
        ffmpeg.off('log', onLog)
        await Promise.allSettled([
          ffmpeg.deleteFile(o.inputName),
          ...(output ? [ffmpeg.deleteFile(output)] : []),
        ])
      }
    } catch (err) {
      if (cancelled.current) return null
      console.error(err, '\nLast FFmpeg output:\n' + log.join('\n'))
      setJob({ status: 'error', message: o.errorMessage })
      return null
    }
  }

  async function cancel() {
    cancelled.current = true
    await terminateFFmpeg()
    setJob({ status: 'idle' })
  }

  const reset = () => setJob({ status: 'idle' })
  return { job, run, cancel, reset, busy: job.status === 'loading' || job.status === 'working' }
}

/** FFmpeg's own description of a file. With no output given it prints this and exits with an error, as expected. */
async function describe(ffmpeg: FFmpeg, inputName: string) {
  const lines: string[] = []
  const onLog = ({ message }: { message: string }) => lines.push(message)
  ffmpeg.on('log', onLog)
  try {
    await ffmpeg.exec(['-hide_banner', '-i', inputName])
  } finally {
    ffmpeg.off('log', onLog)
  }
  return lines.join('\n')
}

/** Progress bar text for a running job. */
export function jobLabel(job: FfmpegJob, doing: string) {
  if (job.status === 'loading')
    return `Downloading the video engine, first time only… ${Math.round(job.progress * 100)}%`
  if (job.status === 'working') return `${doing}… ${Math.round(job.progress * 100)}%`
  return ''
}

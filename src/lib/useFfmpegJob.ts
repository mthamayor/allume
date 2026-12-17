import { useEffect, useRef, useState } from 'react'
import { getFFmpeg, terminateFFmpeg } from './ffmpeg'
import { parseLogTime } from './video'

export type FfmpegJob =
  | { status: 'idle' }
  | { status: 'loading'; progress: number }
  | { status: 'working'; progress: number }
  | { status: 'done'; file: File }
  | { status: 'error'; message: string }

/**
 * Runs one FFmpeg command on a file: loads the engine (first time only), tracks progress from FFmpeg's log,
 * reads the result and tidies up. Leaving the page stops the job.
 */
export function useFfmpegJob() {
  const [job, setJob] = useState<FfmpegJob>({ status: 'idle' })
  const cancelled = useRef(false)
  useEffect(() => () => void terminateFFmpeg(), [])

  async function run(o: {
    file: File
    inputName: string
    args: string[]
    output: string
    /** Length of the output in seconds, for progress. */
    duration: number
    outName: string
    outType: string
    errorMessage: string
  }): Promise<File | null> {
    cancelled.current = false
    const log: string[] = []
    const onLog = ({ message }: { message: string }) => {
      log.push(message)
      if (log.length > 30) log.shift()
      const t = parseLogTime(message)
      if (t !== null) setJob({ status: 'working', progress: Math.min(t / o.duration, 1) })
    }
    try {
      setJob({ status: 'loading', progress: 0 })
      const ffmpeg = await getFFmpeg((progress) => setJob({ status: 'loading', progress }))
      setJob({ status: 'working', progress: 0 })
      await ffmpeg.writeFile(o.inputName, new Uint8Array(await o.file.arrayBuffer()))
      ffmpeg.on('log', onLog)
      try {
        const code = await ffmpeg.exec(o.args)
        if (code !== 0) throw new Error(`FFmpeg exited with code ${code}`)
        const data = await ffmpeg.readFile(o.output)
        if (typeof data === 'string') throw new Error('Unexpected output')
        const file = new File([new Uint8Array(data)], o.outName, { type: o.outType })
        setJob({ status: 'done', file })
        return file
      } finally {
        ffmpeg.off('log', onLog)
        await Promise.allSettled([ffmpeg.deleteFile(o.inputName), ffmpeg.deleteFile(o.output)])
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

/** Progress bar text for a running job. */
export function jobLabel(job: FfmpegJob, doing: string) {
  if (job.status === 'loading')
    return `Downloading the video engine, first time only… ${Math.round(job.progress * 100)}%`
  if (job.status === 'working') return `${doing}… ${Math.round(job.progress * 100)}%`
  return ''
}

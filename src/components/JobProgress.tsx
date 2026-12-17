import { jobLabel, type FfmpegJob } from '../lib/useFfmpegJob'

/** Progress bar, status line and Cancel button for an FFmpeg job. */
export function JobProgress({
  job,
  doing,
  color,
  onCancel,
}: {
  job: FfmpegJob
  doing: string
  color: string
  onCancel: () => void
}) {
  if (job.status !== 'loading' && job.status !== 'working') return null
  return (
    <div className="flex flex-col gap-3">
      <div
        role="progressbar"
        aria-label={job.status === 'loading' ? 'Downloading the video engine' : doing}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(job.progress * 100)}
        className="h-3 overflow-hidden rounded-full bg-surface"
      >
        <div
          className="h-full rounded-full transition-[width]"
          style={{ width: `${Math.max(job.progress * 100, 2)}%`, background: `var(--color-${color})` }}
        />
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {jobLabel(job, doing)}
      </p>
      <button
        type="button"
        onClick={onCancel}
        className="min-h-12 rounded-full border border-edge-strong font-semibold"
      >
        Cancel
      </button>
    </div>
  )
}

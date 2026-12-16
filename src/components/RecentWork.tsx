import { Link } from 'react-router'
import { clearHistory, deleteHistory, relativeTime, useHistory } from '../lib/history'
import { getCategory, getTool } from '../tools/registry'
import { CloseIcon } from './icons'

/** "Pick up where you left off": the newest saved results, from this device only. */
export function RecentWork({ limit = 4 }: { limit?: number }) {
  const entries = useHistory(limit)
  if (!entries?.length) return null

  return (
    <section aria-labelledby="recent-heading" className="mx-auto max-w-[1360px] px-6 pb-24 sm:px-10">
      <div className="mb-6 flex flex-wrap items-baseline gap-4">
        <h2 id="recent-heading" className="font-display text-[40px] font-extrabold tracking-[-0.04em]">
          Pick up where you left off
        </h2>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Clear your history on this device? Saved GIFs and shapes will be removed.')) {
              void clearHistory()
            }
          }}
          className="min-h-11 text-[15px] font-semibold text-soft hover:text-paper"
        >
          Clear history
        </button>
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {entries.map((e) => {
          const tool = getTool(e.toolId)
          const colour = tool ? `var(--color-${getCategory(tool.category).color})` : 'var(--color-edge)'
          return (
            <li key={e.id} className="group relative">
              <Link
                to={`/tools/${e.toolId}?history=${encodeURIComponent(e.id)}`}
                className="flex h-full flex-col gap-3.5 rounded-[20px] border border-edge bg-surface p-5 transition-colors hover:border-edge-strong"
              >
                <span className="block h-[120px] overflow-hidden rounded-xl" style={{ background: colour }}>
                  {e.thumb && <img src={e.thumb} alt="" className="h-full w-full object-cover" />}
                </span>
                <span className="truncate font-semibold">{e.title}</span>
                <span className="flex justify-between gap-3 text-sm text-muted">
                  <span className="truncate">{tool?.name ?? e.toolId}</span>
                  <span className="shrink-0">{relativeTime(e.updatedAt)}</span>
                </span>
              </Link>
              <button
                type="button"
                aria-label={`Remove ${e.title} from history`}
                onClick={() => void deleteHistory(e.id)}
                className="absolute top-7 right-7 grid size-9 place-items-center rounded-full bg-ink/80 text-paper opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              >
                <CloseIcon size={16} />
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-sm text-muted">History is saved only in this browser, on this device.</p>
    </section>
  )
}

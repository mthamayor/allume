import { useNavigate } from 'react-router'
import { handOff, toolsAccepting } from '../lib/handoff'

/**
 * "Then send it to…": passes a tool's output straight into another tool that can open it.
 * Renders nothing when no other ready tool accepts the file type.
 */
export function SendTo({ file, fromToolId }: { file: File; fromToolId: string }) {
  const navigate = useNavigate()
  const targets = toolsAccepting(file, fromToolId)
  if (!targets.length) return null
  return (
    <div>
      <p className="mb-2.5 text-[13px] font-semibold text-muted">Then send it to…</p>
      <div className="flex flex-wrap gap-2">
        {targets.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              handOff(t.id, file)
              navigate(`/tools/${t.id}`)
            }}
            className="min-h-11 rounded-full border border-dashed border-edge-strong px-3.5 text-sm font-medium hover:border-soft"
          >
            + {t.name}
          </button>
        ))}
      </div>
    </div>
  )
}

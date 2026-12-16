import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { handOff, toolsAccepting } from '../lib/handoff'
import type { Tool } from '../tools/registry'
import { getCategory } from '../tools/registry'
import { categoryIcons, UploadIcon } from './icons'

/**
 * Drop a file anywhere on the page and Allume opens the tool for it (or asks which one).
 * Also exposes a plain file picker for people who don't drag and drop.
 */
export function FileDrop() {
  const navigate = useNavigate()
  const [dragging, setDragging] = useState(false)
  const [choice, setChoice] = useState<{ file: File; options: Tool[] } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const depth = useRef(0)

  const open = (file: File) => {
    const options = toolsAccepting(file)
    if (options.length === 1) {
      handOff(options[0]!.id, file)
      navigate(`/tools/${options[0]!.id}`)
    } else if (options.length > 1) {
      setChoice({ file, options })
    } else {
      const ext = /\.[^.]+$/.exec(file.name)?.[0] ?? 'that kind of'
      setMessage(`No tool opens ${ext} files yet.`)
    }
  }
  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
  })

  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth.current++
      setDragging(true)
    }
    const onLeave = () => {
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setDragging(false)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth.current = 0
      setDragging(false)
      const file = e.dataTransfer?.files[0]
      if (file) openRef.current(file)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(null), 4000)
    return () => clearTimeout(t)
  }, [message])

  return (
    <>
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[15px] text-muted hover:text-paper">
        <UploadIcon size={18} />
        <span>
          Or drop a file anywhere on this page, or{' '}
          <span className="font-semibold text-soft underline">choose one</span>
        </span>
        <input
          type="file"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) open(f)
          }}
        />
      </label>

      {dragging && (
        <div className="pointer-events-none fixed inset-4 z-40 grid place-items-center rounded-[32px] border-2 border-dashed border-paper bg-ink/85">
          <p className="display text-[clamp(40px,6vw,80px)]">Drop to open</p>
        </div>
      )}

      {choice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="choose-tool"
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md rounded-[28px] border border-edge bg-ink p-6">
            <h2 id="choose-tool" className="font-display text-2xl font-extrabold tracking-[-0.03em]">
              Open {choice.file.name} with…
            </h2>
            <ul className="mt-4 flex flex-col gap-2">
              {choice.options.map((t) => {
                const cat = getCategory(t.category)
                const Icon = categoryIcons[cat.id]
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        handOff(t.id, choice.file)
                        setChoice(null)
                        navigate(`/tools/${t.id}`)
                      }}
                      className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left hover:bg-surface"
                    >
                      <span
                        className="grid size-10 place-items-center rounded-xl"
                        style={{
                          background: `var(--color-${cat.color})`,
                          color: cat.darkText ? '#0A0A0B' : '#fff',
                        }}
                      >
                        <Icon size={20} />
                      </span>
                      <span className="font-semibold">{t.name}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <button
              type="button"
              onClick={() => setChoice(null)}
              className="mt-4 min-h-11 w-full rounded-full border border-edge-strong font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <p
        role="status"
        className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-paper px-5 py-3 text-sm font-semibold text-ink transition-opacity ${message ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        {message}
      </p>
    </>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { handOff, toolsAccepting } from '../lib/handoff'
import { classifyLink, fetchLinkedFile, LinkError, linkProblem, takeShared } from '../lib/incoming'
import type { Tool } from '../tools/registry'
import { getCategory } from '../tools/registry'
import { categoryIcons, DownloadIcon, UploadIcon } from './icons'

interface Choice {
  file: File
  options: Tool[]
  /** Offer "Save to device" too: for files that came from a link, not ones already on the device. */
  canSave: boolean
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/**
 * Brings files into Allume and opens the right tool (or asks which one). Files can be dropped anywhere on
 * the page, picked, pasted (a file or a link to one), or shared from another app once Allume is installed.
 */
export function FileDrop() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [dragging, setDragging] = useState(false)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState<string | null>(null)
  const depth = useRef(0)
  /** The toast's last text, kept while it fades out so the pill doesn't empty first. */
  const [toastText, setToastText] = useState('')
  const toast = loading ? `Downloading from ${loading}…` : message
  if (toast && toast !== toastText) setToastText(toast)

  const open = (file: File, fromLink = false) => {
    const options = toolsAccepting(file)
    if (options.length === 1 && !fromLink) {
      handOff(options[0]!.id, file)
      navigate(`/tools/${options[0]!.id}`)
    } else if (options.length || fromLink) {
      setChoice({ file, options, canSave: fromLink })
    } else {
      const ext = /\.[^.]+$/.exec(file.name)?.[0] ?? 'that kind of'
      setMessage(`No tool opens ${ext} files yet.`)
    }
  }

  const openText = async (text: string) => {
    const link = classifyLink(text)
    if (!link) return false
    if (link.kind !== 'media') {
      setMessage(linkProblem(link))
      return true
    }
    setLoading(link.url.hostname)
    try {
      open(await fetchLinkedFile(link.url), true)
    } catch (e) {
      setMessage(linkProblem(link, e instanceof LinkError ? e : undefined))
    } finally {
      setLoading(null)
    }
    return true
  }

  const handlers = useRef({ open, openText })
  useEffect(() => {
    handlers.current = { open, openText }
  })

  // Drag and drop anywhere on the page.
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
      if (file) handlers.current.open(file)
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

  // Paste a file, or a link to one. Text pasted into the search box is left alone.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = e.clipboardData?.files[0]
      if (file) {
        e.preventDefault()
        handlers.current.open(file)
        return
      }
      if (isTyping(e.target)) return
      const text = e.clipboardData?.getData('text') ?? ''
      if (classifyLink(text)) {
        e.preventDefault()
        void handlers.current.openText(text)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  // Shared from another app via the system Share menu (see public/share-target.js).
  const shared = params.has('shared')
  useEffect(() => {
    if (!shared) return
    setParams({}, { replace: true })
    void takeShared().then(async ({ file, text }) => {
      if (file) handlers.current.open(file)
      else if (!text || !(await handlers.current.openText(text))) {
        setMessage('Nothing to open was shared. Try sharing the video file itself.')
      }
    })
  }, [shared, setParams])

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(null), Math.max(4000, message.length * 60))
    return () => clearTimeout(t)
  }, [message])

  const save = (file: File) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    setChoice(null)
  }

  return (
    <>
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[15px] text-muted hover:text-paper">
        <UploadIcon size={18} />
        <span>
          Drop or paste a file or video link anywhere on this page, or{' '}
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
            <h2
              id="choose-tool"
              className="font-display text-2xl font-extrabold tracking-[-0.03em] break-words"
            >
              {choice.canSave
                ? `What should we do with ${choice.file.name}?`
                : `Open ${choice.file.name} with…`}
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
              {choice.canSave && (
                <li>
                  <button
                    type="button"
                    onClick={() => save(choice.file)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left hover:bg-surface"
                  >
                    <span className="grid size-10 place-items-center rounded-xl bg-paper text-ink">
                      <DownloadIcon size={20} />
                    </span>
                    <span className="font-semibold">Save to device</span>
                  </button>
                </li>
              )}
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
        className={`fixed bottom-6 left-1/2 z-50 w-max max-w-[min(560px,calc(100%-32px))] -translate-x-1/2 rounded-3xl bg-paper px-5 py-3 text-center text-sm font-semibold text-ink transition-opacity ${toast ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        {toast ? toast : <span aria-hidden="true">{toastText}</span>}
      </p>
    </>
  )
}

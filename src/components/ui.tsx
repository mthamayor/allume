import { useState, type DragEvent, type ReactNode } from 'react'
import { UploadIcon } from './icons'

/** Shared building blocks for tool pages, so new tools look like the existing ones. */

export function Pill({
  selected,
  onClick,
  children,
  grow = true,
  compact = false,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
  grow?: boolean
  /** Smaller text and padding on phones, so a row of longer labels stays on one line. */
  compact?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-11 rounded-full border font-semibold whitespace-nowrap ${compact ? 'px-2.5 text-[13px] sm:px-3.5 sm:text-sm' : 'px-3.5 text-sm'} ${grow ? 'flex-1' : ''} ${
        selected ? 'border-paper bg-paper text-ink' : 'border-edge-strong hover:border-soft'
      }`}
    >
      {children}
    </button>
  )
}

export function FieldLabel({
  id,
  htmlFor,
  children,
}: {
  id?: string
  htmlFor?: string
  children: ReactNode
}) {
  const cls = 'mb-2.5 block text-[13px] font-semibold text-muted'
  return htmlFor ? (
    <label htmlFor={htmlFor} id={id} className={cls}>
      {children}
    </label>
  ) : (
    <p id={id} className={cls}>
      {children}
    </p>
  )
}

export const inputClass =
  'min-h-11 min-w-0 w-full rounded-xl border border-edge bg-surface px-3.5 text-[15px] font-medium outline-none focus:border-soft'

/** The settings panel beside a tool's main area (below it on phones). */
export function SidePanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="flex flex-col gap-6 border-line p-5 md:p-7 lg:w-[380px] lg:shrink-0 lg:border-l">
      <h2 className="display text-[28px] font-extrabold tracking-[-0.03em] max-lg:sr-only">{title}</h2>
      {children}
    </aside>
  )
}

/** Big "drop a file here" area with a file picker, coloured with the tool's category. */
export function DropZone({
  title,
  hint,
  accept,
  color,
  darkText,
  onFile,
  onFiles,
  error,
}: {
  title: string
  hint: string
  accept: string
  color: string
  darkText?: boolean
  onFile?: (f: File | undefined) => void
  /** Accept several files at once (e.g. PDFs to merge). */
  onFiles?: (files: File[]) => void
  error?: string | null
}) {
  const [over, setOver] = useState(false)
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (onFiles) onFiles([...e.dataTransfer.files])
    else onFile?.(e.dataTransfer.files[0])
  }
  return (
    <div className="flex flex-1 p-4 md:p-8">
      <label
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        style={over ? { borderColor: `var(--color-${color})` } : undefined}
        className={`flex min-h-[60vh] flex-1 cursor-pointer flex-col items-center justify-center gap-5 rounded-[28px] border-2 border-dashed p-8 text-center transition-colors md:p-10 ${
          over ? 'bg-surface' : 'border-edge-strong hover:border-soft'
        }`}
      >
        <span
          className="grid size-20 place-items-center rounded-3xl"
          style={{ background: `var(--color-${color})`, color: darkText ? '#0A0A0B' : '#fff' }}
        >
          <UploadIcon size={34} />
        </span>
        <span className="display text-[clamp(40px,5vw,64px)] leading-[0.95]">{title}</span>
        <span className="max-w-md text-lg text-muted">{hint}</span>
        <span className="rounded-full bg-paper px-6 py-3.5 font-semibold text-ink">
          {onFiles ? 'Choose files' : 'Choose a file'}
        </span>
        <input
          type="file"
          accept={accept}
          multiple={Boolean(onFiles)}
          className="sr-only"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            if (onFiles) onFiles(files)
            else onFile?.(files[0])
          }}
        />
        {error && (
          <span role="alert" className="text-image">
            {error}
          </span>
        )}
      </label>
    </div>
  )
}

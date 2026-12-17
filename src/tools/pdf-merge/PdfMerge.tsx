import { useEffect, useState } from 'react'
import { ChevronDownIcon, ChevronUpIcon, CloseIcon, FileIcon } from '../../components/icons'
import { SendTo } from '../../components/SendTo'
import { DropZone, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory } from '../../lib/history'
import { mergePdfs, pageCount, pagesLabel, PdfError } from '../../lib/pdf'

const TOOL_ID = 'pdf-merge'

interface Item {
  id: string
  file: File
  pages: number | null
  error?: string
}

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

/** Combine PDFs in the order you choose. Files are read and joined on the device. */
export default function PdfMerge() {
  const [items, setItems] = useState<Item[]>(() => {
    const f = peekHandOff(TOOL_ID)
    return f ? [{ id: crypto.randomUUID(), file: f, pages: null }] : []
  })
  useEffect(() => clearHandOff(TOOL_ID), [])
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<File | null>(null)

  // Count pages for newly added files (also checks each one opens).
  const pending = items
    .filter((i) => i.pages === null && !i.error)
    .map((i) => i.id)
    .join()
  useEffect(() => {
    if (!pending) return
    let cancelled = false
    for (const item of items.filter((i) => pending.includes(i.id))) {
      void item.file
        .arrayBuffer()
        .then((b) => pageCount(b, item.file.name))
        .then(
          (pages) =>
            !cancelled && setItems((all) => all.map((i) => (i.id === item.id ? { ...i, pages } : i))),
          (e: unknown) =>
            !cancelled &&
            setItems((all) =>
              all.map((i) =>
                i.id === item.id
                  ? { ...i, error: e instanceof PdfError ? e.message : 'Couldn’t read this file.' }
                  : i,
              ),
            ),
        )
    }
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per batch of new files
  }, [pending])

  const add = (files: File[]) => {
    const pdfs = files.filter(isPdf)
    setNotice(files.length > pdfs.length ? 'Only PDF files can be merged; the others were skipped.' : null)
    setResult(null)
    setItems((all) => [...all, ...pdfs.map((file) => ({ id: crypto.randomUUID(), file, pages: null }))])
  }
  const move = (index: number, by: number) => {
    setResult(null)
    setItems((all) => {
      const next = [...all]
      const [it] = next.splice(index, 1)
      next.splice(index + by, 0, it!)
      return next
    })
  }

  const ready = items.filter((i) => !i.error)
  const totalPages = ready.reduce((n, i) => n + (i.pages ?? 0), 0)
  const canMerge = ready.length >= 2 && ready.every((i) => i.pages !== null) && !busy

  const merge = async () => {
    setBusy(true)
    setNotice(null)
    try {
      const bytes = await mergePdfs(
        await Promise.all(ready.map(async (i) => ({ bytes: await i.file.arrayBuffer(), name: i.file.name }))),
      )
      const name = `${ready[0]!.file.name.replace(/\.pdf$/i, '')}-merged.pdf`
      const file = new File([bytes], name, { type: 'application/pdf' })
      setResult(file)
      downloadBlob(file, name)
      void addHistory({
        toolId: TOOL_ID,
        title: name,
        detail: `${ready.length} files · ${pagesLabel(totalPages)}`,
        file,
        fileName: name,
      })
    } catch (e) {
      setNotice(e instanceof PdfError ? e.message : 'Merging failed. One of the files may be damaged.')
    } finally {
      setBusy(false)
    }
  }

  if (!items.length) {
    return (
      <DropZone
        title="Drop PDFs here"
        hint="Two or more, in any order: you can rearrange them next. Nothing is uploaded."
        accept="application/pdf,.pdf"
        color="pdf"
        error={notice}
        onFiles={add}
      />
    )
  }

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-col gap-3 p-4 md:p-8 lg:flex-1">
        <ol aria-label="Files to merge, in order" className="flex flex-col gap-2">
          {items.map((item, i) => (
            <li
              key={item.id}
              className="flex items-center gap-2 rounded-2xl bg-surface p-2.5 sm:gap-3 sm:p-3 sm:pl-4"
            >
              <span className="w-5 text-center font-display font-extrabold text-muted max-sm:hidden">
                {i + 1}
              </span>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-pdf text-white max-sm:hidden">
                <FileIcon size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.file.name}</span>
                <span className={`block text-[13px] ${item.error ? 'text-image' : 'truncate text-muted'}`}>
                  {item.error ??
                    `${item.pages === null ? 'Reading…' : pagesLabel(item.pages)} · ${formatBytes(item.file.size)}`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => move(i, -1)}
                disabled={i === 0}
                aria-label={`Move ${item.file.name} up`}
                className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-edge disabled:opacity-30 sm:size-10"
              >
                <ChevronUpIcon size={18} />
              </button>
              <button
                type="button"
                onClick={() => move(i, 1)}
                disabled={i === items.length - 1}
                aria-label={`Move ${item.file.name} down`}
                className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-edge disabled:opacity-30 sm:size-10"
              >
                <ChevronDownIcon size={18} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setResult(null)
                  setItems((all) => all.filter((x) => x.id !== item.id))
                }}
                aria-label={`Remove ${item.file.name}`}
                className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-edge sm:size-10"
              >
                <CloseIcon size={16} />
              </button>
            </li>
          ))}
        </ol>
        <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-edge-strong text-sm font-semibold hover:border-soft">
          + Add more PDFs
          <input
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="sr-only"
            onChange={(e) => {
              add([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        </label>
      </div>

      <SidePanel title="Merge">
        <p className="text-soft">
          {ready.length} file{ready.length === 1 ? '' : 's'} · {pagesLabel(totalPages)}, joined top to bottom.
        </p>
        {ready.length < 2 && <p className="text-[13px] text-muted">Add at least one more PDF to merge.</p>}
        <button
          type="button"
          onClick={merge}
          disabled={!canMerge}
          className="min-h-14 rounded-full bg-pdf font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Merging…' : `Merge ${ready.length} PDFs`}
        </button>
        {notice && (
          <p role="alert" className="text-sm text-image">
            {notice}
          </p>
        )}
        {result && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-maps" role="status">
              Done: {result.name} ({formatBytes(result.size)}) was downloaded.
            </p>
            <button
              type="button"
              onClick={() => downloadBlob(result, result.name)}
              className="min-h-11 self-start rounded-full border border-edge-strong px-4 text-sm font-semibold"
            >
              Download again
            </button>
            <SendTo file={result} fromToolId={TOOL_ID} />
          </div>
        )}
        <p className="mt-auto text-[13px] text-muted">Runs on your device. Your files are never uploaded.</p>
      </SidePanel>
    </div>
  )
}

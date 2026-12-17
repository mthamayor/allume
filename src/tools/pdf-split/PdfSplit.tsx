import { zipSync } from 'fflate'
import { useEffect, useState } from 'react'
import { SendTo } from '../../components/SendTo'
import { DropZone, FieldLabel, inputClass, Pill, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory } from '../../lib/history'
import { chunkPages, pageCount, pagesLabel, parsePageList, PdfError, splitPdf } from '../../lib/pdf'

const TOOL_ID = 'pdf-split'
type Mode = 'pick' | 'each' | 'chunks'

/** Pull pages out of a PDF, or split it into single pages or chunks (downloaded as a zip). */
export default function PdfSplit() {
  const [file, setFile] = useState<File | null>(() => peekHandOff(TOOL_ID))
  useEffect(() => clearHandOff(TOOL_ID), [])
  const [pages, setPages] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('pick')
  const [list, setList] = useState('')
  const [chunk, setChunk] = useState('2')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<File | null>(null)

  useEffect(() => {
    if (!file) return
    let cancelled = false
    void file
      .arrayBuffer()
      .then((b) => pageCount(b, file.name))
      .then(
        (n) => {
          if (cancelled) return
          setPages(n)
          setList(n > 1 ? `1-${Math.min(n, 3)}` : '1')
        },
        (e: unknown) => {
          if (cancelled) return
          setFile(null)
          setError(e instanceof PdfError ? e.message : 'That file couldn’t be opened.')
        },
      )
    return () => {
      cancelled = true
    }
  }, [file])

  const base = file?.name.replace(/\.pdf$/i, '') ?? 'document'
  const parsed = pages ? parsePageList(list, pages) : null
  const chunkSize = Math.max(1, Math.floor(Number(chunk) || 0))
  const groups: number[][] | null = !pages
    ? null
    : mode === 'pick'
      ? parsed && 'pages' in parsed
        ? [parsed.pages]
        : null
      : chunkPages(pages, mode === 'each' ? 1 : chunkSize)

  const run = async () => {
    if (!file || !groups) return
    setBusy(true)
    setError(null)
    try {
      const parts = await splitPdf(await file.arrayBuffer(), groups)
      const label = (g: number[]) => (g.length === 1 ? `p${g[0]}` : `p${g[0]}-${g.at(-1)}`)
      let out: File
      if (parts.length === 1) {
        out = new File([parts[0]!], `${base}-${mode === 'pick' ? 'pages' : label(groups[0]!)}.pdf`, {
          type: 'application/pdf',
        })
      } else {
        const zip = zipSync(
          Object.fromEntries(parts.map((p, i) => [`${base}-${label(groups[i]!)}.pdf`, p])),
          {
            level: 0, // PDFs are already compressed
          },
        )
        out = new File([zip as Uint8Array<ArrayBuffer>], `${base}-split.zip`, { type: 'application/zip' })
      }
      setResult(out)
      downloadBlob(out, out.name)
      void addHistory({
        toolId: TOOL_ID,
        title: out.name,
        detail: parts.length === 1 ? pagesLabel(groups[0]!.length) : `${parts.length} PDFs in a zip`,
        file: out,
        fileName: out.name,
      })
    } catch (e) {
      setError(e instanceof PdfError ? e.message : 'Splitting failed. The file may be damaged.')
    } finally {
      setBusy(false)
    }
  }

  if (!file || pages === null) {
    return (
      <DropZone
        title="Drop a PDF here"
        hint="Pick the pages you want, or split it into single pages. Nothing is uploaded."
        accept="application/pdf,.pdf"
        color="pdf"
        error={error}
        onFile={(f) => {
          if (!f) return
          setError(null)
          setResult(null)
          setFile(f)
        }}
      />
    )
  }

  const count = groups?.length ?? 0
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-col items-center justify-center gap-2 px-6 pt-8 pb-2 text-center md:p-8 lg:flex-1 lg:gap-3">
        <span className="grid size-14 place-items-center rounded-2xl bg-pdf font-display text-lg font-extrabold text-white lg:size-20 lg:rounded-3xl lg:text-2xl">
          PDF
        </span>
        <p className="max-w-full truncate text-lg font-semibold">{file.name}</p>
        <p className="text-muted">
          {pagesLabel(pages)} · {formatBytes(file.size)}
        </p>
      </div>

      <SidePanel title="Split">
        <div className="flex gap-2" role="group" aria-label="How to split">
          <Pill compact selected={mode === 'pick'} onClick={() => setMode('pick')}>
            Pick pages
          </Pill>
          <Pill compact selected={mode === 'each'} onClick={() => setMode('each')}>
            Every page
          </Pill>
          <Pill compact selected={mode === 'chunks'} onClick={() => setMode('chunks')}>
            Every N pages
          </Pill>
        </div>

        {mode === 'pick' && (
          <div>
            <FieldLabel htmlFor="pages">Pages to keep</FieldLabel>
            <input
              id="pages"
              value={list}
              onChange={(e) => setList(e.target.value)}
              placeholder="e.g. 1-3, 5, 8-"
              className={inputClass}
            />
            <p className={`mt-2 text-[13px] ${parsed && 'error' in parsed ? 'text-image' : 'text-muted'}`}>
              {parsed && 'error' in parsed
                ? parsed.error
                : `${pagesLabel(groups?.[0]?.length ?? 0)} into one PDF, in the order typed. “8-” means 8 to the end.`}
            </p>
          </div>
        )}
        {mode === 'chunks' && (
          <div>
            <FieldLabel htmlFor="chunk">Pages per file</FieldLabel>
            <input
              id="chunk"
              inputMode="numeric"
              value={chunk}
              onChange={(e) => setChunk(e.target.value)}
              className={inputClass}
            />
          </div>
        )}
        {mode !== 'pick' && (
          <p className="text-[13px] text-muted">
            {count} PDF{count === 1 ? '' : 's'}
            {count > 1 ? ', downloaded together as a zip.' : '.'}
          </p>
        )}

        <button
          type="button"
          onClick={run}
          disabled={!groups || busy}
          className="min-h-14 rounded-full bg-pdf font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Splitting…' : count > 1 ? `Split into ${count} PDFs` : 'Make PDF'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-image">
            {error}
          </p>
        )}
        {result && (
          <div className="flex flex-col gap-4">
            <p role="status" className="text-sm text-maps">
              Done: {result.name} ({formatBytes(result.size)}) was downloaded.
            </p>
            {result.type === 'application/pdf' && <SendTo file={result} fromToolId={TOOL_ID} />}
          </div>
        )}
        <div className="mt-auto flex flex-col gap-2 text-[13px] text-muted">
          <button
            type="button"
            onClick={() => {
              setFile(null)
              setPages(null)
              setResult(null)
            }}
            className="self-start font-semibold text-soft hover:underline"
          >
            Choose a different PDF
          </button>
          <span>Runs on your device. Your file is never uploaded.</span>
        </div>
      </SidePanel>
    </div>
  )
}

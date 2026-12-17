import { useEffect, useMemo, useRef, useState } from 'react'
import { Pill } from '../../components/ui'
import { copyText, downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { formatJson, type Indent } from './json'

const TOOL_ID = 'json-format'
const INDENTS: { id: Indent | 'minify'; label: string }[] = [
  { id: '2', label: '2 spaces' },
  { id: '4', label: '4 spaces' },
  { id: 'tab', label: 'Tabs' },
  { id: 'minify', label: 'Minify' },
]

/**
 * Pretty-print, minify and check JSON. Deliberately not saved to history: JSON often holds API keys and
 * personal data, so it lives only in this tab.
 */
export default function JsonFormat() {
  const [input, setInput] = useState('')
  const [indent, setIndent] = useState<Indent | 'minify'>('2')
  const [sortKeys, setSortKeys] = useState(false)
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [fileName, setFileName] = useState('formatted.json')

  // A .json file handed over from the home page (or another tool).
  useEffect(() => {
    const file = peekHandOff(TOOL_ID)
    clearHandOff(TOOL_ID)
    if (!file) return
    void file.text().then((t) => {
      setInput(t)
      setFileName(file.name)
    })
  }, [])

  // Format live, but give fast typists a moment.
  const [debounced, setDebounced] = useState(input)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(input), input.length > 200_000 ? 400 : 120)
    return () => clearTimeout(t)
  }, [input])
  const result = useMemo(() => formatJson(debounced, { indent, sortKeys }), [debounced, indent, sortKeys])
  const empty = !debounced.trim()

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(t)
  }, [copied])

  const goToError = () => {
    if (result.ok || !inputRef.current) return
    const lines = input.split('\n')
    const offset = lines.slice(0, result.line - 1).reduce((n, l) => n + l.length + 1, 0) + result.column - 1
    const el = inputRef.current
    el.focus()
    el.setSelectionRange(offset, Math.min(offset + 1, input.length))
    // Scroll the line into view (roughly: line height × line number).
    el.scrollTop = Math.max(0, (result.line - 3) * 22)
  }

  const openFile = async (f: File | undefined) => {
    if (!f) return
    setInput(await f.text())
    setFileName(f.name)
  }

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-1 gap-2 max-sm:w-full" role="group" aria-label="Indentation">
          {INDENTS.map((i) => (
            <Pill key={i.id} compact selected={indent === i.id} onClick={() => setIndent(i.id)}>
              {i.label}
            </Pill>
          ))}
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 px-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={sortKeys}
            onChange={(e) => setSortKeys(e.target.checked)}
            className="size-5 accent-[var(--color-text)]"
          />
          Sort keys A–Z
        </label>
      </div>

      <div className="grid flex-1 gap-4 lg:grid-cols-2">
        <section className="flex min-h-[38vh] flex-col overflow-hidden rounded-[22px] border border-edge bg-surface">
          <div className="flex min-h-12 items-center gap-2 border-b border-edge px-4">
            <label htmlFor="json-in" className="text-sm font-semibold">
              Your JSON
            </label>
            <div className="flex-1" />
            <label className="cursor-pointer text-sm font-semibold text-soft hover:text-paper">
              Open file
              <input
                type="file"
                accept=".json,application/json,text/plain"
                className="sr-only"
                onChange={(e) => void openFile(e.target.files?.[0])}
              />
            </label>
            {input && (
              <button
                type="button"
                onClick={() => setInput('')}
                className="text-sm font-semibold text-soft hover:text-paper"
              >
                Clear
              </button>
            )}
          </div>
          <textarea
            id="json-in"
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={'Paste JSON here, e.g. {"name": "Allume", "tools": 12}'}
            className="flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-[22px] outline-none placeholder:text-muted"
          />
        </section>

        <section className="flex min-h-[38vh] flex-col overflow-hidden rounded-[22px] border border-edge bg-surface">
          <div className="flex min-h-12 items-center gap-3 border-b border-edge px-4">
            <h2 className="text-sm font-semibold">Result</h2>
            {result.ok && (
              <span className="truncate text-[13px] text-muted">
                {result.stats.keys} keys · depth {result.stats.depth} ·{' '}
                {formatBytes(new Blob([result.output]).size)}
              </span>
            )}
            <div className="flex-1" />
            <button
              type="button"
              disabled={!result.ok}
              onClick={async () => result.ok && setCopied(await copyText(result.output))}
              className="text-sm font-semibold text-soft hover:text-paper disabled:opacity-40"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              disabled={!result.ok}
              onClick={() =>
                result.ok && downloadBlob(new Blob([result.output], { type: 'application/json' }), fileName)
              }
              className="text-sm font-semibold text-soft hover:text-paper disabled:opacity-40"
            >
              Download
            </button>
          </div>
          {result.ok ? (
            <pre className="flex-1 overflow-auto p-4 font-mono text-[13px] leading-[22px] whitespace-pre">
              {result.output}
            </pre>
          ) : (
            <div className="flex flex-1 flex-col items-start gap-3 p-5" aria-live="polite">
              {empty ? (
                <p className="text-muted">
                  The formatted JSON will appear here. Nothing you paste leaves this tab.
                </p>
              ) : (
                <>
                  <p role="alert" className="font-semibold text-text">
                    Line {result.line}, column {result.column}: {result.message}
                  </p>
                  <button
                    type="button"
                    onClick={goToError}
                    className="min-h-10 rounded-full border border-edge-strong px-4 text-sm font-semibold"
                  >
                    Show me
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

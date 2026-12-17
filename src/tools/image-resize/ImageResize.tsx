import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { SendTo } from '../../components/SendTo'
import { DropZone, FieldLabel, inputClass, Pill, SidePanel } from '../../components/ui'
import { formatBytes, downloadBlob } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory, getHistory } from '../../lib/history'
import { downscaleSteps, fitSize, FORMATS, outputName, type OutputFormat } from './resize'

const TOOL_ID = 'image-resize'
const PERCENTS = [25, 50, 75, 100]

type Source = { file: File; bitmap: ImageBitmap; url: string }
type Result = { blob: Blob; url: string; width: number; height: number }

/** Which output format to start with: keep PNG/WebP as they are, everything else becomes JPG. */
function defaultFormat(type: string): OutputFormat {
  return type === 'image/png' || type === 'image/webp' ? type : 'image/jpeg'
}

export default function ImageResize() {
  const [file, setFile] = useState<File | null>(() => peekHandOff(TOOL_ID))
  useEffect(() => clearHandOff(TOOL_ID), [])
  const [source, setSource] = useState<Source | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [sizeMode, setSizeMode] = useState<'percent' | 'pixels'>('percent')
  const [percent, setPercent] = useState(50)
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [lock, setLock] = useState(true)
  const [format, setFormat] = useState<OutputFormat>('image/jpeg')
  const [quality, setQuality] = useState(85)
  const [result, setResult] = useState<Result | null>(null)
  const [working, setWorking] = useState(false)
  const savedFor = useRef<Blob | null>(null)

  const [params, setParams] = useSearchParams()
  const historyId = params.get('history')
  const [restored, setRestored] = useState<{ blob: Blob; url: string; name: string } | 'missing' | null>(null)
  useEffect(() => {
    if (!historyId) return
    let url = ''
    void getHistory(historyId).then((entry) => {
      if (!entry?.file) return setRestored('missing')
      url = URL.createObjectURL(entry.file)
      setRestored({ blob: entry.file, url, name: entry.fileName ?? entry.title })
    })
    return () => URL.revokeObjectURL(url)
  }, [historyId])

  // Decode the picked image (respecting the photo's rotation from the camera).
  useEffect(() => {
    if (!file) return
    let cancelled = false
    const url = URL.createObjectURL(file)
    createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((bitmap) => {
        if (cancelled) return bitmap.close()
        setSource({ file, bitmap, url })
        setFormat(defaultFormat(file.type))
        setWidth(String(Math.round(bitmap.width / 2)))
        setHeight(String(Math.round(bitmap.height / 2)))
        setError(null)
      })
      .catch(() => {
        if (cancelled) return
        setFile(null)
        setError(
          /heic|heif/i.test(file.type + file.name)
            ? 'This browser can’t open HEIC photos. Convert it with HEIC → JPG first, then resize it here.'
            : 'That file couldn’t be opened as an image.',
        )
      })
    return () => {
      cancelled = true
      URL.revokeObjectURL(url)
    }
  }, [file])

  const target = useMemo(() => {
    if (!source) return null
    const src = { width: source.bitmap.width, height: source.bitmap.height }
    if (sizeMode === 'percent') return fitSize(src, { width: (src.width * percent) / 100 }, true)
    const w = Number(width) || undefined
    const h = Number(height) || undefined
    return fitSize(src, { width: w, height: lock ? undefined : h }, lock || !h)
  }, [source, sizeMode, percent, width, height, lock])

  const fmt = FORMATS.find((f) => f.id === format)!

  // Render the result (debounced, so dragging the quality slider stays smooth).
  useEffect(() => {
    if (!source || !target) return
    let cancelled = false
    const t = setTimeout(async () => {
      setWorking(true)
      const blob = await render(source.bitmap, target, format, quality / 100)
      if (cancelled || !blob) return
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url)
        return { blob, url: URL.createObjectURL(blob), ...target }
      })
      setWorking(false)
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [source, target, format, quality])

  const outFile =
    result && source
      ? new File([result.blob], outputName(source.file.name, result, fmt.ext), { type: format })
      : null

  const download = () => {
    if (!outFile || !result) return
    downloadBlob(outFile, outFile.name)
    if (savedFor.current === result.blob) return
    savedFor.current = result.blob
    void addHistory({
      toolId: TOOL_ID,
      title: outFile.name,
      detail: `${result.width} × ${result.height} · ${formatBytes(result.blob.size)}`,
      thumb: thumbnail(source!.bitmap),
      file: outFile,
      fileName: outFile.name,
    })
  }

  const reset = () => {
    source?.bitmap.close()
    setSource(null)
    setFile(null)
    setResult(null)
    setRestored(null)
    if (historyId) setParams({}, { replace: true })
  }

  if (restored) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
        {restored === 'missing' ? (
          <p className="text-muted">This image is no longer in your history.</p>
        ) : (
          <>
            <p className="text-[13px] font-semibold text-image">From your history</p>
            <img src={restored.url} alt="" className="max-h-[50vh] max-w-full rounded-2xl" />
            <p className="font-semibold">{restored.name}</p>
            <button
              type="button"
              onClick={() => downloadBlob(restored.blob, restored.name)}
              className="min-h-12 rounded-full bg-image px-6 font-semibold text-ink"
            >
              Download again
            </button>
          </>
        )}
        <button type="button" onClick={reset} className="min-h-11 font-semibold text-soft underline">
          Resize another image
        </button>
      </div>
    )
  }

  if (!source) {
    return (
      <DropZone
        title="Drop an image here"
        hint="JPG, PNG, WebP and more. It stays on your device: nothing is uploaded."
        accept="image/*"
        color="image"
        darkText
        error={error}
        onFile={(f) => f && setFile(f)}
      />
    )
  }

  const src = source.bitmap
  const change = result ? Math.round((1 - result.blob.size / source.file.size) * 100) : 0

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:p-8">
        <div className="relative grid flex-1 place-items-center overflow-hidden rounded-[28px] bg-[repeating-conic-gradient(#1c1c1f_0_25%,#141416_0_50%)] bg-[length:24px_24px] p-4 max-lg:min-h-[40vh]">
          {result && (
            <img
              src={result.url}
              alt={`Resized image, ${result.width} by ${result.height} pixels`}
              className="max-h-[60vh] max-w-full object-contain"
            />
          )}
          {working && (
            <span className="absolute top-3 right-3 rounded-full bg-ink px-3 py-1 text-xs text-muted">
              Updating…
            </span>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-surface p-4">
            <dt className="text-[13px] text-muted">Original</dt>
            <dd className="mt-1 font-semibold">
              {src.width} × {src.height} · {formatBytes(source.file.size)}
            </dd>
          </div>
          <div className="rounded-2xl bg-surface p-4">
            <dt className="text-[13px] text-muted">New</dt>
            <dd className="mt-1 font-semibold" aria-live="polite">
              {result ? (
                <>
                  {result.width} × {result.height} · {formatBytes(result.blob.size)}
                  {change !== 0 && (
                    <span className={change > 0 ? 'text-maps' : 'text-image'}>
                      {' '}
                      ({change > 0 ? `−${change}` : `+${-change}`}%)
                    </span>
                  )}
                </>
              ) : (
                '…'
              )}
            </dd>
          </div>
        </dl>
      </div>

      <SidePanel title="Resize">
        <div>
          <FieldLabel id="size-mode">Size</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="size-mode">
            <Pill selected={sizeMode === 'percent'} onClick={() => setSizeMode('percent')}>
              Percentage
            </Pill>
            <Pill selected={sizeMode === 'pixels'} onClick={() => setSizeMode('pixels')}>
              Pixels
            </Pill>
          </div>
        </div>

        {sizeMode === 'percent' ? (
          <div className="flex gap-2" role="group" aria-label="Scale">
            {PERCENTS.map((p) => (
              <Pill key={p} selected={percent === p} onClick={() => setPercent(p)}>
                {p}%
              </Pill>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <FieldLabel htmlFor="w">Width</FieldLabel>
                <input
                  id="w"
                  inputMode="numeric"
                  value={width}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '')
                    setWidth(v)
                    if (lock && v) setHeight(String(Math.round((Number(v) * src.height) / src.width)))
                  }}
                  className={inputClass}
                />
              </div>
              <span className="pb-3 text-muted">×</span>
              <div className="flex-1">
                <FieldLabel htmlFor="h">Height</FieldLabel>
                <input
                  id="h"
                  inputMode="numeric"
                  value={height}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '')
                    setHeight(v)
                    if (lock && v) setWidth(String(Math.round((Number(v) * src.width) / src.height)))
                  }}
                  className={inputClass}
                />
              </div>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={lock}
                onChange={(e) => setLock(e.target.checked)}
                className="size-5 accent-[var(--color-image)]"
              />
              Keep proportions
            </label>
          </div>
        )}

        <div>
          <FieldLabel id="format">Format</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="format">
            {FORMATS.map((f) => (
              <Pill key={f.id} selected={format === f.id} onClick={() => setFormat(f.id)}>
                {f.label}
              </Pill>
            ))}
          </div>
          {format === 'image/jpeg' && source.file.type === 'image/png' && (
            <p className="mt-2 text-[13px] text-muted">
              JPG has no transparency: see-through areas become white.
            </p>
          )}
        </div>

        {fmt.lossy && (
          <div>
            <div className="flex justify-between">
              <FieldLabel htmlFor="quality">Quality</FieldLabel>
              <span className="text-[13px] font-semibold">{quality}</span>
            </div>
            <input
              id="quality"
              type="range"
              min={40}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full accent-[var(--color-image)]"
            />
            <p className="mt-1 text-[13px] text-muted">
              Lower is smaller. 80–90 looks the same to most people.
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={download}
          disabled={!result || working}
          className="min-h-14 rounded-full bg-image font-semibold text-ink disabled:opacity-50"
        >
          Download {fmt.label}
          {result ? ` · ${formatBytes(result.blob.size)}` : ''}
        </button>

        {outFile && <SendTo file={outFile} fromToolId={TOOL_ID} />}

        <div className="mt-auto flex flex-col gap-2 text-[13px] text-muted">
          <button
            type="button"
            onClick={reset}
            className="self-start font-semibold text-soft hover:underline"
          >
            Choose a different image
          </button>
          <span>Runs on your device. Your image is never uploaded.</span>
        </div>
      </SidePanel>
    </div>
  )
}

/** Draws the image at the new size, halving step by step when shrinking a lot, and encodes it. */
async function render(
  bitmap: ImageBitmap,
  size: { width: number; height: number },
  format: OutputFormat,
  quality: number,
): Promise<Blob | null> {
  let current: CanvasImageSource = bitmap
  let canvas: HTMLCanvasElement | null = null
  for (const step of downscaleSteps({ width: bitmap.width, height: bitmap.height }, size)) {
    const next = document.createElement('canvas')
    next.width = step.width
    next.height = step.height
    const ctx = next.getContext('2d')!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    if (format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff' // JPG has no transparency
      ctx.fillRect(0, 0, step.width, step.height)
    }
    ctx.drawImage(current, 0, 0, step.width, step.height)
    current = next
    canvas = next
  }
  return new Promise((resolve) => canvas!.toBlob(resolve, format, quality))
}

/** Small preview for the history card. */
function thumbnail(bitmap: ImageBitmap): string {
  const c = document.createElement('canvas')
  const scale = 240 / Math.max(bitmap.width, bitmap.height)
  c.width = Math.max(1, Math.round(bitmap.width * scale))
  c.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.7)
}

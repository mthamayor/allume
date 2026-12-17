import { zipSync } from 'fflate'
import { useEffect, useRef, useState } from 'react'
import { SendTo } from '../../components/SendTo'
import { DropZone, FieldLabel, Pill, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory } from '../../lib/history'

const TOOL_ID = 'heic-to-jpg'
type Format = 'image/jpeg' | 'image/png'

interface Item {
  id: string
  file: File
  status: 'waiting' | 'working' | 'done' | 'error'
  out?: File
  error?: string
}

const isHeic = (f: File) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)

/**
 * Decodes a HEIC photo. Safari (iPhone, iPad, Mac) can do it natively; elsewhere the libheif-based decoder
 * (~3 MB) is downloaded on first use only.
 */
async function decode(file: File, onEngine: () => void): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    onEngine()
    const { heicTo } = await import('heic-to')
    return heicTo({ blob: file, type: 'bitmap', options: { imageOrientation: 'from-image' } })
  }
}

async function encode(bitmap: ImageBitmap, format: Format, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), format, quality),
  )
}

/** Convert iPhone photos (HEIC) to JPG or PNG, one or many at a time. */
export default function HeicToJpg() {
  const [items, setItems] = useState<Item[]>(() => {
    const f = peekHandOff(TOOL_ID)
    return f ? [{ id: crypto.randomUUID(), file: f, status: 'waiting' }] : []
  })
  useEffect(() => clearHandOff(TOOL_ID), [])
  const [format, setFormat] = useState<Format>('image/jpeg')
  const [notice, setNotice] = useState<string | null>(null)
  const [loadingEngine, setLoadingEngine] = useState(false)
  const running = useRef(false)

  // Convert waiting files one at a time (each photo can use a lot of memory).
  const next = items.find((i) => i.status === 'waiting')
  useEffect(() => {
    if (!next || running.current) return
    running.current = true
    const item = next
    void (async () => {
      setItems((all) => all.map((i) => (i.id === item.id ? { ...i, status: 'working' } : i)))
      try {
        const bitmap = await decode(item.file, () => setLoadingEngine(true))
        setLoadingEngine(false)
        const blob = await encode(bitmap, format, 0.92)
        const ext = format === 'image/jpeg' ? 'jpg' : 'png'
        const out = new File([blob], `${item.file.name.replace(/\.[^.]+$/, '')}.${ext}`, { type: format })
        setItems((all) => all.map((i) => (i.id === item.id ? { ...i, status: 'done', out } : i)))
      } catch {
        setLoadingEngine(false)
        setItems((all) =>
          all.map((i) =>
            i.id === item.id
              ? { ...i, status: 'error', error: 'Couldn’t convert this photo. It may be damaged.' }
              : i,
          ),
        )
      } finally {
        running.current = false
      }
    })()
  }, [next, format])

  const add = (files: File[]) => {
    const heics = files.filter(isHeic)
    setNotice(
      files.length > heics.length
        ? heics.length
          ? 'Some files weren’t HEIC photos and were skipped.'
          : 'Those aren’t HEIC photos. For JPG or PNG, use Resize image to change the format.'
        : null,
    )
    setItems((all) => [
      ...all,
      ...heics.map((file) => ({ id: crypto.randomUUID(), file, status: 'waiting' as const })),
    ])
  }

  const done = items.filter((i) => i.status === 'done' && i.out)
  const busy = items.some((i) => i.status === 'waiting' || i.status === 'working')

  const downloadAll = async () => {
    if (done.length === 1) {
      const out = done[0]!.out!
      downloadBlob(out, out.name)
      void addHistory({
        toolId: TOOL_ID,
        title: out.name,
        detail: formatBytes(out.size),
        file: out,
        fileName: out.name,
      })
      return
    }
    const files = await Promise.all(
      done.map(async (i) => [i.out!.name, new Uint8Array(await i.out!.arrayBuffer())] as const),
    )
    const zip = zipSync(Object.fromEntries(files), { level: 0 })
    const out = new File([zip as Uint8Array<ArrayBuffer>], 'photos.zip', { type: 'application/zip' })
    downloadBlob(out, out.name)
    void addHistory({
      toolId: TOOL_ID,
      title: out.name,
      detail: `${done.length} photos · ${formatBytes(out.size)}`,
      file: out,
      fileName: out.name,
    })
  }

  if (!items.length) {
    return (
      <DropZone
        title="Drop iPhone photos here"
        hint="HEIC photos, one or many. They’re converted on your device: nothing is uploaded."
        accept="image/heic,image/heif,.heic,.heif"
        color="image"
        darkText
        error={notice}
        onFiles={add}
      />
    )
  }

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-col gap-3 p-4 md:p-8 lg:flex-1">
        {loadingEngine && (
          <p role="status" className="rounded-2xl bg-surface px-4 py-3 text-sm text-soft">
            Downloading the HEIC decoder (about 3 MB, first time only)…
          </p>
        )}
        <ul aria-label="Photos" className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 rounded-2xl bg-surface p-3">
              {item.out ? (
                <Thumb file={item.out} />
              ) : (
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-edge text-[11px] font-bold text-muted">
                  HEIC
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{item.out?.name ?? item.file.name}</span>
                <span
                  className={`block text-[13px] ${item.status === 'error' ? 'text-image' : 'text-muted'}`}
                >
                  {item.status === 'done'
                    ? `${formatBytes(item.file.size)} → ${formatBytes(item.out!.size)}`
                    : item.status === 'error'
                      ? item.error
                      : item.status === 'working'
                        ? 'Converting…'
                        : 'Waiting…'}
                </span>
              </span>
              {item.out && (
                <button
                  type="button"
                  onClick={() => downloadBlob(item.out!, item.out!.name)}
                  className="min-h-10 rounded-full border border-edge-strong px-3.5 text-sm font-semibold"
                  aria-label={`Download ${item.out.name}`}
                >
                  Save
                </button>
              )}
            </li>
          ))}
        </ul>
        <label className="flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-edge-strong text-sm font-semibold hover:border-soft">
          + Add more photos
          <input
            type="file"
            accept="image/heic,image/heif,.heic,.heif"
            multiple
            className="sr-only"
            onChange={(e) => {
              add([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        </label>
        {notice && (
          <p role="alert" className="text-sm text-image">
            {notice}
          </p>
        )}
      </div>

      <SidePanel title="Convert">
        <div>
          <FieldLabel id="fmt">Convert to</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="fmt">
            <Pill selected={format === 'image/jpeg'} onClick={() => setFormat('image/jpeg')}>
              JPG
            </Pill>
            <Pill selected={format === 'image/png'} onClick={() => setFormat('image/png')}>
              PNG
            </Pill>
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {format === 'image/jpeg' ? 'Works everywhere, small files.' : 'Lossless, but much bigger files.'}{' '}
            Applies to photos added from now on.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadAll}
          disabled={!done.length || busy}
          className="min-h-14 rounded-full bg-image font-semibold text-ink disabled:opacity-50"
        >
          {busy ? 'Converting…' : done.length > 1 ? `Download all ${done.length} (zip)` : 'Download'}
        </button>
        {done.length === 1 && !busy && <SendTo file={done[0]!.out!} fromToolId={TOOL_ID} />}
        <p className="mt-auto text-[13px] text-muted">
          Converted on your device. Photos keep their rotation; location and camera details are not copied
          over.
        </p>
      </SidePanel>
    </div>
  )
}

function Thumb({ file }: { file: File }) {
  const [url] = useState(() => URL.createObjectURL(file))
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return <img src={url} alt="" className="size-12 shrink-0 rounded-xl object-cover" />
}

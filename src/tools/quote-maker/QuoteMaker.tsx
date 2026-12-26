import { zipSync } from 'fflate'
import { useState } from 'react'
import { ChevronDownIcon, ChevronUpIcon } from '../../components/icons'
import { FieldLabel, inputClass, Pill, SidePanel } from '../../components/ui'
import { downloadBlob, formatBytes } from '../../lib/format'
import { exportPage, preparePhoto, type ImageFormat } from './draw'
import { FONTS, type FontId } from './fonts'
import { LivePreview } from './LivePreview'
import { PageCanvas } from './PageCanvas'
import {
  fileBase,
  filledPages,
  lookOf,
  MAX_PAGES,
  MOTIONS,
  moveItem,
  newPage,
  SIZES,
  type QuotePage,
  type QuoteProject,
  type SizeId,
  type TextSize,
} from './quote'
import { getTemplate, TEMPLATES } from './templates'
import { canShareFiles, shareFiles } from './share'
import { VideoPanel } from './VideoPanel'
import { useSavedProject } from './useSavedProject'

const SAMPLES = new Map(
  TEMPLATES.map((t) => [
    t.id,
    { ...newPage({ template: t.id, font: t.font, align: t.align, textSize: 'large' }), text: 'Aa' },
  ]),
)

const STYLE_GROUPS = [
  { name: 'Living', note: 'move in the preview and in videos', templates: TEMPLATES.filter((t) => t.scene) },
  { name: 'Simple', note: 'still artwork', templates: TEMPLATES.filter((t) => !t.scene) },
]

/** Turn quotes into pictures: several pages, each with its own look, drawn entirely on the device. */
export default function QuoteMaker() {
  const { project, change, startNew, missing } = useSavedProject()
  if (!project) return <p className="p-8 text-muted">Opening your quotes…</p>
  return <Editor project={project} change={change} startNew={startNew} missing={missing} />
}

function Editor({
  project,
  change,
  startNew,
  missing,
}: {
  project: QuoteProject
  change: (p: QuoteProject) => void
  startNew: () => void
  missing: boolean
}) {
  const [currentId, setCurrentId] = useState(project.pages[0]!.id)
  const [output, setOutput] = useState<'pictures' | 'video'>(project.music ? 'video' : 'pictures')
  const [making, setMaking] = useState(false)
  /** Goes up each time the words should arrive again in the preview. */
  const [replay, setReplay] = useState(0)
  const [format, setFormat] = useState<ImageFormat>('png')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fits, setFits] = useState(true)
  /** Pictures already made for sharing, still matching this project. */
  const [ready, setReady] = useState<{ project: QuoteProject; format: ImageFormat; files: File[] } | null>(
    null,
  )
  const [deleted, setDeleted] = useState<{ page: QuotePage; index: number } | null>(null)

  const { pages, size } = project
  const found = pages.findIndex((p) => p.id === currentId)
  const index = found < 0 ? 0 : found
  const page = pages[index]!
  const template = getTemplate(page.template)
  const filled = filledPages(project)

  const update = (next: Partial<QuoteProject>) => {
    setDone(null)
    setError(null)
    setDeleted(null)
    change({ ...project, ...next })
  }
  const edit = (next: Partial<QuotePage>) =>
    update({ pages: pages.map((p) => (p.id === page.id ? { ...p, ...next } : p)) })
  const insert = (p: QuotePage) => {
    update({ pages: [...pages.slice(0, index + 1), p, ...pages.slice(index + 1)] })
    setCurrentId(p.id)
  }
  const remove = () => {
    const left = pages.filter((p) => p.id !== page.id)
    const next = left.length ? left : [newPage(lookOf(page))]
    update({ pages: next })
    setCurrentId(next[Math.min(index, next.length - 1)]!.id)
    if (page.text.trim() || page.photo) setDeleted({ page, index })
  }
  const undoDelete = () => {
    if (!deleted) return
    // Deleting the only page leaves a blank one in its place: swap that back out.
    const rest = pages.length === 1 && !filled.length ? [] : pages
    update({ pages: [...rest.slice(0, deleted.index), deleted.page, ...rest.slice(deleted.index)] })
    setCurrentId(deleted.page.id)
  }

  const addPhoto = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      edit({ photo: await preparePhoto(file) })
    } catch {
      setError('That picture couldn’t be opened. If it’s an iPhone HEIC photo, use HEIC → JPG first.')
    }
  }

  const makePictures = async (which: QuotePage[]) => {
    const files: File[] = []
    // One at a time: phones have little memory for several full-size canvases.
    for (const [i, p] of which.entries()) {
      const blob = await exportPage(p, size, format)
      const number = which.length > 1 ? `${String(i + 1).padStart(2, '0')}-` : ''
      files.push(new File([blob], `${number}${fileBase(p.text)}.${format}`, { type: blob.type }))
    }
    return files
  }

  const start = async (job: () => Promise<void>) => {
    setBusy(true)
    setDone(null)
    setError(null)
    try {
      await job()
    } catch (e) {
      console.error(e)
      setError('The pictures couldn’t be made. Try fewer pages, or close other tabs to free up memory.')
    } finally {
      setBusy(false)
    }
  }

  const download = (which: QuotePage[]) =>
    start(async () => {
      const files = await makePictures(which)
      let file = files[0]!
      if (files.length > 1) {
        const entries: Record<string, Uint8Array> = {}
        for (const f of files) entries[f.name] = new Uint8Array(await f.arrayBuffer())
        const zip = zipSync(entries, { level: 0 }) // pictures are already compressed
        file = new File([zip as Uint8Array<ArrayBuffer>], `${fileBase(which[0]!.text)}-pages.zip`, {
          type: 'application/zip',
        })
      }
      downloadBlob(file, file.name)
      setDone(`Done: ${file.name} (${formatBytes(file.size)}) was downloaded.`)
    })

  const share = () =>
    start(async () => {
      const files =
        ready?.project === project && ready.format === format ? ready.files : await makePictures(filled)
      setReady(null)
      const result = await shareFiles(files)
      if (result === 'failed') setError('Sharing didn’t work here. Download the pictures instead.')
      if (result === 'tap-again') {
        setReady({ project, format, files })
        setDone('Your pictures are ready. Tap Share once more.')
      }
    })

  const small =
    'min-h-11 rounded-full border border-edge-strong px-3 text-sm font-semibold hover:border-soft disabled:opacity-30 sm:px-4'

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="min-w-0 max-lg:contents lg:flex lg:flex-col lg:gap-4 lg:p-8 lg:sticky lg:top-0 lg:max-h-screen lg:flex-1 lg:self-start">
        {missing && (
          <p className="text-sm text-image max-lg:px-4 max-lg:pt-4">
            Those quotes are no longer in your history.
          </p>
        )}
        {/* On phones the picture stays in view while the settings scroll underneath. */}
        <div className="flex min-h-0 justify-center max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:bg-ink max-lg:px-4 max-lg:py-3">
          <LivePreview
            page={page}
            size={size}
            seconds={project.video.seconds}
            replay={replay}
            hold={making}
            onFits={setFits}
            label={`Page ${index + 1}: ${page.text.trim() || 'empty'}`}
          />
        </div>
        {!fits && (
          <p role="alert" className="text-center text-sm text-image max-lg:px-4 max-lg:pb-2">
            This quote is too long for one page. Shorten it, or split it over two pages.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2">
          <button
            type="button"
            aria-label="Move page earlier"
            disabled={index === 0}
            onClick={() => update({ pages: moveItem(pages, index, index - 1) })}
            className="grid size-11 place-items-center rounded-full hover:bg-surface disabled:opacity-30"
          >
            <ChevronUpIcon size={18} className="-rotate-90" />
          </button>
          <span className="text-sm text-muted tabular-nums">
            Page {index + 1} of {pages.length}
          </span>
          <button
            type="button"
            aria-label="Move page later"
            disabled={index === pages.length - 1}
            onClick={() => update({ pages: moveItem(pages, index, index + 1) })}
            className="grid size-11 place-items-center rounded-full hover:bg-surface disabled:opacity-30"
          >
            <ChevronDownIcon size={18} className="-rotate-90" />
          </button>
          <button
            type="button"
            className={small}
            disabled={pages.length >= MAX_PAGES}
            onClick={() => insert({ ...page, id: crypto.randomUUID() })}
          >
            Duplicate
          </button>
          <button
            type="button"
            className={small}
            disabled={pages.length === 1 && !page.text && !page.author && !page.photo}
            onClick={remove}
          >
            Delete
          </button>
          {deleted && (
            <button type="button" className={small} onClick={undoDelete}>
              Undo delete
            </button>
          )}
        </div>

        <ol
          aria-label="Pages"
          className="flex shrink-0 gap-3 overflow-x-auto p-1 pb-2 max-lg:mx-4 max-lg:mt-2"
        >
          {pages.map((p, i) => (
            <li key={p.id} className="shrink-0">
              <button
                type="button"
                aria-label={`Page ${i + 1}`}
                aria-current={p.id === page.id ? 'true' : undefined}
                onClick={() => {
                  setCurrentId(p.id)
                  setReplay((n) => n + 1)
                }}
                className={`block overflow-hidden rounded-xl border-2 ${p.id === page.id ? 'border-image' : 'border-transparent hover:border-edge-strong'}`}
              >
                <PageCanvas page={p} size={size} width={240} className="h-24" />
              </button>
            </li>
          ))}
          <li className="shrink-0">
            <button
              type="button"
              disabled={pages.length >= MAX_PAGES}
              onClick={() => insert(newPage(lookOf(page)))}
              className="h-[100px] rounded-xl border-2 border-dashed border-edge-strong px-5 text-sm font-semibold hover:border-soft disabled:opacity-40"
            >
              {pages.length >= MAX_PAGES ? `${MAX_PAGES} pages is the limit` : '+ Add page'}
            </button>
          </li>
        </ol>
      </div>

      <SidePanel title="Quote maker">
        <div>
          <FieldLabel htmlFor="quote-text">Quote</FieldLabel>
          <textarea
            id="quote-text"
            rows={4}
            value={page.text}
            placeholder="Type or paste a quote"
            onChange={(e) => edit({ text: e.target.value })}
            className={`${inputClass} resize-y py-3`}
          />
        </div>
        <div>
          <FieldLabel htmlFor="quote-author">Who said it (optional)</FieldLabel>
          <input
            id="quote-author"
            value={page.author}
            onChange={(e) => edit({ author: e.target.value })}
            className={inputClass}
          />
        </div>

        <div>
          <FieldLabel id="quote-style">Style</FieldLabel>
          <div className="flex flex-col gap-4" role="group" aria-labelledby="quote-style">
            {STYLE_GROUPS.map(({ name, note, templates }) => (
              <div key={name}>
                <p className="mb-2 text-[13px] text-muted">
                  <span className="font-semibold text-paper">{name}</span> {note}
                </p>
                <div className="grid grid-cols-4 gap-2 max-lg:grid-cols-3 max-lg:sm:grid-cols-6">
                  {templates.map((t) => {
                    const selected = !page.photo && t.id === page.template
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          edit({
                            template: t.id,
                            palette: 0,
                            font: t.font,
                            align: t.align,
                            motion: t.motion ?? 'lines',
                            photo: null,
                          })
                          setReplay((n) => n + 1)
                        }}
                        className="flex flex-col gap-1 text-[12px] font-medium"
                      >
                        <PageCanvas
                          page={SAMPLES.get(t.id)!}
                          size="1:1"
                          width={160}
                          className={`w-full rounded-xl border-2 ${selected ? 'border-image' : 'border-transparent'}`}
                        />
                        {t.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {!page.photo && (
          <div>
            <FieldLabel id="quote-colours">Colours</FieldLabel>
            <div className="flex gap-3" role="group" aria-labelledby="quote-colours">
              {template.palettes.map((p, i) => (
                <button
                  key={p.name}
                  type="button"
                  aria-label={p.name}
                  title={p.name}
                  aria-pressed={i === page.palette}
                  onClick={() => edit({ palette: i })}
                  className={`size-11 rounded-full border-2 ${i === page.palette ? 'border-paper' : 'border-edge-strong'}`}
                  style={{
                    background: `linear-gradient(135deg, ${p.bg[0]} 50%, ${p.accents[0] === p.ink ? p.ink : p.accents[0]} 50%)`,
                  }}
                />
              ))}
            </div>
          </div>
        )}

        <div>
          <FieldLabel id="quote-photo">Your own picture</FieldLabel>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="quote-photo">
            <label className={`${small} flex cursor-pointer items-center focus-within:border-soft`}>
              {page.photo ? 'Change picture' : 'Use a picture'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  void addPhoto(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            {page.photo && (
              <button type="button" className={small} onClick={() => edit({ photo: null })}>
                Remove picture
              </button>
            )}
          </div>
          {page.photo && (
            <label className="mt-3 flex items-center gap-3 text-[13px] text-muted">
              Darken
              <input
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={page.shade}
                onChange={(e) => edit({ shade: Number(e.target.value) })}
                className="min-h-11 flex-1 accent-image"
              />
            </label>
          )}
        </div>

        <div>
          <FieldLabel id="quote-font">Font</FieldLabel>
          <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby="quote-font">
            {(Object.keys(FONTS) as FontId[]).map((f) => (
              <Pill key={f} compact selected={page.font === f} onClick={() => edit({ font: f })}>
                {FONTS[f].name}
              </Pill>
            ))}
          </div>
        </div>
        <div>
          <FieldLabel id="quote-text-size">Text size</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="quote-text-size">
            {(['small', 'medium', 'large'] as TextSize[]).map((s) => (
              <Pill key={s} selected={page.textSize === s} onClick={() => edit({ textSize: s })}>
                {s[0]!.toUpperCase() + s.slice(1)}
              </Pill>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">Long quotes shrink to fit.</p>
        </div>
        <div>
          <FieldLabel id="quote-align">Line up</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="quote-align">
            <Pill selected={page.align === 'left'} onClick={() => edit({ align: 'left' })}>
              Left
            </Pill>
            <Pill selected={page.align === 'center'} onClick={() => edit({ align: 'center' })}>
              Centre
            </Pill>
          </div>
        </div>
        <div>
          <FieldLabel id="quote-motion">How the words arrive (in videos)</FieldLabel>
          <div className="grid grid-cols-4 gap-2" role="group" aria-labelledby="quote-motion">
            {MOTIONS.map((m) => (
              <Pill
                key={m.id}
                compact
                selected={page.motion === m.id}
                onClick={() => {
                  edit({ motion: m.id })
                  setReplay((n) => n + 1)
                }}
              >
                {m.label}
              </Pill>
            ))}
          </div>
        </div>
        {pages.length > 1 && (
          <button
            type="button"
            className={`${small} self-start`}
            onClick={() => update({ pages: pages.map((p) => ({ ...p, ...lookOf(page) })) })}
          >
            Use this style on every page
          </button>
        )}

        <div>
          <FieldLabel id="quote-shape">Shape (all pages)</FieldLabel>
          <div className="grid grid-cols-4 gap-2" role="group" aria-labelledby="quote-shape">
            {(Object.keys(SIZES) as SizeId[]).map((s) => (
              <Pill key={s} compact selected={size === s} onClick={() => update({ size: s })}>
                {s}
              </Pill>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {SIZES[size].label}, {SIZES[size].w} × {SIZES[size].h}
          </p>
        </div>

        <div>
          <FieldLabel id="quote-output">Make</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="quote-output">
            <Pill selected={output === 'pictures'} onClick={() => setOutput('pictures')}>
              Pictures
            </Pill>
            <Pill selected={output === 'video'} onClick={() => setOutput('video')}>
              Video
            </Pill>
          </div>
        </div>
        {output === 'video' ? (
          <VideoPanel project={project} update={update} onBusy={setMaking} />
        ) : (
          <div className="flex flex-col gap-3">
            <FieldLabel id="quote-format">Save as</FieldLabel>
            <div className="-mt-3 flex gap-2" role="group" aria-labelledby="quote-format">
              <Pill selected={format === 'png'} onClick={() => setFormat('png')}>
                PNG
              </Pill>
              <Pill selected={format === 'jpg'} onClick={() => setFormat('jpg')}>
                JPG (smaller)
              </Pill>
            </div>
            <button
              type="button"
              disabled={busy || !filled.length}
              onClick={() => void download(filled)}
              className="min-h-14 rounded-full bg-image font-semibold text-ink disabled:opacity-50"
            >
              {busy
                ? 'Making pictures…'
                : filled.length > 1
                  ? `Download ${filled.length} pictures (zip)`
                  : 'Download picture'}
            </button>
            {canShareFiles && (
              <button
                type="button"
                disabled={busy || !filled.length}
                onClick={() => void share()}
                className={small}
              >
                {filled.length > 1 ? `Share ${filled.length} pictures` : 'Share picture'}
              </button>
            )}
            {filled.length > 1 && (
              <button
                type="button"
                disabled={busy || !filled.includes(page)}
                onClick={() => void download([page])}
                className={small}
              >
                Download only this page
              </button>
            )}
            {filled.length > 0 && filled.length < pages.length && (
              <p className="text-[13px] text-muted">Blank pages are left out.</p>
            )}
            {error && (
              <p role="alert" className="text-sm text-image">
                {error}
              </p>
            )}
            {done && (
              <p role="status" className="text-sm text-maps">
                {done}
              </p>
            )}
          </div>
        )}
        <div className="mt-auto flex flex-col gap-2 text-[13px] text-muted">
          {filled.length > 0 && (
            <button
              type="button"
              onClick={startNew}
              className="self-start font-semibold text-soft hover:underline"
            >
              Start a new set
            </button>
          )}
          <span>Made on your device and saved only in this browser. Nothing is uploaded.</span>
        </div>
      </SidePanel>
    </div>
  )
}

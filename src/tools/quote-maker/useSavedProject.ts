import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory, getHistory, updateHistory, type HistoryEntry } from '../../lib/history'
import { renderPage } from './draw'
import { filledPages, newProject, type QuoteProject } from './quote'

const TOOL_ID = 'quote-maker'
const SAVE_AFTER_MS = 700

/** The song is kept as the entry's file, so it counts towards history's storage limit. */
const read = (e: HistoryEntry): QuoteProject => ({
  ...newProject(), // projects saved by older versions lack newer settings
  ...(e.data as Partial<QuoteProject>),
  music: e.file ? new File([e.file], e.fileName ?? 'music', { type: e.file.type }) : null,
})

/**
 * The project being edited, saved to this browser's history shortly after each change. The saved copy's id is
 * kept in the address, so reloading the page (or opening it from the home page) brings the project back.
 */
export function useSavedProject() {
  const [params, setParams] = useSearchParams()
  const historyId = params.get('history')
  const [project, setProject] = useState<QuoteProject | null>(() =>
    historyId ? null : { ...newProject(), music: peekHandOff(TOOL_ID) },
  )
  useEffect(() => clearHandOff(TOOL_ID), [])
  const [missing, setMissing] = useState(false)
  /** The history entry this project is saved as. */
  const savedId = useRef<string | null>(null)
  /** Changes not saved yet. */
  const unsaved = useRef<QuoteProject | null>(null)
  /** Saves run one after another, so a new project is never added twice. */
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const setAddress = useRef<(id: string | null) => void>(() => {})
  useEffect(() => {
    setAddress.current = (id) =>
      setParams(id ? { history: id } : {}, { replace: true, preventScrollReset: true })
  })

  useEffect(() => {
    if (!historyId || historyId === savedId.current) return
    let alive = true
    const open = (found: QuoteProject | undefined) => {
      if (!alive) return
      savedId.current = found ? historyId : null
      unsaved.current = null
      setMissing(!found)
      setProject(found ?? newProject())
      if (!found) setAddress.current(null)
    }
    getHistory(historyId).then(
      (e) => open(e?.toolId === TOOL_ID && e.data ? read(e) : undefined),
      () => open(undefined),
    )
    return () => {
      alive = false
    }
  }, [historyId])

  const save = useCallback((leaving: boolean) => {
    const p = unsaved.current
    if (!p) return
    unsaved.current = null
    // Nothing worth keeping yet; but once saved, later changes always count.
    if (!savedId.current && !filledPages(p).length) return
    queue.current = queue.current
      .then(async () => {
        const first = filledPages(p)[0] ?? p.pages[0]!
        const thumb = (await renderPage(first, p.size, { width: 300 }))!.canvas.toDataURL('image/jpeg', 0.75)
        const entry = {
          toolId: TOOL_ID,
          title: first.text.trim().replace(/\s+/g, ' ').slice(0, 60) || 'Quote',
          detail: `${p.pages.length} page${p.pages.length === 1 ? '' : 's'} · ${p.size}`,
          thumb,
          data: { ...p, music: null },
          file: p.music ?? undefined,
          fileName: p.music?.name,
        }
        if (savedId.current && (await updateHistory(savedId.current, entry))) return
        savedId.current = await addHistory(entry)
        if (!leaving) setAddress.current(savedId.current)
      })
      .catch((e: unknown) => console.error('Couldn’t save the project', e))
  }, [])

  // Save after a short pause, or straight away when leaving.
  useEffect(() => {
    if (!unsaved.current) return
    const timer = setTimeout(() => save(false), SAVE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [project, save])
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && save(false)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      save(true)
    }
  }, [save])

  const change = (next: QuoteProject) => {
    unsaved.current = next
    setMissing(false)
    setProject(next)
  }
  /** Leaves the current project in history and begins another. */
  const startNew = () => {
    save(true)
    // The old project's last save may still need its id, so let that finish before forgetting it.
    queue.current = queue.current.then(() => {
      savedId.current = null
      setAddress.current(null)
      setProject(newProject())
    })
  }
  return { project, change, startNew, missing }
}

/**
 * "Pick up where you left off": results saved in the browser's own database (IndexedDB).
 * Nothing leaves the device. Old entries are pruned so storage stays small.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { useEffect, useState } from 'react'

export interface HistoryEntry {
  id: string
  toolId: string
  /** Shown as the card title, e.g. "beach-day.gif" or "2.41 ha plot". */
  title: string
  /** A short second line, e.g. "1.2 MB · 66 frames". */
  detail: string
  createdAt: number
  updatedAt: number
  /** Small image for the card: a data: URL (JPEG or SVG). */
  thumb?: string
  /** The output file itself, so it can be downloaded again. */
  file?: Blob
  fileName?: string
  /** Whatever the tool needs to reopen the result, e.g. a shape's corners. Must be structured-cloneable. */
  data?: unknown
}

export type NewHistoryEntry = Omit<HistoryEntry, 'id' | 'createdAt' | 'updatedAt'>

interface AllumeDB extends DBSchema {
  history: { key: string; value: HistoryEntry; indexes: { updatedAt: number } }
}

/** Keep at most this many entries… */
export const MAX_ENTRIES = 30
/** …and at most this many bytes of saved files (older files are dropped, their cards kept). */
export const MAX_FILE_BYTES = 150 * 1024 * 1024

let dbPromise: Promise<IDBPDatabase<AllumeDB>> | null = null
function db() {
  dbPromise ??= openDB<AllumeDB>('allume', 1, {
    upgrade(database) {
      const store = database.createObjectStore('history', { keyPath: 'id' })
      store.createIndex('updatedAt', 'updatedAt')
    },
  })
  return dbPromise
}

/** Tells open pages (and other tabs) that history changed. */
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('allume-history') : null
const local = new EventTarget()
function notify() {
  local.dispatchEvent(new Event('change'))
  channel?.postMessage('change')
}
export function onHistoryChange(fn: () => void) {
  local.addEventListener('change', fn)
  channel?.addEventListener('message', fn)
  return () => {
    local.removeEventListener('change', fn)
    channel?.removeEventListener('message', fn)
  }
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

export async function addHistory(entry: NewHistoryEntry): Promise<string> {
  const now = Date.now()
  const full: HistoryEntry = { ...entry, id: newId(), createdAt: now, updatedAt: now }
  await (await db()).put('history', full)
  await prune()
  notify()
  return full.id
}

/** Updates an entry in place (e.g. a shape that was adjusted). Returns false if it no longer exists. */
export async function updateHistory(id: string, changes: Partial<NewHistoryEntry>): Promise<boolean> {
  const d = await db()
  const existing = await d.get('history', id)
  if (!existing) return false
  await d.put('history', { ...existing, ...changes, updatedAt: Date.now() })
  notify()
  return true
}

export async function getHistory(id: string) {
  return (await db()).get('history', id)
}

/** Newest first. */
export async function listHistory(limit = MAX_ENTRIES): Promise<HistoryEntry[]> {
  const all = await (await db()).getAllFromIndex('history', 'updatedAt')
  return all.reverse().slice(0, limit)
}

export async function deleteHistory(id: string) {
  await (await db()).delete('history', id)
  notify()
}

export async function clearHistory() {
  await (await db()).clear('history')
  notify()
}

async function prune() {
  const d = await db()
  const newestFirst = (await d.getAllFromIndex('history', 'updatedAt')).reverse()
  const tx = d.transaction('history', 'readwrite')
  let fileBytes = 0
  for (const [i, entry] of newestFirst.entries()) {
    if (i >= MAX_ENTRIES) {
      await tx.store.delete(entry.id)
      continue
    }
    if (entry.file) {
      fileBytes += entry.file.size
      if (fileBytes > MAX_FILE_BYTES) {
        await tx.store.put({ ...entry, file: undefined, fileName: undefined })
      }
    }
  }
  await tx.done
}

/** Live list of recent entries for React. `null` while loading. */
export function useHistory(limit = MAX_ENTRIES): HistoryEntry[] | null {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  useEffect(() => {
    let alive = true
    const load = () =>
      listHistory(limit)
        .then((e) => alive && setEntries(e))
        .catch(() => alive && setEntries([]))
    load()
    const off = onHistoryChange(load)
    return () => {
      alive = false
      off()
    }
  }, [limit])
  return entries
}

/** "2 min ago", "Yesterday", "Mon", "3 Dec". */
export function relativeTime(then: number, now = Date.now()): string {
  const s = Math.round((now - then) / 1000)
  if (s < 60) return 'Just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  const thenDate = new Date(then)
  const today = new Date(now)
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  if (then >= startOfToday) return `${h} h ago`
  if (then >= startOfToday - 86_400_000) return 'Yesterday'
  if (then >= startOfToday - 6 * 86_400_000) return thenDate.toLocaleDateString('en-GB', { weekday: 'short' })
  return thenDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

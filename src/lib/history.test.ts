import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addHistory,
  clearHistory,
  getHistory,
  listHistory,
  MAX_ENTRIES,
  MAX_FILE_BYTES,
  onHistoryChange,
  relativeTime,
  updateHistory,
} from './history'

const entry = (title: string) => ({ toolId: 'land-measure', title, detail: '' })

describe('history', () => {
  beforeEach(() => clearHistory())

  it('adds, reads and lists newest first', async () => {
    const a = await addHistory(entry('first'))
    await new Promise((r) => setTimeout(r, 5))
    await addHistory(entry('second'))
    expect((await getHistory(a))?.title).toBe('first')
    expect((await listHistory()).map((e) => e.title)).toEqual(['second', 'first'])
  })

  it('updates in place and moves the entry to the top', async () => {
    const a = await addHistory(entry('plot'))
    await new Promise((r) => setTimeout(r, 5))
    await addHistory(entry('other'))
    await new Promise((r) => setTimeout(r, 5))
    expect(await updateHistory(a, { title: 'plot (edited)' })).toBe(true)
    expect((await listHistory())[0]?.title).toBe('plot (edited)')
    expect(await updateHistory('missing', { title: 'x' })).toBe(false)
  })

  it(`keeps only the newest ${MAX_ENTRIES}`, async () => {
    for (let i = 0; i < MAX_ENTRIES + 3; i++) await addHistory(entry(`#${i}`))
    expect(await listHistory(100)).toHaveLength(MAX_ENTRIES)
  })

  it('drops old files past the size budget but keeps their cards', async () => {
    const big = () => new Blob([new Uint8Array(MAX_FILE_BYTES * 0.6)])
    const old = await addHistory({ ...entry('old'), file: big(), fileName: 'old.gif' })
    await new Promise((r) => setTimeout(r, 5))
    const recent = await addHistory({ ...entry('new'), file: big(), fileName: 'new.gif' })
    expect((await getHistory(recent))?.file).toBeDefined()
    const oldEntry = await getHistory(old)
    expect(oldEntry?.title).toBe('old')
    expect(oldEntry?.file).toBeUndefined()
  })

  it('notifies listeners', async () => {
    let calls = 0
    const off = onHistoryChange(() => calls++)
    await addHistory(entry('x'))
    off()
    expect(calls).toBeGreaterThan(0)
  })
})

describe('relativeTime', () => {
  const now = new Date(2026, 11, 16, 15, 0).getTime()
  it('reads naturally', () => {
    expect(relativeTime(now - 20_000, now)).toBe('Just now')
    expect(relativeTime(now - 2 * 60_000, now)).toBe('2 min ago')
    expect(relativeTime(now - 3 * 3_600_000, now)).toBe('3 h ago')
    expect(relativeTime(new Date(2026, 11, 15, 9).getTime(), now)).toBe('Yesterday')
    expect(relativeTime(new Date(2026, 10, 2).getTime(), now)).toBe('2 Nov')
  })
})

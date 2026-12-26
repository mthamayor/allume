import { describe, expect, it } from 'vitest'
import { categories, searchTools, tools } from './registry'

describe('registry', () => {
  it('has unique tool ids and valid categories', () => {
    expect(new Set(tools.map((t) => t.id)).size).toBe(tools.length)
    const ids = new Set(categories.map((c) => c.id))
    for (const t of tools) expect(ids.has(t.category)).toBe(true)
  })
  it('finds tools the way people type', () => {
    expect(searchTools('mp4 to gif')[0]?.id).toBe('mp4-to-gif')
    expect(searchTools('mp4 to mp3')[0]?.id).toBe('extract-audio')
    expect(searchTools('acre')[0]?.id).toBe('land-measure')
    expect(searchTools('how big is my plot')).toEqual([])
    expect(searchTools('plot')[0]?.id).toBe('land-measure')
  })
  it('lists ready tools when the query is empty', () => {
    expect(searchTools('').every((t) => t.load)).toBe(true)
  })
})

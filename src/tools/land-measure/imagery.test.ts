import { describe, expect, it } from 'vitest'
import { IMAGERY_MAX_ZOOM, imageryMaxZoomAt, mapZoomLimit, tileFor } from './imagery'

describe('tileFor', () => {
  it('matches known tile coordinates', () => {
    expect(tileFor(0, 0, 1)).toEqual({ x: 1, y: 1, z: 1 })
    // Big Ben at zoom 17
    expect(tileFor(-0.1246, 51.5007, 17)).toEqual({ x: 65490, y: 43588, z: 17 })
  })
  it('stays inside the tile grid at the edges', () => {
    expect(tileFor(180, -90, 3)).toEqual({ x: 7, y: 7, z: 3 })
  })
})

/** A fake tilemap service with imagery down to `deepest`. */
const fakeService = (deepest: number) => {
  const calls: string[] = []
  const impl = (async (url: string) => {
    calls.push(url)
    const z = Number(/tilemap\/(\d+)\//.exec(url)![1])
    return { json: async () => ({ data: [z <= deepest ? 1 : 0] }) }
  }) as unknown as typeof fetch
  return { impl, calls }
}

describe('imageryMaxZoomAt', () => {
  it('returns the deepest zoom with imagery', async () => {
    const { impl } = fakeService(17)
    expect(await imageryMaxZoomAt(8.0, 16.5, impl)).toBe(17)
  })
  it('asks about each zoom once per spot, and caches the answers', async () => {
    const { impl, calls } = fakeService(19)
    expect(await imageryMaxZoomAt(10.1, 50.1, impl)).toBe(IMAGERY_MAX_ZOOM)
    const first = calls.length
    expect(first).toBe(IMAGERY_MAX_ZOOM - 13)
    expect(await imageryMaxZoomAt(10.1, 50.1, impl)).toBe(IMAGERY_MAX_ZOOM)
    expect(calls).toHaveLength(first)
  })
  it('allows full depth if the service is unreachable', async () => {
    const failing = (async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    expect(await imageryMaxZoomAt(-60.1, -10.1, failing)).toBe(IMAGERY_MAX_ZOOM)
  })
})

describe('mapZoomLimit', () => {
  it('keeps MapLibre from loading tiles past the deepest imagery', () => {
    // MapLibre loads 256 px tiles at round(mapZoom + 1).
    for (const deepest of [17, 18, 19]) {
      expect(Math.round(mapZoomLimit(deepest) + 1)).toBe(deepest)
    }
  })
})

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
    return { json: async () => ({ data: Array(64).fill(z <= deepest ? 1 : 0) }) }
  }) as unknown as typeof fetch
  return { impl, calls }
}

describe('imageryMaxZoomAt', () => {
  it('returns the deepest zoom with imagery', async () => {
    const { impl } = fakeService(17)
    expect(await imageryMaxZoomAt(8.0, 16.5, impl)).toBe(17)
  })
  it('asks about each zoom once per block of tiles, and caches the answers', async () => {
    const { impl, calls } = fakeService(19)
    expect(await imageryMaxZoomAt(10.1, 50.1, impl)).toBe(IMAGERY_MAX_ZOOM)
    const first = calls.length
    expect(first).toBe(IMAGERY_MAX_ZOOM - 13)
    expect(await imageryMaxZoomAt(10.1, 50.1, impl)).toBe(IMAGERY_MAX_ZOOM)
    // A spot a few metres away is in the same blocks: no new requests.
    expect(await imageryMaxZoomAt(10.10001, 50.10001, impl)).toBe(IMAGERY_MAX_ZOOM)
    expect(calls).toHaveLength(first)
    expect(calls[0]).toMatch(/\/tilemap\/19\/\d+\/\d+\/8\/8\?f=json$/)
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

describe('stretched zoom limit', () => {
  it('allows a few levels past the imagery, up to the cap', async () => {
    const { stretchedZoomLimit, STRETCH_LEVELS } = await import('./imagery')
    expect(stretchedZoomLimit(15, 20)).toBeCloseTo(mapZoomLimit(15 + STRETCH_LEVELS))
    expect(stretchedZoomLimit(19, 20)).toBe(20)
  })
})

describe('hasImageryTile', () => {
  it('reads the right tile from a block answer', async () => {
    const { hasImageryTile } = await import('./imagery')
    const block = Array(64).fill(0)
    block[3 * 8 + 5] = 1 // row 3, column 5 of the block
    const impl = (async () => ({ json: async () => ({ data: block }) })) as unknown as typeof fetch
    expect(await hasImageryTile(16, 800 + 3, 1600 + 5, impl)).toBe(true)
    expect(await hasImageryTile(16, 800 + 3, 1600 + 4, impl)).toBe(false)
  })
})

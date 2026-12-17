import { describe, expect, it } from 'vitest'
import { deepestFor, stretchPlan } from './stretchTiles'

describe('stretchPlan', () => {
  it('finds the source tile and the piece to enlarge', () => {
    // One level up: a 128 px quarter of the parent.
    expect(stretchPlan(18, 101, 203, 17)).toEqual({ z: 17, y: 50, x: 101, sx: 128, sy: 128, size: 128 })
    // Three levels up: a 32 px piece.
    expect(stretchPlan(20, 8, 13, 17)).toEqual({ z: 17, y: 1, x: 1, sx: 5 * 32, sy: 0, size: 32 })
    // Same level: the whole tile.
    expect(stretchPlan(17, 5, 6, 17)).toEqual({ z: 17, y: 5, x: 6, sx: 0, sy: 0, size: 256 })
  })
})

describe('deepestFor', () => {
  /** Fake tilemap: imagery exists down to `depth`. */
  const tilemap = (depth: number) =>
    (async (url: string) => {
      const z = Number(/tilemap\/(\d+)\//.exec(url)![1])
      return new Response(JSON.stringify({ data: Array(64).fill(z <= depth ? 1 : 0) }))
    }) as unknown as typeof fetch

  it('finds the deepest ancestor with imagery', async () => {
    // Different tiles from the other tests, because answers are cached per tile.
    expect(await deepestFor(20, 400_000, 500_000, tilemap(17))).toBe(17)
    expect(await deepestFor(17, 3_000, 4_000, tilemap(19))).toBe(17)
    expect(await deepestFor(12, 30, 40, tilemap(5))).toBe(12) // shallow tiles aren't checked
  })

  it('assumes imagery when the check fails', async () => {
    const failing = (async () => {
      throw new Error('offline')
    }) as typeof fetch
    expect(await deepestFor(18, 77_777, 88_888, failing)).toBe(18)
  })
})

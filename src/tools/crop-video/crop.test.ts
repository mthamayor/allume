import { describe, expect, it } from 'vitest'
import { dragBox, FULL, fractionRatio, reshape, shapeBox, toPixels } from './crop'

const W = 1920
const H = 1080
const MIN = { w: 0.05, h: 0.05 }
const near = (a: object, b: object) =>
  Object.entries(b).forEach(([k, v]) => expect((a as Record<string, number>)[k]).toBeCloseTo(v as number, 4))

describe('shapeBox', () => {
  it('centres the biggest box of a shape', () => {
    // A square on 1920×1080 is 1080 wide: 0.5625 of the width.
    near(shapeBox(1, W, H), { x: 0.21875, y: 0, w: 0.5625, h: 1 })
    near(shapeBox(16 / 9, W, H), FULL)
    // 16:9 on a portrait 1080×1920 video: full width, short height.
    near(shapeBox(16 / 9, 1080, 1920), { x: 0, w: 1, h: 0.31640625 })
    expect(shapeBox(null, W, H)).toEqual(FULL)
  })
})

describe('reshape', () => {
  it('keeps the centre and fits inside the frame', () => {
    const b = reshape({ x: 0.7, y: 0.1, w: 0.3, h: 0.3 }, 1, W, H)
    expect((b.w * W) / (b.h * H)).toBeCloseTo(1)
    expect(b.x + b.w).toBeLessThanOrEqual(1)
    expect(b.y + b.h).toBeLessThanOrEqual(1)
  })
})

describe('dragBox', () => {
  const start = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }

  it('moves without leaving the frame', () => {
    near(dragBox(start, 'move', 0.1, -0.1, null, MIN), { x: 0.35, y: 0.15 })
    near(dragBox(start, 'move', 0.9, 0.9, null, MIN), { x: 0.5, y: 0.5, w: 0.5 })
  })

  it('resizes from the opposite corner', () => {
    near(dragBox(start, 'se', 0.1, 0.2, null, MIN), { x: 0.25, y: 0.25, w: 0.6, h: 0.7 })
    near(dragBox(start, 'nw', 0.1, 0.1, null, MIN), { x: 0.35, y: 0.35, w: 0.4, h: 0.4 })
    // Can't go past the edge or below the minimum.
    near(dragBox(start, 'ne', 0.9, -0.9, null, MIN), { x: 0.25, y: 0, w: 0.75, h: 0.75 })
    near(dragBox(start, 'sw', 0.9, -0.9, null, MIN), { w: 0.05, h: 0.05 })
  })

  it('keeps a locked shape', () => {
    const r = fractionRatio(1, W, H)
    const square = { x: 0.3, y: 0.2, w: 0.3 * r, h: 0.3 }
    for (const handle of ['nw', 'ne', 'sw', 'se'] as const) {
      const b = dragBox(square, handle, 0.4, 0.4, r, MIN)
      expect((b.w * W) / (b.h * H)).toBeCloseTo(1)
      expect(b.x).toBeGreaterThanOrEqual(-1e-9)
      expect(b.y).toBeGreaterThanOrEqual(-1e-9)
      expect(b.x + b.w).toBeLessThanOrEqual(1 + 1e-9)
      expect(b.y + b.h).toBeLessThanOrEqual(1 + 1e-9)
    }
  })
})

describe('toPixels', () => {
  it('rounds to even sizes inside the frame', () => {
    expect(toPixels(shapeBox(1, W, H), W, H)).toEqual({ x: 420, y: 0, w: 1080, h: 1080 })
    expect(toPixels({ x: 0.5, y: 0.5, w: 0.3333, h: 0.3333 }, 1001, 999)).toEqual({
      x: 501,
      y: 500,
      w: 332,
      h: 332,
    })
    expect(toPixels(FULL, 1001, 999)).toEqual({ x: 0, y: 0, w: 1000, h: 998 })
  })
})

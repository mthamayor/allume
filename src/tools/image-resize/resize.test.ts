import { describe, expect, it } from 'vitest'
import { downscaleSteps, fitSize, MAX_SIDE, outputName } from './resize'

const photo = { width: 4000, height: 3000 }

describe('fitSize', () => {
  it('keeps the aspect ratio from either side', () => {
    expect(fitSize(photo, { width: 1200 }, true)).toEqual({ width: 1200, height: 900 })
    expect(fitSize(photo, { height: 600 }, true)).toEqual({ width: 800, height: 600 })
  })
  it('allows stretching when unlocked', () => {
    expect(fitSize(photo, { width: 1000, height: 1000 }, false)).toEqual({ width: 1000, height: 1000 })
  })
  it('never goes below 1 px or above what browsers can draw', () => {
    expect(fitSize(photo, { width: 0.2 }, true)).toEqual({ width: 1, height: 1 })
    const huge = fitSize(photo, { width: 50_000 }, true)
    expect(huge.width).toBeLessThanOrEqual(MAX_SIDE)
    expect(huge.width * huge.height).toBeLessThanOrEqual(16_777_216)
  })
})

describe('downscaleSteps', () => {
  it('halves step by step, ending at the target', () => {
    expect(downscaleSteps(photo, { width: 600, height: 450 })).toEqual([
      { width: 2000, height: 1500 },
      { width: 1000, height: 750 },
      { width: 600, height: 450 },
    ])
  })
  it('draws once for small changes and enlargements', () => {
    expect(downscaleSteps(photo, { width: 3000, height: 2250 })).toEqual([{ width: 3000, height: 2250 }])
    expect(downscaleSteps(photo, { width: 8000, height: 6000 })).toEqual([{ width: 8000, height: 6000 }])
  })
  it('does not repeat the target when a halving lands on it', () => {
    expect(downscaleSteps(photo, { width: 1000, height: 750 })).toEqual([
      { width: 2000, height: 1500 },
      { width: 1000, height: 750 },
    ])
  })
})

describe('outputName', () => {
  it('adds the size and the new extension', () => {
    expect(outputName('holiday.HEIC', { width: 1200, height: 800 }, 'jpg')).toBe('holiday-1200x800.jpg')
  })
})

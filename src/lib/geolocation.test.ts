import { describe, expect, it } from 'vitest'
import { averageFixes, circleRing, signalQuality, type Fix } from './geolocation'
import { distanceM } from '../tools/land-measure/geo'

const fix = (lng: number, lat: number, accuracy: number): Fix => ({ lng, lat, accuracy, time: 0 })

describe('averageFixes', () => {
  it('returns null without readings', () => expect(averageFixes([])).toBeNull())

  it('weights precise readings more', () => {
    const avg = averageFixes([fix(0, 0, 3), fix(0.0001, 0, 6)])!
    // Weights 1/9 and 1/36 → 80% / 20%
    expect(avg.lng).toBeCloseTo(0.00002, 7)
  })

  it('drops wild outliers', () => {
    const avg = averageFixes([fix(3.47, 6.44, 4), fix(3.47, 6.44, 5), fix(3.5, 6.5, 60)])!
    expect(distanceM([avg.lng, avg.lat], [3.47, 6.44])).toBeLessThan(0.5)
  })

  it('gets more confident with more readings, but never below 1 m', () => {
    const one = averageFixes([fix(0, 0, 8)])!
    const four = averageFixes([fix(0, 0, 8), fix(0, 0, 8), fix(0, 0, 8), fix(0, 0, 8)])!
    expect(one.accuracy).toBeCloseTo(8)
    expect(four.accuracy).toBeCloseTo(4)
    expect(averageFixes(Array.from({ length: 50 }, () => fix(0, 0, 2)))!.accuracy).toBe(1)
  })
})

describe('signalQuality', () => {
  it('grades accuracy', () => {
    expect(signalQuality(4)).toBe('good')
    expect(signalQuality(10)).toBe('fair')
    expect(signalQuality(30)).toBe('poor')
  })
})

describe('circleRing', () => {
  it('draws a closed circle at the right radius', () => {
    const ring = circleRing(3.47, 6.44, 25)
    expect(ring[0]![0]).toBeCloseTo(ring.at(-1)![0], 9)
    for (const p of ring) expect(distanceM([3.47, 6.44], p)).toBeCloseTo(25, 0)
  })
})

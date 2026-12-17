import { describe, expect, it } from 'vitest'
import {
  decodeRoute,
  encodeRoute,
  judgeReading,
  lengthM,
  notesNear,
  parseGPX,
  progressOn,
  routeFromHash,
  shareUrl,
  simplify,
  toGPX,
  trim,
  type LngLat,
  type Route,
} from './route'

// About 11 m per 0.0001° of latitude, around Lagos.
const LAGOS: LngLat = [3.4219, 6.4281]
const north = (m: number): LngLat => [LAGOS[0], LAGOS[1] + m / 111_320]
const reading = (m: number, time: number, accuracy = 5) => {
  const [lng, lat] = north(m)
  return { lng, lat, accuracy, time }
}

/** A wiggly 3 km drive: east, then north, with GPS-like jitter. */
function drive(): LngLat[] {
  const pts: LngLat[] = []
  for (let i = 0; i <= 300; i++) {
    const jitter = (i % 2 ? 1 : -1) * 0.000005
    pts.push(
      i <= 150
        ? [LAGOS[0] + i * 0.0001, LAGOS[1] + jitter]
        : [LAGOS[0] + 0.015 + jitter, LAGOS[1] + (i - 150) * 0.0001],
    )
  }
  return pts
}

const route = (points = drive()): Route => ({
  from: 'Shoprite, Lekki roundabout',
  to: 'Ada’s house <blue gate> & co',
  points,
  notes: [{ at: points[150]!, text: 'Turn left at the mosque' }],
})

describe('judgeReading', () => {
  it('keeps the first good reading and drops weak ones', () => {
    expect(judgeReading(null, reading(0, 0))).toBe('keep')
    expect(judgeReading(null, reading(0, 0, 80))).toBe('weak')
  })
  it('skips readings that barely moved', () => {
    expect(judgeReading(reading(0, 0), reading(2, 1000))).toBe('too-close')
    expect(judgeReading(reading(0, 0), reading(20, 3000))).toBe('keep')
  })
  it('rejects impossible jumps but not fast driving', () => {
    expect(judgeReading(reading(0, 0), reading(30, 1000))).toBe('keep') // 108 km/h
    expect(judgeReading(reading(0, 0), reading(2000, 1000))).toBe('jump')
  })
})

describe('simplify', () => {
  it('keeps the corner and drops jitter on straight stretches', () => {
    const pts = drive()
    const s = simplify(pts, 4)
    expect(s.length).toBeLessThan(10)
    expect(s[0]).toEqual(pts[0])
    expect(s.at(-1)).toEqual(pts.at(-1))
    expect(Math.abs(lengthM(s) - 3300)).toBeLessThan(80)
  })
})

describe('trim', () => {
  it('cuts metres off each end', () => {
    const pts = [north(0), north(1000)]
    const t = trim(pts, 100, 200)
    expect(Math.abs(lengthM(t) - lengthM(pts) + 300)).toBeLessThan(0.5)
  })
  it('keeps the original when nothing is trimmed', () => {
    const pts = drive()
    expect(lengthM(trim(pts, 0, 0))).toBeCloseTo(lengthM(pts), 3)
  })
})

describe('progressOn', () => {
  const line = [north(0), north(1000)]
  it('measures distance along and off the route', () => {
    const p = progressOn(line, [LAGOS[0] + 0.0003, north(400)[1]])
    expect(p.alongM).toBeCloseTo(400, -1)
    expect(p.remainingM).toBeCloseTo(600, -1)
    expect(p.offRouteM).toBeGreaterThan(25)
    expect(p.offRouteM).toBeLessThan(40)
  })
  it('prefers the stretch ahead on an out-and-back road', () => {
    const outAndBack = [north(0), north(500), north(0)]
    const at = north(100)
    expect(progressOn(outAndBack, at).alongM).toBeCloseTo(100, -1)
    expect(progressOn(outAndBack, at, 850).alongM).toBeCloseTo(900, -1)
  })
})

describe('links', () => {
  it('round-trips a route to about a metre', () => {
    const r = route()
    const back = decodeRoute(encodeRoute(r))!
    expect(back.from).toBe(r.from)
    expect(back.to).toBe(r.to)
    expect(back.notes[0]!.text).toBe('Turn left at the mosque')
    expect(back.points).toHaveLength(r.points.length)
    back.points.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(r.points[i]![0], 4)
      expect(p[1]).toBeCloseTo(r.points[i]![1], 4)
    })
  })
  it('keeps a simplified 10 km route short enough to paste in a chat', () => {
    const pts: LngLat[] = []
    for (let i = 0; i < 400; i++)
      pts.push([LAGOS[0] + i * 0.00025 + Math.sin(i) * 0.0002, LAGOS[1] + Math.cos(i / 7) * 0.002])
    expect(lengthM(pts)).toBeGreaterThan(10_000)
    const url = shareUrl('https://allume.app', route(simplify(pts)))
    expect(url.length).toBeLessThan(2500)
    expect(url).toMatch(/^https:\/\/allume\.app\/tools\/share-route#r=[\w-]+$/)
  })
  it('reads the route from a link and rejects damaged ones', () => {
    const r = route()
    const url = shareUrl('https://x', r)
    expect(routeFromHash(new URL(url).hash)?.to).toBe(r.to)
    expect(routeFromHash('#r=not-a-route')).toBeNull()
    expect(routeFromHash('')).toBeNull()
  })
})

describe('notesNear', () => {
  it('drops notes that were trimmed off', () => {
    const line = [north(0), north(1000)]
    const notes = [
      { at: north(500), text: 'keep' },
      { at: north(2000), text: 'gate' },
    ]
    expect(notesNear(line, notes).map((n) => n.text)).toEqual(['keep'])
  })
})

describe('GPX', () => {
  it('round-trips through our own export', () => {
    const r = route()
    const back = parseGPX(toGPX(r))!
    expect(back.from).toBe(r.from)
    expect(back.to).toBe(r.to)
    expect(back.points).toHaveLength(r.points.length)
    expect(back.notes).toEqual([
      { at: r.notes[0]!.at.map((v) => Number(v.toFixed(6))), text: r.notes[0]!.text },
    ])
  })
  it('reads another app’s route points', () => {
    const gpx = `<gpx><rte><rtept lat="6.1" lon="3.1"/><rtept lat='6.2' lon='3.2'></rtept></rte></gpx>`
    const r = parseGPX(gpx, 'Market run.gpx')!
    expect(r.points).toEqual([
      [3.1, 6.1],
      [3.2, 6.2],
    ])
    expect(r.to).toBe('Market run')
  })
  it('returns null without a line', () => {
    expect(parseGPX('<gpx></gpx>')).toBeNull()
  })
})

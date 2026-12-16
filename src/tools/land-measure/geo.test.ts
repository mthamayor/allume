import { describe, expect, it } from 'vitest'
import {
  areaM2,
  convertArea,
  formatArea,
  parseCoordinates,
  sideLengthsM,
  toGeoJSON,
  toKML,
  type LngLat,
  parseGeoJSON,
  parseKML,
  parseShapeFile,
  shapeThumbnail,
} from './geo'

// A 1° × 1° cell at the equator. Expected area on Turf's sphere (mean Earth radius 6,371,008.8 m):
// R² × Δλ × (sin φ2 − sin φ1) ≈ 1.2364e10 m².
const cell: LngLat[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]

describe('areaM2', () => {
  it('matches the spherical formula for a 1° cell at the equator', () => {
    const expected = 6371008.8 ** 2 * (Math.PI / 180) * Math.sin(Math.PI / 180)
    expect(areaM2(cell) / expected).toBeCloseTo(1, 3)
  })
  it('is zero for fewer than 3 points', () => {
    expect(areaM2(cell.slice(0, 2))).toBe(0)
  })
  it('does not depend on drawing direction', () => {
    expect(areaM2([...cell].reverse())).toBeCloseTo(areaM2(cell), 0)
  })
})

describe('units', () => {
  it('converts square metres', () => {
    expect(convertArea(10_000, 'ha')).toBe(1)
    expect(convertArea(4046.8564224, 'ac')).toBeCloseTo(1, 9)
    expect(convertArea(1, 'ft2')).toBeCloseTo(10.7639, 4)
  })
  it('formats', () => {
    expect(formatArea(24_100, 'ha')).toBe('2.41')
    expect(formatArea(24_100, 'm2')).toBe('24,100')
  })
})

describe('sideLengthsM', () => {
  it('adds the closing side only when closed', () => {
    expect(sideLengthsM(cell, false)).toHaveLength(3)
    expect(sideLengthsM(cell, true)).toHaveLength(4)
  })
  it('measures 1° of latitude as about 111 km', () => {
    expect(
      sideLengthsM(
        [
          [0, 0],
          [0, 1],
        ],
        false,
      )[0]! / 1000,
    ).toBeCloseTo(111.2, 0)
  })
})

describe('parseCoordinates', () => {
  it('reads "lat, lng" and returns [lng, lat]', () => {
    expect(parseCoordinates('6.4412, 3.4721')).toEqual([3.4721, 6.4412])
  })
  it('reads hemispheres', () => {
    expect(parseCoordinates('33.86° S, 151.21° E')).toEqual([151.21, -33.86])
    expect(parseCoordinates('40.7 N 74.0 W')).toEqual([-74, 40.7])
  })
  it('rejects places and out-of-range values', () => {
    expect(parseCoordinates('London')).toBeNull()
    expect(parseCoordinates('95, 10')).toBeNull()
  })
})

describe('exports', () => {
  it('writes a closed polygon to GeoJSON', () => {
    const f = toGeoJSON(cell, true).features[0]!
    expect(f.geometry.type).toBe('Polygon')
    expect(f.geometry.coordinates[0]).toHaveLength(5)
  })
  it('writes KML with escaped names', () => {
    const kml = toKML(cell, true, 'Plot <A> & B')
    expect(kml).toContain('<Polygon>')
    expect(kml).toContain('Plot &#60;A&#62; &#38; B')
  })
})

describe('importing shapes', () => {
  it('reads back our own GeoJSON export', () => {
    expect(parseShapeFile(JSON.stringify(toGeoJSON(cell, true)), 'plot.geojson')).toEqual({
      points: cell,
      closed: true,
    })
    expect(parseShapeFile(JSON.stringify(toGeoJSON(cell, false)), 'line.geojson')).toEqual({
      points: cell,
      closed: false,
    })
  })
  it('reads back our own KML export', () => {
    expect(parseShapeFile(toKML(cell, true), 'plot.kml')).toEqual({ points: cell, closed: true })
    expect(parseShapeFile(toKML(cell, false), 'line.kml')).toEqual({ points: cell, closed: false })
  })
  it('reads KML from other apps (spaces and newlines between coordinates)', () => {
    const kml = `<kml><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>
      3.47,6.44,0
      3.48,6.44,0 3.48,6.45,0
      3.47,6.44,0
    </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>`
    expect(parseKML(kml)?.points).toEqual([
      [3.47, 6.44],
      [3.48, 6.44],
      [3.48, 6.45],
    ])
  })
  it('reads a bare geometry and rejects junk', () => {
    expect(parseGeoJSON('{"type":"LineString","coordinates":[[0,0],[1,1]]}')?.closed).toBe(false)
    expect(parseGeoJSON('not json')).toBeNull()
    expect(parseKML('<kml></kml>')).toBeNull()
  })
  it('draws a thumbnail', () => {
    expect(shapeThumbnail(cell, true)).toMatch(/^data:image\/svg\+xml,/)
  })
})

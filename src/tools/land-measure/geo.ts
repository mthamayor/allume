/** Pure geometry helpers for the land-measure tool. Coordinates are [longitude, latitude], as in GeoJSON. */
import turfArea from '@turf/area'
import turfDistance from '@turf/distance'
import { polygon } from '@turf/helpers'

export type LngLat = [number, number]

export type AreaUnit = 'm2' | 'ha' | 'ac' | 'ft2'

export const AREA_UNITS: Record<AreaUnit, { short: string; long: string; perM2: number }> = {
  m2: { short: 'm²', long: 'square metres', perM2: 1 },
  ha: { short: 'ha', long: 'hectares', perM2: 1 / 10_000 },
  ac: { short: 'ac', long: 'acres', perM2: 1 / 4046.8564224 },
  ft2: { short: 'ft²', long: 'square feet', perM2: 10.763910417 },
}

/** Distance in metres between two points (great-circle). */
export const distanceM = (a: LngLat, b: LngLat) => turfDistance(a, b, { units: 'meters' })

/** Lengths of each side, in metres. A closed shape includes the side back to the first point. */
export function sideLengthsM(points: LngLat[], closed: boolean): number[] {
  const out: number[] = []
  for (let i = 1; i < points.length; i++) out.push(distanceM(points[i - 1]!, points[i]!))
  if (closed && points.length > 2) out.push(distanceM(points[points.length - 1]!, points[0]!))
  return out
}

export const totalLengthM = (points: LngLat[], closed: boolean) =>
  sideLengthsM(points, closed).reduce((s, d) => s + d, 0)

/** Area in square metres on the Earth's surface. Needs at least 3 points. */
export function areaM2(points: LngLat[]): number {
  if (points.length < 3) return 0
  return turfArea(polygon([[...points, points[0]!]]))
}

export function convertArea(m2: number, unit: AreaUnit) {
  return m2 * AREA_UNITS[unit].perM2
}

export function formatArea(m2: number, unit: AreaUnit): string {
  const v = convertArea(m2, unit)
  const digits = unit === 'm2' || unit === 'ft2' ? 0 : v < 10 ? 3 : 2
  return v.toLocaleString('en', {
    maximumFractionDigits: digits,
    minimumFractionDigits: unit === 'm2' || unit === 'ft2' ? 0 : 2,
  })
}

export function formatLength(m: number): string {
  if (m >= 100_000) return `${Math.round(m / 1000).toLocaleString('en')} km`
  if (m >= 1000) return `${(m / 1000).toLocaleString('en', { maximumFractionDigits: 2 })} km`
  return `${Math.round(m).toLocaleString('en')} m`
}

export function formatCoord([lng, lat]: LngLat): string {
  const ns = lat >= 0 ? 'N' : 'S'
  const ew = lng >= 0 ? 'E' : 'W'
  return `${Math.abs(lat).toFixed(5)}° ${ns}, ${Math.abs(lng).toFixed(5)}° ${ew}`
}

/** Midpoint of a side, for placing its length label. Close enough at plot scale. */
export const midpoint = (a: LngLat, b: LngLat): LngLat => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/**
 * Reads coordinates typed or pasted as "lat, lng" (the order Google Maps copies),
 * e.g. "6.4412, 3.4721" or "6.4412° N, 3.4721° E". Returns [lng, lat] or null.
 */
export function parseCoordinates(text: string): LngLat | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?\s*$/i.exec(text)
  if (!m) return null
  let lat = Number(m[1])
  let lng = Number(m[3])
  if (m[2]?.toUpperCase() === 'S') lat = -Math.abs(lat)
  if (m[4]?.toUpperCase() === 'W') lng = -Math.abs(lng)
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  return [lng, lat]
}

export function toGeoJSON(points: LngLat[], closed: boolean) {
  const geometry =
    closed && points.length > 2
      ? { type: 'Polygon' as const, coordinates: [[...points, points[0]!]] }
      : { type: 'LineString' as const, coordinates: points }
  const m2 = closed ? areaM2(points) : 0
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {
          name: closed ? 'Measured area' : 'Measured line',
          ...(closed ? { area_m2: Math.round(m2), area_ha: Number(convertArea(m2, 'ha').toFixed(4)) } : {}),
          length_m: Math.round(totalLengthM(points, closed)),
          tool: 'Allume land measure',
        },
        geometry,
      },
    ],
  }
}

const escapeXml = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** KML opens in Google Earth, Google My Maps and most GIS apps. */
export function toKML(points: LngLat[], closed: boolean, name = closed ? 'Measured area' : 'Measured line') {
  const ring = closed && points.length > 2 ? [...points, points[0]!] : points
  const coords = ring.map(([lng, lat]) => `${lng},${lat},0`).join(' ')
  const m2 = closed ? areaM2(points) : 0
  const description = closed
    ? `Area: ${formatArea(m2, 'm2')} m² (${formatArea(m2, 'ha')} ha, ${formatArea(m2, 'ac')} acres). Perimeter: ${formatLength(totalLengthM(points, true))}.`
    : `Length: ${formatLength(totalLengthM(points, false))}.`
  const geometry = closed
    ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
    : `<LineString><coordinates>${coords}</coordinates></LineString>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <Style id="allume"><LineStyle><color>ff3fb6f4</color><width>3</width></LineStyle><PolyStyle><color>553fb6f4</color></PolyStyle></Style>
    <Placemark>
      <name>${escapeXml(name)}</name>
      <description>${escapeXml(description)}</description>
      <styleUrl>#allume</styleUrl>
      ${geometry}
    </Placemark>
  </Document>
</kml>
`
}

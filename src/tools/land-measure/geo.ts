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

export interface Shape {
  points: LngLat[]
  closed: boolean
}

const isPair = (c: unknown): c is LngLat =>
  Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number'

/** Drops the repeated closing point of a ring, if present. */
function openRing(ring: LngLat[]): LngLat[] {
  const first = ring[0]
  const last = ring[ring.length - 1]
  return first && last && ring.length > 1 && first[0] === last[0] && first[1] === last[1]
    ? ring.slice(0, -1)
    : ring
}

function shapeFromGeometry(
  g: { type?: string; coordinates?: unknown; geometries?: unknown[] } | null | undefined,
): Shape | null {
  if (!g) return null
  const c = g.coordinates as unknown[]
  switch (g.type) {
    case 'Polygon': {
      const ring = (c?.[0] as unknown[]) ?? []
      const pts = ring.filter(isPair).map(([lng, lat]) => [lng, lat] as LngLat)
      return pts.length >= 4 ? { points: openRing(pts), closed: true } : null
    }
    case 'MultiPolygon':
      return shapeFromGeometry({ type: 'Polygon', coordinates: c?.[0] })
    case 'LineString': {
      const pts = (c ?? []).filter(isPair).map(([lng, lat]) => [lng, lat] as LngLat)
      return pts.length >= 2 ? { points: pts, closed: false } : null
    }
    case 'MultiLineString':
      return shapeFromGeometry({ type: 'LineString', coordinates: c?.[0] })
    case 'GeometryCollection':
      for (const sub of g.geometries ?? []) {
        const s = shapeFromGeometry(sub as typeof g)
        if (s) return s
      }
      return null
    default:
      return null
  }
}

/** Reads the first polygon or line from a GeoJSON document. */
export function parseGeoJSON(text: string): Shape | null {
  let doc: { type?: string; features?: { geometry?: unknown }[]; geometry?: unknown }
  try {
    doc = JSON.parse(text)
  } catch {
    return null
  }
  if (doc.type === 'FeatureCollection') {
    for (const f of doc.features ?? []) {
      const s = shapeFromGeometry(f.geometry as Parameters<typeof shapeFromGeometry>[0])
      if (s) return s
    }
    return null
  }
  if (doc.type === 'Feature')
    return shapeFromGeometry(doc.geometry as Parameters<typeof shapeFromGeometry>[0])
  return shapeFromGeometry(doc as Parameters<typeof shapeFromGeometry>[0])
}

/** Reads the first polygon or line from a KML document (Google Earth, My Maps, and our own export). */
export function parseKML(text: string): Shape | null {
  const read = (tag: 'Polygon' | 'LineString') => {
    const block = new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, 'i').exec(text)?.[0]
    const coords = block && /<coordinates>([\s\S]*?)<\/coordinates>/i.exec(block)?.[1]
    if (!coords) return null
    return coords
      .trim()
      .split(/\s+/)
      .map((t) => t.split(',').map(Number))
      .filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map(([lng, lat]) => [lng, lat] as LngLat)
  }
  const poly = read('Polygon')
  if (poly && poly.length >= 4) return { points: openRing(poly), closed: true }
  const line = read('LineString')
  if (line && line.length >= 2) return { points: line, closed: false }
  return null
}

export function parseShapeFile(text: string, fileName: string): Shape | null {
  return /\.kml$/i.test(fileName) || text.trimStart().startsWith('<') ? parseKML(text) : parseGeoJSON(text)
}

/** A small SVG picture of the shape, for history cards. */
export function shapeThumbnail(points: LngLat[], closed: boolean): string {
  const W = 160
  const H = 100
  const PAD = 14
  // Flatten with a simple equirectangular projection, scaled by latitude so shapes keep their proportions.
  const lat0 = (points.reduce((s, p) => s + p[1], 0) / points.length) * (Math.PI / 180)
  const xy = points.map(([lng, lat]) => [lng * Math.cos(lat0), -lat])
  const xs = xy.map((p) => p[0]!)
  const ys = xy.map((p) => p[1]!)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const spanX = Math.max(...xs) - minX || 1e-9
  const spanY = Math.max(...ys) - minY || 1e-9
  const k = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY)
  const offX = (W - spanX * k) / 2
  const offY = (H - spanY * k) / 2
  const d = xy
    .map(([x, y]) => `${(offX + (x! - minX) * k).toFixed(1)},${(offY + (y! - minY) * k).toFixed(1)}`)
    .join(' ')
  const shape = closed
    ? `<polygon points="${d}" fill="#F4B63F" fill-opacity=".85" stroke="#0A0A0B" stroke-width="3" stroke-linejoin="round"/>`
    : `<polyline points="${d}" fill="none" stroke="#0A0A0B" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#22B8A4"/>${shape}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

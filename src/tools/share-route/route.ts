/**
 * Pure helpers for "Share a route": cleaning up GPS readings, simplifying the line, packing a route into a
 * link (so no server is needed), GPX files, and working out where a follower is along the route.
 * Coordinates are [longitude, latitude], as in GeoJSON.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { distanceM, type LngLat } from '../land-measure/geo'

export type { LngLat }

export interface RouteNote {
  at: LngLat
  text: string
}

export interface Route {
  /** The well-known starting point, e.g. "Shoprite, Lekki roundabout". */
  from: string
  /** Where the route ends, e.g. "Ada's house". */
  to: string
  points: LngLat[]
  notes: RouteNote[]
}

// ---- Recording ----

/** Readings less precise than this are ignored while recording. */
export const MAX_ACCURACY_M = 35
/** Points closer together than this add nothing to the line. */
export const MIN_SPACING_M = 5
/** Faster than ~250 km/h between two readings means one of them is a GPS jump. */
export const MAX_SPEED_MS = 70

export interface Reading {
  lng: number
  lat: number
  accuracy: number
  time: number
}

export type ReadingVerdict = 'keep' | 'weak' | 'too-close' | 'jump'

/** Decides whether a new GPS reading should be added to the recorded line, given the last kept one. */
export function judgeReading(last: Reading | null, next: Reading): ReadingVerdict {
  if (next.accuracy > MAX_ACCURACY_M) return 'weak'
  if (!last) return 'keep'
  const d = distanceM([last.lng, last.lat], [next.lng, next.lat])
  if (d < MIN_SPACING_M) return 'too-close'
  const seconds = Math.max((next.time - last.time) / 1000, 0.5)
  // Allow for both readings' error, so a slow walker with a wobbly signal isn't mistaken for a jump.
  if ((d - last.accuracy - next.accuracy) / seconds > MAX_SPEED_MS) return 'jump'
  return 'keep'
}

// ---- Geometry ----

export function lengthM(points: LngLat[]): number {
  let sum = 0
  for (let i = 1; i < points.length; i++) sum += distanceM(points[i - 1]!, points[i]!)
  return sum
}

/** A flat x/y (metres) projection around a reference latitude: accurate enough over a few tens of km. */
function projector(lat0: number) {
  const k = 111_320
  const cos = Math.cos((lat0 * Math.PI) / 180)
  return (p: LngLat) => [p[0] * k * cos, p[1] * k] as const
}

/** Ramer–Douglas–Peucker: drops points that lie within `toleranceM` of the line through their neighbours. */
export function simplify(points: LngLat[], toleranceM = 4): LngLat[] {
  if (points.length <= 2) return points.slice()
  const proj = projector(points[0]![1])
  const xy = points.map(proj)
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let worst = -1
    let worstD = toleranceM
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(xy[i]!, xy[a]!, xy[b]!).d
      if (d > worstD) {
        worst = i
        worstD = d
      }
    }
    if (worst > 0) {
      keep[worst] = 1
      stack.push([a, worst], [worst, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

type XY = readonly [number, number]
/** Distance from p to segment ab, and how far along ab (0–1) the closest point is. */
function segmentDistance(p: XY, a: XY, b: XY) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0
  const x = a[0] + t * dx
  const y = a[1] + t * dy
  return { d: Math.hypot(p[0] - x, p[1] - y), t }
}

/** Cuts `startM` metres off the start of the line and `endM` off its end. */
export function trim(points: LngLat[], startM: number, endM: number): LngLat[] {
  const total = lengthM(points)
  if (points.length < 2 || startM + endM >= total) return points.length ? [pointAt(points, startM)] : []
  const from = Math.max(0, startM)
  const to = total - Math.max(0, endM)
  const out: LngLat[] = [pointAt(points, from)]
  let walked = 0
  for (let i = 1; i < points.length; i++) {
    walked += distanceM(points[i - 1]!, points[i]!)
    if (walked > from && walked < to) out.push(points[i]!)
  }
  out.push(pointAt(points, to))
  return out
}

/** The point `m` metres along the line. */
export function pointAt(points: LngLat[], m: number): LngLat {
  let walked = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const d = distanceM(a, b)
    if (walked + d >= m) {
      const t = d ? (m - walked) / d : 0
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    walked += d
  }
  return points.at(-1)!
}

export interface Progress {
  /** How far the follower is from the route line, in metres. */
  offRouteM: number
  /** The closest point on the route. */
  nearest: LngLat
  /** Distance along the route to that point, and what's left from there to the end. */
  alongM: number
  remainingM: number
  totalM: number
}

/**
 * Where someone is relative to the route. When `hintAlongM` (their last known progress) is given, a nearby
 * stretch ahead of it wins over an equally close one elsewhere, so routes that pass the same road twice
 * don't make progress jump around.
 */
export function progressOn(points: LngLat[], at: LngLat, hintAlongM?: number): Progress {
  const proj = projector(at[1])
  const p = proj(at)
  let best: { score: number; d: number; along: number; nearest: LngLat } | null = null
  let walked = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const seg = distanceM(a, b)
    const { d, t } = segmentDistance(p, proj(a), proj(b))
    const along = walked + seg * t
    // Penalise going backwards (or leaping far ahead) a little, relative to where they were.
    const score = hintAlongM === undefined ? d : d + Math.max(0, hintAlongM - along - 30) * 0.5
    if (!best || score < best.score)
      best = { score, d, along, nearest: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
    walked += seg
  }
  if (!best) {
    const only = points[0] ?? at
    return { offRouteM: distanceM(only, at), nearest: only, alongM: 0, remainingM: 0, totalM: 0 }
  }
  return {
    offRouteM: best.d,
    nearest: best.nearest,
    alongM: best.along,
    remainingM: Math.max(0, walked - best.along),
    totalM: walked,
  }
}

/** Notes that are still near the line after trimming (a note by a trimmed-off gate would give it away). */
export function notesNear(points: LngLat[], notes: RouteNote[], withinM = 60): RouteNote[] {
  return notes.filter((n) => points.length > 1 && progressOn(points, n.at).offRouteM <= withinM)
}

// ---- Links ----

const SCALE = 1e5 // ~1 m precision
const VERSION = 1

function pushVarint(out: number[], n: number) {
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80)
    n = Math.floor(n / 128)
  }
  out.push(n)
}
const zigzag = (n: number) => (n < 0 ? -n * 2 - 1 : n * 2)
const unzigzag = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2)

function toBase64Url(bytes: Uint8Array) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromBase64Url(text: string) {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/**
 * Packs a route into a short, URL-safe string: names and notes as JSON, then the points as variable-length
 * deltas (a couple of bytes each), all deflate-compressed.
 */
export function encodeRoute(route: Route): string {
  const ints = (p: LngLat) => [Math.round(p[0] * SCALE), Math.round(p[1] * SCALE)] as const
  const meta = JSON.stringify({
    f: route.from,
    t: route.to,
    n: route.notes.map((n) => [...ints(n.at), n.text]),
  })
  const bytes: number[] = [VERSION]
  const metaBytes = strToU8(meta)
  pushVarint(bytes, metaBytes.length)
  bytes.push(...metaBytes)
  pushVarint(bytes, route.points.length)
  let prev = [0, 0]
  for (const p of route.points) {
    const [x, y] = ints(p)
    pushVarint(bytes, zigzag(x - prev[0]!))
    pushVarint(bytes, zigzag(y - prev[1]!))
    prev = [x, y]
  }
  return toBase64Url(deflateSync(Uint8Array.from(bytes), { level: 9 }))
}

/** Reads a string made by encodeRoute. Returns null if it's damaged or from a newer version. */
export function decodeRoute(text: string): Route | null {
  try {
    const bytes = inflateSync(fromBase64Url(text))
    let i = 0
    const varint = () => {
      let n = 0
      let mul = 1
      for (;;) {
        const b = bytes[i++]
        if (b === undefined) throw new Error('truncated')
        n += (b & 0x7f) * mul
        if (b < 0x80) return n
        mul *= 128
      }
    }
    if (bytes[i++] !== VERSION) return null
    const metaLen = varint()
    const meta = JSON.parse(strFromU8(bytes.subarray(i, i + metaLen))) as {
      f?: unknown
      t?: unknown
      n?: unknown
    }
    i += metaLen
    const count = varint()
    const points: LngLat[] = []
    let x = 0
    let y = 0
    for (let k = 0; k < count; k++) {
      x += unzigzag(varint())
      y += unzigzag(varint())
      points.push([x / SCALE, y / SCALE])
    }
    const notes = (Array.isArray(meta.n) ? meta.n : [])
      .filter(
        (n): n is [number, number, string] =>
          Array.isArray(n) &&
          typeof n[0] === 'number' &&
          typeof n[1] === 'number' &&
          typeof n[2] === 'string',
      )
      .map(([nx, ny, t]) => ({ at: [nx / SCALE, ny / SCALE] as LngLat, text: t }))
    if (points.length < 2) return null
    return {
      from: typeof meta.f === 'string' ? meta.f : '',
      to: typeof meta.t === 'string' ? meta.t : '',
      points,
      notes,
    }
  } catch {
    return null
  }
}

export const ROUTE_HASH = 'r'
export const shareUrl = (origin: string, route: Route) =>
  `${origin}/tools/share-route#${ROUTE_HASH}=${encodeRoute(route)}`

/** The route in a link's #r=… part, if any. */
export function routeFromHash(hash: string): Route | null {
  const m = new RegExp(`[#&]${ROUTE_HASH}=([\\w-]+)`).exec(hash)
  return m ? decodeRoute(m[1]!) : null
}

export const routeTitle = (r: Route) => `${r.from.trim() || 'Start'} → ${r.to.trim() || 'Destination'}`

// ---- GPX ----

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const unesc = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

export function toGPX(route: Route): string {
  const pt = (tag: string, [lng, lat]: LngLat, inner = '') =>
    `<${tag} lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}">${inner}</${tag}>`
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Allume" xmlns="http://www.topografix.com/GPX/1/1">',
    `<metadata><name>${esc(routeTitle(route))}</name></metadata>`,
    ...route.notes.map((n) => pt('wpt', n.at, `<name>${esc(n.text)}</name>`)),
    `<trk><name>${esc(routeTitle(route))}</name>`,
    `<desc>${esc(JSON.stringify({ from: route.from, to: route.to }))}</desc>`,
    '<trkseg>',
    ...route.points.map((p) => pt('trkpt', p)),
    '</trkseg></trk>',
    '</gpx>',
  ].join('\n')
}

/** Reads a track (or route) and its waypoints from a GPX file, from Allume or another app. */
export function parseGPX(text: string, fileName = ''): Route | null {
  const pts = (tag: string, within: string) =>
    [...within.matchAll(new RegExp(`<${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`, 'gi'))]
      .map((m) => {
        const lat = Number(/\blat\s*=\s*["']([^"']+)/i.exec(m[1]!)?.[1])
        const lon = Number(/\blon\s*=\s*["']([^"']+)/i.exec(m[1]!)?.[1])
        const name = /<name>([\s\S]*?)<\/name>/i.exec(m[2] ?? '')?.[1]
        return { at: [lon, lat] as LngLat, name: name ? unesc(name).trim() : '' }
      })
      .filter((p) => Number.isFinite(p.at[0]) && Number.isFinite(p.at[1]))
  let points = pts('trkpt', text).map((p) => p.at)
  if (points.length < 2) points = pts('rtept', text).map((p) => p.at)
  if (points.length < 2) return null
  const notes = pts('wpt', text)
    .filter((w) => w.name)
    .map((w) => ({ at: w.at, text: w.name }))
  let from = ''
  let to = ''
  const desc = /<trk>[\s\S]*?<desc>([\s\S]*?)<\/desc>/i.exec(text)?.[1]
  try {
    const d = desc ? (JSON.parse(unesc(desc)) as { from?: unknown; to?: unknown }) : null
    if (typeof d?.from === 'string') from = d.from
    if (typeof d?.to === 'string') to = d.to
  } catch {
    // Another app's description: just text.
  }
  if (!from && !to) to = fileName.replace(/\.gpx$/i, '')
  return { from, to, points, notes }
}

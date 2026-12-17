/**
 * Esri World Imagery has high-zoom photos for some places only: e.g. zoom 19 in big cities, 17 in rural areas.
 * Past that, its tiles are a grey "Map data not yet available" picture. Esri's tilemap service tells us which
 * zooms really have imagery at a spot, so the map can stop zooming in just before the placeholder appears.
 */

export const IMAGERY_MAX_ZOOM = 19
export const IMAGERY_MIN_CHECK = 13
/** How many zoom levels past the sharpest real imagery the map may go, by enlarging it (3 = 8×). */
export const STRETCH_LEVELS = 3
const BASE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer'
const TILEMAP = `${BASE}/tilemap`
export const tileUrl = (z: number, y: number, x: number) => `${BASE}/tile/${z}/${y}/${x}`

/** Web Mercator tile containing a point, as used by the map's tile URLs ({z}/{y}/{x}). */
export function tileFor(lng: number, lat: number, z: number) {
  const n = 2 ** z
  const clampedLat = Math.max(Math.min(lat, 85.0511), -85.0511)
  const r = (clampedLat * Math.PI) / 180
  const x = Math.min(n - 1, Math.max(0, Math.floor(((lng + 180) / 360) * n)))
  const y = Math.min(
    n - 1,
    Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)),
  )
  return { x, y, z }
}

/**
 * The map zoom limit that keeps a 256 px raster source at or below `tileZoom`.
 * MapLibre measures zoom in 512 px tiles and rounds to the nearest level, so it loads 256 px tiles at
 * round(mapZoom + 1). That stays at or below `tileZoom` while mapZoom < tileZoom − 0.5.
 */
export const mapZoomLimit = (tileZoom: number) => tileZoom - 0.51

/** The zoom limit with stretching: a few levels past the sharpest imagery, but never past `cap`. */
export const stretchedZoomLimit = (tileZoom: number, cap: number) =>
  Math.min(cap, mapZoomLimit(tileZoom + STRETCH_LEVELS))

/**
 * Esri's tilemap answers for a block of tiles at once. We ask in 8 × 8 blocks, so neighbouring tiles share one
 * small request and the answer is usually already here by the time a tile needs it.
 */
const BLOCK = 8
type Block = { data: number[]; top: number; left: number; width: number }
const blocks = new Map<string, Promise<Block>>()

async function hasImagery(lng: number, lat: number, z: number, fetchImpl: typeof fetch): Promise<boolean> {
  const { x, y } = tileFor(lng, lat, z)
  return hasImageryTile(z, y, x, fetchImpl)
}

/** Whether Esri has a real photo (not the placeholder) for one tile. Cached; failures aren't remembered. */
export async function hasImageryTile(z: number, y: number, x: number, fetchImpl: typeof fetch = fetch) {
  const top = Math.floor(y / BLOCK) * BLOCK
  const left = Math.floor(x / BLOCK) * BLOCK
  const key = `${z}/${top}/${left}`
  let hit = blocks.get(key)
  if (!hit) {
    hit = fetchImpl(`${TILEMAP}/${key}/${BLOCK}/${BLOCK}?f=json`)
      .then(
        (r) =>
          r.json() as Promise<{ data?: number[]; location?: { top: number; left: number; width: number } }>,
      )
      .then((d) => ({ data: d.data ?? [], top, left, width: BLOCK, ...d.location }))
    // A failed lookup shouldn't be remembered: try again next time.
    hit.catch(() => blocks.delete(key))
    blocks.set(key, hit)
  }
  const b = await hit
  return b.data[(y - b.top) * b.width + (x - b.left)] === 1
}

/**
 * Deepest zoom with real imagery at a point. All zooms are checked at once (tiny JSON answers), so the
 * result comes back in one round trip, and is cached per tile. If the service can't be reached, assumes
 * full depth.
 */
export async function imageryMaxZoomAt(
  lng: number,
  lat: number,
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const zooms: number[] = []
  for (let z = IMAGERY_MAX_ZOOM; z > IMAGERY_MIN_CHECK; z--) zooms.push(z)
  try {
    const found = await Promise.all(zooms.map((z) => hasImagery(lng, lat, z, fetchImpl)))
    return zooms.find((_, i) => found[i]) ?? IMAGERY_MIN_CHECK
  } catch {
    return IMAGERY_MAX_ZOOM
  }
}

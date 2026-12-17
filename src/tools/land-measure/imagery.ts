/**
 * Esri World Imagery has high-zoom photos for some places only: e.g. zoom 19 in big cities, 17 in rural areas.
 * Past that, its tiles are a grey "Map data not yet available" picture. Esri's tilemap service tells us which
 * zooms really have imagery at a spot, so the map can stop zooming in just before the placeholder appears.
 */

export const IMAGERY_MAX_ZOOM = 19
const IMAGERY_MIN_CHECK = 13
const TILEMAP = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tilemap'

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

const cache = new Map<string, Promise<boolean>>()

async function hasImagery(lng: number, lat: number, z: number, fetchImpl: typeof fetch): Promise<boolean> {
  const { x, y } = tileFor(lng, lat, z)
  const key = `${z}/${y}/${x}`
  let hit = cache.get(key)
  if (!hit) {
    hit = fetchImpl(`${TILEMAP}/${key}/1/1?f=json`)
      .then((r) => r.json() as Promise<{ data?: number[] }>)
      .then((d) => d.data?.[0] === 1)
    // A failed lookup shouldn't be remembered: try again next time.
    hit.catch(() => cache.delete(key))
    cache.set(key, hit)
  }
  return hit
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

/**
 * Satellite tiles past the sharpest imagery Esri has for a spot. Instead of Esri's grey "Map data not yet
 * available" picture, we take the deepest real tile covering that spot, cut out the matching piece, and
 * enlarge it. Blurry, but it lets people zoom in further to place corners precisely.
 *
 * Registered with MapLibre as the `esri-stretch://{z}/{y}/{x}` tile protocol.
 */
import { hasImageryTile, IMAGERY_MAX_ZOOM, IMAGERY_MIN_CHECK, tileUrl } from './imagery'

const SIZE = 256

/** Where to take the pixels for tile z/y/x from, given the deepest zoom `k` with real imagery there. */
export function stretchPlan(z: number, y: number, x: number, k: number) {
  const f = 2 ** (z - k)
  const size = SIZE / f
  return { z: k, y: Math.floor(y / f), x: Math.floor(x / f), sx: (x % f) * size, sy: (y % f) * size, size }
}

/** Deepest zoom (≤ z) with real imagery for this tile, checking its ancestors. Failures assume full depth. */
export async function deepestFor(z: number, y: number, x: number, fetchImpl: typeof fetch = fetch) {
  const top = Math.min(z, IMAGERY_MAX_ZOOM)
  if (top <= IMAGERY_MIN_CHECK) return top
  const zooms: number[] = []
  for (let k = top; k > IMAGERY_MIN_CHECK; k--) zooms.push(k)
  try {
    const found = await Promise.all(
      zooms.map((k) =>
        hasImageryTile(k, Math.floor(y / 2 ** (z - k)), Math.floor(x / 2 ** (z - k)), fetchImpl),
      ),
    )
    return zooms.find((_, i) => found[i]) ?? IMAGERY_MIN_CHECK
  } catch {
    return top
  }
}

/** Decoded source tiles, shared by the neighbouring tiles cut from them. Small, because each is 256 KB. */
const bitmaps = new Map<string, Promise<ImageBitmap>>()
function sourceBitmap(z: number, y: number, x: number) {
  const key = `${z}/${y}/${x}`
  let hit = bitmaps.get(key)
  if (!hit) {
    hit = fetch(tileUrl(z, y, x))
      .then((r) => {
        if (!r.ok) throw new Error(`tile ${r.status}`)
        return r.blob()
      })
      .then((b) => createImageBitmap(b))
    hit.catch(() => bitmaps.delete(key))
    bitmaps.set(key, hit)
    if (bitmaps.size > 48) bitmaps.delete(bitmaps.keys().next().value!)
  }
  return hit
}

async function enlarge(z: number, y: number, x: number, k: number): Promise<ArrayBuffer> {
  const plan = stretchPlan(z, y, x, k)
  const bitmap = await sourceBitmap(plan.z, plan.y, plan.x)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, plan.sx, plan.sy, plan.size, plan.size, 0, 0, SIZE, SIZE)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.9),
  )
  return blob.arrayBuffer()
}

export async function loadStretchedTile(
  params: { url: string },
  abort: AbortController,
): Promise<{ data: ArrayBuffer }> {
  const m = /(\d+)\/(\d+)\/(\d+)$/.exec(params.url)
  if (!m) throw new Error(`Bad tile URL ${params.url}`)
  const [z, y, x] = [Number(m[1]), Number(m[2]), Number(m[3])]
  // Check first (usually instant: answers come in blocks shared with neighbouring tiles), so Esri is never
  // asked for its placeholder pictures.
  const k = await deepestFor(z, y, x)
  if (k === z) {
    const r = await fetch(tileUrl(z, y, x), { signal: abort.signal })
    if (!r.ok) throw new Error(`tile ${r.status}`)
    return { data: await r.arrayBuffer() }
  }
  return { data: await enlarge(z, y, x, k) }
}

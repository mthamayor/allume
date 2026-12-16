import { FFmpeg } from '@ffmpeg/ffmpeg'

/**
 * The FFmpeg engine (~31 MB of WebAssembly) is loaded from the free jsDelivr CDN rather than our own site,
 * because Cloudflare Pages rejects files over 25 MB. The version is pinned so a CDN update can't change behaviour.
 *
 * We use the single-threaded build on purpose: the multi-threaded one (@ffmpeg/core-mt 0.12.x) deadlocks on
 * our palette filter, it needs cross-origin isolation headers, and single-threaded is already fast for short clips.
 */
const CORE_VERSION = '0.12.10'
const cdn = (file: string) => `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm/${file}`

/** Approximate engine size, used for progress when the CDN sends compressed data without a usable length. */
const APPROX_WASM_BYTES = 32_200_000

let instance: Promise<FFmpeg> | null = null

/**
 * Downloads a file into a blob: URL (so workers can load it), reporting progress.
 * Written here because @ffmpeg/util's toBlobURL breaks when the CDN compresses the response.
 */
async function fetchBlobURL(url: string, type: string, onProgress?: (fraction: number) => void) {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Download failed: ${res.status} ${url}`)
  const encoded = res.headers.get('content-encoding')
  const length = Number(res.headers.get('content-length'))
  const total = !encoded && length > 0 ? length : APPROX_WASM_BYTES
  const reader = res.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.byteLength
    onProgress?.(Math.min(received / total, 0.99))
  }
  onProgress?.(1)
  return URL.createObjectURL(new Blob(chunks, { type }))
}

/**
 * Loads FFmpeg once. The first time it downloads the engine; the browser caches it after that.
 * `onProgress` receives 0–1 while the engine downloads.
 */
export function getFFmpeg(onProgress?: (fraction: number) => void): Promise<FFmpeg> {
  if (!instance) {
    instance = (async () => {
      const ffmpeg = new FFmpeg()
      const [wasmURL, coreURL] = await Promise.all([
        fetchBlobURL(cdn('ffmpeg-core.wasm'), 'application/wasm', onProgress),
        fetchBlobURL(cdn('ffmpeg-core.js'), 'text/javascript'),
      ])
      await ffmpeg.load({ coreURL, wasmURL })
      return ffmpeg
    })()
    instance.catch(() => {
      instance = null
    })
  }
  return instance
}

/** Stops any running job. FFmpeg can't be paused, so this throws the instance away; the next job loads a new one. */
export async function terminateFFmpeg() {
  if (!instance) return
  const current = instance
  instance = null
  try {
    ;(await current).terminate()
  } catch {
    // It was still loading or already gone: nothing to stop.
  }
}

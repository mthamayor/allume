/** Pure helpers for turning user settings into an FFmpeg command. Kept free of browser APIs so they're testable. */

export type Quality = 'small' | 'balanced' | 'high'

export interface GifOptions {
  inputName: string
  start: number // seconds
  end: number // seconds
  fps: number
  width: number // output width in px; height keeps the aspect ratio
  quality: Quality
  loop: boolean
}

export const QUALITY: Record<
  Quality,
  { label: string; colors: number; dither: string; bytesPerPixel: number }
> = {
  small: { label: 'Small', colors: 64, dither: 'bayer:bayer_scale=3', bytesPerPixel: 0.06 },
  balanced: { label: 'Balanced', colors: 128, dither: 'bayer:bayer_scale=4', bytesPerPixel: 0.1 },
  high: { label: 'High', colors: 256, dither: 'sierra2_4a', bytesPerPixel: 0.16 },
}

export const FPS_OPTIONS = [10, 15, 24, 30] as const

/** Longest clip we allow, to stay within browser memory limits. */
export const MAX_CLIP_SECONDS = 30
export const MAX_WIDTH = 1280

export const OUTPUT_NAME = 'output.gif'

/**
 * Builds FFmpeg arguments for a good-looking GIF: a palette is generated from the clip
 * itself (palettegen) and then applied with dithering (paletteuse), in a single pass.
 */
export function buildGifArgs(o: GifOptions): string[] {
  const duration = Math.max(0.1, o.end - o.start)
  const q = QUALITY[o.quality]
  const width = Math.round(Math.min(Math.max(o.width, 16), MAX_WIDTH))
  const filters = [`fps=${o.fps}`, `scale=${width}:-1:flags=lanczos`, 'split[s0][s1]'].join(',')
  const graph = `${filters};[s0]palettegen=max_colors=${q.colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=${q.dither}:diff_mode=rectangle`
  return [
    '-ss',
    o.start.toFixed(3),
    '-t',
    duration.toFixed(3),
    '-i',
    o.inputName,
    '-filter_complex',
    graph,
    '-loop',
    o.loop ? '0' : '-1',
    '-y',
    OUTPUT_NAME,
  ]
}

export function frameCount(o: Pick<GifOptions, 'start' | 'end' | 'fps'>) {
  return Math.max(1, Math.round((o.end - o.start) * o.fps))
}

/** A rough guess of the GIF's size in bytes. Real size depends a lot on how much the picture changes. */
export function estimateGifBytes(
  o: Pick<GifOptions, 'start' | 'end' | 'fps' | 'width' | 'quality'>,
  aspect: number, // height / width of the source video
) {
  const height = Math.round(o.width * aspect)
  return frameCount(o) * o.width * height * QUALITY[o.quality].bytesPerPixel
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds - m * 60
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`
}

/** Parses "time=00:00:02.10" from an FFmpeg log line into seconds, or null. */
export function parseLogTime(line: string): number | null {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line)
  if (!m) return null
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

/** A safe file name for the FFmpeg virtual file system, keeping the original extension. */
export function inputNameFor(fileName: string) {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(fileName)?.[1]?.toLowerCase() ?? 'mp4'
  return `input.${ext}`
}

export function gifNameFor(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-') || 'clip'
  return `${base}.gif`
}

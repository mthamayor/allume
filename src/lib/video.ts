/** Video helpers shared by the FFmpeg tools (MP4 → GIF, Trim, Compress). */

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

const extOf = (fileName: string) => /\.([a-z0-9]{1,5})$/i.exec(fileName)?.[1]?.toLowerCase() ?? 'mp4'

/** A safe file name for the FFmpeg virtual file system, keeping the original extension. */
export function inputNameFor(fileName: string) {
  return `input.${extOf(fileName)}`
}

/** "My clip (1).mov" + "trimmed", "mp4" → "My-clip-1-trimmed.mp4" */
export function outputNameFor(fileName: string, suffix: string, ext: string) {
  const base =
    fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^\w.-]+/g, '-')
      .replace(/-+$/, '') || 'video'
  return `${base}-${suffix}.${ext}`
}

const MIME: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
}
export const mimeFor = (ext: string) => MIME[ext] ?? 'video/mp4'

/** Containers a fast (copy) trim can write back to as they are. */
const COPY_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv'])

export type TrimMode = 'fast' | 'exact'

/**
 * Fast: copies the streams, so it's near-instant and lossless, but the cut snaps to the nearest keyframe
 * (often up to a couple of seconds early). Exact: re-encodes to H.264/AAC MP4, slower but frame-accurate.
 */
export function buildTrimArgs(o: { inputName: string; start: number; end: number; mode: TrimMode }) {
  const inExt = extOf(o.inputName)
  const ext = o.mode === 'fast' ? (COPY_EXTS.has(inExt) ? inExt : 'mp4') : 'mp4'
  const output = `output.${ext}`
  const seek = ['-ss', o.start.toFixed(3), '-i', o.inputName, '-t', (o.end - o.start).toFixed(3)]
  const codec =
    o.mode === 'fast'
      ? ['-c', 'copy', '-avoid_negative_ts', 'make_zero']
      : [
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '20',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '160k',
        ]
  const faststart = ext === 'mp4' || ext === 'mov' ? ['-movflags', '+faststart'] : []
  return { args: [...seek, ...codec, ...faststart, output], output, ext }
}

export type CompressPreset = 'small' | 'balanced' | 'high' | 'target'

export const PRESETS: {
  id: Exclude<CompressPreset, 'target'>
  label: string
  detail: string
  maxSide: number | null
  crf: number
  audio: number
}[] = [
  {
    id: 'small',
    label: 'Smallest',
    detail: 'Up to 720p. Great for messaging.',
    maxSide: 720,
    crf: 30,
    audio: 96,
  },
  {
    id: 'balanced',
    label: 'Balanced',
    detail: 'Up to 1080p. Looks good, much smaller.',
    maxSide: 1080,
    crf: 26,
    audio: 128,
  },
  {
    id: 'high',
    label: 'High quality',
    detail: 'Keeps the size. A gentle squeeze.',
    maxSide: null,
    crf: 22,
    audio: 160,
  },
]

/** Common limits people compress for. */
export const TARGETS_MB = [8, 16, 25, 50]

/**
 * Video bitrate (kbit/s) to land under a file size, leaving room for audio and container overhead.
 * Returns null when the size is too small for that length to look acceptable.
 */
export function targetVideoKbps(targetMB: number, durationS: number, audioKbps: number): number | null {
  const totalKbps = (targetMB * 8 * 1000 * 0.94) / durationS // 6% headroom
  const video = Math.floor(totalKbps - audioKbps)
  return video >= 150 ? video : null
}

/** Picks a resolution that suits a bitrate, so low bitrates don't turn into blocky mush. */
export function maxSideForKbps(kbps: number) {
  return kbps < 700 ? 480 : kbps < 1800 ? 720 : 1080
}

/** Scales so the shorter side is at most `maxSide` (keeps portrait videos portrait), never upscaling. */
export function scaleFilter(maxSide: number) {
  return `scale='if(gte(iw,ih),-2,min(iw,${maxSide}))':'if(gte(iw,ih),min(ih,${maxSide}),-2)'`
}

export function buildCompressArgs(o: {
  inputName: string
  preset: CompressPreset
  targetMB?: number
  duration: number
  removeAudio: boolean
}): { args: string[]; output: string } | { error: string } {
  const output = 'output.mp4'
  let maxSide: number | null
  let rate: string[]
  let audioKbps: number
  if (o.preset === 'target') {
    audioKbps = 96
    const kbps = targetVideoKbps(o.targetMB ?? 25, o.duration, o.removeAudio ? 0 : audioKbps)
    if (!kbps)
      return {
        error: `This video is too long to fit in ${o.targetMB} MB at a watchable quality. Try a bigger size, or trim it first.`,
      }
    maxSide = maxSideForKbps(kbps)
    rate = ['-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.3)}k`, '-bufsize', `${kbps * 2}k`]
  } else {
    const p = PRESETS.find((x) => x.id === o.preset)!
    maxSide = p.maxSide
    audioKbps = p.audio
    rate = ['-crf', String(p.crf)]
  }
  return {
    args: [
      '-i',
      o.inputName,
      ...(maxSide ? ['-vf', scaleFilter(maxSide)] : []),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      ...rate,
      '-pix_fmt',
      'yuv420p',
      ...(o.removeAudio ? ['-an'] : ['-c:a', 'aac', '-b:a', `${audioKbps}k`]),
      '-movflags',
      '+faststart',
      output,
    ],
    output,
  }
}

/** Crops to a rectangle (in pixels, even sizes) and re-encodes as MP4. Crop can't be done by copying streams. */
export function buildCropArgs(o: {
  inputName: string
  crop: { x: number; y: number; w: number; h: number }
}) {
  const { x, y, w, h } = o.crop
  const output = 'output.mp4'
  return {
    args: [
      '-i',
      o.inputName,
      '-vf',
      `crop=${w}:${h}:${x}:${y}`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      output,
    ],
    output,
  }
}

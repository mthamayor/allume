/** FFmpeg commands for pulling the sound out of a video. */

export type AudioFormat = 'original' | 'mp3' | 'wav'
export const MP3_KBPS = [128, 192, 320] as const

/** Reads the first audio codec and the length from FFmpeg's description of a file. */
export function parseMediaInfo(info: string): { codec: string | null; duration: number } {
  const codec = /Stream #\d+:\d+.*?: Audio: (\w+)/.exec(info)?.[1] ?? null
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(info)
  return { codec, duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0 }
}

interface Target {
  ext: string
  type: string
  codec: string[]
}
const M4A = { ext: 'm4a', type: 'audio/mp4' }
const WAV = { ext: 'wav', type: 'audio/wav' }

/** A file type that can hold the video's audio untouched, or the closest conversion when none is widely playable. */
function originalTarget(codec: string): Target {
  const copy = ['-c:a', 'copy']
  switch (codec) {
    case 'aac':
    case 'alac':
      return { ...M4A, codec: copy }
    case 'mp3':
      return { ext: 'mp3', type: 'audio/mpeg', codec: copy }
    case 'opus':
    case 'vorbis':
      return { ext: 'ogg', type: 'audio/ogg', codec: copy }
    case 'flac':
      return { ext: 'flac', type: 'audio/flac', codec: copy }
    case 'pcm_s16le':
    case 'pcm_s24le':
      return { ...WAV, codec: copy }
    // Big-endian PCM (some cameras' MOV files): WAV needs the bytes the other way round, which loses nothing.
    case 'pcm_s16be':
      return { ...WAV, codec: ['-c:a', 'pcm_s16le'] }
    case 'pcm_s24be':
      return { ...WAV, codec: ['-c:a', 'pcm_s24le'] }
    default:
      return { ...M4A, codec: ['-c:a', 'aac', '-b:a', '256k'] }
  }
}

export function buildAudioArgs(o: {
  inputName: string
  format: AudioFormat
  /** The video's audio codec, from parseMediaInfo. */
  codec: string
  mp3Kbps: number
  /** Leave out to take the whole video. */
  range: { start: number; end: number } | null
}) {
  const target: Target =
    o.format === 'mp3'
      ? { ext: 'mp3', type: 'audio/mpeg', codec: ['-c:a', 'libmp3lame', '-b:a', `${o.mp3Kbps}k`] }
      : o.format === 'wav'
        ? { ...WAV, codec: ['-c:a', 'pcm_s16le'] }
        : originalTarget(o.codec)
  const output = `output.${target.ext}`
  const args = [
    ...(o.range ? ['-ss', o.range.start.toFixed(3)] : []),
    '-i',
    o.inputName,
    ...(o.range ? ['-t', (o.range.end - o.range.start).toFixed(3)] : []),
    '-map',
    '0:a:0',
    // Phone videos can carry the place they were filmed: don't pass that on.
    '-map_metadata',
    '-1',
    ...target.codec,
    // Seeking lands on a video keyframe, which can be seconds early: drop the audio before the chosen start.
    ...(o.range && target.codec.includes('copy') ? ['-copypriorss', '0'] : []),
    ...(target.ext === 'm4a' ? ['-movflags', '+faststart'] : []),
    output,
  ]
  return { args, output, ext: target.ext, type: target.type }
}

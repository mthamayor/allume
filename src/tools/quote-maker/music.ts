/** The user's own song: reading it, and cutting it to fit the video. */
const RATE = 48_000
const FADE_OUT = 1.5
export const MAX_MUSIC_BYTES = 40 * 1024 * 1024

const decode = async (file: Blob) =>
  new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer())

/** Length of a song in seconds. Throws if the browser can't play this kind of file. */
export const musicLength = async (file: Blob) => (await decode(file)).duration

/** The song from `start`, repeated if it's shorter than the video, fading out at the end. */
export async function mixMusic(file: Blob, start: number, length: number, volume: number) {
  const song = await decode(file)
  const from = start < song.duration - 0.5 ? start : 0
  const ctx = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE)
  const player = ctx.createBufferSource()
  player.buffer = song
  player.loop = true
  player.loopStart = from
  player.loopEnd = song.duration
  const gain = ctx.createGain()
  const fade = Math.min(FADE_OUT, length / 3)
  // Starting mid-song from silence avoids a click.
  gain.gain.setValueAtTime(from > 0 ? 0 : volume, 0)
  gain.gain.linearRampToValueAtTime(volume, 0.08)
  gain.gain.setValueAtTime(volume, length - fade)
  gain.gain.linearRampToValueAtTime(0, length)
  player.connect(gain).connect(ctx.destination)
  player.start(0, from)
  return ctx.startRendering()
}

import { describe, expect, it } from 'vitest'
import { buildAudioArgs, parseMediaInfo } from './audio'

const INFO = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'input.mp4':
  Duration: 00:01:02.50, start: 0.000000, bitrate: 1205 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p, 1280x720
  Stream #0:1[0x2](eng): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s`

const build = (o: Partial<Parameters<typeof buildAudioArgs>[0]>) =>
  buildAudioArgs({
    inputName: 'input.mp4',
    format: 'original',
    codec: 'aac',
    mp3Kbps: 192,
    range: null,
    ...o,
  })

describe('parseMediaInfo', () => {
  it('finds the audio codec and length', () => {
    expect(parseMediaInfo(INFO)).toEqual({ codec: 'aac', duration: 62.5 })
  })
  it('notices when there is no sound', () => {
    expect(parseMediaInfo(INFO.split('\n').slice(0, 3).join('\n')).codec).toBeNull()
  })
})

describe('buildAudioArgs', () => {
  it('copies the original audio into a container that suits it', () => {
    expect(build({}).args.join(' ')).toBe(
      '-i input.mp4 -map 0:a:0 -map_metadata -1 -c:a copy -movflags +faststart output.m4a',
    )
    expect(build({ codec: 'opus' }).ext).toBe('ogg')
    expect(build({ codec: 'mp3' }).ext).toBe('mp3')
  })
  it('converts audio that can’t be copied into a common file', () => {
    expect(build({ codec: 'pcm_s16be' }).args).toContain('pcm_s16le')
    const ac3 = build({ codec: 'ac3' })
    expect(ac3.ext).toBe('m4a')
    expect(ac3.args).toContain('256k')
  })
  it('takes only the chosen part', () => {
    const { args } = build({ range: { start: 1.5, end: 4 } })
    expect(args.slice(0, 6)).toEqual(['-ss', '1.500', '-i', 'input.mp4', '-t', '2.500'])
    expect(args).toContain('-copypriorss')
  })
  it('makes MP3 at the chosen quality, and WAV', () => {
    expect(build({ format: 'mp3', mp3Kbps: 320 }).args.join(' ')).toContain('libmp3lame -b:a 320k output.mp3')
    expect(build({ format: 'wav' }).output).toBe('output.wav')
  })
})

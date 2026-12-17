import { describe, expect, it } from 'vitest'
import {
  buildCompressArgs,
  buildCropArgs,
  buildTrimArgs,
  maxSideForKbps,
  outputNameFor,
  scaleFilter,
  targetVideoKbps,
} from './video'

describe('buildTrimArgs', () => {
  it('copies streams for a fast trim, keeping the container', () => {
    const { args, output, ext } = buildTrimArgs({ inputName: 'input.mov', start: 2, end: 7.5, mode: 'fast' })
    expect(ext).toBe('mov')
    expect(output).toBe('output.mov')
    expect(args.join(' ')).toBe(
      '-ss 2.000 -i input.mov -t 5.500 -c copy -avoid_negative_ts make_zero -movflags +faststart output.mov',
    )
  })
  it('re-encodes to MP4 for an exact trim', () => {
    const { args, ext } = buildTrimArgs({ inputName: 'input.webm', start: 0, end: 3, mode: 'exact' })
    expect(ext).toBe('mp4')
    expect(args).toContain('libx264')
    expect(args.at(-1)).toBe('output.mp4')
  })
  it('falls back to MP4 for containers it can’t copy into', () => {
    expect(buildTrimArgs({ inputName: 'input.m4v', start: 0, end: 1, mode: 'fast' }).ext).toBe('mp4')
  })
})

describe('compression', () => {
  it('works out a bitrate to fit a size', () => {
    // 60 s into 16 MB with 96 kbit/s audio: 16*8*1000*0.94/60 − 96 ≈ 1909
    expect(targetVideoKbps(16, 60, 96)).toBe(1909)
    expect(targetVideoKbps(8, 600, 96)).toBeNull() // 10 minutes into 8 MB is hopeless
  })
  it('picks a resolution for the bitrate', () => {
    expect(maxSideForKbps(500)).toBe(480)
    expect(maxSideForKbps(1200)).toBe(720)
    expect(maxSideForKbps(4000)).toBe(1080)
  })
  it('builds preset and target commands', () => {
    const small = buildCompressArgs({
      inputName: 'input.mp4',
      preset: 'small',
      duration: 30,
      removeAudio: false,
    })
    expect('args' in small && small.args.join(' ')).toContain(`-vf ${scaleFilter(720)} -c:v libx264`)
    expect('args' in small && small.args).toContain('-crf')

    const high = buildCompressArgs({
      inputName: 'input.mp4',
      preset: 'high',
      duration: 30,
      removeAudio: true,
    })
    expect('args' in high && high.args).not.toContain('-vf')
    expect('args' in high && high.args).toContain('-an')

    const fit = buildCompressArgs({
      inputName: 'input.mp4',
      preset: 'target',
      targetMB: 16,
      duration: 60,
      removeAudio: false,
    })
    expect('args' in fit && fit.args.join(' ')).toContain('-b:v 1909k -maxrate 2482k -bufsize 3818k')

    const tooLong = buildCompressArgs({
      inputName: 'input.mp4',
      preset: 'target',
      targetMB: 8,
      duration: 900,
      removeAudio: false,
    })
    expect(tooLong).toMatchObject({ error: expect.stringMatching(/too long to fit in 8 MB/) })
  })
})

describe('outputNameFor', () => {
  it('makes a safe name with a suffix', () => {
    expect(outputNameFor('My clip (1).mov', 'trimmed', 'mp4')).toBe('My-clip-1-trimmed.mp4')
  })
})

describe('buildCropArgs', () => {
  it('crops with FFmpeg’s crop filter (width:height:x:y)', () => {
    const { args, output } = buildCropArgs({
      inputName: 'input.mov',
      crop: { x: 420, y: 0, w: 1080, h: 1080 },
    })
    expect(args.slice(0, 4)).toEqual(['-i', 'input.mov', '-vf', 'crop=1080:1080:420:0'])
    expect(output).toBe('output.mp4')
  })
})

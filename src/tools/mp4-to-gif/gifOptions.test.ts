import { describe, expect, it } from 'vitest'
import {
  buildGifArgs,
  estimateGifBytes,
  frameCount,
  gifNameFor,
  inputNameFor,
  parseLogTime,
} from './gifOptions'

const base = {
  inputName: 'input.mp4',
  start: 8.2,
  end: 12.6,
  fps: 15,
  width: 640,
  quality: 'balanced' as const,
  loop: true,
}

describe('buildGifArgs', () => {
  it('trims, scales, builds a palette and loops', () => {
    const args = buildGifArgs(base)
    expect(args.slice(0, 6)).toEqual(['-ss', '8.200', '-t', '4.400', '-i', 'input.mp4'])
    const graph = args[args.indexOf('-filter_complex') + 1]!
    expect(graph).toContain('fps=15')
    expect(graph).toContain('scale=640:-1')
    expect(graph).toContain('palettegen=max_colors=128')
    expect(args[args.indexOf('-loop') + 1]).toBe('0')
    expect(args.at(-1)).toBe('output.gif')
  })
  it('plays once when loop is off', () => {
    const args = buildGifArgs({ ...base, loop: false })
    expect(args[args.indexOf('-loop') + 1]).toBe('-1')
  })
  it('clamps the width', () => {
    const graph = (w: number) => buildGifArgs({ ...base, width: w }).join(' ')
    expect(graph(5000)).toContain('scale=1280:')
    expect(graph(2)).toContain('scale=16:')
  })
})

describe('helpers', () => {
  it('counts frames', () => expect(frameCount(base)).toBe(66))
  it('estimates size in a sensible range', () => {
    const bytes = estimateGifBytes(base, 9 / 16)
    expect(bytes).toBeGreaterThan(500_000)
    expect(bytes).toBeLessThan(5_000_000)
  })
  it('parses FFmpeg progress lines', () => {
    expect(parseLogTime('frame=  12 fps=0.0 q=-0.0 size= 256kB time=00:00:02.10 bitrate=')).toBeCloseTo(2.1)
    expect(parseLogTime('Stream mapping:')).toBeNull()
  })
  it('names files safely', () => {
    expect(inputNameFor('My Clip.MOV')).toBe('input.mov')
    expect(inputNameFor('noext')).toBe('input.mp4')
    expect(gifNameFor('beach day (1).mp4')).toBe('beach-day-1-.gif')
  })
})

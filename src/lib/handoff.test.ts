import { describe, expect, it } from 'vitest'
import { clearHandOff, handOff, matchesType, peekHandOff, takeHandOff, toolsAccepting } from './handoff'

const file = (name: string, type = '') => new File(['x'], name, { type })

describe('handoff', () => {
  it('matches MIME patterns and extensions', () => {
    expect(matchesType('video/*', file('a.mp4', 'video/mp4'))).toBe(true)
    expect(matchesType('image/gif', file('a.gif', 'image/gif'))).toBe(true)
    expect(matchesType('video/*', file('a.gif', 'image/gif'))).toBe(false)
    expect(matchesType('.kml', file('Plot.KML'))).toBe(true)
  })
  it('finds tools that can open a file', () => {
    expect(toolsAccepting(file('clip.mov', 'video/quicktime')).map((t) => t.id)).toEqual([
      'mp4-to-gif',
      'trim-video',
      'compress-video',
      'crop-video',
      'extract-audio',
    ])
    expect(toolsAccepting(file('plot.kml')).map((t) => t.id)).toEqual(['land-measure'])
    expect(toolsAccepting(file('clip.mp4', 'video/mp4'), 'mp4-to-gif').map((t) => t.id)).toEqual([
      'trim-video',
      'compress-video',
      'crop-video',
      'extract-audio',
    ])
    expect(toolsAccepting(file('IMG_0001.HEIC', '')).map((t) => t.id)).toEqual(['heic-to-jpg'])
    expect(toolsAccepting(file('scan.pdf', 'application/pdf')).map((t) => t.id)).toEqual([
      'pdf-merge',
      'pdf-split',
    ])
    expect(toolsAccepting(file('song.mp3', 'audio/mpeg')).map((t) => t.id)).toEqual(['quote-maker'])
    expect(toolsAccepting(file('notes.txt', 'text/plain'))).toEqual([])
  })
  it('delivers a file once, to the right tool', () => {
    const f = file('clip.mp4', 'video/mp4')
    handOff('mp4-to-gif', f)
    expect(takeHandOff('land-measure')).toBeNull()
    expect(takeHandOff('mp4-to-gif')).toBe(f)
    expect(takeHandOff('mp4-to-gif')).toBeNull()
  })
  it('peeks without consuming until cleared', () => {
    const f = file('plot.kml')
    handOff('land-measure', f)
    expect(peekHandOff('land-measure')).toBe(f)
    expect(peekHandOff('land-measure')).toBe(f)
    clearHandOff('land-measure')
    expect(peekHandOff('land-measure')).toBeNull()
  })
})

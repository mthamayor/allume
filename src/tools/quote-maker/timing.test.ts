import { describe, expect, it } from 'vitest'
import { clock, lineShown, moment } from './timing'

const v = { seconds: 4, change: 'fade', moving: true } as const

describe('video timing', () => {
  it('changes page after the set time', () => {
    expect(moment(3.99, 3, v).index).toBe(0)
    expect(moment(4, 3, v).index).toBe(1)
    expect(moment(11.9, 3, v).index).toBe(2)
    expect(moment(12, 3, v).index).toBe(2) // never past the last page
  })
  it('lands on the right frame even when seconds don’t divide neatly', () => {
    const w = { ...v, seconds: 2.5 }
    for (let page = 0; page < 20; page++) expect(moment((page * 75) / 30, 20, w).index).toBe(page)
  })
  it('fades from the page before, except into the first page or with a plain cut', () => {
    expect(moment(0, 3, v).change).toBe(1)
    expect(moment(4, 3, v).change).toBe(0)
    expect(moment(4.3, 3, v).change).toBeCloseTo(0.5)
    expect(moment(5, 3, v).change).toBe(1)
    expect(moment(4, 3, { ...v, change: 'cut' }).change).toBe(1)
  })
  it('brings lines in one after another, but shows the first page complete', () => {
    expect(lineShown(0, 0, 0, v)).toBe(1)
    expect(lineShown(0, 1, 0, v)).toBe(0)
    expect(lineShown(0, 1, 0.6, v)).toBeGreaterThan(lineShown(2, 1, 0.6, v))
    expect(lineShown(5, 1, 2, v)).toBe(1)
    expect(lineShown(5, 1, 0, { ...v, moving: false })).toBe(1)
  })
  it('writes times like a player', () => {
    expect(clock(65.9)).toBe('1:05')
  })
})

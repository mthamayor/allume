import { describe, expect, it } from 'vitest'
import { MOTIONS } from './quote'
import { clock, moment, schedule, wordTime } from './timing'

const v = { seconds: 4, change: 'fade' } as const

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
  it('waits for a page to come in before its words, and can show the first page complete', () => {
    const w = { change: 'fade', startFull: false } as const
    expect(wordTime(0, 1, w)).toBeCloseTo(0.8)
    expect(wordTime(1, 0.2, w)).toBeLessThan(0)
    expect(wordTime(0, 0, { ...w, startFull: true })).toBe(Infinity)
    expect(wordTime(1, 0, { ...w, startFull: true })).toBeLessThan(0)
  })
  it('brings pieces in one after another until all are there', () => {
    for (const { id } of MOTIONS) {
      const plan = schedule(id, 6, 2)
      expect(plan.shown(5, plan.arrived), id).toBeCloseTo(1)
      expect(plan.shown(5, Infinity), id).toBe(1)
      if (id !== 'none') expect(plan.shown(0, 0.1), id).toBeGreaterThan(plan.shown(5, 0.1))
    }
    expect(schedule('glow', 3, 2).after(2, Infinity)).toBe(0)
  })
  it('speeds up for long quotes, leaving time to read', () => {
    expect(schedule('stamp', 60, 2).arrived).toBeLessThan(2.3)
    expect(schedule('stamp', 4, 2).arrived).toBeCloseTo(0.92)
  })
  it('writes times like a player', () => {
    expect(clock(65.9)).toBe('1:05')
  })
})

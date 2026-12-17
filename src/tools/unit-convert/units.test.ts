import { describe, expect, it } from 'vitest'
import { convert, formatValue, getKind, KINDS, parseValue } from './units'

const unit = (kind: string, id: string) => getKind(kind).units.find((u) => u.id === id)!

describe('convert', () => {
  it('converts common lengths and areas exactly', () => {
    expect(convert(1, unit('length', 'mi'), unit('length', 'km'))).toBeCloseTo(1.609344, 9)
    expect(convert(12, unit('length', 'in'), unit('length', 'ft'))).toBeCloseTo(1, 12)
    expect(convert(1, unit('area', 'ha'), unit('area', 'ac'))).toBeCloseTo(2.4710538, 6)
    expect(convert(1, unit('area', 'ac'), unit('area', 'ft2'))).toBeCloseTo(43_560, 6)
  })

  it('handles temperature offsets', () => {
    expect(convert(100, unit('temperature', 'c'), unit('temperature', 'f'))).toBeCloseTo(212)
    expect(convert(-40, unit('temperature', 'f'), unit('temperature', 'c'))).toBeCloseTo(-40)
    expect(convert(0, unit('temperature', 'k'), unit('temperature', 'c'))).toBeCloseTo(-273.15)
  })

  it('distinguishes decimal and binary data sizes', () => {
    expect(convert(1, unit('data', 'gib'), unit('data', 'gb'))).toBeCloseTo(1.073741824, 9)
    expect(convert(100, unit('data', 'mbit'), unit('data', 'mb'))).toBeCloseTo(12.5)
  })

  it('round-trips every unit', () => {
    for (const kind of KINDS)
      for (const a of kind.units)
        for (const b of kind.units) expect(convert(convert(37.5, a, b), b, a)).toBeCloseTo(37.5, 6)
  })

  it('has unique unit ids within each kind', () => {
    for (const kind of KINDS) expect(new Set(kind.units.map((u) => u.id)).size).toBe(kind.units.length)
  })
})

describe('formatValue', () => {
  it('hides float noise and adds separators', () => {
    expect(formatValue(0.1 + 0.2)).toBe('0.3')
    expect(formatValue(43_560.000000001)).toBe('43,560')
    expect(formatValue(2.4710538146716536)).toBe('2.47105')
  })
  it('uses scientific notation only at the extremes', () => {
    expect(formatValue(1e-9)).toBe('1e-9')
    expect(formatValue(0)).toBe('0')
    expect(formatValue(123_456_789)).toBe('123,457,000')
  })
})

describe('parseValue', () => {
  it('reads what people type', () => {
    expect(parseValue('1,234.5')).toBe(1234.5)
    expect(parseValue(' -3 ')).toBe(-3)
    expect(parseValue('.5')).toBe(0.5)
    expect(parseValue('1e3')).toBe(1000)
  })
  it('rejects non-numbers', () => {
    expect(parseValue('')).toBeNull()
    expect(parseValue('abc')).toBeNull()
    expect(parseValue('1.2.3')).toBeNull()
  })
})

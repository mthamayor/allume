import { describe, expect, it } from 'vitest'
import { contrastRatio, isInverted, qrMatrix, qrSvg, wifiPayload } from './qr'

describe('qrMatrix', () => {
  it('makes a square grid with the three finder patterns', () => {
    const m = qrMatrix('https://allume.app', 'M')
    const n = m.length
    expect(n).toBeGreaterThanOrEqual(21)
    expect(m.every((row) => row.length === n)).toBe(true)
    // Finder pattern corners are dark: top-left, top-right, bottom-left.
    expect(m[0]![0] && m[0]![n - 1] && m[n - 1]![0]).toBe(true)
    // Each finder pattern has a light separator row: row 7 of the top-left one is all light.
    expect(m[7]!.slice(0, 8).every((dark) => !dark)).toBe(true)
  })

  it('grows with more data and stronger error correction', () => {
    expect(qrMatrix('x'.repeat(200), 'M').length).toBeGreaterThan(qrMatrix('x', 'M').length)
    expect(qrMatrix('x'.repeat(100), 'H').length).toBeGreaterThan(qrMatrix('x'.repeat(100), 'L').length)
  })

  it('handles text beyond basic Latin (UTF-8)', () => {
    // UTF-8 makes this 3 bytes per character, so it needs a bigger code than the same count of ASCII.
    expect(qrMatrix('Ẹ'.repeat(40)).length).toBeGreaterThan(qrMatrix('E'.repeat(40)).length)
  })

  it('throws when the text is too long for any QR code', () => {
    expect(() => qrMatrix('x'.repeat(5000), 'H')).toThrow()
  })
})

describe('qrSvg', () => {
  it('draws one square per dark module, with the margin', () => {
    const m = [
      [true, false],
      [false, true],
    ]
    const svg = qrSvg(m, { fg: '#000000', bg: '#ffffff', margin: 1 })
    expect(svg).toContain('viewBox="0 0 4 4"')
    expect(svg.match(/h1v1h-1z/g)).toHaveLength(2)
    expect(svg).toContain('M1 1h1v1h-1z')
  })
})

describe('wifiPayload', () => {
  it('builds the standard Wi-Fi string', () => {
    expect(wifiPayload({ ssid: 'Home', password: 'secret', security: 'WPA', hidden: false })).toBe(
      'WIFI:T:WPA;S:Home;P:secret;;',
    )
  })
  it('escapes special characters and omits the password for open networks', () => {
    expect(wifiPayload({ ssid: 'Café;"1"', password: 'a:b', security: 'WPA', hidden: true })).toBe(
      'WIFI:T:WPA;S:Café\\;\\"1\\";P:a\\:b;H:true;;',
    )
    expect(wifiPayload({ ssid: 'Open', password: 'ignored', security: 'nopass', hidden: false })).toBe(
      'WIFI:T:nopass;S:Open;;',
    )
  })
})

describe('colours', () => {
  it('measures contrast', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrastRatio('#777777', '#888888')).toBeLessThan(1.5)
  })
  it('spots light-on-dark codes', () => {
    expect(isInverted('#ffffff', '#000000')).toBe(true)
    expect(isInverted('#0a0a0b', '#ffffff')).toBe(false)
  })
})

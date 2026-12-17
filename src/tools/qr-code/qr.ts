import qrcode from 'qrcode-generator'

// The library's default text encoding keeps only the low byte of each character, which garbles anything
// beyond basic Latin (accents, emoji, Yoruba, Arabic…). Encode as UTF-8, which phone scanners expect.
qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s))

export type Ecc = 'L' | 'M' | 'Q' | 'H'

export const ECC_LEVELS: { id: Ecc; label: string; detail: string }[] = [
  { id: 'L', label: 'Low', detail: 'Smallest code' },
  { id: 'M', label: 'Medium', detail: 'Good default' },
  { id: 'Q', label: 'High', detail: 'Survives scuffs' },
  { id: 'H', label: 'Highest', detail: 'Survives damage' },
]

/** The QR code's grid: true = dark module. Throws if the text is too long for a QR code. */
export function qrMatrix(text: string, ecc: Ecc = 'M'): boolean[][] {
  const qr = qrcode(0, ecc)
  qr.addData(text, 'Byte')
  qr.make()
  const n = qr.getModuleCount()
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)))
}

/** A crisp, scalable SVG of the code. `margin` is in modules (scanners want at least 4; 2 often works). */
export function qrSvg(matrix: boolean[][], opts: { fg: string; bg: string; margin: number }): string {
  const n = matrix.length
  const size = n + opts.margin * 2
  let path = ''
  matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) path += `M${c + opts.margin} ${r + opts.margin}h1v1h-1z`
    }),
  )
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="${opts.bg}"/>` +
    `<path d="${path}" fill="${opts.fg}"/></svg>`
  )
}

/** Draws the code onto a canvas at a given pixel size (rounded to whole pixels per module, so it stays sharp). */
export function drawQr(
  canvas: HTMLCanvasElement,
  matrix: boolean[][],
  opts: { fg: string; bg: string; margin: number; size: number },
) {
  const modules = matrix.length + opts.margin * 2
  const cell = Math.max(1, Math.floor(opts.size / modules))
  canvas.width = canvas.height = cell * modules
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = opts.bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = opts.fg
  matrix.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) ctx.fillRect((c + opts.margin) * cell, (r + opts.margin) * cell, cell, cell)
    }),
  )
}

export type WifiSecurity = 'WPA' | 'WEP' | 'nopass'

/** The text phones read as "join this Wi-Fi network". Special characters must be backslash-escaped. */
export function wifiPayload(w: { ssid: string; password: string; security: WifiSecurity; hidden: boolean }) {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1')
  const pass = w.security === 'nopass' ? '' : `P:${esc(w.password)};`
  return `WIFI:T:${w.security};S:${esc(w.ssid)};${pass}${w.hidden ? 'H:true;' : ''};`
}

/** WCAG contrast ratio between two #rrggbb colours (1–21). Scanners struggle below about 3. */
export function contrastRatio(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Scanners expect a dark code on a light background; light-on-dark fails on many phones. */
export const isInverted = (fg: string, bg: string) => {
  const l = (hex: string) =>
    parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16)
  return l(fg) > l(bg)
}

/** Page artwork, all drawn in code: nothing to download or license, and sharp at any size. */
import type { FontId } from './fonts'

export type TemplateId = 'aurora' | 'dusk' | 'paper' | 'night' | 'shapes' | 'bloom' | 'poster' | 'dunes'

export interface Palette {
  name: string
  /** Colours behind the words. */
  bg: string[]
  ink: string
  accents: string[]
}

export interface Template {
  id: TemplateId
  name: string
  font: FontId
  align: 'center' | 'left'
  uppercase?: boolean
  /** Where the words go, as shares of the page: left, top, right, bottom margins. */
  inset: [number, number, number, number]
  palettes: Palette[]
  draw: (ctx: Ctx, w: number, h: number, p: Palette) => void
}

export type Ctx = CanvasRenderingContext2D

/** Repeatable "random" numbers, so the preview and the exported picture are the same. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const alpha = (hex: string, a: number) =>
  hex +
  Math.round(a * 255)
    .toString(16)
    .padStart(2, '0')

function vertical(ctx: Ctx, w: number, h: number, colours: string[]) {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  colours.forEach((c, i) => g.addColorStop(colours.length > 1 ? i / (colours.length - 1) : 0, c))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function glow(ctx: Ctx, x: number, y: number, r: number, colour: string, strength: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  // Several steps following a smooth curve: two stops alone leave a visible edge.
  for (let i = 0; i <= 8; i++) {
    const t = i / 8
    g.addColorStop(t, alpha(colour, strength * (1 - t) ** 2 * (1 + 2 * t)))
  }
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

function disc(ctx: Ctx, x: number, y: number, r: number, colour: string) {
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

let grainTile: HTMLCanvasElement | null = null
/** Fine film grain: adds texture and hides banding in the gradients. */
export function grain(ctx: Ctx, w: number, h: number, strength: number) {
  if (!grainTile) {
    grainTile = document.createElement('canvas')
    grainTile.width = grainTile.height = 256
    const g = grainTile.getContext('2d')!
    const img = g.createImageData(256, 256)
    const next = random(7)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = next() < 0.5 ? 0 : 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = next() * 255
    }
    g.putImageData(img, 0, 0)
  }
  ctx.save()
  ctx.globalAlpha = strength
  ctx.fillStyle = ctx.createPattern(grainTile, 'repeat')!
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

/** A pair of opening quote marks, `s` tall, centred on x. */
function quoteMark(ctx: Ctx, x: number, y: number, s: number, colour: string) {
  ctx.fillStyle = colour
  for (const cx of [x - s * 0.4, x + s * 0.4]) {
    ctx.beginPath()
    ctx.arc(cx, y + s * 0.68, s * 0.32, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.32, y + s * 0.68)
    ctx.quadraticCurveTo(cx - s * 0.32, y + s * 0.12, cx + s * 0.2, y)
    ctx.quadraticCurveTo(cx - s * 0.04, y + s * 0.2, cx, y + s * 0.4)
    ctx.closePath()
    ctx.fill()
  }
}

function hills(ctx: Ctx, w: number, h: number, base: number, height: number, phase: number, colour: string) {
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.moveTo(0, h)
  for (let i = 0; i <= 60; i++) {
    const t = i / 60
    const y = Math.sin(t * 4.2 + phase) * 0.62 + Math.sin(t * 8.1 + phase * 2.3) * 0.22
    ctx.lineTo(t * w, base - y * height)
  }
  ctx.lineTo(w, h)
  ctx.closePath()
  ctx.fill()
}

export const TEMPLATES: Template[] = [
  {
    id: 'aurora',
    name: 'Aurora',
    font: 'grotesk',
    align: 'center',
    inset: [0.11, 0.12, 0.11, 0.12],
    palettes: [
      { name: 'Violet', bg: ['#0b0a1f'], ink: '#ffffff', accents: ['#5b3df0', '#0f9d9a', '#c02d86'] },
      { name: 'Forest', bg: ['#04150f'], ink: '#ffffff', accents: ['#0c8a5a', '#2f6d1c', '#0b6f8f'] },
      { name: 'Ember', bg: ['#1a0708'], ink: '#fff7ef', accents: ['#c2331f', '#a8480c', '#7d1d5c'] },
    ],
    draw(ctx, w, h, p) {
      const m = Math.max(w, h)
      vertical(ctx, w, h, p.bg)
      glow(ctx, w * 0.05, h * 0.08, m * 0.72, p.accents[0]!, 0.95)
      glow(ctx, w * 1.02, h * 0.42, m * 0.6, p.accents[1]!, 0.8)
      glow(ctx, w * 0.25, h * 1.05, m * 0.62, p.accents[2]!, 0.85)
      grain(ctx, w, h, 0.09)
    },
  },
  {
    id: 'dusk',
    name: 'Dusk',
    font: 'playfair',
    align: 'center',
    inset: [0.11, 0.1, 0.11, 0.3],
    palettes: [
      { name: 'Plum', bg: ['#2a1246', '#6d2160'], ink: '#fff4e6', accents: ['#e8623f', '#ffc46b'] },
      { name: 'Ocean', bg: ['#08243f', '#0d5068'], ink: '#f2fbff', accents: ['#2fa39a', '#ffe0a3'] },
      { name: 'Rose', bg: ['#4a0f2f', '#8c2348'], ink: '#fff1ec', accents: ['#ee7a6b', '#ffd9a8'] },
    ],
    draw(ctx, w, h, p) {
      const m = Math.min(w, h)
      vertical(ctx, w, h, [p.bg[0]!, p.bg[1]!, p.accents[0]!])
      const y = h * 0.98
      glow(ctx, w / 2, y, m * 0.62, p.accents[1]!, 0.55)
      // A setting sun, sliced by the haze near the horizon.
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, w, y - m * 0.105)
      for (let i = 0; i < 3; i++) ctx.rect(0, y - m * (0.09 - i * 0.032), w, m * (0.02 - i * 0.004))
      ctx.clip()
      disc(ctx, w / 2, y, m * 0.2, p.accents[1]!)
      ctx.restore()
      grain(ctx, w, h, 0.08)
    },
  },
  {
    id: 'paper',
    name: 'Paper',
    font: 'lora',
    align: 'center',
    inset: [0.14, 0.23, 0.14, 0.13],
    palettes: [
      { name: 'Cream', bg: ['#f4ecdd'], ink: '#2b2118', accents: ['#b8492b'] },
      { name: 'Sage', bg: ['#e3e9dc'], ink: '#1f2b21', accents: ['#4c7a55'] },
      { name: 'Sky', bg: ['#e2eaf1'], ink: '#172636', accents: ['#2f6796'] },
    ],
    draw(ctx, w, h, p) {
      const m = Math.min(w, h)
      vertical(ctx, w, h, p.bg)
      grain(ctx, w, h, 0.05)
      ctx.strokeStyle = p.accents[0]!
      ctx.lineWidth = m * 0.0035
      const a = m * 0.05
      ctx.strokeRect(a, a, w - a * 2, h - a * 2)
      ctx.lineWidth = m * 0.0014
      const b = m * 0.064
      ctx.strokeRect(b, b, w - b * 2, h - b * 2)
      quoteMark(ctx, w / 2, h * 0.115, m * 0.075, p.accents[0]!)
    },
  },
  {
    id: 'night',
    name: 'Night sky',
    font: 'playfair',
    align: 'center',
    inset: [0.12, 0.22, 0.12, 0.24],
    palettes: [
      {
        name: 'Navy',
        bg: ['#070d24', '#1d2d5c'],
        ink: '#fdf8e7',
        accents: ['#f7e7b0', '#0c1533', '#060a1c'],
      },
      {
        name: 'Teal',
        bg: ['#031a1e', '#0d4a50'],
        ink: '#f3fffb',
        accents: ['#ffeec2', '#07282c', '#021214'],
      },
      {
        name: 'Purple',
        bg: ['#150a2b', '#432464'],
        ink: '#fdf3ff',
        accents: ['#ffe3c4', '#1c0e38', '#0e0620'],
      },
    ],
    draw(ctx, w, h, p) {
      const m = Math.min(w, h)
      vertical(ctx, w, h, p.bg)
      const next = random(21)
      for (let i = 0; i < 150; i++) {
        const [x, y, s, a] = [next() * w, next() * h * 0.85, next(), next()]
        disc(ctx, x, y, m * (0.0008 + 0.002 * s ** 3), alpha('#ffffff', 0.2 + a * 0.6))
      }
      const [x, y, r] = [w - m * 0.17, m * 0.15, m * 0.062]
      glow(ctx, x, y, r * 4, p.accents[0]!, 0.28)
      // A crescent: the part of one circle outside another.
      ctx.fillStyle = p.accents[0]!
      ctx.beginPath()
      ctx.arc(x, y, r, 0.35, Math.PI * 1.32)
      ctx.quadraticCurveTo(x - r * 0.42, y + r * 0.3, x + r * Math.cos(0.35), y + r * Math.sin(0.35))
      ctx.fill()
      hills(ctx, w, h, h * 0.89, m * 0.06, 0.6, p.accents[1]!)
      hills(ctx, w, h, h * 0.95, m * 0.05, 2.7, p.accents[2]!)
    },
  },
  {
    id: 'shapes',
    name: 'Shapes',
    font: 'inter',
    align: 'left',
    inset: [0.09, 0.27, 0.12, 0.2],
    palettes: [
      {
        name: 'Primary',
        bg: ['#f3ead7'],
        ink: '#16161a',
        accents: ['#e0432f', '#1f4fbf', '#f2b632', '#16161a'],
      },
      {
        name: 'Mint',
        bg: ['#d5efe3'],
        ink: '#10221d',
        accents: ['#ff6f59', '#254441', '#43aa8b', '#10221d'],
      },
      { name: 'Ink', bg: ['#17171c'], ink: '#f6f3ea', accents: ['#ff5b4a', '#5a7bff', '#f8c545', '#f6f3ea'] },
    ],
    draw(ctx, w, h, p) {
      const u = Math.min(w, h) * 0.11
      vertical(ctx, w, h, p.bg)
      const pie = (x: number, y: number, r: number, from: number, sweep: number, c: string) => {
        ctx.fillStyle = c
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.arc(x, y, r, from * Math.PI, (from + sweep) * Math.PI)
        ctx.fill()
      }
      const [red, blue, yellow, dark] = p.accents as [string, string, string, string]
      // Top right: a small composition on a grid of `u`.
      pie(w, 0, u * 2, 0.5, 0.5, red)
      ctx.fillStyle = blue
      ctx.fillRect(w - u * 3, 0, u, u)
      disc(ctx, w - u * 2.5, u * 1.5, u / 2, yellow)
      pie(w - u * 4, 0, u, 0, 0.5, dark)
      // Bottom left.
      pie(0, h, u * 1.5, 1.5, 0.5, yellow)
      pie(u * 2, h, u / 2, 1, 1, red)
      ctx.fillStyle = dark
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++)
          disc(ctx, w - u * (0.6 + i * 0.32), h - u * (0.55 + j * 0.32), u * 0.05, dark)
      ctx.fillStyle = blue
      ctx.fillRect(u * 3, h - u * 0.22, u * 2, u * 0.22)
    },
  },
  {
    id: 'bloom',
    name: 'Bloom',
    font: 'caveat',
    align: 'center',
    inset: [0.15, 0.2, 0.15, 0.2],
    palettes: [
      {
        name: 'Blush',
        bg: ['#fde8e4'],
        ink: '#4d1f2b',
        accents: ['#f29c9c', '#f7c8a8', '#c8566b', '#8fae8b'],
      },
      {
        name: 'Lilac',
        bg: ['#ece6f8'],
        ink: '#2e1f52',
        accents: ['#b39be3', '#e7b7dc', '#6f4fb3', '#8bb3a6'],
      },
      {
        name: 'Lemon',
        bg: ['#fdf3cf'],
        ink: '#43310a',
        accents: ['#f4c33f', '#f8a96a', '#c56a1b', '#9bb068'],
      },
    ],
    draw(ctx, w, h, p) {
      const m = Math.min(w, h)
      vertical(ctx, w, h, p.bg)
      const petal = (r: number, width: number, from: number) => {
        ctx.beginPath()
        ctx.moveTo(0, -from)
        ctx.bezierCurveTo(width, -r * 0.45, width * 0.9, -r, 0, -r)
        ctx.bezierCurveTo(-width * 0.9, -r, -width, -r * 0.45, 0, -from)
        ctx.fill()
      }
      const flower = (x: number, y: number, r: number, n: number, turn: number, c: string, heart: string) => {
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(turn)
        for (const [scale, a] of [
          [1, 0.6],
          [0.68, 0.75],
        ] as const) {
          ctx.fillStyle = alpha(c, a)
          for (let i = 0; i < n; i++) {
            ctx.rotate((Math.PI * 2) / n)
            petal(r * scale, r * 0.34 * scale, 0)
          }
          ctx.rotate(Math.PI / n)
        }
        disc(ctx, 0, 0, r * 0.15, heart)
        ctx.restore()
      }
      const leaf = (x: number, y: number, r: number, turn: number) => {
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(turn)
        ctx.fillStyle = alpha(p.accents[3]!, 0.75)
        petal(r, r * 0.26, 0)
        ctx.restore()
      }
      const [a, b, heart] = p.accents as [string, string, string]
      for (const t of [1.5, 1.95, 2.5, 3]) leaf(m * 0.04, m * 0.03, m * 0.31, t)
      flower(m * 0.05, m * 0.05, m * 0.2, 8, 0.2, a, heart)
      flower(m * 0.27, m * 0.01, m * 0.1, 6, 0.5, b, heart)
      flower(m * 0.0, m * 0.27, m * 0.085, 6, 0, b, heart)
      for (const t of [-1.65, -1.15, -0.6, -0.1]) leaf(w - m * 0.03, h - m * 0.03, m * 0.33, t)
      flower(w - m * 0.05, h - m * 0.05, m * 0.22, 9, 0.1, b, heart)
      flower(w - m * 0.3, h - m * 0.01, m * 0.1, 6, 0.3, a, heart)
      flower(w - m * 0.01, h - m * 0.29, m * 0.09, 6, 0.8, a, heart)
      grain(ctx, w, h, 0.035)
    },
  },
  {
    id: 'poster',
    name: 'Poster',
    font: 'anton',
    align: 'left',
    uppercase: true,
    inset: [0.09, 0.16, 0.09, 0.12],
    palettes: [
      { name: 'Marigold', bg: ['#f7b526'], ink: '#17130a', accents: ['#17130a'] },
      { name: 'Cobalt', bg: ['#1d3fd1'], ink: '#fdf6e3', accents: ['#ffb84d'] },
      { name: 'Black', bg: ['#111113'], ink: '#d7ff3e', accents: ['#d7ff3e'] },
    ],
    draw(ctx, w, h, p) {
      const m = Math.min(w, h)
      vertical(ctx, w, h, p.bg)
      grain(ctx, w, h, 0.05)
      const x = w * 0.09
      ctx.fillStyle = p.accents[0]!
      ctx.fillRect(x, m * 0.085, w - x * 2, m * 0.012)
      ctx.fillRect(x, h - m * 0.085, w - x * 2, m * 0.004)
      for (let i = 0; i < 3; i++)
        disc(ctx, w - x - m * (0.012 + i * 0.036), h - m * 0.06, m * 0.012, p.accents[0]!)
    },
  },
  {
    id: 'dunes',
    name: 'Dunes',
    font: 'lora',
    align: 'center',
    inset: [0.12, 0.13, 0.12, 0.34],
    palettes: [
      {
        name: 'Sand',
        bg: ['#fbe9d2', '#f8d9b8'],
        ink: '#3b2116',
        accents: ['#ee8f62', '#eab183', '#c9764f', '#8c4433'],
      },
      {
        name: 'Sea',
        bg: ['#e4f3f3', '#c9e6e6'],
        ink: '#0f2f38',
        accents: ['#f6c667', '#8cc5c6', '#3f8c96', '#1c5663'],
      },
      {
        name: 'Hills',
        bg: ['#f3f1da', '#dfe8c4'],
        ink: '#25301a',
        accents: ['#f0b04c', '#a9c284', '#6c9157', '#375a38'],
      },
    ],
    draw(ctx, w, h, p) {
      const m = Math.min(w, h)
      vertical(ctx, w, h, p.bg)
      disc(ctx, w * 0.74, h * 0.755, m * 0.085, p.accents[0]!)
      hills(ctx, w, h, h * 0.8, m * 0.05, 1.9, p.accents[1]!)
      hills(ctx, w, h, h * 0.87, m * 0.055, 4.1, p.accents[2]!)
      hills(ctx, w, h, h * 0.945, m * 0.05, 0.2, p.accents[3]!)
      grain(ctx, w, h, 0.05)
    },
  },
]

export const getTemplate = (id: TemplateId) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0]!

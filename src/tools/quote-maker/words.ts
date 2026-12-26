/** Bringing a quote's words in, each in its own way. */
import type { Motion } from './quote'
import type { Ctx } from './templates'
import { ease, schedule } from './timing'

/** Letters as people see them, so an accent or emoji is never split from its base. */
export const graphemes = (s: string) =>
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? [...new Intl.Segmenter().segment(s)].map((x) => x.segment)
    : [...s]

/** Scripts whose letters join up or stack: moving single letters would break them, so whole words move instead. */
const JOINED = /[\u0590-\u109f\u1780-\u17ff\ufb1d-\ufefc]/
export const isRtl = (s: string) => /[\u0590-\u08ff\ufb1d-\ufefc]/.test(s)

interface Piece {
  text: string
  x: number
  width: number
  y: number
  line: number
  /** Its turn: pieces appear in this order. */
  turn: number
}

/** Splits laid-out lines into the pieces a motion moves. `ctx` must already have the right font. */
export function makePieces(
  ctx: Ctx,
  lines: string[],
  motion: Motion,
  place: { x: number; align: 'left' | 'center'; baseline: (line: number) => number },
): Piece[] {
  const rtl = isRtl(lines.join(' '))
  const pieces: Piece[] = []
  const size = (s: string) => ctx.measureText(s).width
  lines.forEach((text, line) => {
    if (!text.trim()) return
    const whole = size(text)
    const left = place.align === 'center' ? place.x - whole / 2 : place.x
    const y = place.baseline(line)
    const add = (part: string, before: string) => {
      const width = size(part)
      const start = size(before)
      pieces.push({
        text: part,
        x: rtl ? left + whole - start - width : left + start,
        width,
        y,
        line,
        turn: pieces.length,
      })
    }
    if (motion === 'rise' || motion === 'write' || motion === 'lines' || motion === 'none')
      return add(text, '')
    const letters = motion === 'letters' && !JOINED.test(text)
    let before = ''
    for (const part of letters ? graphemes(text) : text.split(/(\s+)/)) {
      if (part.trim()) add(part, before)
      before += part
    }
  })
  if (motion === 'letters') {
    // A repeatable shuffle: letters surface here and there rather than left to right.
    const order = pieces.map((_, i) => i).sort((a, b) => scatter(a) - scatter(b))
    order.forEach((piece, turn) => (pieces[piece]!.turn = turn))
  }
  return pieces
}
const scatter = (n: number) => (Math.imul(n + 1, 2654435761) >>> 0) / 4294967296

/**
 * Draws the pieces as they are `t` seconds after the words began. `strength` fades everything together.
 * `ctx` must already have its font, colour and resting shadow set.
 */
export function drawPieces(
  ctx: Ctx,
  pieces: Piece[],
  o: { motion: Motion; t: number; budget: number; size: number; strength: number; rtl: boolean },
) {
  const { motion, t, size: s, strength } = o
  const plan = schedule(motion, pieces.length, o.budget)
  ctx.textAlign = 'left'
  for (const p of pieces) {
    const raw = plan.shown(p.turn, t)
    if (raw <= 0) continue
    const k = ease(raw)
    ctx.save()
    ctx.globalAlpha = strength
    // Where the text's own left edge goes: right-to-left text is drawn leftwards from its right edge.
    ctx.textAlign = o.rtl ? 'right' : 'left'
    const x = o.rtl ? p.x + p.width : p.x
    const fromCentre = o.rtl ? p.width / 2 : -p.width / 2
    if (raw >= 1) {
      if (motion === 'glow') halo(ctx, s, plan.after(p.turn, t))
      ctx.fillText(p.text, x, p.y)
    } else if (motion === 'write') {
      // Uncovered along the line with a slanted edge, like a pen moving across.
      const reach = (p.width + s * 0.8) * raw
      const [a, b] = o.rtl
        ? [p.x + p.width + s * 0.4, p.x + p.width + s * 0.4 - reach]
        : [p.x - s * 0.4, p.x - s * 0.4 + reach]
      ctx.beginPath()
      ctx.moveTo(a, p.y - s * 1.2)
      ctx.lineTo(b + s * 0.15, p.y - s * 1.2)
      ctx.lineTo(b - s * 0.15, p.y + s * 0.55)
      ctx.lineTo(a, p.y + s * 0.55)
      ctx.clip()
      ctx.fillText(p.text, x, p.y)
    } else if (motion === 'rise') {
      ctx.beginPath()
      ctx.rect(p.x - s, p.y - s * 1.15, p.width + s * 2, s * 1.6)
      ctx.clip()
      ctx.fillText(p.text, x, p.y + (1 - k) * s * 1.6)
    } else if (motion === 'stamp' || motion === 'settle') {
      const zoom = motion === 'stamp' ? 1 + (1 - raw) ** 2 * 0.9 : 1 + (1 - k) * 0.12
      const lift = motion === 'stamp' ? 0 : (1 - k) * s * 0.35
      ctx.globalAlpha = strength * (motion === 'stamp' ? Math.min(1, raw * 2) : k)
      ctx.translate(p.x + p.width / 2, p.y - s * 0.35 - lift)
      ctx.scale(zoom, zoom)
      ctx.fillText(p.text, fromCentre, s * 0.35)
    } else {
      ctx.globalAlpha = strength * k
      if (motion === 'glow') halo(ctx, s, k)
      ctx.fillText(
        p.text,
        x,
        p.y + (motion === 'glow' ? 0 : (1 - k) * s * (motion === 'letters' ? 0.12 : 0.28)),
      )
    }
    ctx.restore()
  }
}

function halo(ctx: Ctx, size: number, strength: number) {
  if (strength < 0.03) return
  ctx.shadowColor = ctx.fillStyle as string
  // Canvas shadows ignore scaling, so match the drawing's own scale.
  ctx.shadowBlur = size * strength * ctx.getTransform().a
}

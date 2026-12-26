/** Draws one page. The on-screen preview and the exported picture both use this, so they always match. */
import { fontCss, FONTS, loadFont } from './fonts'
import { fitText, SIZES, TEXT_SIZES, type QuotePage, type SizeId } from './quote'
import { drawScene, STILL } from './scenes'
import { getTemplate, grain, vertical, type Ctx } from './templates'
import { ease, schedule } from './timing'
import { drawPieces, isRtl, makePieces } from './words'

export const PLACEHOLDER = 'Your quote goes here'

const bitmaps = new WeakMap<Blob, Promise<ImageBitmap>>()
function bitmapOf(photo: Blob) {
  let b = bitmaps.get(photo)
  if (!b) bitmaps.set(photo, (b = createImageBitmap(photo)))
  return b
}

function drawPhoto(ctx: Ctx, w: number, h: number, photo: ImageBitmap, shade: number) {
  const scale = Math.max(w / photo.width, h / photo.height)
  const [pw, ph] = [photo.width * scale, photo.height * scale]
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(photo, (w - pw) / 2, (h - ph) / 2, pw, ph)
  ctx.fillStyle = `rgb(8 8 12 / ${shade})`
  ctx.fillRect(0, 0, w, h)
  grain(ctx, w, h, 0.04)
}

/** Works out where a page's words go. Calling the returned `paint` draws them, as often as needed. */
function layoutWords(ctx: Ctx, w: number, h: number, page: QuotePage, placeholder: boolean) {
  const template = getTemplate(page.template)
  const palette = template.palettes[page.palette] ?? template.palettes[0]!
  const m = Math.min(w, h)
  const font = FONTS[page.font]
  const [left, top, right, bottom] = page.photo ? [0.1, 0.12, 0.1, 0.12] : template.inset
  const box = { x: w * left, y: h * top, w: w * (1 - left - right), h: h * (1 - top - bottom) }

  const words = page.text.trim() || (placeholder ? PLACEHOLDER : '')
  const text = template.uppercase && !page.photo ? words.toLocaleUpperCase() : words
  const author = page.author.trim() ? `— ${page.author.trim()}` : ''

  const x = page.align === 'center' ? box.x + box.w / 2 : box.x

  let authorSize = m * 0.042 * font.scale
  let authorSpace = 0
  if (author) {
    ctx.font = fontCss(page.font, authorSize)
    authorSize *= Math.min(1, box.w / ctx.measureText(author).width)
    authorSpace = m * 0.045 + authorSize * font.lineHeight
  }

  ctx.font = fontCss(page.font, 100)
  const { lines, size, fits } = fitText({
    text,
    width: box.w,
    height: box.h - authorSpace,
    maxSize: m * TEXT_SIZES[page.textSize] * font.scale,
    minSize: m * 0.024 * font.scale,
    lineHeight: font.lineHeight,
    measure: (s) => ctx.measureText(s).width / 100,
  })
  const line = size * font.lineHeight
  const y = box.y + Math.max(0, (box.h - lines.length * line - authorSpace) / 2)
  const rtl = isRtl(words)
  ctx.font = fontCss(page.font, size)
  ctx.direction = rtl ? 'rtl' : 'ltr'
  const pieces = makePieces(ctx, lines, page.motion, {
    x,
    align: page.align,
    baseline: (i) => y + line * (i + 0.5) + size * 0.34,
  })
  const shadow = page.photo ? 0.4 : (template.shadow ?? 0)

  const paint = (ctx: Ctx, { t, budget, strength = 1 }: WordsAt = COMPLETE) => {
    ctx.save()
    ctx.textBaseline = 'alphabetic'
    ctx.direction = rtl ? 'rtl' : 'ltr'
    ctx.fillStyle = page.photo ? '#ffffff' : palette.ink
    if (shadow) {
      ctx.shadowColor = `rgb(0 0 0 / ${shadow})`
      ctx.shadowBlur = size * 0.4 * ctx.getTransform().a
    }
    ctx.font = fontCss(page.font, size)
    const full = page.text.trim() ? strength : strength * 0.6
    drawPieces(ctx, pieces, { motion: page.motion, t, budget, size, strength: full, rtl })
    if (author) {
      const plan = schedule(page.motion, pieces.length, budget)
      const shown = page.motion === 'none' ? 1 : ease((t - plan.arrived + 0.3) / AUTHOR_SECONDS)
      ctx.globalAlpha = 0.88 * strength * shown
      ctx.textAlign = page.align
      ctx.font = fontCss(page.font, authorSize)
      const base = y + lines.length * line + authorSpace - authorSize * 0.3
      ctx.fillText(author, x, base + (1 - shown) * m * 0.015)
    }
    ctx.restore()
  }
  /** Seconds until the words, once begun, stop moving. */
  const still = (budget: number) => {
    const plan = schedule(page.motion, pieces.length, budget)
    return Math.max(plan.still, plan.arrived + (author ? AUTHOR_SECONDS : 0))
  }
  const tall = lines.length * line + authorSpace
  return { paint, fits, still, band: Math.min(0.42, tall / 2 / h) }
}

const AUTHOR_SECONDS = 0.6

/** A moment in the words' arrival: `t` seconds after they began, arriving within `budget` seconds. */
export interface WordsAt {
  t: number
  budget: number
  /** Fades all the words together. */
  strength?: number
}
const COMPLETE: WordsAt = { t: Infinity, budget: 1 }

/**
 * A page in two layers: the artwork at any moment, and the words. `keep` holds on to artwork that doesn't move,
 * for drawing it many times.
 */
export async function pageLayers(
  page: QuotePage,
  size: SizeId,
  o: { placeholder?: boolean; keep?: boolean } = {},
) {
  const { w, h } = SIZES[size]
  const [photo] = await Promise.all([
    page.photo ? bitmapOf(page.photo) : null,
    loadFont(page.font, `${page.text}${page.text.toLocaleUpperCase()}${page.author}—${PLACEHOLDER}`),
  ])
  const words = layoutWords(
    document.createElement('canvas').getContext('2d')!,
    w,
    h,
    page,
    o.placeholder ?? false,
  )
  const template = getTemplate(page.template)
  const palette = template.palettes[page.palette] ?? template.palettes[0]!
  const scene = photo ? undefined : template.scene

  const drawStill = (ctx: Ctx) => {
    if (photo) drawPhoto(ctx, w, h, photo, page.shade)
    else if (template.draw) template.draw(ctx, w, h, palette)
    else vertical(ctx, w, h, [...palette.bg].reverse()) // a scene, on a device that can't draw scenes
  }
  let kept: HTMLCanvasElement | null = null
  const drawFlat = (ctx: Ctx) => {
    if (!o.keep) return drawStill(ctx)
    if (!kept) {
      kept = document.createElement('canvas')
      kept.width = w
      kept.height = h
      drawStill(kept.getContext('2d')!)
    }
    ctx.drawImage(kept, 0, 0, w, h)
  }
  const drawArt = (ctx: Ctx, time: number) => {
    const colours = [...palette.bg, ...palette.accents]
    if (!scene || !drawScene(ctx, w, h, scene, colours, time, words.band)) drawFlat(ctx)
  }
  return { w, h, drawArt, ...words, isScene: Boolean(scene) }
}
export type PageLayers = Awaited<ReturnType<typeof pageLayers>>

/**
 * Renders a page onto a new canvas, `width` pixels wide. `fits` is false when the quote is too long for the page.
 * `placeholder` shows sample words on an empty page (for the preview only).
 */
export async function renderPage(
  page: QuotePage,
  size: SizeId,
  o: { width?: number; placeholder?: boolean; canvas?: HTMLCanvasElement; stale?: () => boolean } = {},
): Promise<{ canvas: HTMLCanvasElement; fits: boolean } | null> {
  const { w, h, drawArt, paint, fits } = await pageLayers(page, size, { placeholder: o.placeholder })
  if (o.stale?.()) return null
  const canvas = o.canvas ?? document.createElement('canvas')
  const scale = (o.width ?? w) / w
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  drawArt(ctx, STILL)
  paint(ctx)
  return { canvas, fits }
}

export type ImageFormat = 'png' | 'jpg'

export async function exportPage(page: QuotePage, size: SizeId, format: ImageFormat): Promise<Blob> {
  const { canvas } = (await renderPage(page, size))!
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('The browser couldn’t make the picture'))),
      format === 'png' ? 'image/png' : 'image/jpeg',
      0.93,
    ),
  )
}

/** Shrinks a picked photo to what a page needs, so saved projects stay small. Also drops its location data. */
export async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(
    1,
    1920 / Math.min(bitmap.width, bitmap.height),
    3840 / Math.max(bitmap.width, bitmap.height),
  )
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t read the photo'))), 'image/jpeg', 0.88),
  )
}

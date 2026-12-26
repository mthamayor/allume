/** Draws one page. The on-screen preview and the exported picture both use this, so they always match. */
import { fontCss, FONTS, loadFont } from './fonts'
import { fitText, SIZES, TEXT_SIZES, type QuotePage, type SizeId } from './quote'
import { getTemplate, grain, type Ctx } from './templates'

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

/** How visible a line is, 0–1; it also rises into place as it appears. */
export type Reveal = (line: number) => number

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
  const paint = (ctx: Ctx, reveal: Reveal = () => 1) => {
    ctx.save()
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = page.align
    ctx.direction = /[\u0590-\u08ff\ufb1d-\ufefc]/.test(words) ? 'rtl' : 'ltr'
    ctx.fillStyle = page.photo ? '#ffffff' : palette.ink
    const write = (s: string, baseline: number, index: number, strength: number) => {
      const shown = reveal(index)
      if (shown <= 0) return
      ctx.globalAlpha = strength * shown
      ctx.fillText(s, x, baseline + (1 - shown) * m * 0.025)
    }
    ctx.font = fontCss(page.font, size)
    lines.forEach((s, i) => write(s, y + line * (i + 0.5) + size * 0.34, i, page.text.trim() ? 1 : 0.5))
    if (author) {
      ctx.font = fontCss(page.font, authorSize)
      write(author, y + lines.length * line + authorSpace - authorSize * 0.3, lines.length, 0.85)
    }
    ctx.restore()
  }
  return { paint, fits, parts: lines.length + (author ? 1 : 0) }
}

/** A page ready to draw: its artwork, and its words as a separate layer. */
async function preparePage(page: QuotePage, size: SizeId, placeholder: boolean) {
  const { w, h } = SIZES[size]
  const [photo] = await Promise.all([
    page.photo ? bitmapOf(page.photo) : null,
    loadFont(page.font, `${page.text}${page.text.toLocaleUpperCase()}${page.author}—${PLACEHOLDER}`),
  ])
  const drawArt = (ctx: Ctx) => {
    if (photo) return drawPhoto(ctx, w, h, photo, page.shade)
    const template = getTemplate(page.template)
    template.draw(ctx, w, h, template.palettes[page.palette] ?? template.palettes[0]!)
  }
  return { w, h, drawArt, layout: (ctx: Ctx) => layoutWords(ctx, w, h, page, placeholder) }
}

/** A page in two layers for the video: a finished picture of the artwork, and words that can be drawn moving. */
export async function pageLayers(page: QuotePage, size: SizeId) {
  const { w, h, drawArt, layout } = await preparePage(page, size, false)
  const art = document.createElement('canvas')
  art.width = w
  art.height = h
  const ctx = art.getContext('2d')!
  drawArt(ctx)
  const { paint, parts } = layout(ctx)
  return { art, paint, parts }
}

/**
 * Renders a page onto a new canvas, `width` pixels wide. `fits` is false when the quote is too long for the page.
 * `placeholder` shows sample words on an empty page (for the preview only).
 */
export async function renderPage(
  page: QuotePage,
  size: SizeId,
  o: { width?: number; placeholder?: boolean; canvas?: HTMLCanvasElement; stale?: () => boolean } = {},
): Promise<{ canvas: HTMLCanvasElement; fits: boolean } | null> {
  const { w, h, drawArt, layout } = await preparePage(page, size, o.placeholder ?? false)
  if (o.stale?.()) return null
  const canvas = o.canvas ?? document.createElement('canvas')
  const scale = (o.width ?? w) / w
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  drawArt(ctx)
  const { paint, fits } = layout(ctx)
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

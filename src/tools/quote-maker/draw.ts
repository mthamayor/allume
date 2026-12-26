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

function drawWords(ctx: Ctx, w: number, h: number, page: QuotePage, placeholder: boolean) {
  const template = getTemplate(page.template)
  const palette = template.palettes[page.palette] ?? template.palettes[0]!
  const m = Math.min(w, h)
  const font = FONTS[page.font]
  const [left, top, right, bottom] = page.photo ? [0.1, 0.12, 0.1, 0.12] : template.inset
  const box = { x: w * left, y: h * top, w: w * (1 - left - right), h: h * (1 - top - bottom) }

  const words = page.text.trim() || (placeholder ? PLACEHOLDER : '')
  const text = template.uppercase && !page.photo ? words.toLocaleUpperCase() : words
  const author = page.author.trim() ? `— ${page.author.trim()}` : ''

  ctx.save()
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = page.align
  ctx.direction = /[\u0590-\u08ff\ufb1d-\ufefc]/.test(words) ? 'rtl' : 'ltr'
  ctx.fillStyle = page.photo ? '#ffffff' : palette.ink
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
  ctx.font = fontCss(page.font, size)
  if (!page.text.trim()) ctx.globalAlpha = 0.5
  lines.forEach((s, i) => ctx.fillText(s, x, y + line * (i + 0.5) + size * 0.34))
  if (author) {
    ctx.globalAlpha = 0.85
    ctx.font = fontCss(page.font, authorSize)
    ctx.fillText(author, x, y + lines.length * line + authorSpace - authorSize * 0.3)
  }
  ctx.restore()
  return fits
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
  const { w, h } = SIZES[size]
  const [photo] = await Promise.all([
    page.photo ? bitmapOf(page.photo) : null,
    loadFont(page.font, `${page.text}${page.text.toLocaleUpperCase()}${page.author}—${PLACEHOLDER}`),
  ])
  if (o.stale?.()) return null
  const canvas = o.canvas ?? document.createElement('canvas')
  const scale = (o.width ?? w) / w
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  if (photo) drawPhoto(ctx, w, h, photo, page.shade)
  else {
    const template = getTemplate(page.template)
    template.draw(ctx, w, h, template.palettes[page.palette] ?? template.palettes[0]!)
  }
  return { canvas, fits: drawWords(ctx, w, h, page, o.placeholder ?? false) }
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

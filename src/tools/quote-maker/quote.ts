/** The quote maker's project model and text layout. No drawing here, so it can be tested without a canvas. */
import type { FontId } from './fonts'
import type { TemplateId } from './templates'
import { graphemes } from './words'

export type SizeId = '1:1' | '4:5' | '9:16' | '16:9'
export const SIZES: Record<SizeId, { w: number; h: number; label: string }> = {
  '1:1': { w: 1080, h: 1080, label: 'Square' },
  '4:5': { w: 1080, h: 1350, label: 'Portrait post' },
  '9:16': { w: 1080, h: 1920, label: 'Story or status' },
  '16:9': { w: 1920, h: 1080, label: 'Wide' },
}

export type TextSize = 'small' | 'medium' | 'large'
/** The biggest letters each choice allows, as a share of the page's shorter side. Long quotes shrink to fit. */
export const TEXT_SIZES: Record<TextSize, number> = { small: 0.07, medium: 0.1, large: 0.14 }

/** How the words arrive, in videos and the preview. */
export type Motion = 'settle' | 'letters' | 'glow' | 'rise' | 'write' | 'stamp' | 'lines' | 'none'
export const MOTIONS: { id: Motion; label: string }[] = [
  { id: 'settle', label: 'Settle' },
  { id: 'letters', label: 'Surface' },
  { id: 'glow', label: 'Glow' },
  { id: 'rise', label: 'Rise' },
  { id: 'write', label: 'Write' },
  { id: 'stamp', label: 'Stamp' },
  { id: 'lines', label: 'Float' },
  { id: 'none', label: 'Still' },
]

export interface Look {
  template: TemplateId
  palette: number
  font: FontId
  textSize: TextSize
  align: 'center' | 'left'
  motion: Motion
}

export interface QuotePage extends Look {
  id: string
  text: string
  author: string
  /** The user's own picture, used in place of the template's artwork. */
  photo: Blob | null
  /** How much the photo is darkened so the words stand out, 0–0.85. */
  shade: number
}

export type Change = 'fade' | 'slide' | 'cut'

export interface VideoSettings {
  /** How long each page shows, in seconds. */
  seconds: number
  /** How one page gives way to the next. */
  change: Change
  /** Show the first page's words from the start: apps often use a video's first frame as its cover picture. */
  startFull: boolean
  /** Where in the song to begin, in seconds. */
  musicStart: number
  /** 0–1 */
  volume: number
}
export const MIN_SECONDS = 2
export const MAX_SECONDS = 15
/** Longer videos could use up a phone's memory. */
export const MAX_VIDEO_SECONDS = 180

export interface QuoteProject {
  size: SizeId
  pages: QuotePage[]
  video: VideoSettings
  /** The user's own song for the video. */
  music: File | null
}

export const newProject = (): QuoteProject => ({
  size: '4:5',
  pages: [newPage()],
  video: { seconds: 5, change: 'fade', startFull: false, musicStart: 0, volume: 0.8 },
  music: null,
})

/** A saved project, with anything that older versions of Allume didn't have filled in. */
export function restoreProject(saved: unknown, music: File | null): QuoteProject {
  const base = newProject()
  const old = saved as Partial<QuoteProject> & { video?: { moving?: boolean } }
  const motion: Motion = old.video?.moving === false ? 'none' : 'lines'
  const video = { ...base.video, ...old.video }
  delete (video as { moving?: boolean }).moving
  return {
    size: old.size ?? base.size,
    pages: old.pages?.length ? old.pages.map((p) => ({ ...p, motion: p.motion ?? motion })) : base.pages,
    video,
    music,
  }
}

export const MAX_PAGES = 20

export const newPage = (look?: Partial<Look>): QuotePage => ({
  template: 'silk',
  palette: 0,
  font: 'playfair',
  textSize: 'medium',
  align: 'center',
  motion: 'settle',
  ...look,
  id: crypto.randomUUID(),
  text: '',
  author: '',
  photo: null,
  shade: 0.45,
})

export const lookOf = ({ template, palette, font, textSize, align, motion }: QuotePage): Look => ({
  template,
  palette,
  font,
  textSize,
  align,
  motion,
})

/** Pages worth exporting: ones with words or a picture on them. */
export const filledPages = (p: Pick<QuoteProject, 'pages'>) => p.pages.filter((x) => x.text.trim() || x.photo)

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** "Be yourself; everyone else is taken" → "be-yourself-everyone-else". Keeps letters from any alphabet. */
export function fileBase(text: string) {
  const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  return words.slice(0, 4).join('-').slice(0, 40) || 'quote'
}

/** Width of some text at a font size of 1. */
export type Measure = (text: string) => number

/** Breaks text into lines no wider than `width` (in units of the font size), keeping the user's own line breaks. */
export function wrap(text: string, width: number, measure: Measure): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word
      if (measure(joined) <= width) {
        line = joined
        continue
      }
      if (line) lines.push(line)
      // A single word wider than the page (or a language written without spaces): break inside it.
      while (measure(word) > width) {
        const chars = graphemes(word)
        let n = chars.length - 1
        while (n > 1 && measure(chars.slice(0, n).join('')) > width) n--
        if (n < 1) break
        lines.push(chars.slice(0, n).join(''))
        word = chars.slice(n).join('')
      }
      line = word
    }
    lines.push(line)
  }
  return lines
}

const splitsWords = (text: string, width: number, measure: Measure) =>
  text.split(/\s+/).some((w) => measure(w) > width)

/**
 * The largest text that fits a box, with lines of similar length.
 * `fits` is false when even the smallest size overflows.
 */
export function fitText(o: {
  text: string
  width: number
  height: number
  maxSize: number
  minSize: number
  lineHeight: number
  measure: Measure
}): { lines: string[]; size: number; fits: boolean } {
  const text = o.text.trim()
  const at = (size: number) => wrap(text, o.width / size, o.measure)
  const tall = (size: number) => at(size).length * size * o.lineHeight
  const ok = (size: number, whole: boolean) =>
    tall(size) <= o.height && !(whole && splitsWords(text, o.width / size, o.measure))
  // Prefer a size that keeps every word whole; only break words when no size manages that.
  const whole = ok(o.minSize, true)
  const fits = whole || ok(o.minSize, false)
  let lo = o.minSize
  if (fits) {
    let hi = o.maxSize
    if (ok(hi, whole)) lo = hi
    else
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2
        if (ok(mid, whole)) lo = mid
        else hi = mid
      }
  }
  const lines = at(lo)
  // Balance: narrow the lines as far as possible without adding one, so the last isn't a lone word.
  let narrow = 0
  let wide = o.width / lo
  if (lines.length > 1 && whole)
    for (let i = 0; i < 12; i++) {
      const mid = (narrow + wide) / 2
      if (wrap(text, mid, o.measure).length <= lines.length && !splitsWords(text, mid, o.measure)) wide = mid
      else narrow = mid
    }
  return { lines: wrap(text, wide, o.measure), size: lo, fits }
}

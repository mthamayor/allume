/**
 * Crop box maths. The box is stored as fractions (0–1) of the video's width and height, so it doesn't care how
 * big the video is drawn on screen; it's turned into real pixels only for FFmpeg.
 */

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se'

export const SHAPES: { id: string; label: string; ratio: number | null; hint: string }[] = [
  { id: 'free', label: 'Free', ratio: null, hint: 'Any shape.' },
  { id: '1:1', label: '1:1', ratio: 1, hint: 'Square: profile videos, feeds.' },
  { id: '9:16', label: '9:16', ratio: 9 / 16, hint: 'Vertical: Stories, Reels, TikTok, Shorts.' },
  { id: '4:5', label: '4:5', ratio: 4 / 5, hint: 'Portrait posts on Instagram and Facebook.' },
  { id: '16:9', label: '16:9', ratio: 16 / 9, hint: 'Widescreen: YouTube, TVs, laptops.' },
]

export const FULL: Box = { x: 0, y: 0, w: 1, h: 1 }
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** The box's width:height in fractions, for a pixel ratio on a W×H video. */
export const fractionRatio = (ratio: number, W: number, H: number) => (ratio * H) / W

/** The biggest box of a shape, centred. */
export function shapeBox(ratio: number | null, W: number, H: number): Box {
  if (!ratio) return FULL
  const r = fractionRatio(ratio, W, H)
  const w = r >= 1 ? 1 : r
  const h = r >= 1 ? 1 / r : 1
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

/** Keeps a shape when switching to it, around the current box's centre, as big as fits. */
export function reshape(box: Box, ratio: number | null, W: number, H: number): Box {
  if (!ratio) return box
  const r = fractionRatio(ratio, W, H)
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  let w = Math.max(box.w, box.h * r)
  let h = w / r
  if (w > 1) [w, h] = [1, 1 / r]
  if (h > 1) [w, h] = [r, 1]
  return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h }
}

/**
 * The box after dragging a handle by (dx, dy) fractions from where the drag started.
 * Corners resize from the opposite corner; with a shape locked, the width leads and the height follows.
 */
export function dragBox(
  start: Box,
  handle: Handle,
  dx: number,
  dy: number,
  ratio: number | null,
  min: { w: number; h: number },
): Box {
  if (handle === 'move') {
    return { ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) }
  }
  const east = handle === 'ne' || handle === 'se'
  const south = handle === 'sw' || handle === 'se'
  const ax = east ? start.x : start.x + start.w // the anchor (opposite corner)
  const ay = south ? start.y : start.y + start.h
  const maxW = east ? 1 - ax : ax
  const maxH = south ? 1 - ay : ay
  let w = start.w + (east ? dx : -dx)
  let h = start.h + (south ? dy : -dy)
  if (ratio) {
    const minW = Math.max(min.w, min.h * ratio)
    w = clamp(Math.max(w, h * ratio), minW, Math.min(maxW, maxH * ratio))
    h = w / ratio
  } else {
    w = clamp(w, min.w, maxW)
    h = clamp(h, min.h, maxH)
  }
  return { x: east ? ax : ax - w, y: south ? ay : ay - h, w, h }
}

/**
 * Real pixels for FFmpeg. H.264 needs even sizes, so everything is rounded down to even numbers
 * and kept inside the frame.
 */
export function toPixels(box: Box, W: number, H: number) {
  const even = (v: number) => Math.max(2, Math.floor(v / 2) * 2)
  const w = Math.min(even(box.w * W), Math.floor(W / 2) * 2)
  const h = Math.min(even(box.h * H), Math.floor(H / 2) * 2)
  const x = clamp(Math.round(box.x * W), 0, W - w)
  const y = clamp(Math.round(box.y * H), 0, H - h)
  return { x, y, w, h }
}

export const isFull = (b: Box) => b.x < 0.001 && b.y < 0.001 && b.w > 0.999 && b.h > 0.999

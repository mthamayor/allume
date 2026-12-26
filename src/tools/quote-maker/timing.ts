/** When things happen in the video. Plain arithmetic, so it can be tested without making one. */
import type { VideoSettings } from './quote'

export const FPS = 30
/** How long one page takes to give way to the next. */
const CHANGE_SECONDS = 0.6

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3
const easeBoth = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/** Which page shows at a moment, how long it's been up, and how far in the change from the page before is (0–1). */
export function moment(t: number, pages: number, v: Pick<VideoSettings, 'seconds' | 'change'>) {
  const index = Math.min(pages - 1, Math.floor(t / v.seconds + 1e-6))
  const into = Math.max(0, t - index * v.seconds)
  const change = index === 0 || v.change === 'cut' ? 1 : easeBoth(clamp(into / CHANGE_SECONDS))
  return { index, into, change }
}

/**
 * How visible line `i` is. The first page is complete from the start, because apps use a video's first frame
 * as its cover picture.
 */
export function lineShown(
  i: number,
  index: number,
  into: number,
  v: Pick<VideoSettings, 'moving' | 'change'>,
) {
  if (!v.moving || index === 0) return 1
  const wait = v.change === 'cut' ? 0.05 : 0.3
  return ease((into - wait - i * 0.12) / 0.55)
}

/** "1:05" */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

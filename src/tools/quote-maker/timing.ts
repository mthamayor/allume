/** When things happen in the video. Plain arithmetic, so it can be tested without making one. */
import type { Motion, VideoSettings } from './quote'

export const FPS = 30
/** How long one page takes to give way to the next. */
const CHANGE_SECONDS = 0.6

const clamp = (n: number) => Math.min(1, Math.max(0, n))
export const ease = (t: number) => 1 - (1 - clamp(t)) ** 3
const easeBoth = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/** Which page shows at a moment, how long it's been up, and how far in the change from the page before is (0–1). */
export function moment(t: number, pages: number, v: Pick<VideoSettings, 'seconds' | 'change'>) {
  const index = Math.min(pages - 1, Math.floor(t / v.seconds + 1e-6))
  const into = Math.max(0, t - index * v.seconds)
  const change = index === 0 || v.change === 'cut' ? 1 : easeBoth(clamp(into / CHANGE_SECONDS))
  return { index, into, change }
}

/** For each motion: seconds between one piece and the next, and how long each piece takes to arrive. */
const PACE: Record<Motion, { step: number; take: number }> = {
  none: { step: 0, take: 0 },
  settle: { step: 0.2, take: 1 },
  letters: { step: 0.035, take: 0.8 },
  glow: { step: 0.26, take: 0.7 },
  rise: { step: 0.28, take: 0.9 },
  write: { step: 0.75, take: 0.8 },
  stamp: { step: 0.24, take: 0.2 },
  lines: { step: 0.12, take: 0.55 },
}
/** How long a glowing word takes to calm down. */
const GLOW_REST = 3

/**
 * When each of `count` pieces arrives. Long quotes speed up so that every piece has started within `budget`
 * seconds, leaving time to read.
 */
export function schedule(motion: Motion, count: number, budget: number) {
  const { step: natural, take } = PACE[motion]
  const step = Math.min(natural, budget / Math.max(1, count))
  const arrived = step * Math.max(0, count - 1) + take
  return {
    /** 0–1, how far in a piece is. */
    shown: (turn: number, t: number) => (take === 0 ? 1 : clamp((t - turn * step) / take)),
    /** For glow: what's left of a word's halo once it has arrived, from 1 down to 0. */
    after: (turn: number, t: number) => {
      const past = t - turn * step - take
      return past >= GLOW_REST ? 0 : Math.exp(-Math.max(0, past) * 1.3) * (1 - past / GLOW_REST)
    },
    /** Seconds until every piece is in place. */
    arrived,
    /** Seconds until nothing moves any more. */
    still: arrived + (motion === 'glow' ? GLOW_REST : 0),
  }
}

/** Seconds spent bringing words in, at most, for a page that shows this long. */
export const wordBudget = (seconds: number) => seconds * 0.4

/** Seconds since a page's words began arriving. They wait for the page itself to come in first. */
export function wordTime(index: number, into: number, v: Pick<VideoSettings, 'change' | 'startFull'>) {
  if (index === 0) return v.startFull ? Infinity : into - 0.2
  return into - (v.change === 'cut' ? 0.05 : 0.35)
}

/** "1:05" */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

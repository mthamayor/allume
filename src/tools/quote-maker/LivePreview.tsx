import { useEffect, useRef, useState } from 'react'
import { PauseIcon, PlayIcon } from '../../components/icons'
import { pageLayers } from './draw'
import { SIZES, type QuotePage, type SizeId } from './quote'
import { STILL } from './scenes'
import { wordBudget } from './timing'

/** Moving scenes are previewed a little smaller and at up to 30 frames a second, to go easy on phones. */
const LIVE_WIDTH = 720
const FRAME_MS = 1000 / 31

/** The page being edited, moving as it will in a video. */
export function LivePreview({
  page,
  size,
  seconds,
  replay,
  hold,
  label,
  onFits,
}: {
  page: QuotePage
  size: SizeId
  /** How long the page shows in the video, which sets the pace of the words. */
  seconds: number
  /** Each new number brings the words in again. */
  replay: number
  /** Stop while something else needs the device's full attention. */
  hold: boolean
  label: string
  onFits: (fits: boolean) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [again, setAgain] = useState(0)
  const [isScene, setIsScene] = useState(false)
  /** The scene's own clock: only runs while playing, so pausing and editing never make it jump. */
  const sceneTime = useRef(STILL)
  /** Seconds since the words began; they're complete until something asks for them to arrive. */
  const wordsTime = useRef(Infinity)
  const lastReplay = useRef(replay + again)
  const report = useRef(onFits)
  useEffect(() => {
    report.current = onFits
  })

  useEffect(() => {
    let stale = false
    let raf = 0
    if (lastReplay.current !== replay + again) {
      lastReplay.current = replay + again
      if (playing) wordsTime.current = 0
    }
    const canvas = ref.current!
    pageLayers(page, size, { placeholder: true, keep: true }).then(
      (layers) => {
        if (stale) return
        const { w, h } = layers
        const width = layers.isScene ? Math.min(w, LIVE_WIDTH) : w
        const height = Math.round((h * width) / w)
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
        }
        const ctx = canvas.getContext('2d')!
        const budget = wordBudget(seconds)
        const running = playing && !hold
        const draw = () => {
          ctx.setTransform(width / w, 0, 0, height / h, 0, 0)
          layers.drawArt(ctx, sceneTime.current)
          layers.paint(ctx, { t: running ? wordsTime.current : Infinity, budget })
        }
        setIsScene(layers.isScene)
        report.current(layers.fits)
        draw()
        let last = performance.now()
        const tick = (now: number) => {
          if (stale) return
          const passed = now - last
          if (passed >= FRAME_MS) {
            last = now
            // After a hidden tab or a slow moment, carry on rather than leap ahead.
            const step = Math.min(passed, 100) / 1000
            sceneTime.current += step
            wordsTime.current += step
            draw()
          }
          if (layers.isScene || wordsTime.current < layers.still(budget)) raf = requestAnimationFrame(tick)
          else wordsTime.current = Infinity
        }
        if (running && (layers.isScene || wordsTime.current < Infinity)) raf = requestAnimationFrame(tick)
      },
      (e: unknown) => console.error('Couldn’t draw the page', e),
    )
    return () => {
      stale = true
      cancelAnimationFrame(raf)
    }
  }, [page, size, seconds, playing, hold, replay, again])

  const { w, h } = SIZES[size]
  const canPause = isScene && playing
  return (
    <div className="relative flex min-h-0 max-w-full">
      <canvas
        ref={ref}
        role="img"
        aria-label={label}
        style={{ aspectRatio: `${w} / ${h}` }}
        className="max-h-[38svh] max-w-full rounded-2xl lg:max-h-[62vh]"
      />
      <button
        type="button"
        aria-label={canPause ? 'Pause preview' : 'Play preview'}
        onClick={() => {
          if (canPause) return setPlaying(false)
          setPlaying(true)
          setAgain((n) => n + 1)
        }}
        className="absolute right-2 bottom-2 grid size-11 place-items-center rounded-full bg-ink/60 text-paper hover:bg-ink/85"
      >
        {canPause ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
      </button>
    </div>
  )
}

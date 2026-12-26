/**
 * Turns the pages into a video on the device, using the browser's own encoder (WebCodecs, through Mediabunny).
 * This file and Mediabunny are only downloaded when someone makes a video.
 */
import {
  AudioBufferSource,
  BufferTarget,
  canEncodeAudio,
  canEncodeVideo,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from 'mediabunny'
import { pageLayers } from './draw'
import { mixMusic } from './music'
import { fileBase, filledPages, SIZES, type QuoteProject } from './quote'
import { FPS, lineShown, moment } from './timing'

/** A problem worth explaining in the message itself. */
class VideoError extends Error {
  readonly forUser = true
}

/** MP4 plays everywhere, so it's the first choice; WebM is for browsers that can't make one. */
async function pickFormat(width: number, height: number, sound: boolean) {
  if (await canEncodeVideo('avc', { width, height })) {
    if (sound && !(await canEncodeAudio('aac'))) {
      const { registerAacEncoder } = await import('@mediabunny/aac-encoder') // Firefox, some Linux browsers
      registerAacEncoder()
    }
    return {
      format: new Mp4OutputFormat(),
      video: 'avc',
      audio: 'aac',
      ext: 'mp4',
      type: 'video/mp4',
    } as const
  }
  for (const video of ['vp9', 'vp8'] as const)
    if ((await canEncodeVideo(video, { width, height })) && (!sound || (await canEncodeAudio('opus'))))
      return {
        format: new WebMOutputFormat(),
        video,
        audio: 'opus',
        ext: 'webm',
        type: 'video/webm',
      } as const
  throw new VideoError(
    'This browser can’t make videos. Try the latest Chrome, Edge or Safari. Pictures still work here.',
  )
}

/** Returns null when cancelled through `signal`. */
export async function makeVideo(
  project: QuoteProject,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<File | null> {
  const { video: v, music, size } = project
  const pages = filledPages(project)
  const { w, h } = SIZES[size]
  const length = pages.length * v.seconds
  const target = await pickFormat(w, h, Boolean(music))
  const sound = music && (await mixMusic(music, v.musicStart, length, v.volume))
  if (signal.aborted) return null

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { alpha: false })!

  type Layers = Awaited<ReturnType<typeof pageLayers>>
  let before: Layers | null = null
  let now: Layers | null = null

  /** One page's artwork (photos drift slowly closer) and words. */
  const drawPage = (layers: Layers, index: number, into: number, strength: number) => {
    const zoom = pages[index]!.photo ? 1 + 0.05 * (into / (v.seconds + 1)) : 1
    ctx.globalAlpha = strength
    ctx.drawImage(layers.art, (w - w * zoom) / 2, (h - h * zoom) / 2, w * zoom, h * zoom)
    ctx.globalAlpha = 1
  }

  const output = new Output({ format: target.format, target: new BufferTarget() })
  const frames = new CanvasSource(canvas, { codec: target.video, quality: new Quality('high') })
  output.addVideoTrack(frames, { frameRate: FPS })
  const audio = sound && new AudioBufferSource({ codec: target.audio, quality: new Quality('high') })
  if (audio) output.addAudioTrack(audio)

  const drawFrames = async () => {
    const total = Math.round(length * FPS)
    let shown = -1
    let settled = false
    for (let f = 0; f < total; f++) {
      if (signal.aborted) return
      const { index, into, change } = moment(f / FPS, pages.length, v)
      if (index !== shown) {
        // Only two pages are kept at a time: each is a full-size picture in memory.
        before = now
        now = await pageLayers(pages[index]!, size)
        shown = index
        settled = false
      }
      // Once a page stops moving, its frames are all the same: no need to draw them again.
      if (!settled) {
        const words = (i: number) => lineShown(i, index, into, v)
        if (change < 1 && before) {
          const earlier = into + v.seconds
          if (v.change === 'slide') {
            ctx.save()
            ctx.translate(-w * change, 0)
            drawClipped(() => drawPage(before!, index - 1, earlier, 1))
            before.paint(ctx)
            ctx.translate(w, 0)
            drawClipped(() => drawPage(now!, index, into, 1))
            now!.paint(ctx, words)
            ctx.restore()
          } else {
            drawPage(before, index - 1, earlier, 1)
            before.paint(ctx, () => 1 - change)
            drawPage(now!, index, into, change)
            now!.paint(ctx, (i) => Math.min(change, words(i)))
          }
        } else {
          drawPage(now!, index, into, 1)
          now!.paint(ctx, words)
          settled = !pages[index]!.photo && words(now!.parts) >= 1
        }
      }
      await frames.add(f / FPS, 1 / FPS)
      if (f % 10 === 0) {
        onProgress(f / total)
        // Let the page update and the Cancel button work. (Skipped in a hidden tab, where timers crawl.)
        if (!document.hidden) await new Promise((r) => setTimeout(r))
      }
    }
    frames.close()
  }
  /** Keeps a zoomed picture inside its own page while two slide side by side. */
  const drawClipped = (draw: () => void) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    draw()
    ctx.restore()
  }

  try {
    await output.start()
    await Promise.all([drawFrames(), audio && sound ? audio.add(sound).then(() => audio.close()) : null])
    if (signal.aborted) {
      await output.cancel()
      return null
    }
    await output.finalize()
  } catch (e) {
    await output.cancel().catch(() => {})
    if (signal.aborted) return null
    throw e
  }
  onProgress(1)
  return new File([output.target.buffer!], `${fileBase(pages[0]!.text)}.${target.ext}`, { type: target.type })
}

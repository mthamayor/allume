import { useEffect, useState } from 'react'

/** Grabs `count` small still frames spread across a video, for the trim timeline. */
export function useVideoThumbnails(url: string | null, duration: number, count: number) {
  const [thumbs, setThumbs] = useState<string[]>([])

  useEffect(() => {
    if (!url || !duration) return
    let stopped = false
    const video = document.createElement('video')
    video.muted = true
    video.preload = 'auto'
    video.src = url
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')

    const seekTo = (t: number) =>
      new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve()
        video.onerror = () => reject(new Error('seek failed'))
        video.currentTime = t
      })

    ;(async () => {
      await new Promise<void>((resolve) => {
        if (video.readyState >= 1) resolve()
        else video.onloadedmetadata = () => resolve()
      })
      const h = 64
      canvas.height = h
      canvas.width = Math.round((video.videoWidth / video.videoHeight || 16 / 9) * h)
      const out: string[] = []
      for (let i = 0; i < count && !stopped; i++) {
        await seekTo(((i + 0.5) / count) * duration)
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height)
        out.push(canvas.toDataURL('image/jpeg', 0.6))
        if (!stopped) setThumbs([...out])
      }
    })().catch(() => {
      // Thumbnails are decoration: the tool still works without them.
    })

    return () => {
      stopped = true
      setThumbs([])
      video.removeAttribute('src')
      video.load()
    }
  }, [url, duration, count])

  return thumbs
}

import { useEffect, useState } from 'react'

export interface VideoMeta {
  duration: number
  width: number
  height: number
}

/** An object URL and the basic facts (length, size) for a picked video. */
export function useVideoFile(file: File | null) {
  const [state, setState] = useState<{
    file: File
    url: string
    meta: VideoMeta | null
    error: boolean
  } | null>(null)

  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.src = url
    let alive = true
    const done = () =>
      alive &&
      setState({
        file,
        url,
        meta: { duration: video.duration, width: video.videoWidth, height: video.videoHeight },
        error: false,
      })
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) return done()
      // Recordings (e.g. from MediaRecorder or some phones) can lack a length in their header. Seeking far
      // past the end makes the browser scan the file and report the real one.
      video.ondurationchange = () => {
        if (!Number.isFinite(video.duration)) return
        video.ondurationchange = null
        video.currentTime = 0
        done()
      }
      video.currentTime = 1e101
    }
    video.onerror = () => alive && setState({ file, url, meta: null, error: true })
    return () => {
      alive = false
      video.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [file])

  return state && state.file === file ? state : null
}

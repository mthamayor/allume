/**
 * Things arriving from outside the app: pasted links and files shared from other apps.
 * Everything is fetched by the browser itself; nothing goes through an Allume server.
 */

/** Sites whose posts are web pages, not files, and don't let other sites fetch their videos. */
const SOCIAL: { name: string; hosts: RegExp }[] = [
  { name: 'X', hosts: /(^|\.)(x\.com|twitter\.com|t\.co|fxtwitter\.com|vxtwitter\.com|fixupx\.com)$/ },
  { name: 'Instagram', hosts: /(^|\.)(instagram\.com|instagr\.am)$/ },
  { name: 'TikTok', hosts: /(^|\.)tiktok\.com$/ },
  { name: 'YouTube', hosts: /(^|\.)(youtube\.com|youtu\.be)$/ },
  { name: 'Facebook', hosts: /(^|\.)(facebook\.com|fb\.watch)$/ },
]

const MEDIA_EXT = /\.(mp4|m4v|mov|webm|mkv|gif)$/i

export type Link =
  { kind: 'social'; url: URL; service: string } | { kind: 'media'; url: URL } | { kind: 'page'; url: URL }

/** Finds the first web link in some text (a paste, or what another app shared) and says what it points at. */
export function classifyLink(text: string): Link | null {
  const match = /https?:\/\/[^\s<>"']+/i.exec(text)
  if (!match) return null
  let url: URL
  try {
    url = new URL(match[0].replace(/[),.;!?]+$/, ''))
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase()
  const social = SOCIAL.find((s) => s.hosts.test(host))
  if (social) return { kind: 'social', url, service: social.name }
  if (MEDIA_EXT.test(url.pathname)) return { kind: 'media', url }
  return { kind: 'page', url }
}

/** 500 MB: well past what the browser tools can handle, but stops a mistaken multi-gigabyte download. */
export const MAX_LINK_BYTES = 500 * 1024 * 1024

export class LinkError extends Error {
  constructor(readonly reason: 'blocked' | 'not-media' | 'too-big' | 'failed') {
    super(reason)
  }
}

/**
 * Downloads a linked video or GIF into a File. Fails with 'blocked' when the site doesn't allow other
 * websites to read its files (most don't), and with 'not-media' when the link turns out to be a web page.
 */
export async function fetchLinkedFile(url: URL, fetchImpl: typeof fetch = fetch): Promise<File> {
  let res: Response
  try {
    res = await fetchImpl(url.href, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' })
  } catch {
    throw new LinkError('blocked') // CORS refusals and network errors look the same from here.
  }
  if (!res.ok) throw new LinkError('failed')
  const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()
  if (type && !type.startsWith('video/') && type !== 'image/gif' && type !== 'application/octet-stream') {
    throw new LinkError('not-media')
  }
  if (Number(res.headers.get('content-length') ?? 0) > MAX_LINK_BYTES) throw new LinkError('too-big')
  const blob = await res.blob()
  if (blob.size > MAX_LINK_BYTES) throw new LinkError('too-big')
  const name = decodeURIComponent(url.pathname.split('/').pop() || 'video.mp4')
  return new File([blob], name, {
    type: type && type !== 'application/octet-stream' ? type : guessType(name),
  })
}

function guessType(name: string) {
  const ext = name.split('.').pop()?.toLowerCase()
  return ext === 'gif'
    ? 'image/gif'
    : ext === 'webm'
      ? 'video/webm'
      : ext === 'mov'
        ? 'video/quicktime'
        : ext === 'mkv'
          ? 'video/x-matroska'
          : 'video/mp4'
}

/** What to tell someone whose link couldn't be opened. */
export function linkProblem(link: Link, error?: LinkError): string {
  if (link.kind === 'social') {
    return `${link.service} doesn’t let other sites download its videos. Save the video to your device first (or screen-record it), then drop or paste the file here.`
  }
  if (link.kind === 'page' || error?.reason === 'not-media') {
    return 'That link is a web page, not a video file. Save the video to your device, then drop or paste it here.'
  }
  if (error?.reason === 'too-big') return 'That video is over 500 MB, too big to work with in the browser.'
  if (error?.reason === 'blocked') {
    return 'That site doesn’t let other websites download its files. Save the video to your device, then drop it here.'
  }
  return 'Couldn’t download that link. Check it opens in your browser, then try again.'
}

// ---- Files shared to Allume from other apps (Android "Share" menu, once installed) ----
// public/share-target.js (in the service worker) keeps the shared file or text here for the page to collect.

export const SHARE_CACHE = 'allume-share'

export async function takeShared(): Promise<{ file: File | null; text: string | null }> {
  if (!('caches' in globalThis)) return { file: null, text: null }
  const cache = await caches.open(SHARE_CACHE)
  const [fileRes, textRes] = await Promise.all([cache.match('/shared/file'), cache.match('/shared/text')])
  let file: File | null = null
  if (fileRes) {
    const blob = await fileRes.blob()
    const name = decodeURIComponent(fileRes.headers.get('x-file-name') ?? 'shared-file')
    file = new File([blob], name, { type: blob.type })
  }
  const text = textRes ? await textRes.text() : null
  await caches.delete(SHARE_CACHE)
  return { file, text }
}
